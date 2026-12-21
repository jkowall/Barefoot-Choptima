/**
 * POST /api/sync: the sync transport skeleton. One call pushes a device's outbox and pulls what
 * other devices pushed after the device's cursor.
 *
 * The server stores every pushed record version as it arrived and resolves nothing. Choosing between
 * versions is the job of the sync merge rules, which run on the device and are specified in
 * documentation/sync.md; no sync client exists yet, and the transport changes that page lists
 * (section 10) are not made here yet. A push is idempotent: the same version pushed twice is stored
 * once. Every response, a push's included, is a page the client applies (sync.md, section 9.2).
 *
 * Request:  { deviceId, cursor, changes: [{ kind, id, hlc, deleted, body }] }, body a string or null
 * Response: { accepted, cursor, changes: [{ seq, kind, id, hlc, deviceId, deleted, body }], more }
 */
import type { Env } from "./env";
import { error, isSameOrigin, json, readJson } from "./http";
import { currentSession } from "./sessions";
import { authEnabled, withinLimit, type Deps } from "./auth";

/**
 * The record kinds a device may push: the stores of src/storage that hold the diver's records.
 * Drafts and the device record stay on the device. Phase 2 adds its kinds here.
 */
export const SYNC_KINDS = ["runRecord", "runEvent", "cellRecord", "cellEvent", "settings"] as const;
export type SyncKind = (typeof SYNC_KINDS)[number];

export const MAX_REQUEST_BYTES = 1_048_576;
export const MAX_BODY_BYTES = 65_536;
export const MAX_CHANGES_PER_PUSH = 200;
export const PULL_PAGE = 100;

const ID_PATTERN = /^[A-Za-z0-9_:.-]{1,128}$/;
/** Format check only; the server does not interpret the clock. */
const HLC_PATTERN = /^[0-9A-Za-z:._-]{1,64}$/;

export interface PushedChange {
  readonly kind: SyncKind;
  readonly id: string;
  readonly hlc: string;
  readonly deleted: boolean;
  readonly body: string | null;
}

export interface SyncRequest {
  readonly deviceId: string;
  readonly cursor: number;
  readonly changes: readonly PushedChange[];
}

export function syncEnabled(env: Env): boolean {
  return authEnabled(env) && env.SYNC_ENABLED === "true";
}

/** Validates the request shape; returns an error code for the first problem found. */
export function parseSyncRequest(value: unknown): SyncRequest | string {
  if (typeof value !== "object" || value === null) return "invalid-body";
  const input = value as Record<string, unknown>;
  if (typeof input.deviceId !== "string" || !ID_PATTERN.test(input.deviceId)) return "invalid-device";
  if (typeof input.cursor !== "number" || !Number.isSafeInteger(input.cursor) || input.cursor < 0) return "invalid-cursor";
  const rawChanges = input.changes ?? [];
  if (!Array.isArray(rawChanges)) return "invalid-changes";
  if (rawChanges.length > MAX_CHANGES_PER_PUSH) return "too-many-changes";
  const changes: PushedChange[] = [];
  for (const raw of rawChanges as unknown[]) {
    if (typeof raw !== "object" || raw === null) return "invalid-change";
    const change = raw as Record<string, unknown>;
    if (typeof change.kind !== "string" || !(SYNC_KINDS as readonly string[]).includes(change.kind)) return "invalid-kind";
    if (typeof change.id !== "string" || !ID_PATTERN.test(change.id)) return "invalid-id";
    if (typeof change.hlc !== "string" || !HLC_PATTERN.test(change.hlc)) return "invalid-hlc";
    if (typeof change.deleted !== "boolean") return "invalid-deleted";
    let body: string | null = null;
    if (change.deleted) {
      // A tombstone carries no record.
      if (change.body !== undefined && change.body !== null) return "invalid-body";
    } else {
      // The device serializes its own record. The server stores the string exactly as sent and never
      // parses it, so no value inside can be rounded or reformatted on the way through.
      if (typeof change.body !== "string") return "invalid-body";
      if (new TextEncoder().encode(change.body).length > MAX_BODY_BYTES) return "body-too-large";
      body = change.body;
    }
    changes.push({ kind: change.kind as SyncKind, id: change.id, hlc: change.hlc, deleted: change.deleted, body });
  }
  return { deviceId: input.deviceId, cursor: input.cursor, changes };
}

interface VersionRow {
  seq: number;
  kind: string;
  record_id: string;
  hlc: string;
  device_id: string;
  deleted: number;
  body: string | null;
}

interface StoredVersion {
  deleted: number;
  body: string | null;
}

/**
 * Changes whose key (kind, record ID, clock stamp, device) is already stored with other content.
 * A byte-identical retry is not a conflict. A conflict means the device reused a clock stamp, and
 * the push is refused so the device keeps its change.
 */
async function conflictingVersions(env: Env, userId: string, request: SyncRequest): Promise<{ kind: string; id: string; hlc: string }[]> {
  const lookup = "SELECT deleted, body FROM record_versions WHERE user_id = ? AND kind = ? AND record_id = ? AND hlc = ? AND device_id = ?";
  const results = await env.DB.batch(
    request.changes.map((change) => env.DB.prepare(lookup).bind(userId, change.kind, change.id, change.hlc, request.deviceId)),
  );
  return request.changes.flatMap((change, index) => {
    const stored = (results[index]?.results[0] as StoredVersion | undefined) ?? null;
    if (stored === null) return [];
    const same = stored.deleted === (change.deleted ? 1 : 0) && stored.body === change.body;
    return same ? [] : [{ kind: change.kind, id: change.id, hlc: change.hlc }];
  });
}

/** Keys that appear more than once in one push with different content. */
function repeatedKeys(request: SyncRequest): { kind: string; id: string; hlc: string }[] {
  const seen = new Map<string, PushedChange>();
  const conflicts: { kind: string; id: string; hlc: string }[] = [];
  for (const change of request.changes) {
    const key = JSON.stringify([change.kind, change.id, change.hlc]);
    const earlier = seen.get(key);
    if (earlier === undefined) seen.set(key, change);
    else if (earlier.deleted !== change.deleted || earlier.body !== change.body) conflicts.push({ kind: change.kind, id: change.id, hlc: change.hlc });
  }
  return conflicts;
}

export async function routeSync(request: Request, env: Env, path: string[], deps: Deps): Promise<Response | null> {
  if (path[0] !== "sync") return null;
  if (path.length !== 1) return error(404, "not-found");
  if (!syncEnabled(env)) return error(503, "sync-disabled");
  if (request.method !== "POST") return error(405, "method-not-allowed", { allow: "POST" });
  if (!isSameOrigin(request, env.APP_ORIGIN)) return error(403, "cross-origin");

  const now = deps.now();
  const session = await currentSession(env, request, now);
  if (session === null) return error(401, "signed-out");
  if (!(await withinLimit(env.SYNC_LIMITER, `sync:${session.userId}`))) return error(429, "rate-limited");

  const parsed = parseSyncRequest(await readJson(request, MAX_REQUEST_BYTES));
  if (typeof parsed === "string") return error(400, parsed);

  if (parsed.changes.length > 0) {
    const repeated = repeatedKeys(parsed);
    if (repeated.length > 0) return json({ error: "conflicting-version", conflicts: repeated }, 409);
    const conflicts = await conflictingVersions(env, session.userId, parsed);
    if (conflicts.length > 0) return json({ error: "conflicting-version", conflicts }, 409);
    // One transaction. A stored key with the same content is left as it is (a retry). A stored key
    // with other content, written by a request racing this one, sets deleted to 2, which the
    // table's CHECK refuses, so the whole batch rolls back and nothing from this push is stored.
    const insert = `INSERT INTO record_versions (user_id, kind, record_id, hlc, device_id, deleted, body, received_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (user_id, kind, record_id, hlc, device_id) DO UPDATE SET
        deleted = CASE WHEN excluded.deleted = record_versions.deleted AND excluded.body IS record_versions.body THEN record_versions.deleted ELSE 2 END`;
    try {
      await env.DB.batch(
        parsed.changes.map((change) =>
          env.DB.prepare(insert).bind(session.userId, change.kind, change.id, change.hlc, parsed.deviceId, change.deleted ? 1 : 0, change.body, now),
        ),
      );
    } catch (cause) {
      if (!(cause instanceof Error) || !/CHECK constraint/i.test(cause.message)) throw cause;
      return json({ error: "conflicting-version", conflicts: await conflictingVersions(env, session.userId, parsed) }, 409);
    }
  }

  // The newest version at this moment bounds the page, so the cursor can move past this device's
  // own versions without skipping one another device commits while this request runs.
  const latest = await env.DB.prepare("SELECT MAX(seq) AS seq FROM record_versions WHERE user_id = ?")
    .bind(session.userId)
    .first<{ seq: number | null }>();
  const ceiling = latest?.seq ?? 0;
  // Versions this device pushed are not sent back to it.
  const { results } = await env.DB.prepare(
    "SELECT seq, kind, record_id, hlc, device_id, deleted, body FROM record_versions WHERE user_id = ? AND seq > ? AND seq <= ? AND device_id != ? ORDER BY seq LIMIT ?",
  )
    .bind(session.userId, parsed.cursor, ceiling, parsed.deviceId, PULL_PAGE + 1)
    .all<VersionRow>();
  const more = results.length > PULL_PAGE;
  const page = more ? results.slice(0, PULL_PAGE) : results;
  const cursor = more ? page[page.length - 1]!.seq : Math.max(parsed.cursor, ceiling);

  return json({
    accepted: parsed.changes.length,
    cursor,
    more,
    changes: page.map((row) => ({
      seq: row.seq,
      kind: row.kind,
      id: row.record_id,
      hlc: row.hlc,
      deviceId: row.device_id,
      deleted: row.deleted === 1,
      body: row.body,
    })),
  });
}
