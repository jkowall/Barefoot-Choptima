/**
 * POST /api/sync: the sync transport. One call pushes a device's outbox and pulls what other
 * devices pushed after the device's cursor.
 *
 * The server stores every pushed record version as it arrived and resolves nothing. Choosing between
 * versions is the job of the sync merge rules, which run on the device (documentation/sync.md). A
 * push is idempotent: the same version pushed twice is stored once. A push that would take the account
 * past its limit is answered 507 `storage-full` and stores nothing; one of deletions alone still goes in. Every response, a push's
 * included, is a page the client applies (sync.md, section 9.2).
 *
 * The settings that the three Barefoot apps share travel in the same call (settings.ts). A call that names
 * `settings`, if only an empty list, is answered with those the account holds.
 *
 * Request:  { deviceId, cursor, changes: [{ kind, id, hlc, deleted, body, parent? }], settings?: [{ name, value, changedAt }], sentAt? },
 *           body a string or null, with the account the call is for in the X-Choptima-Account header
 * Response: { accepted, cursor, changes: [{ seq, kind, id, hlc, deviceId, deleted, body }], more, settings? }
 */
import type { Env } from "./env";
import { error, isSameOrigin, json, readJson } from "./http";
import { currentSession } from "./sessions";
import { readSettings, settingsOf, storeSettings } from "./settings";
import { authEnabled, clientKey, withinLimit, type Deps } from "./auth";
import { ACCOUNT_HEADER, DELETION_SPARE_BYTES, MAX_ACCOUNT_BYTES, MAX_CHANGES_PER_PUSH, MAX_REQUEST_BYTES, PULL_PAGE, SYNC_KINDS, TOMBSTONE_KINDS, VERSION_BYTES, maxBodyBytes } from "../src/sync/transport";
import type { PushedChange, SyncKind, SyncPage, SyncRequest, VersionKey } from "../src/sync/transport";

const ID_PATTERN = /^[A-Za-z0-9_:.-]{1,128}$/;
/** Format check only; the server does not interpret the clock. */
const HLC_PATTERN = /^[0-9A-Za-z:._-]{1,64}$/;

/** What is wrong with a request: a code for its shape, or the one entry that cannot be stored and why (sync.md, section 9.2). */
export type RequestProblem = string | { readonly entry: VersionKey; readonly reason: "too-large" | "invalid" };

export function syncEnabled(env: Env): boolean {
  return authEnabled(env) && env.SYNC_ENABLED === "true";
}

/** The change as stored, or why it cannot be. */
function readChange(change: Readonly<Record<string, unknown>>): PushedChange | "too-large" | "invalid" {
  const { kind, id, hlc, deleted, body, parent } = change;
  if (typeof kind !== "string" || !(SYNC_KINDS as readonly string[]).includes(kind)) return "invalid";
  if (typeof id !== "string" || !ID_PATTERN.test(id) || typeof hlc !== "string" || !HLC_PATTERN.test(hlc)) return "invalid";
  // An event names the run or cell it belongs to, so that a deletion can take it along. Nothing else does.
  const isEvent = kind === "runEvent" || kind === "cellEvent";
  if (isEvent ? typeof parent !== "string" || !ID_PATTERN.test(parent) : parent !== undefined) return "invalid";
  const key = { kind: kind as SyncKind, id, hlc, ...(typeof parent === "string" ? { parent } : {}) };
  if (deleted === true) {
    // A tombstone carries no record, and only some kinds have one.
    return (TOMBSTONE_KINDS as readonly string[]).includes(kind) && (body === undefined || body === null) ? { ...key, deleted, body: null } : "invalid";
  }
  // The device serializes its own record. The server stores the string exactly as sent and never
  // parses it, so no value inside can be rounded or reformatted on the way through.
  if (deleted !== false || typeof body !== "string") return "invalid";
  return new TextEncoder().encode(body).length > maxBodyBytes(key.kind) ? "too-large" : { ...key, deleted, body };
}

/** Validates a request; returns the first problem found. */
export function parseSyncRequest(value: unknown): SyncRequest | { readonly problem: RequestProblem } {
  const problem = (code: RequestProblem) => ({ problem: code });
  if (typeof value !== "object" || value === null) return problem("invalid-body");
  const input = value as Record<string, unknown>;
  if (typeof input.deviceId !== "string" || !ID_PATTERN.test(input.deviceId)) return problem("invalid-device");
  if (typeof input.cursor !== "number" || !Number.isSafeInteger(input.cursor) || input.cursor < 0) return problem("invalid-cursor");
  const rawChanges = input.changes ?? [];
  if (!Array.isArray(rawChanges)) return problem("invalid-changes");
  if (rawChanges.length > MAX_CHANGES_PER_PUSH) return problem("too-many-changes");
  const changes: PushedChange[] = [];
  for (const raw of rawChanges as unknown[]) {
    if (typeof raw !== "object" || raw === null) return problem("invalid-change");
    const { kind, id, hlc } = raw as Record<string, unknown>;
    if (typeof kind !== "string" || typeof id !== "string" || typeof hlc !== "string") return problem("invalid-change");
    const change = readChange(raw as Record<string, unknown>);
    if (typeof change === "string") return problem({ entry: { kind, id, hlc }, reason: change });
    changes.push(change);
  }
  const settings = readSettings(input.settings);
  return { deviceId: input.deviceId, cursor: input.cursor, changes, ...(settings === undefined ? {} : { settings }), ...(Number.isSafeInteger(input.sentAt) ? { sentAt: input.sentAt as number } : {}) };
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

/**
 * Changes whose key (kind, record ID, clock stamp, device) is already stored with other content.
 * A byte-identical retry is not a conflict. A conflict means the device reused a clock stamp, and
 * the push is refused so the device keeps its change.
 */
async function conflictingVersions(env: Env, userId: string, request: SyncRequest): Promise<VersionKey[]> {
  const { results } = await env.DB.prepare(
    `SELECT stored.kind AS kind, stored.record_id AS id, stored.hlc AS hlc FROM json_each(?2) AS sent
      CROSS JOIN record_versions AS stored ON stored.user_id = ?1 AND stored.kind = sent.value ->> 'kind' AND stored.record_id = sent.value ->> 'id'
        AND stored.hlc = sent.value ->> 'hlc' AND stored.device_id = ?3
      WHERE stored.deleted IS NOT (sent.value ->> 'deleted') OR stored.body IS NOT (sent.value ->> 'body')`,
  )
    .bind(userId, JSON.stringify(request.changes), request.deviceId)
    .all<{ kind: string; id: string; hlc: string }>();
  return results.map(({ kind, id, hlc }) => ({ kind, id, hlc }));
}

/** Keys that appear more than once in one push with different content. */
function repeatedKeys(request: SyncRequest): VersionKey[] {
  const seen = new Map<string, PushedChange>();
  const conflicts: VersionKey[] = [];
  for (const change of request.changes) {
    const key = JSON.stringify([change.kind, change.id, change.hlc]);
    const earlier = seen.get(key);
    if (earlier === undefined) seen.set(key, change);
    else if (earlier.deleted !== change.deleted || earlier.body !== change.body) conflicts.push({ kind: change.kind, id: change.id, hlc: change.hlc });
  }
  return conflicts;
}

/** What the versions a query names `stored` take up. */
const SIZE = `COALESCE(SUM(${String(VERSION_BYTES)} + COALESCE(LENGTH(CAST(stored.body AS BLOB)), 0)), 0)`;

/** Counts all that an account holds, for when its kept count is wrong (migrations/0005_record_usage.sql). */
function recount(env: Env, userId: string) {
  return env.DB.prepare(
    `INSERT INTO record_usage (user_id, bytes) SELECT ?1, ${SIZE} FROM record_versions AS stored WHERE stored.user_id = ?1
     ON CONFLICT (user_id) DO UPDATE SET bytes = excluded.bytes`,
  ).bind(userId);
}

/** Which of the two CHECKs refused a push, or undefined for any other failure. */
function refusal(cause: unknown): "full" | "conflict" | undefined {
  if (!(cause instanceof Error) || !/CHECK constraint/i.test(cause.message)) return undefined;
  return cause.message.includes("account_storage_limit") ? "full" : "conflict";
}

/**
 * Stores a push in one transaction, in a fixed number of statements whatever its size. Each reads the push and
 * looks its entries up by the table's key: CROSS JOIN keeps SQLite, which has no statistics here,
 * from reading everything the account holds for each of them (tested by plan in worker.test.ts).
 *
 * Deletions first. A version of a deleted record that is not itself a deletion, and an event of a
 * deleted run or cell, is taken as sent and not stored, whatever its stamp: a device that had not
 * heard of the deletion would otherwise put the deleted text back here, where every device refuses
 * it and nothing erases it (sync.md, section 5.5). What was stored of a record before its deletion
 * arrived is removed.
 *
 * A stored key with the same content is left as it is (a retry). A stored key with other content,
 * written by a request racing this one, sets deleted to 2, which the table's CHECK refuses, so the
 * whole batch rolls back and nothing from this push is stored.
 *
 * What the account takes up is counted in the same transaction (migrations/0005_record_usage.sql): the
 * versions under the push's own keys before and after it, less those a deletion removes, so a retry adds
 * nothing. When that is past `limit` and more than before, the last statement breaks that table's CHECK,
 * and nothing is stored either. So an account past its limit can always send what makes it smaller.
 */
function storing(env: Env, userId: string, request: SyncRequest, now: number, limit: number) {
  const insert = (which: string) => `INSERT INTO record_versions (user_id, kind, record_id, hlc, device_id, deleted, body, received_at, parent)
      SELECT ?1, sent.value ->> 'kind', sent.value ->> 'id', sent.value ->> 'hlc', ?3, sent.value ->> 'deleted', sent.value ->> 'body', ?4, sent.value ->> 'parent'
      FROM json_each(?2) AS sent WHERE ${which} ORDER BY sent.key
      ON CONFLICT (user_id, kind, record_id, hlc, device_id) DO UPDATE SET
        deleted = CASE WHEN excluded.deleted = record_versions.deleted AND excluded.body IS record_versions.body THEN record_versions.deleted ELSE 2 END`;
  const changes = JSON.stringify(request.changes);
  // Two questions, and not one with OR, so that each is answered from the table's key.
  const live = `sent.value ->> 'deleted' = 0
        AND NOT EXISTS (SELECT 1 FROM record_versions AS gone
          WHERE gone.user_id = ?1 AND gone.kind = sent.value ->> 'kind' AND gone.record_id = sent.value ->> 'id' AND gone.deleted = 1)
        AND NOT EXISTS (SELECT 1 FROM record_versions AS gone
          WHERE gone.user_id = ?1 AND gone.kind = CASE sent.value ->> 'kind' WHEN 'runEvent' THEN 'runRecord' WHEN 'cellEvent' THEN 'cellRecord' END
            AND gone.record_id = sent.value ->> 'parent' AND gone.deleted = 1)`;
  // MAX: a version that a Worker from before the count stored is not in it.
  const count = (sign: "+" | "-", which: string) => `UPDATE record_usage SET bytes = MAX(0, bytes ${sign} (SELECT ${SIZE} FROM record_versions AS stored WHERE stored.seq IN (${which}))) WHERE user_id = ?1`;
  // By seq, so that an entry sent twice in one push counts once.
  const underItsKeys = `SELECT stored.seq FROM json_each(?2) AS sent CROSS JOIN record_versions AS stored
        ON stored.user_id = ?1 AND stored.kind = sent.value ->> 'kind' AND stored.record_id = sent.value ->> 'id'
          AND stored.hlc = sent.value ->> 'hlc' AND stored.device_id = ?3`;
  const removed = `SELECT stored.seq FROM json_each(?2) AS sent CROSS JOIN record_versions AS stored
                ON stored.user_id = ?1 AND stored.kind = sent.value ->> 'kind' AND stored.record_id = sent.value ->> 'id' AND stored.deleted = 0
              UNION
              SELECT stored.seq FROM json_each(?2) AS sent CROSS JOIN record_versions AS stored
                ON stored.user_id = ?1 AND stored.kind = CASE sent.value ->> 'kind' WHEN 'runRecord' THEN 'runEvent' WHEN 'cellRecord' THEN 'cellEvent' END
                  AND stored.parent = sent.value ->> 'id' AND stored.deleted = 0`;
  const deletions = JSON.stringify(request.changes.filter((change) => change.deleted));
  return [
    // The first push for an account counts all that it holds. Later ones find its row.
    env.DB.prepare(
      `INSERT INTO record_usage (user_id, bytes) SELECT ?1, (SELECT ${SIZE} FROM record_versions AS stored WHERE stored.user_id = ?1)
       WHERE NOT EXISTS (SELECT 1 FROM record_usage WHERE user_id = ?1)`,
    ).bind(userId),
    env.DB.prepare("UPDATE record_usage SET previous = bytes WHERE user_id = ?").bind(userId),
    env.DB.prepare(count("-", underItsKeys)).bind(userId, changes, request.deviceId),
    env.DB.prepare(insert("sent.value ->> 'deleted' = 1")).bind(userId, changes, request.deviceId, now),
    env.DB.prepare(insert(live)).bind(userId, changes, request.deviceId, now),
    env.DB.prepare(count("+", underItsKeys)).bind(userId, changes, request.deviceId),
    ...(request.changes.some((change) => change.deleted)
      ? [
          env.DB.prepare(count("-", removed)).bind(userId, deletions),
          env.DB.prepare(`DELETE FROM record_versions WHERE seq IN (${removed})`).bind(userId, deletions),
        ]
      : []),
    env.DB.prepare("UPDATE record_usage SET bytes = -1 WHERE user_id = ? AND bytes > ? AND bytes > previous").bind(
      userId,
      request.changes.every((change) => change.deleted) ? limit + DELETION_SPARE_BYTES : limit,
    ),
  ];
}

export async function routeSync(request: Request, env: Env, path: string[], deps: Deps): Promise<Response | null> {
  if (path[0] !== "sync") return null;
  if (path.length !== 1) return error(404, "not-found");
  if (!syncEnabled(env)) return error(503, "sync-disabled");
  if (request.method !== "POST") return error(405, "method-not-allowed", { allow: "POST" });
  if (!isSameOrigin(request, env.APP_ORIGIN)) return error(403, "cross-origin");
  if (!(await withinLimit(env.ACCOUNT_LIMITER, `account:${clientKey(request)}`))) return error(429, "rate-limited");

  const now = deps.now();
  const session = await currentSession(env, request, now);
  if (session === null) return error(401, "signed-out");
  // Another tab can have signed in to another account since the client looked. The records in this
  // call are for the account it names, so it goes no further under another (sync.md, section 9.2).
  if (request.headers.get(ACCOUNT_HEADER) !== session.userId) return error(409, "account-changed");
  if (!(await withinLimit(env.SYNC_LIMITER, `sync:${session.userId}`))) return error(429, "rate-limited");

  const parsed = parseSyncRequest(await readJson(request, MAX_REQUEST_BYTES));
  if ("problem" in parsed) {
    if (typeof parsed.problem === "string") return error(400, parsed.problem);
    return json({ error: "entry-refused", ...parsed.problem }, 422);
  }

  // On their own, so that they arrive although the account has no room for the records beside them.
  if (parsed.settings !== undefined) await storeSettings(env, session.userId, parsed.settings, parsed.sentAt ?? now, now);

  if (parsed.changes.length > 0) {
    const repeated = repeatedKeys(parsed);
    if (repeated.length > 0) return json({ error: "conflicting-version", conflicts: repeated }, 409);
    const conflicts = await conflictingVersions(env, session.userId, parsed);
    if (conflicts.length > 0) return json({ error: "conflicting-version", conflicts }, 409);
    const store = async () => {
      try {
        await env.DB.batch(storing(env, session.userId, parsed, now, deps.accountBytes ?? MAX_ACCOUNT_BYTES));
        return undefined;
      } catch (cause) {
        const refused = refusal(cause);
        if (refused === undefined) throw cause;
        return refused;
      }
    };
    let refused = await store();
    if (refused === "full") {
      // Never on a count that may be wrong.
      await recount(env, session.userId).run();
      refused = await store();
    }
    if (refused === "full") return error(507, "storage-full");
    if (refused === "conflict") return json({ error: "conflicting-version", conflicts: await conflictingVersions(env, session.userId, parsed) }, 409);
  }

  // The newest version at this moment bounds the page, so the cursor can move past this device's
  // own versions without skipping one another device commits while this request runs.
  const latest = await env.DB.prepare("SELECT MAX(seq) AS seq FROM record_versions WHERE user_id = ?")
    .bind(session.userId)
    .first<{ seq: number | null }>();
  const ceiling = latest?.seq ?? 0;
  const size = deps.pullPage ?? PULL_PAGE;
  // Only what this very request carries is left out, never every version of the asking device's id:
  // two installations can share one, and each needs the other's work (sync.md, section 9.5).
  const { results } = await env.DB.prepare(
    `SELECT seq, kind, record_id, hlc, device_id, deleted, body FROM record_versions
      WHERE user_id = ? AND seq > ? AND seq <= ? AND NOT (device_id = ? AND json_array(kind, record_id, hlc) IN (SELECT value FROM json_each(?)))
      ORDER BY seq LIMIT ?`,
  )
    .bind(session.userId, parsed.cursor, ceiling, parsed.deviceId, JSON.stringify(parsed.changes.map(({ kind, id, hlc }) => JSON.stringify([kind, id, hlc]))), size + 1)
    .all<VersionRow>();
  const more = results.length > size;
  const page = more ? results.slice(0, size) : results;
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
    ...(parsed.settings === undefined ? {} : { settings: await settingsOf(env, session.userId) }),
  } satisfies SyncPage);
}
