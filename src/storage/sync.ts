/**
 * What sync does to this device's storage, each step in one transaction (documentation/sync.md
 * sections 5, 6, 8, and 9): it takes in a page, holds what cannot be applied, hands out what waits
 * to be sent, and fills the outbox for a first sync. The calls themselves are in src/sync.
 */
import type { CellPosition } from "../checklists/types";
import { foldCells } from "../engine/cells/fold";
import { CELL_POSITIONS } from "../engine/cells/linearity";
import { DEVICE_ID_RANDOM_BYTES, UUID_RANDOM_BYTES, canonicalJson, deviceOf, newDeviceId, parseHlc, uuidv7 } from "../engine";
import type { RunEvent } from "../engine";
import { MAX_CHANGES_PER_PUSH, MAX_REQUEST_BYTES, SYNC_KINDS, TOMBSTONE_KINDS } from "../sync/transport";
import type { PulledChange, PushedChange, SyncKind, SyncPage, TombstoneKind, VersionKey } from "../sync/transport";
import { asCellEvent, asCellRecord, asReminder, asRunEvent, asRunRecord, isObject } from "./codec";
import { asOwn, parentKey } from "./core";
import type { Core } from "./core";
import { IMPORT_CLOCK_LIMIT_MS, IMPORT_CLOCK_TOLERANCE_MS } from "./exportFormat";
import { request } from "./idb";
import { isDeleted, recordId, tombstoneOf } from "./merge";
import type { MutableKind, MutableRecords } from "./merge";
import { MUTABLE, fail, getAll, getOne, isTombstone, ok, wrap } from "./records";
import type { R } from "./records";
import type { RepositoryOptions } from "./repository";
import { DEVICE_KEY, RECORD_VERSION, STORES, SYNC_STATE_KEY } from "./schema";
import type { CellNotice, Exchanged, ExportDocument, HeldChange, HeldReason, OutboxEntry, ParentKey, PartialRun, RunMarks, SecondVersion, StoreName, SyncOverview, SyncState, UnsentEntry, UnsentReason } from "./types";

type Transact = <T>(stores: readonly StoreName[], work: (tx: IDBTransaction) => Promise<R<T>>) => Promise<R<T>>;

/** Held changes that a later try can apply: the clock has moved on, or the app was updated. */
const RETRIED: readonly HeldReason[] = ["clock-ahead", "newer-format", "unknown-kind"];
const NOTICE_PREFIX = "notice:";
/** Room in a request for what surrounds its changes. */
const REQUEST_SPARE_BYTES = 1024;

/** One batch of a call: the cursor it pulls from and what it sends, both as stored. */
export interface Batch {
  readonly accountId: string;
  readonly deviceId: string;
  readonly cursor: number;
  readonly changes: readonly PushedChange[];
}

/** What taking in a page, or the held changes again, found besides the changes. */
interface Intake {
  readonly deviceId: string;
  readonly acceptAhead: boolean;
  /** This installation is one of two with its device id (section 9.5). */
  copy: boolean;
  /** Runs that new entries reached. */
  readonly runs: Set<string>;
}

type Outcome = "deleted" | "held" | "added" | "present" | "second" | "merged";

function place(position: CellPosition | undefined): number {
  return position === undefined ? CELL_POSITIONS.length : CELL_POSITIONS.indexOf(position);
}

function isSyncKind(kind: string): kind is SyncKind {
  return (SYNC_KINDS as readonly string[]).includes(kind);
}
function isTombstoneKind(kind: string): kind is TombstoneKind {
  return (TOMBSTONE_KINDS as readonly string[]).includes(kind);
}

function parseBody(body: string | null): Record<string, unknown> | undefined {
  if (body === null) return undefined;
  try {
    const parsed: unknown = JSON.parse(body);
    return isObject(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** The record a change belongs to, read before any other check of its body (section 6). */
function parentOf(change: Pick<PulledChange, "kind" | "id">, body: Record<string, unknown> | undefined): ParentKey | undefined {
  if (isTombstoneKind(change.kind)) return parentKey(change.kind, change.id);
  const value = isObject(body?.value) ? body.value : {};
  if (change.kind === "runEvent" && typeof value.runId === "string") return parentKey("runRecord", value.runId);
  if (change.kind === "cellEvent" && typeof value.cellId === "string") return parentKey("cellRecord", value.cellId);
  return undefined;
}

export function createSyncStore(options: Pick<RepositoryOptions, "nowMs" | "randomBytes">, core: Core, read: Transact, write: Transact) {
  const { nowMs, randomBytes } = options;
  const { stateIn, queueingIn, queueRecordIn, queueRunEventIn, queueCellEventIn, republishIn, mergeIn, deviceIn, observeIn, secondsIn, eventsIn, allCellEventsIn, marksIn, putMarksIn, holdsIn, linkRunIn, dropSpentDraftsIn, runDeletedIn } = core;

  async function putStateIn(tx: IDBTransaction, state: SyncState): Promise<void> {
    await request(tx.objectStore("sync").put(wrap(state), SYNC_STATE_KEY));
  }

  async function parentDeletedIn(tx: IDBTransaction, parent: ParentKey | undefined): Promise<R<boolean>> {
    if (parent === undefined) return ok(false);
    const at = parent.indexOf(":");
    const [kind, id] = [parent.slice(0, at), parent.slice(at + 1)];
    const { store, decode } = kind === "runRecord" ? { store: "runRecords" as const, decode: asRunRecord } : kind === "cellRecord" ? { store: "cellRecords" as const, decode: asCellRecord } : { store: "reminders" as const, decode: asReminder };
    const record = await getOne<object>(tx, store, id, decode);
    return record.ok ? ok(isTombstone(record.value)) : record;
  }

  async function exchangedIn(tx: IDBTransaction, accountId: string, kind: SyncKind, id: string, by: Exchanged["by"]): Promise<void> {
    await request(tx.objectStore("exchanged").put(wrap({ accountId, kind, id, by } satisfies Exchanged)));
  }

  /** The version of a record this change carries, checked by section 6, steps 2 to 4, or why it is held. */
  function readChange(change: Omit<PulledChange, "seq">, body: Record<string, unknown> | undefined): { readonly kind: MutableKind; readonly record: MutableRecords[MutableKind] } | { readonly kind: "runEvent" | "cellEvent"; readonly event: unknown } | HeldReason {
    const { kind, id, hlc } = change;
    if (!isSyncKind(kind)) return "unknown-kind";
    if (change.deleted) {
      if (!isTombstoneKind(kind) || change.body !== null) return "invalid";
      const tombstone = tombstoneOf(kind, id, hlc);
      return MUTABLE[kind].problems(tombstone).length === 0 ? { kind, record: tombstone } : "invalid";
    }
    if (body === undefined || typeof body.v !== "number" || !Number.isInteger(body.v) || body.v < 1) return "invalid";
    if (body.v > RECORD_VERSION) return "newer-format";
    if (kind === "runEvent" || kind === "cellEvent") {
      const event = kind === "runEvent" ? asRunEvent(body.value) : asCellEvent(body.value);
      return event !== undefined && event.id === id && event.hlc === hlc ? { kind, event } : "invalid";
    }
    const record = MUTABLE[kind].decode(body.value);
    const agrees = record !== undefined && record.updated === hlc && recordId(kind, record) === id && !isDeleted(kind, record);
    return agrees ? { kind, record } : "invalid";
  }

  /** How far ahead of this device's clock a change's stamp is, as an import judges a file's (section 6, step 5). */
  function clockReason(hlc: string, acceptAhead: boolean): HeldReason | undefined {
    const parsed = parseHlc(hlc);
    if (!parsed.ok) return "invalid";
    const ahead = parsed.value.ms - nowMs();
    if (ahead > IMPORT_CLOCK_LIMIT_MS) return "clock-far-ahead";
    return ahead > IMPORT_CLOCK_TOLERANCE_MS && !acceptAhead ? "clock-ahead" : undefined;
  }

  /** Takes in one change by the steps of section 6, in their order. */
  async function applyIn(tx: IDBTransaction, change: Omit<PulledChange, "seq">, intake: Intake, heldAt?: string): Promise<R<Outcome>> {
    const body = parseBody(change.body);
    const parent = parentOf(change, body);
    const gone = await parentDeletedIn(tx, parent);
    if (!gone.ok) return gone;
    const hold = async (reason: HeldReason): Promise<R<Outcome>> => {
      if (gone.value) return ok("deleted");
      const { kind, id, hlc, deviceId, deleted } = change;
      const key = [kind, id, hlc, deviceId];
      if ((await request(tx.objectStore("held").getKey(key))) === undefined) {
        const held: HeldChange = { kind, id, hlc, deviceId, deleted, body: change.body, reason, heldAt: heldAt ?? new Date(nowMs()).toISOString(), ...(parent === undefined ? {} : { parent }) };
        await request(tx.objectStore("held").put(wrap(held)));
      }
      return ok("held");
    };
    if (gone.value && !(change.deleted && isTombstoneKind(change.kind))) return ok("deleted");
    const version = readChange(change, body);
    if (typeof version === "string") return hold(version);
    const clock = clockReason(change.hlc, intake.acceptAhead);
    if (clock !== undefined) return hold(clock);

    const own = deviceOf(change.hlc) === intake.deviceId;
    if ("event" in version) return applyEventIn(tx, version.kind, version.event as RunEvent, change, parent, own, intake);
    if (own) {
      // Section 9.5: this device holds every version it made, or a later one.
      const stored = await getOne<{ readonly updated: string }>(tx, MUTABLE[version.kind].store, change.id, MUTABLE[version.kind].decode);
      if (!stored.ok) return stored;
      if (!gone.value && (stored.value === undefined || stored.value.updated < change.hlc)) intake.copy = true;
    }
    const merged = await mergeIn(tx, version.kind, version.record as never, "pull");
    if (merged.ok) return ok("merged");
    return merged.error.code === "invalid-input" ? hold("merge-failed") : merged;
  }

  /** Section 3: stored if its id is new here, present if it is the same, and else kept beside the stored one. */
  async function applyEventIn(tx: IDBTransaction, kind: "runEvent" | "cellEvent", event: RunEvent, change: Omit<PulledChange, "seq">, parent: ParentKey | undefined, own: boolean, intake: Intake): Promise<R<Outcome>> {
    const store = kind === "runEvent" ? "runEvents" : "cellEvents";
    const existing = await getOne<{ readonly id: string }>(tx, store, event.id, kind === "runEvent" ? asRunEvent : asCellEvent);
    if (!existing.ok) return existing;
    let outcome: Outcome = "present";
    if (existing.value === undefined) {
      await request(tx.objectStore(store).put(wrap(event)));
      outcome = "added";
      if (kind === "runEvent") {
        intake.runs.add(event.runId);
        // Section 8.4: an entry of version 0.1.0 that came by a pull is not this device's to vouch for.
        if (event.after === undefined) {
          const marks = await marksIn(tx, event.runId);
          if (!marks.ok) return marks;
          await putMarksIn(tx, { ...marks.value, foreign: [...new Set([...marks.value.foreign, event.id])] });
        }
      }
    } else if (canonicalJson(existing.value) !== canonicalJson(event)) {
      const seconds = await secondsIn(tx, kind, event.id);
      if (!seconds.ok) return seconds;
      if (parent !== undefined && !seconds.value.some((second) => canonicalJson(second.event) === canonicalJson(event))) {
        const { id, hlc, deviceId } = change;
        await request(tx.objectStore("secondVersions").put(wrap({ kind, id, hlc, deviceId, parent, event } as SecondVersion)));
        outcome = "second";
        if (kind === "runEvent") intake.runs.add(event.runId);
      }
    }
    if (outcome !== "present" && own) intake.copy = true;
    const observed = await observeIn(tx, event.hlc);
    return observed.ok ? ok(outcome) : observed;
  }

  /** What follows from the changes taken in, whatever brought them. */
  async function settleIn(tx: IDBTransaction, intake: Intake): Promise<R<void>> {
    for (const runId of intake.runs) {
      const events = await eventsIn(tx, runId);
      if (!events.ok) return events;
      const dropped = await dropSpentDraftsIn(tx, runId, events.value);
      if (!dropped.ok) return dropped;
    }
    if (intake.copy) {
      // Section 9.5: two installations with one device id. This one takes a new one, and its clock goes on.
      const meta = await deviceIn(tx);
      if (!meta.ok) return meta;
      const id = newDeviceId(randomBytes(DEVICE_ID_RANDOM_BYTES));
      if (!id.ok) return fail({ code: "clock", message: id.error.code });
      await request(tx.objectStore("device").put(wrap({ ...meta.value, deviceId: id.value }), DEVICE_KEY));
    }
    return ok(undefined);
  }

  /**
   * An entry that waits under the stamp of a version the page brings with another body can never be
   * sent: the server has that stamp (section 9.5). A record's fields go out in a version of this
   * device's own instead. An event has none, so it is listed as not sent.
   */
  async function clearCollisionsIn(tx: IDBTransaction, page: SyncPage, intake: Intake): Promise<R<void>> {
    const again = new Map<string, { readonly kind: MutableKind; readonly id: string }>();
    for (const change of page.changes) {
      const key = [change.kind, change.id, change.hlc];
      const waiting = await getOne(tx, "outbox", key, asOwn<OutboxEntry>);
      if (!waiting.ok) return waiting;
      const entry = waiting.value;
      if (entry === undefined || (entry.body === change.body && entry.deleted === change.deleted)) continue;
      if (deviceOf(change.hlc) === intake.deviceId) intake.copy = true;
      await request(tx.objectStore("outbox").delete(key));
      if (entry.kind !== "runEvent" && entry.kind !== "cellEvent") again.set(`${entry.kind}:${entry.id}`, { kind: entry.kind, id: entry.id });
      else if (canonicalJson(parseBody(entry.body)) !== canonicalJson(parseBody(change.body))) await putUnsentIn(tx, entry, "conflicting");
    }
    for (const { kind, id } of again.values()) {
      const stored = await getOne<MutableRecords[MutableKind]>(tx, MUTABLE[kind].store, id, MUTABLE[kind].decode);
      if (!stored.ok) return stored;
      if (stored.value === undefined || isDeleted(kind, stored.value)) continue;
      const sent = await republishIn(tx, kind, id, stored.value as never);
      if (!sent.ok) return sent;
    }
    return ok(undefined);
  }

  async function putUnsentIn(tx: IDBTransaction, entry: OutboxEntry, reason: UnsentReason): Promise<void> {
    const { kind, id, hlc, parent } = entry;
    const bytes = entry.body === null ? 0 : new TextEncoder().encode(entry.body).length;
    await request(tx.objectStore("unsent").put(wrap({ kind, id, hlc, bytes, reason, ...(parent === undefined ? {} : { parent }) } satisfies UnsentEntry)));
  }

  /** Marks the runs a page brought part of while more is to come, or ends this pull's marks (sections 7.6 and 8.6). */
  async function markArrivalsIn(tx: IDBTransaction, page: SyncPage, accountId: string, brought: ReadonlySet<string>): Promise<R<void>> {
    if (page.more) {
      for (const runId of brought) {
        const marks = await marksIn(tx, runId);
        if (!marks.ok) return marks;
        if (marks.value.arriving.some((arriving) => arriving.accountId === accountId)) continue;
        const id = uuidv7(nowMs(), randomBytes(UUID_RANDOM_BYTES));
        if (!id.ok) return fail({ code: "clock", message: id.error.code });
        await putMarksIn(tx, { ...marks.value, arriving: [...marks.value.arriving, { id: id.value, accountId }] });
      }
      return ok(undefined);
    }
    const all = await getAll(tx, "runMarks", asOwn<RunMarks>);
    if (!all.ok) return all;
    for (const marks of all.value) {
      if (marks.arriving.length === 0) continue;
      // This pull brought all that any pull from this account was bringing, on this device or on
      // the one whose file told of it.
      const mine = marks.arriving.filter((arriving) => arriving.accountId === accountId);
      let others = marks.arriving.filter((arriving) => arriving.accountId !== accountId);
      if (others.length > 0) {
        // From another account: this one has to have brought every entry of the run held here.
        const events = await getAll(tx, "runEvents", asRunEvent, { name: "runId", key: marks.runId });
        if (!events.ok) return events;
        let every = true;
        for (const event of events.value) {
          const known = await getOne(tx, "exchanged", [accountId, "runEvent", event.id], asOwn<Exchanged>);
          if (!known.ok) return known;
          if (known.value?.by !== "pull") every = false;
        }
        if (every) others = [];
      }
      // Only a mark that a file carries has anyone waiting to hear that it ended.
      const arrived = mine.filter((arriving) => arriving.exported === true).map((arriving) => arriving.id);
      await putMarksIn(tx, { ...marks, arriving: others, arrived: [...new Set([...marks.arrived, ...arrived])] });
    }
    return ok(undefined);
  }

  /** The cells a pulled tombstone put back in service, noted until the diver has seen them (section 5.4). */
  async function deletedCellsIn(tx: IDBTransaction, page: SyncPage, accountId: string): Promise<R<(() => Promise<R<void>>) | undefined>> {
    const ids: string[] = [];
    for (const change of page.changes) if (change.kind === "cellRecord" && change.deleted) ids.push(change.id);
    if (ids.length === 0) return ok(undefined);
    const events = await allCellEventsIn(tx);
    if (!events.ok) return events;
    const notices: CellNotice[] = [];
    let standing = events.value;
    for (const cellId of new Set(ids)) {
      const record = await getOne(tx, "cellRecords", cellId, asCellRecord);
      if (!record.ok) return record;
      if (record.value?.deleted === true) continue;
      const before = foldCells(standing);
      const own = standing.filter((event) => event.cellId === cellId);
      standing = standing.filter((event) => event.cellId !== cellId);
      const returned = Object.values(foldCells(standing))
        .filter((state) => state.status === "in-service" && (before[state.cellId]?.status !== "in-service" || before[state.cellId]?.position !== state.position))
        .map((state) => ({ cellId: state.cellId, ...(state.position === undefined ? {} : { position: state.position }) }))
        .sort((a, b) => place(a.position) - place(b.position));
      if (returned.length === 0) continue;
      let lost = 0;
      for (const event of own) {
        const known = await getOne(tx, "exchanged", [accountId, "cellEvent", event.id], asOwn<Exchanged>);
        if (!known.ok) return known;
        if (known.value === undefined) lost += 1;
      }
      notices.push({ cellId, serial: record.value?.serial ?? "", returned, lost });
    }
    return ok(async () => {
      for (const notice of notices) {
        // One that was held, as for a clock ahead, deleted nothing.
        const record = await getOne(tx, "cellRecords", notice.cellId, asCellRecord);
        if (!record.ok) return record;
        if (record.value?.deleted === true) await request(tx.objectStore("sync").put(wrap(notice), `${NOTICE_PREFIX}${notice.cellId}`));
      }
      return ok(undefined);
    });
  }

  /** Section 8.6: what a file says of its runs, for each that its device did not show as whole or has word of. */
  async function partialRunsIn(tx: IDBTransaction): Promise<R<readonly PartialRun[]>> {
    const holds = await holdsIn(tx);
    if (!holds.ok) return holds;
    const marks = await getAll(tx, "runMarks", asOwn<RunMarks>);
    if (!marks.ok) return marks;
    const byRun = new Map(marks.value.map((mark) => [mark.runId, mark]));
    const holdOf = new Map(holds.value.map((hold) => [hold.runId, hold]));
    const partial: PartialRun[] = [];
    for (const runId of new Set([...byRun.keys(), ...holdOf.keys()])) {
      const mark = byRun.get(runId);
      const hold = holdOf.get(runId);
      const lists = { arriving: mark?.arriving.map(({ id, accountId }) => ({ id, accountId })), arrived: mark?.arrived, held: hold?.held, uncovered: hold?.uncovered, conflicting: hold?.conflicting };
      const said = Object.entries(lists).filter(([, list]) => list !== undefined && list.length > 0);
      if (said.length > 0) partial.push({ runId, ...Object.fromEntries(said) });
      if (mark !== undefined && mark.arriving.length > 0) await putMarksIn(tx, { ...mark, arriving: mark.arriving.map((arriving) => ({ ...arriving, exported: true })) });
    }
    return ok(partial);
  }

  /**
   * Takes over what an imported file says of its runs (section 8.6), and links the entries of
   * version 0.1.0 it brought (section 8.4). `added` names the entries that were new here. An entry
   * that this device recorded, or that any file held without the mark, stays free to be linked.
   */
  async function takeMarksIn(tx: IDBTransaction, doc: ExportDocument, added: ReadonlySet<string>): Promise<R<void>> {
    const partial = new Map((doc.partialRuns ?? []).map((run) => [run.runId, run]));
    const inFile = new Map<string, string[]>();
    for (const event of doc.runEvents) {
      const ids = inFile.get(event.runId);
      if (ids === undefined) inFile.set(event.runId, [event.id]);
      else ids.push(event.id);
    }
    const queueing = await queueingIn(tx);
    if (!queueing.ok) return queueing;
    const union = (...lists: readonly (readonly string[] | undefined)[]) => [...new Set(lists.flatMap((list) => list ?? []))];
    for (const runId of new Set([...inFile.keys(), ...partial.keys()])) {
      const gone = await runDeletedIn(tx, runId);
      if (!gone.ok) return gone;
      if (gone.value) continue;
      const marks = await marksIn(tx, runId);
      if (!marks.ok) return marks;
      const run = partial.get(runId);
      const marked = new Set(run?.uncovered ?? []);
      const unmarked = new Set((inFile.get(runId) ?? []).filter((id) => !marked.has(id)));
      const arrived = union(marks.value.arrived, run?.arrived);
      const known = new Set([...arrived, ...marks.value.arriving.map((arriving) => arriving.id)]);
      await putMarksIn(tx, {
        runId,
        arriving: [...marks.value.arriving.filter((arriving) => !arrived.includes(arriving.id)), ...(run?.arriving ?? []).filter(({ id }) => !known.has(id)).map(({ id, accountId }) => ({ id, accountId, exported: true as const }))],
        arrived,
        held: union(marks.value.held, run?.held),
        foreign: union(marks.value.foreign.filter((id) => !unmarked.has(id)), [...marked].filter((id) => added.has(id))),
        conflicting: union(marks.value.conflicting, run?.conflicting),
      });
      if (!queueing.value) continue;
      const links = await linkRunIn(tx, runId);
      if (!links.ok) return links;
      for (const link of links.value) {
        const queued = await queueRunEventIn(tx, link);
        if (!queued.ok) return queued;
      }
    }
    return ok(undefined);
  }

  const api = {
    state: (): Promise<R<SyncState | undefined>> => read(["sync"], (tx) => stateIn(tx)),

    /** Everything there is to show of sync (section 7.1). */
    overview: (): Promise<R<SyncOverview>> =>
      read(["sync", "outbox", "held", "secondVersions", "unsent"], async (tx) => {
        const state = await stateIn(tx);
        if (!state.ok) return state;
        const held = await getAll(tx, "held", asOwn<HeldChange>);
        if (!held.ok) return held;
        const seconds = await getAll(tx, "secondVersions", asOwn<SecondVersion>);
        if (!seconds.ok) return seconds;
        const unsent = await getAll(tx, "unsent", asOwn<UnsentEntry>);
        if (!unsent.ok) return unsent;
        const notices: CellNotice[] = [];
        for (const key of await request(tx.objectStore("sync").getAllKeys())) {
          if (typeof key !== "string" || !key.startsWith(NOTICE_PREFIX)) continue;
          const notice = await getOne(tx, "sync", key, asOwn<CellNotice>);
          if (!notice.ok) return notice;
          if (notice.value !== undefined) notices.push(notice.value);
        }
        const waiting = await request(tx.objectStore("outbox").count());
        return ok({ ...(state.value === undefined ? {} : { state: state.value }), waiting, held: held.value, seconds: seconds.value, unsent: unsent.value, notices });
      }),

    /** The diver has read what a pulled deletion did to the other cells. */
    dismissCellNotice: (cellId: string): Promise<R<void>> =>
      write(["sync"], async (tx) => {
        await request(tx.objectStore("sync").delete(`${NOTICE_PREFIX}${cellId}`));
        return ok(undefined);
      }),

    /**
     * Makes an account the one this device syncs with, its first sync still to come. Does nothing
     * when it is already. `replace`: the diver chose to add this device's records to another account
     * than the last (section 9.3), so what waited for that one is dropped; which events each account
     * has is kept. Without it, another account is refused.
     */
    beginAccount: (accountId: string, replace: boolean): Promise<R<"ready" | "other-account">> =>
      write(["sync", "outbox", "unsent"], async (tx) => {
        const state = await stateIn(tx);
        if (!state.ok) return state;
        if (state.value?.accountId === accountId) return ok("ready" as const);
        if (state.value !== undefined && !replace) return ok("other-account" as const);
        await request(tx.objectStore("outbox").clear());
        await request(tx.objectStore("unsent").clear());
        await putStateIn(tx, { accountId, cursor: 0, step: "pull" });
        return ok("ready" as const);
      }),

    /** The next call: the stored cursor and the oldest entries that wait, as many as one request takes (section 9.2). */
    nextBatch: (accountId: string): Promise<R<Batch | undefined>> =>
      write(["sync", "outbox", "device"], async (tx) => {
        const state = await stateIn(tx);
        if (!state.ok) return state;
        if (state.value?.accountId !== accountId) return ok(undefined);
        const meta = await deviceIn(tx);
        if (!meta.ok) return meta;
        const changes: PushedChange[] = [];
        let bytes = REQUEST_SPARE_BYTES;
        if (state.value.step === "push") {
          const index = tx.objectStore("outbox").index("hlc");
          // By stamp, so a device that pulls part of it holds each device's earlier entries first.
          for (const key of (await request(index.getAllKeys(null, MAX_CHANGES_PER_PUSH)))) {
            const entry = await getOne(tx, "outbox", key, asOwn<OutboxEntry>);
            if (!entry.ok) return entry;
            if (entry.value === undefined) continue;
            const { kind, id, hlc, deleted, body, parent } = entry.value;
            const event = kind === "runEvent" || kind === "cellEvent";
            const change: PushedChange = { kind, id, hlc, deleted, body, ...(event && parent !== undefined ? { parent: parent.slice(parent.indexOf(":") + 1) } : {}) };
            const size = new TextEncoder().encode(JSON.stringify(change)).length + 1;
            if (changes.length > 0 && bytes + size > MAX_REQUEST_BYTES) break;
            bytes += size;
            changes.push(change);
          }
        }
        return ok({ accountId, deviceId: meta.value.deviceId, cursor: state.value.cursor, changes });
      }),

    /** Whether any of these versions still waits to be sent. */
    waiting: (keys: readonly VersionKey[]): Promise<R<boolean>> =>
      read(["outbox"], async (tx) => {
        for (const { kind, id, hlc } of keys) if ((await request(tx.objectStore("outbox").getKey([kind, id, hlc]))) !== undefined) return ok(true);
        return ok(false);
      }),

    /**
     * Takes in one answer, a push's included, whole or not at all (section 9.2): the entries the
     * request sent leave the outbox, every change goes through section 6, and the cursor moves.
     * `dropped` when sync's state has come to name another account since the call was made, and
     * `unchanged` when no record, and nothing that says how a run reads, can have changed.
     */
    applyPage: (accountId: string, sent: readonly VersionKey[], page: SyncPage): Promise<R<"applied" | "unchanged" | "dropped">> =>
      write([...STORES], async (tx) => {
        const state = await stateIn(tx);
        if (!state.ok) return state;
        if (state.value?.accountId !== accountId) return ok("dropped" as const);
        const meta = await deviceIn(tx);
        if (!meta.ok) return meta;
        // Before what was sent is marked: the server keeps nothing of a cell it knows to be deleted.
        const notices = await deletedCellsIn(tx, page, accountId);
        if (!notices.ok) return notices;
        for (const { kind, id, hlc } of sent) {
          const entry = await getOne(tx, "outbox", [kind, id, hlc], asOwn<OutboxEntry>);
          if (!entry.ok) return entry;
          await request(tx.objectStore("outbox").delete([kind, id, hlc]));
          if (entry.value !== undefined && (entry.value.deleted || entry.value.kind === "runEvent" || entry.value.kind === "cellEvent")) await exchangedIn(tx, accountId, entry.value.kind, id, "push");
        }
        const intake: Intake = { deviceId: meta.value.deviceId, acceptAhead: false, copy: false, runs: new Set() };
        const brought = new Set<string>();
        for (const change of page.changes) {
          const outcome = await applyIn(tx, change, intake);
          if (!outcome.ok) return outcome;
          // Of an event kept as a second version the server may not have the one stored here yet.
          if (outcome.value !== "second" && isSyncKind(change.kind) && (change.deleted || change.kind === "runEvent" || change.kind === "cellEvent")) await exchangedIn(tx, accountId, change.kind, change.id, "pull");
          const parent = change.kind === "runEvent" && outcome.value !== "deleted" ? parentOf(change, parseBody(change.body)) : undefined;
          if (parent !== undefined) brought.add(parent.slice(parent.indexOf(":") + 1));
        }
        // A tombstone later in the page took its run's entries along.
        for (const runId of brought) {
          const gone = await runDeletedIn(tx, runId);
          if (!gone.ok) return gone;
          if (gone.value) brought.delete(runId);
        }
        const noted = notices.value === undefined ? ok(undefined) : await notices.value();
        if (!noted.ok) return noted;
        const cleared = await clearCollisionsIn(tx, page, intake);
        if (!cleared.ok) return cleared;
        const settled = await settleIn(tx, intake);
        if (!settled.ok) return settled;
        const marks = await request(tx.objectStore("runMarks").count());
        const marked = await markArrivalsIn(tx, page, accountId, brought);
        if (!marked.ok) return marked;
        await putStateIn(tx, { ...state.value, cursor: Math.max(state.value.cursor, page.cursor), ...(page.more ? {} : { syncedAt: new Date(nowMs()).toISOString() }) });
        return ok(page.changes.length > 0 || marks > 0 ? ("applied" as const) : ("unchanged" as const));
      }),

    /**
     * Tries the held changes that can have become readable again, each from the first step on
     * (section 6, step 7). `acceptAhead`: the diver accepts the ones whose clock is ahead, and this
     * device's clock then follows them.
     */
    retryHeld: (acceptAhead = false): Promise<R<number>> =>
      write([...STORES], async (tx) => {
        const held = await getAll(tx, "held", asOwn<HeldChange>);
        if (!held.ok) return held;
        const meta = await deviceIn(tx);
        if (!meta.ok) return meta;
        const intake: Intake = { deviceId: meta.value.deviceId, acceptAhead, copy: false, runs: new Set() };
        let left = 0;
        for (const change of [...held.value].sort((a, b) => (a.hlc < b.hlc ? -1 : 1))) {
          if (!RETRIED.includes(change.reason)) continue;
          await request(tx.objectStore("held").delete([change.kind, change.id, change.hlc, change.deviceId]));
          const outcome = await applyIn(tx, change, intake, change.heldAt);
          if (!outcome.ok) return outcome;
          if (outcome.value !== "held") left += 1;
        }
        const settled = await settleIn(tx, intake);
        return settled.ok ? ok(left) : settled;
      }),

    /**
     * The second step of a first sync (section 9.4), once the pull has reached its end: everything
     * stored that the account does not have goes to the outbox, and from here on every write adds
     * its own. All of it or nothing.
     */
    fillOutbox: (accountId: string): Promise<R<"filled" | "dropped">> =>
      write([...STORES], async (tx) => {
        const state = await stateIn(tx);
        if (!state.ok) return state;
        if (state.value?.accountId !== accountId) return ok("dropped" as const);
        if (state.value.step === "push") return ok("filled" as const);
        await putStateIn(tx, { ...state.value, step: "push" });
        const exchanged = await getAll(tx, "exchanged", asOwn<Exchanged>, { name: "accountId", key: accountId });
        if (!exchanged.ok) return exchanged;
        const known = new Set(exchanged.value.map(({ kind, id }) => `${kind}:${id}`));

        for (const kind of ["runRecord", "cellRecord", "reminder", "settings"] as const) {
          const records = await getAll<MutableRecords[MutableKind]>(tx, MUTABLE[kind].store, MUTABLE[kind].decode);
          if (!records.ok) return records;
          for (const record of records.value) {
            const id = recordId(kind, record);
            const deleted = isDeleted(kind, record);
            if (deleted && known.has(`${kind}:${id}`)) continue;
            const queued = deleted ? await queueRecordIn(tx, kind, id, record as never) : await republishIn(tx, kind, id, record as never);
            if (!queued.ok) return queued;
          }
        }
        const runEvents = await getAll(tx, "runEvents", asRunEvent);
        if (!runEvents.ok) return runEvents;
        const links: RunEvent[] = [];
        for (const runId of new Set(runEvents.value.map((event) => event.runId))) {
          const gone = await runDeletedIn(tx, runId);
          if (!gone.ok) return gone;
          if (gone.value) continue;
          const linked = await linkRunIn(tx, runId);
          if (!linked.ok) return linked;
          links.push(...linked.value);
        }
        for (const event of [...runEvents.value, ...links]) {
          if (known.has(`runEvent:${event.id}`)) continue;
          const gone = await runDeletedIn(tx, event.runId);
          if (!gone.ok) return gone;
          const queued = gone.value ? ok(undefined) : await queueRunEventIn(tx, event);
          if (!queued.ok) return queued;
        }
        const cellEvents = await getAll(tx, "cellEvents", asCellEvent);
        if (!cellEvents.ok) return cellEvents;
        for (const event of cellEvents.value) {
          const gone = await parentDeletedIn(tx, parentKey("cellRecord", event.cellId));
          if (!gone.ok) return gone;
          const queued = gone.value || known.has(`cellEvent:${event.id}`) ? ok(undefined) : await queueCellEventIn(tx, event);
          if (!queued.ok) return queued;
        }
        return ok("filled" as const);
      }),

    /** Moves the one entry the server refused to the list of what is not sent (section 9.2). False when it does not wait here. */
    refuse: (accountId: string, key: VersionKey, reason: "too-large" | "invalid"): Promise<R<boolean>> =>
      write(["sync", "outbox", "unsent"], async (tx) => {
        const state = await stateIn(tx);
        if (!state.ok) return state;
        const entry = await getOne(tx, "outbox", [key.kind, key.id, key.hlc], asOwn<OutboxEntry>);
        if (!entry.ok) return entry;
        if (state.value?.accountId !== accountId || entry.value === undefined) return ok(false);
        await request(tx.objectStore("outbox").delete([key.kind, key.id, key.hlc]));
        await putUnsentIn(tx, entry.value, reason);
        return ok(true);
      }),
  };

  return { api, partialRunsIn, takeMarksIn };
}
