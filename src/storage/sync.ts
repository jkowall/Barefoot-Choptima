/**
 * What sync does to this device's storage, each step in one transaction (documentation/sync.md
 * sections 5, 6, 8, and 9): it takes in a page, holds what cannot be applied, hands out what waits
 * to be sent, and fills the outbox for a first sync. The calls themselves are in src/sync.
 */
import type { CellPosition } from "../checklists/types";
import { canonicalCellEvents, foldCells } from "../engine/cells/fold";
import type { CellEvent } from "../engine/cells/types";
import { CELL_POSITIONS } from "../engine/cells/linearity";
import { DEVICE_ID_RANDOM_BYTES, UUID_RANDOM_BYTES, canonicalJson, deviceOf, isUuidV7, newDeviceId, parseHlc, uuidv7 } from "../engine";
import type { RunEvent } from "../engine";
import { canonicalOrder, headsOf } from "../engine/fold";
import { MAX_CHANGES_PER_PUSH, MAX_REQUEST_BYTES, SYNC_KINDS, TOMBSTONE_KINDS } from "../sync/transport";
import type { PulledChange, PushedChange, SyncKind, SyncPage, TombstoneKind, VersionKey } from "../sync/transport";
import { asCellEvent, asCellRecord, asReminder, asRunEvent, asRunRecord, isObject } from "./codec";
import { asOwn, parentKey, parseBody } from "./core";
import type { Core } from "./core";
import { IMPORT_CLOCK_LIMIT_MS, IMPORT_CLOCK_TOLERANCE_MS } from "./exportFormat";
import { request } from "./idb";
import { fieldStampsOf, fromPull, isDeleted, recordId, sameWrites, tombstoneOf } from "./merge";
import type { MutableKind, MutableRecords } from "./merge";
import { MUTABLE, fail, getAll, getOne, isTombstone, ok, wrap } from "./records";
import type { R } from "./records";
import type { RepositoryOptions } from "./repository";
import type { Shared } from "./shared";
import type { SharedSetting } from "../sync/settings";
import { DEVICE_KEY, RECORD_VERSION, STORES, SYNC_STATE_KEY } from "./schema";
import type { AwaitedEntries, CellNotice, Exchanged, ExportDocument, HeldChange, HeldReason, OutboxEntry, ParentKey, PartialRun, RunMarks, SecondVersion, Settings, StoreName, SyncOverview, SyncState, UnsentEntry, UnsentReason } from "./types";

type Transact = <T>(stores: readonly StoreName[], work: (tx: IDBTransaction) => Promise<R<T>>) => Promise<R<T>>;

/** Held changes that a later try can apply: the clock has moved on, or the app was updated. */
const RETRIED: readonly HeldReason[] = ["clock-ahead", "clock-far-ahead", "newer-format", "unknown-kind"];
const NOTICE_PREFIX = "notice:";
/** Room in a request for what surrounds its changes. */
const REQUEST_SPARE_BYTES = 1024;

/** What the next call sends: what waits, nothing, or the deletions that wait, at most `take` of them after the first `skip`. */
export type Sending = "all" | "nothing" | { readonly skip: number; readonly take: number };

/** Whether this device may leave the account it syncs with, or the state of sync that it may leave. */
export type Replace = boolean | Pick<SyncState, "accountId" | "answers">;

/** One batch of a call: the cursor it pulls from and what it sends, both as stored. */
export interface Batch {
  readonly accountId: string;
  readonly deviceId: string;
  readonly cursor: number;
  /** How many answers this device had taken in when the call was made. */
  readonly answers: number;
  readonly changes: readonly PushedChange[];
  /** The shared settings that wait (section 13). An empty list asks for the account's. */
  readonly settings?: readonly SharedSetting[];
  /** This device's time as the call is made, in Unix milliseconds. */
  readonly sentAt?: number;
}

/** What became of an answer. `ended`: it brought the last of what the server had. */
export type PageOutcome =
  /** Sync's state has come to stand elsewhere since the call was made: nothing of it was kept. */
  | { readonly kind: "dropped" }
  /** `unchanged`: no record, and nothing that says how a run reads, can have changed. */
  | { readonly kind: "applied" | "unchanged"; readonly ended: boolean };

/** What taking in a page, or the held changes again, found besides the changes. */
interface Intake {
  readonly deviceId: string;
  /** The last stamp it gave in a build that wrote records whole (section 9.5). */
  readonly wholeUntil: string | undefined;
  /** The account this device syncs with, if any. */
  readonly accountId: string | undefined;
  readonly acceptAhead: boolean;
  /** This installation is one of two with its device id (section 9.5). */
  copy: boolean;
  /** Runs that new entries reached. */
  readonly runs: Set<string>;
}

/** A record whose version waited under a stamp the server holds with another body, and whether it was a deletion. */
interface Collision {
  readonly kind: MutableKind;
  readonly id: string;
  readonly deleted: boolean;
}

/** The cells as they were before a page, or a retry, that can delete some of them. */
interface CellsBefore {
  readonly events: readonly CellEvent[];
  /** The cells that can go: their serials, and how many of their entries the account lacks. */
  readonly cells: readonly { readonly cellId: string; readonly serial: string; readonly lost: number }[];
}

/** `kept`: a record that already held all of the change. */
type Outcome = "deleted" | "held" | "added" | "present" | "second" | "merged" | "kept";
/** A change to take in, with the record a file says it belongs to, for when its body cannot be read. */
type Taken = Omit<PulledChange, "seq"> & { readonly parent?: ParentKey };

function place(position: CellPosition | undefined): number {
  return position === undefined ? CELL_POSITIONS.length : CELL_POSITIONS.indexOf(position);
}

/** The entries a run's record went out ahead of, as its body names them (section 9.2). */
function headsIn(body: Record<string, unknown> | undefined): readonly string[] {
  return Array.isArray(body?.heads) ? body.heads.filter((id): id is string => typeof id === "string" && isUuidV7(id)) : [];
}

/** Two lists of awaited entries as one, each account once. */
function joined(...lists: readonly (readonly AwaitedEntries[] | undefined)[]): readonly AwaitedEntries[] {
  const byAccount = new Map<string, Set<string>>();
  for (const { accountId, ids } of lists.flatMap((list) => list ?? [])) byAccount.set(accountId, new Set([...(byAccount.get(accountId) ?? []), ...ids]));
  return [...byAccount].map(([accountId, ids]) => ({ accountId, ids: [...ids] }));
}

/** Whether two changes are one, whatever is known of where they came from. */
function sameChange(a: Taken, b: Taken): boolean {
  return a.kind === b.kind && a.id === b.id && a.hlc === b.hlc && a.deviceId === b.deviceId && a.deleted === b.deleted && a.body === b.body;
}

function isSyncKind(kind: string): kind is SyncKind {
  return (SYNC_KINDS as readonly string[]).includes(kind);
}
function isTombstoneKind(kind: string): kind is TombstoneKind {
  return (TOMBSTONE_KINDS as readonly string[]).includes(kind);
}

/** The record a change belongs to, read before any other check of its body (section 6). */
function parentOf(change: Pick<PulledChange, "kind" | "id">, body: Record<string, unknown> | undefined): ParentKey | undefined {
  if (isTombstoneKind(change.kind)) return parentKey(change.kind, change.id);
  const value = isObject(body?.value) ? body.value : {};
  if (change.kind === "runEvent" && typeof value.runId === "string") return parentKey("runRecord", value.runId);
  if (change.kind === "cellEvent" && typeof value.cellId === "string") return parentKey("cellRecord", value.cellId);
  return undefined;
}

export function createSyncStore(options: Pick<RepositoryOptions, "nowMs" | "randomBytes">, core: Core, shared: Shared, read: Transact, write: Transact) {
  const { nowMs, randomBytes } = options;
  const { stateIn, queueingIn, queueRunEventIn, queueCellEventIn, republishIn, deleteAgainIn, mergeIn, deviceIn, observeIn, secondsIn, changeIn, eventsIn, allCellEventsIn, marksIn, putMarksIn, partsIn, missingIn, placeRunIn, linkRunIn, dropSpentDraftsIn, runDeletedIn } = core;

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

  /** Notes that the server of an account has this event, or this tombstone. Of two tombstones of one record the later counts. */
  async function exchangedIn(tx: IDBTransaction, accountId: string, { kind, id, hlc }: { readonly kind: SyncKind; readonly id: string; readonly hlc: string }): Promise<R<void>> {
    const known = await getOne(tx, "exchanged", [accountId, kind, id], asOwn<Exchanged>);
    if (!known.ok) return known;
    if (known.value === undefined || known.value.hlc < hlc) await request(tx.objectStore("exchanged").put(wrap({ accountId, kind, id, hlc } satisfies Exchanged)));
    return ok(undefined);
  }

  /**
   * Notes what the server of an account has shown it holds. Not an event kept as a second version, or
   * held: the one stored here under its id is another, which that server may lack. And a deletion that
   * is held deleted nothing here, so one of this device's own still has to go out.
   */
  async function noteExchangedIn(tx: IDBTransaction, accountId: string, change: Omit<PulledChange, "seq">, outcome: Outcome): Promise<R<void>> {
    const { kind, id, hlc, deleted } = change;
    if (!isSyncKind(kind) || outcome === "held" || outcome === "second") return ok(undefined);
    return deleted || kind === "runEvent" || kind === "cellEvent" ? exchangedIn(tx, accountId, { kind, id, hlc }) : ok(undefined);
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

  /** Holds a change, beside any other under its key, and one with the same content only once, for every account it came from. */
  async function holdIn(tx: IDBTransaction, change: Omit<HeldChange, "nth">): Promise<R<void>> {
    const all = await getAll(tx, "held", asOwn<HeldChange>, { name: "record", key: [change.kind, change.id] });
    if (!all.ok) return all;
    const beside = all.value.filter(({ hlc, deviceId }) => hlc === change.hlc && deviceId === change.deviceId);
    const known = beside.find((held) => sameChange(held, change));
    const held: HeldChange = known === undefined
      ? { ...change, nth: 1 + Math.max(-1, ...beside.map(({ nth }) => nth)) }
      : { ...known, accounts: [...new Set([...known.accounts, ...change.accounts])], ...(known.parent === undefined && change.parent !== undefined ? { parent: change.parent } : {}) };
    await request(tx.objectStore("held").put(wrap(held)));
    return ok(undefined);
  }

  /** Notes the entries that a run's record names, so that the run waits for them (section 9.2). */
  async function awaitIn(tx: IDBTransaction, runId: string, heads: readonly string[], intake: Intake, accounts: readonly string[]): Promise<R<void>> {
    if (heads.length === 0) return ok(undefined);
    const marks = await marksIn(tx, runId);
    if (!marks.ok) return marks;
    intake.runs.add(runId);
    await putMarksIn(tx, { ...marks.value, awaited: joined(marks.value.awaited, accounts.map((accountId) => ({ accountId, ids: heads }))) });
    return ok(undefined);
  }

  /**
   * Takes in one change by the steps of section 6, in their order. `accounts`: the ones it came
   * from. One held while this device synced with another account, and applied now, is new to this
   * one, so it is sent there like what an import brought (step 7).
   */
  async function applyIn(tx: IDBTransaction, change: Taken, intake: Intake, accounts: readonly string[], heldAt?: string): Promise<R<Outcome>> {
    const elsewhere = intake.accountId !== undefined && !accounts.includes(intake.accountId);
    const body = parseBody(change.body);
    const parent = parentOf(change, body) ?? change.parent;
    const gone = await parentDeletedIn(tx, parent);
    if (!gone.ok) return gone;
    const hold = async (reason: HeldReason): Promise<R<Outcome>> => {
      if (gone.value) return ok("deleted");
      const { kind, id, hlc, deviceId, deleted } = change;
      const held = await holdIn(tx, { kind, id, hlc, deviceId, deleted, body: change.body, reason, heldAt: heldAt ?? new Date(nowMs()).toISOString(), accounts, ...(parent === undefined ? {} : { parent }) });
      if (!held.ok) return held;
      // The entries that a run's record names are missing here whether or not the record can be applied.
      if (kind === "runRecord" && !deleted) {
        const awaited = await awaitIn(tx, id, headsIn(body), intake, accounts);
        if (!awaited.ok) return awaited;
      }
      return ok("held");
    };
    if (gone.value && !(change.deleted && isTombstoneKind(change.kind))) {
      // Section 9.5: a version with this device's id, under the very stamp it deleted the record with.
      if (isTombstoneKind(change.kind) && deviceOf(change.hlc) === intake.deviceId) {
        const { store, decode } = MUTABLE[change.kind];
        const stored = await getOne<{ readonly updated: string }>(tx, store, change.id, decode);
        if (!stored.ok) return stored;
        if (stored.value?.updated === change.hlc) intake.copy = true;
      }
      return ok("deleted");
    }
    const version = readChange(change, body);
    if (typeof version === "string") return hold(version);
    if ("event" in version) {
      // Stored already, so whatever its clock says was accepted before.
      const same = await getOne<object>(tx, version.kind === "runEvent" ? "runEvents" : "cellEvents", change.id, version.kind === "runEvent" ? asRunEvent : asCellEvent);
      if (!same.ok) return same;
      if (same.value !== undefined && canonicalJson(same.value) === canonicalJson(version.event)) return ok("present");
    }
    const clock = clockReason(change.hlc, intake.acceptAhead);
    if (clock !== undefined) return hold(clock);

    const own = deviceOf(change.hlc) === intake.deviceId;
    if ("event" in version) return applyEventIn(tx, version.kind, version.event as RunEvent, change, parent, own, intake, accounts, elsewhere);
    if (!gone.value) {
      // Section 9.5: this device holds every version it made, or a later one, and every field it
      // wrote, also where the version is another device's, which can have merged a copy's. And one
      // that it deleted is not live here, whichever of the two is the later.
      const stored = await getOne<MutableRecords[MutableKind]>(tx, MUTABLE[version.kind].store, change.id, MUTABLE[version.kind].decode);
      if (!stored.ok) return stored;
      const mine = (stamp: string) => deviceOf(stamp) === intake.deviceId;
      if (own && (stored.value === undefined || stored.value.updated < change.hlc || change.deleted)) intake.copy = true;
      else if (!change.deleted && (stored.value === undefined ? [...fieldStampsOf(version.kind, version.record).values()].some(mine) : !sameWrites(version.kind, stored.value, version.record, mine, intake.wholeUntil))) intake.copy = true;
    }
    const merged = elsewhere && version.kind === "settings" ? await shared.importIn(tx, fromPull("settings", version.record as Settings))
      : elsewhere ? await mergeIn(tx, version.kind, fromPull(version.kind, version.record), "import")
      : await mergeIn(tx, version.kind, version.record as never, "pull");
    if (merged.ok) {
      if (version.kind === "runRecord") {
        const awaited = await awaitIn(tx, change.id, change.deleted ? [] : headsIn(body), intake, accounts);
        if (!awaited.ok) return awaited;
        const marks = await marksIn(tx, change.id);
        if (!marks.ok) return marks;
        const { headerless, ...rest } = marks.value;
        if (headerless === true) await putMarksIn(tx, rest);
      }
      return ok(merged.value.written ? "merged" : "kept");
    }
    return merged.error.code === "invalid-input" ? hold("merge-failed") : merged;
  }

  /**
   * Sends a cell entry's second version that has just come here, when it is the one the fold goes by
   * (section 3.2). The account gets no more than one of the two, and with the other one alone its
   * devices would show the cell elsewhere. One that waits to be sent goes in place of the other.
   */
  async function sendWinnerIn(tx: IDBTransaction, versions: readonly CellEvent[], event: CellEvent): Promise<R<void>> {
    if (canonicalCellEvents(versions)[0] !== event) return ok(undefined);
    const outbox = tx.objectStore("outbox");
    for (const key of await request(outbox.index("record").getAllKeys(["cellEvent", event.id]))) await request(outbox.delete(key));
    return queueCellEventIn(tx, event);
  }

  /** Section 3: stored if its id is new here, present if it is the same, and else kept beside the stored one. */
  async function applyEventIn(tx: IDBTransaction, kind: "runEvent" | "cellEvent", event: RunEvent, change: Omit<PulledChange, "seq">, parent: ParentKey | undefined, own: boolean, intake: Intake, accounts: readonly string[], elsewhere: boolean): Promise<R<Outcome>> {
    const store = kind === "runEvent" ? "runEvents" : "cellEvents";
    const existing = await getOne<{ readonly id: string }>(tx, store, event.id, kind === "runEvent" ? asRunEvent : asCellEvent);
    if (!existing.ok) return existing;
    let outcome: Outcome = "present";
    let isNew = existing.value === undefined;
    if (existing.value === undefined) {
      await request(tx.objectStore(store).put(wrap(event)));
      outcome = "added";
      if (kind === "runEvent") {
        intake.runs.add(event.runId);
        const record = await getOne(tx, "runRecords", event.runId, asRunRecord);
        if (!record.ok) return record;
        const marks = await marksIn(tx, event.runId);
        if (!marks.ok) return marks;
        await putMarksIn(tx, {
          ...marks.value,
          // Section 8.4: an entry of version 0.1.0 that came by a pull is not this device's to vouch for.
          ...(event.after === undefined ? { foreign: [...new Set([...marks.value.foreign, event.id])] } : {}),
          ...(record.value === undefined ? { headerless: true } : {}),
        });
      }
    } else if (canonicalJson(existing.value) !== canonicalJson(event)) {
      const seconds = await secondsIn(tx, kind, event.id);
      if (!seconds.ok) return seconds;
      const known = seconds.value.find((second) => canonicalJson(second.event) === canonicalJson(event));
      isNew = known === undefined;
      // Also when it is kept already: it says nothing of the one stored under its id.
      outcome = "second";
      if (known !== undefined) await request(tx.objectStore("secondVersions").put(wrap({ ...known, accounts: [...new Set([...known.accounts, ...accounts])] })));
      else if (parent !== undefined) {
        const { id, hlc, deviceId } = change;
        const beside = seconds.value.filter((second) => second.hlc === hlc && second.deviceId === deviceId);
        await request(tx.objectStore("secondVersions").put(wrap({ kind, id, hlc, deviceId, parent, accounts, event, nth: 1 + Math.max(-1, ...beside.map(({ nth }) => nth)) } as SecondVersion)));
        if (kind === "cellEvent" && elsewhere) {
          const sent = await sendWinnerIn(tx, [existing.value, ...seconds.value.map((second) => second.event), event] as unknown as readonly CellEvent[], event as unknown as CellEvent);
          if (!sent.ok) return sent;
        }
      }
      if (kind === "runEvent") intake.runs.add(event.runId);
    }
    if (isNew && own) intake.copy = true;
    const observed = await observeIn(tx, event.hlc);
    if (!observed.ok) return observed;
    if (outcome === "added" && elsewhere) {
      const queued = kind === "runEvent" ? await queueRunEventIn(tx, event) : await queueCellEventIn(tx, event as unknown as CellEvent);
      if (!queued.ok) return queued;
    }
    return ok(outcome);
  }

  /** What follows from the changes taken in, whatever brought them. */
  async function settleIn(tx: IDBTransaction, intake: Intake): Promise<R<void>> {
    for (const runId of intake.runs) {
      const events = await eventsIn(tx, runId);
      if (!events.ok) return events;
      const dropped = await dropSpentDraftsIn(tx, runId, events.value);
      if (!dropped.ok) return dropped;
      const marks = await marksIn(tx, runId);
      if (!marks.ok) return marks;
      if (marks.value.awaited !== undefined) await putMarksIn(tx, { ...marks.value, awaited: await missingIn(tx, marks.value.awaited) });
      const placed = await placeRunIn(tx, runId);
      if (!placed.ok) return placed;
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
   * sent: the server has that stamp (section 9.5). A record's fields, or its deletion, go out in a
   * version of this device's own instead, once a copy has its new id (`republishAgainIn`). An event
   * has none, so it is listed as not sent.
   */
  async function clearCollisionsIn(tx: IDBTransaction, page: SyncPage, intake: Intake): Promise<R<readonly Collision[]>> {
    const again = new Map<string, Collision>();
    for (const change of page.changes) {
      const key = [change.kind, change.id, change.hlc];
      const waiting = await getOne(tx, "outbox", key, asOwn<OutboxEntry>);
      if (!waiting.ok) return waiting;
      const entry = waiting.value;
      if (entry === undefined || (entry.body === change.body && entry.deleted === change.deleted)) continue;
      if (deviceOf(change.hlc) === intake.deviceId) intake.copy = true;
      await request(tx.objectStore("outbox").delete(key));
      if (entry.kind !== "runEvent" && entry.kind !== "cellEvent") again.set(`${entry.kind}:${entry.id}`, { kind: entry.kind, id: entry.id, deleted: entry.deleted });
      else if (canonicalJson(parseBody(entry.body)) !== canonicalJson(parseBody(change.body))) await putUnsentIn(tx, entry, "conflicting");
    }
    return ok([...again.values()]);
  }

  async function republishAgainIn(tx: IDBTransaction, again: readonly Collision[]): Promise<R<void>> {
    for (const { kind, id, deleted } of again) {
      const stored = await getOne<MutableRecords[MutableKind]>(tx, MUTABLE[kind].store, id, MUTABLE[kind].decode);
      if (!stored.ok) return stored;
      if (stored.value === undefined) continue;
      if (kind !== "settings" && isTombstone(stored.value)) {
        // A deletion that came with the page is on the server already.
        if (!deleted) continue;
        const queued = await deleteAgainIn(tx, kind, id);
        if (!queued.ok) return queued;
        continue;
      }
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

  /**
   * Marks the runs a page brought part of while more is to come, or ends this pull's marks (sections
   * 7.6 and 8.6). Only a pull from the same account ends one: another account can hold the part that
   * this device holds, and nothing there says that there is more. Returns the runs whose marks changed.
   */
  async function markArrivalsIn(tx: IDBTransaction, accountId: string, brought: ReadonlySet<string>, more: boolean, ended: boolean): Promise<R<readonly string[]>> {
    if (!ended) {
      for (const runId of brought) {
        const marks = await marksIn(tx, runId);
        if (!marks.ok) return marks;
        const mine = marks.value.arriving.filter((arriving) => arriving.accountId === accountId);
        if (!more && mine.length === 0) continue;
        // A device that had the run as it was under the last id can say that that one ended. What has
        // come since is not covered by that, so the mark goes on under a new id. Always: a copy of
        // this installation can have put the last one in a file, and nothing here would show it.
        const id = uuidv7(nowMs(), randomBytes(UUID_RANDOM_BYTES));
        if (!id.ok) return fail({ code: "clock", message: id.error.code });
        const was = [...new Set(mine.flatMap((arriving) => [arriving.id, ...(arriving.was ?? [])]))];
        await putMarksIn(tx, { ...marks.value, arriving: [...marks.value.arriving.filter((arriving) => arriving.accountId !== accountId), { id: id.value, accountId, ...(was.length === 0 ? {} : { was }) }] });
      }
      return ok([]);
    }
    const all = await getAll(tx, "runMarks", asOwn<RunMarks>);
    if (!all.ok) return all;
    const cleared: string[] = [];
    for (const marks of all.value) {
      // This pull brought all that any pull from this account was bringing, on this device or on
      // the one whose file told of it.
      const mine = marks.arriving.filter((arriving) => arriving.accountId === accountId);
      if (mine.length === 0) continue;
      // A file can have told of it. Also when none of this device's did: a copy of this installation
      // has the same marks, and can have put them in one.
      const arrived = mine.flatMap((arriving) => [arriving.id, ...(arriving.was ?? [])]);
      await putMarksIn(tx, { ...marks, arriving: marks.arriving.filter((arriving) => arriving.accountId !== accountId), arrived: [...new Set([...marks.arrived, ...arrived])] });
      cleared.push(marks.runId);
    }
    return ok(cleared);
  }

  /** Of these cell entries, the ones whose cell has a deletion that is held: once it is applied, they count as lost all the same (section 5.4). */
  async function deletionHeldIn(tx: IDBTransaction, ids: readonly string[]): Promise<R<readonly string[]>> {
    const waiting: string[] = [];
    for (const id of ids) {
      const event = await getOne(tx, "cellEvents", id, asCellEvent);
      if (!event.ok) return event;
      if (event.value === undefined) continue;
      const held = await getAll(tx, "held", asOwn<HeldChange>, { name: "record", key: ["cellRecord", event.value.cellId] });
      if (!held.ok) return held;
      if (held.value.some(({ deleted }) => deleted)) waiting.push(id);
    }
    return ok(waiting);
  }

  /**
   * What `noteDeletedCellsIn` compares with, when these changes can delete a cell. `accounts`: the
   * ones a deletion came from. The device that made it can have known what one of them has, and not
   * what this device has sent only to another since (section 5.4).
   */
  async function cellsBeforeIn(tx: IDBTransaction, changes: readonly Pick<HeldChange, "kind" | "id" | "deleted" | "accounts">[]): Promise<R<CellsBefore | undefined>> {
    const ids = new Map<string, Set<string>>();
    for (const { kind, id, deleted, accounts } of changes) if (kind === "cellRecord" && deleted) ids.set(id, new Set([...(ids.get(id) ?? []), ...accounts]));
    if (ids.size === 0) return ok(undefined);
    const events = await allCellEventsIn(tx);
    if (!events.ok) return events;
    const state = await stateIn(tx);
    if (!state.ok) return state;
    const cells: { cellId: string; serial: string; lost: number }[] = [];
    for (const [cellId, accounts] of ids) {
      const record = await getOne(tx, "cellRecords", cellId, asCellRecord);
      if (!record.ok) return record;
      if (isTombstone(record.value)) continue;
      let lost = 0;
      for (const event of events.value) {
        if (event.cellId !== cellId) continue;
        let known = false;
        for (const accountId of accounts) {
          const exchanged = await getOne(tx, "exchanged", [accountId, "cellEvent", event.id], asOwn<Exchanged>);
          if (!exchanged.ok) return exchanged;
          known ||= exchanged.value !== undefined && state.value?.sentCells?.[accountId]?.includes(event.id) !== true;
        }
        if (!known) lost += 1;
      }
      cells.push({ cellId, serial: record.value?.serial ?? "", lost });
    }
    return ok({ events: events.value, cells });
  }

  /**
   * Notes the cells that a deletion from elsewhere put back in service, until the diver has seen
   * them (section 5.4). Judged on the cells as they are once everything that came is in: what each
   * deleted cell's entries would still keep out of service, and nothing that another change took out,
   * or that is deleted itself, whose entries are gone too.
   */
  async function noteDeletedCellsIn(tx: IDBTransaction, before: CellsBefore | undefined): Promise<R<void>> {
    if (before === undefined) return ok(undefined);
    const after = await allCellEventsIn(tx);
    if (!after.ok) return after;
    const now = foldCells(after.value);
    let standing: readonly CellEvent[] = after.value;
    for (const { cellId, serial, lost } of [...before.cells].reverse()) {
      const record = await getOne(tx, "cellRecords", cellId, asCellRecord);
      if (!record.ok) return record;
      // One that was held, as for a clock ahead, deleted nothing.
      if (!isTombstone(record.value)) continue;
      const without = foldCells(standing);
      standing = [...standing, ...before.events.filter((event) => event.cellId === cellId)];
      const withIt = foldCells(standing);
      const returned: { cellId: string; position?: CellPosition }[] = [];
      for (const state of Object.values(without)) {
        const last = now[state.cellId];
        if (state.cellId === cellId || state.status !== "in-service" || last?.status !== "in-service" || last.position !== state.position) continue;
        const kept = withIt[state.cellId];
        if (kept?.status === "in-service" && kept.position === state.position) continue;
        returned.push({ cellId: state.cellId, ...(state.position === undefined ? {} : { position: state.position }) });
      }
      if (returned.length === 0 && lost === 0) continue;
      returned.sort((a, b) => place(a.position) - place(b.position));
      await request(tx.objectStore("sync").put(wrap({ cellId, serial, returned, lost } satisfies CellNotice), `${NOTICE_PREFIX}${cellId}`));
    }
    return ok(undefined);
  }

  /** A run's record with nothing in it, where none is, so that a device that gets the run knows there is no more to come. Not for one whose record may still come here. */
  async function giveHeaderIn(tx: IDBTransaction, runId: string): Promise<R<void>> {
    const record = await getOne(tx, "runRecords", runId, asRunRecord);
    if (!record.ok) return record;
    const marks = await marksIn(tx, runId);
    if (!marks.ok) return marks;
    if (record.value !== undefined || marks.value.headerless === true || marks.value.headerTold === true) return ok(undefined);
    const given = await changeIn(tx, "runRecord", runId, undefined, new Map());
    return given.ok ? ok(undefined) : given;
  }

  /** Section 8.6: what a file says of its runs, for each that its device did not show as whole or has word of. */
  async function partialRunsIn(tx: IDBTransaction): Promise<R<readonly PartialRun[]>> {
    const parts = await partsIn(tx);
    if (!parts.ok) return parts;
    const partial: PartialRun[] = [];
    for (const { runId, arriving, awaited, uncovered, headerless } of parts.value) {
      // A run that only a held change names, by an id no run has, is nothing a file can tell of.
      if (!isUuidV7(runId)) continue;
      const mark = await marksIn(tx, runId);
      if (!mark.ok) return mark;
      const lists = {
        arriving: arriving.map(({ id, accountId }) => ({ id, accountId })),
        awaited,
        arrived: mark.value.arrived,
        uncovered,
      };
      const said = Object.entries(lists).filter(([, list]) => list.length > 0);
      if (said.length > 0 || headerless) partial.push({ runId, ...Object.fromEntries(said), ...(headerless ? { headerless } : {}) });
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
    const state = await stateIn(tx);
    if (!state.ok) return state;
    let told = false;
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
      const said = union(marks.value.arrived, run?.arrived);
      // The end of a pull ends every id its mark had before, and a device that took one of those from
      // an earlier file is still to hear of it.
      const arrived = union(said, marks.value.arriving.filter(({ id }) => said.includes(id)).flatMap(({ was }) => was ?? []));
      const known = new Set([...arrived, ...marks.value.arriving.flatMap((arriving) => [arriving.id, ...(arriving.was ?? [])])]);
      const arriving = (run?.arriving ?? []).filter(({ id }) => !known.has(id)).map(({ id, accountId }) => ({ id, accountId }));
      told ||= arriving.some(({ accountId }) => accountId === state.value?.accountId);
      const record = await getOne(tx, "runRecords", runId, asRunRecord);
      if (!record.ok) return record;
      await putMarksIn(tx, {
        runId,
        arriving: [...marks.value.arriving.filter(({ id }) => !arrived.includes(id)), ...arriving],
        awaited: await missingIn(tx, joined(marks.value.awaited, run?.awaited)),
        arrived,
        foreign: union(marks.value.foreign.filter((id) => !unmarked.has(id)), [...marked].filter((id) => added.has(id))),
        ...(record.value === undefined && marks.value.headerless === true ? { headerless: true } : {}),
        // Kept beside a record too: the one here can be one that a device made for a run it had none of.
        ...(marks.value.headerTold === true || run?.headerless === true ? { headerTold: true } : {}),
      });
      if (!queueing.value) continue;
      if (inFile.has(runId)) {
        const given = await giveHeaderIn(tx, runId);
        if (!given.ok) return given;
      }
      const links = await linkRunIn(tx, runId);
      if (!links.ok) return links;
      for (const link of links.value) {
        const queued = await queueRunEventIn(tx, link);
        if (!queued.ok) return queued;
      }
      const placed = await placeRunIn(tx, runId);
      if (!placed.ok) return placed;
    }
    // The answer to a call that is on its way says nothing of what a pull this file tells of has
    // still to bring, so it must not end that one's mark (section 9.2).
    if (told && state.value !== undefined) await putStateIn(tx, { ...state.value, answers: state.value.answers + 1 });
    return ok(undefined);
  }

  /** Stores the second versions a file holds, beside the ones that are here (section 8.6). Its events are in already. */
  async function takeSecondsIn(tx: IDBTransaction, seconds: readonly SecondVersion[]): Promise<R<void>> {
    if (seconds.length === 0) return ok(undefined);
    const state = await stateIn(tx);
    if (!state.ok) return state;
    const meta = await deviceIn(tx);
    if (!meta.ok) return meta;
    const intake: Intake = { deviceId: meta.value.deviceId, wholeUntil: meta.value.wholeUntil, accountId: state.value?.accountId, acceptAhead: false, copy: false, runs: new Set() };
    for (const { kind, event, deviceId, accounts } of seconds) {
      const parent = kind === "runEvent" ? parentKey("runRecord", event.runId) : parentKey("cellRecord", event.cellId);
      const gone = await parentDeletedIn(tx, parent);
      if (!gone.ok) return gone;
      if (gone.value) continue;
      const change = { kind, id: event.id, hlc: event.hlc, deviceId, deleted: false, body: null };
      const taken = await applyEventIn(tx, kind, event as RunEvent, change, parent, false, intake, accounts, intake.accountId !== undefined && !accounts.includes(intake.accountId));
      if (!taken.ok) return taken;
    }
    return settleIn(tx, intake);
  }

  /**
   * Tries held changes again, each from the first step on (section 6, step 7). Without a file, those
   * stored here that can have become readable. With one, those it brings, which this device may be
   * able to read, and of the stored ones only those it brings too, or whose entry it brings: an
   * import does nothing that its file does not say. Returns what became of each that is not held any
   * longer.
   */
  async function retryIn(tx: IDBTransaction, file: ExportDocument | undefined, acceptAhead: boolean): Promise<R<readonly Outcome[]>> {
    const held = await getAll(tx, "held", asOwn<HeldChange>);
    if (!held.ok) return held;
    const brought = file?.held ?? [];
    const entries = new Set([...(file?.runEvents ?? []).map(({ id }) => `runEvent:${id}`), ...(file?.cellEvents ?? []).map(({ id }) => `cellEvent:${id}`)]);
    const stored = held.value.filter((change) => (file === undefined ? RETRIED.includes(change.reason) : entries.has(`${change.kind}:${change.id}`) || brought.some((other) => sameChange(other, change))));
    const tried = [...stored, ...brought].sort((a, b) => (a.hlc < b.hlc ? -1 : 1));
    if (tried.length === 0) return ok([]);
    const state = await stateIn(tx);
    if (!state.ok) return state;
    const meta = await deviceIn(tx);
    if (!meta.ok) return meta;
    const accountId = state.value?.accountId;
    const cells = await cellsBeforeIn(tx, tried);
    if (!cells.ok) return cells;
    const intake: Intake = { deviceId: meta.value.deviceId, wholeUntil: meta.value.wholeUntil, accountId, acceptAhead, copy: false, runs: new Set() };
    const left: Outcome[] = [];
    for (const { kind, id, hlc, deviceId, nth } of stored) await request(tx.objectStore("held").delete([kind, id, hlc, deviceId, nth]));
    for (const { kind, id, hlc, deviceId, deleted, body, accounts, heldAt, parent: named } of tried) {
      const change: Taken = { kind, id, hlc, deviceId, deleted, body, ...(named === undefined ? {} : { parent: named }) };
      const outcome = await applyIn(tx, change, intake, accounts, heldAt);
      if (!outcome.ok) return outcome;
      const parent = kind === "runEvent" || kind === "runRecord" ? (parentOf(change, parseBody(body)) ?? named) : undefined;
      // The run can be whole now, and what waited for that can go. Or a file brought a part it lacks.
      if (parent?.startsWith("runRecord:") === true && outcome.value !== "deleted") intake.runs.add(parent.slice(parent.indexOf(":") + 1));
      if (outcome.value === "held") continue;
      left.push(outcome.value);
      if (accountId === undefined || !accounts.includes(accountId)) continue;
      const noted = await noteExchangedIn(tx, accountId, change, outcome.value);
      if (!noted.ok) return noted;
    }
    const noted = await noteDeletedCellsIn(tx, cells.value);
    if (!noted.ok) return noted;
    const settled = await settleIn(tx, intake);
    return settled.ok ? ok(left) : settled;
  }

  async function overviewIn(tx: IDBTransaction): Promise<R<SyncOverview>> {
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
    const settings = await shared.overviewIn(tx, state.value?.accountId);
    if (!settings.ok) return settings;
    const waiting = (await request(tx.objectStore("outbox").count())) + settings.value.waiting;
    return ok({ ...(state.value === undefined ? {} : { state: state.value }), ...(settings.value.shared === undefined ? {} : { shared: settings.value.shared }), waiting, held: held.value, seconds: seconds.value, unsent: unsent.value, notices });
  }

  /** All of a run that waits to be sent: its record, then its entries by stamp. */
  async function waitingIn(tx: IDBTransaction, run: ParentKey): Promise<R<readonly OutboxEntry[]>> {
    const waiting = await getAll(tx, "outbox", asOwn<OutboxEntry>, { name: "parent", key: run });
    return waiting.ok ? ok(waiting.value.sort((a, b) => Number(a.kind === "runEvent") - Number(b.kind === "runEvent") || (a.hlc < b.hlc ? -1 : 1))) : waiting;
  }

  /** Entries as a request holds them, and the room each takes. */
  function sized(entries: readonly OutboxEntry[]): readonly { readonly change: PushedChange; readonly size: number }[] {
    return entries.map(({ kind, id, hlc, deleted, body, parent }) => {
      const event = kind === "runEvent" || kind === "cellEvent";
      const change: PushedChange = { kind, id, hlc, deleted, body, ...(event && parent !== undefined ? { parent: parent.slice(parent.indexOf(":") + 1) } : {}) };
      return { change, size: new TextEncoder().encode(JSON.stringify(change)).length + 1 };
    });
  }

  /**
   * Has the record of a run that waits name the run's last entries here, under a fresh stamp: the one
   * it waits under can have been sent already, in a request whose answer was lost.
   */
  async function nameHeadsIn(tx: IDBTransaction, runId: string, waiting: readonly OutboxEntry[]): Promise<R<void>> {
    const headers = waiting.filter((entry) => entry.kind === "runRecord");
    const record = await getOne(tx, "runRecords", runId, asRunRecord);
    if (!record.ok) return record;
    if (record.value === undefined || isTombstone(record.value)) return ok(undefined);
    const events = await eventsIn(tx, runId);
    if (!events.ok) return events;
    const heads = headsOf(canonicalOrder(events.value).ordered);
    if (headers.length === 1 && canonicalJson(headsIn(parseBody(headers[0]?.body ?? null))) === canonicalJson(heads)) return ok(undefined);
    for (const { kind, id, hlc } of headers) await request(tx.objectStore("outbox").delete([kind, id, hlc]));
    const named = await republishIn(tx, "runRecord", runId, record.value, heads);
    return named.ok ? ok(undefined) : named;
  }

  const api = {
    state: (): Promise<R<SyncState | undefined>> => read(["sync"], (tx) => stateIn(tx)),

    /** Everything there is to show of sync (section 7.1). */
    overview: (): Promise<R<SyncOverview>> => read(["sync", "outbox", "held", "secondVersions", "unsent"], overviewIn),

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
     * has is kept. Given as the state it was said of, it counts only while the state here is still that
     * one, by account and by answers. Without it, another account is refused. `started`: the account is new here.
     */
    beginAccount: (accountId: string, replace: Replace): Promise<R<"started" | "ready" | "other-account">> =>
      write(["sync", "outbox", "unsent", "settings", "device"], async (tx) => {
        const state = await stateIn(tx);
        if (!state.ok) return state;
        if (state.value?.accountId === accountId) return ok("ready" as const);
        const allowed = typeof replace === "object" ? replace.accountId === state.value?.accountId && replace.answers === state.value.answers : replace;
        if (state.value !== undefined && !allowed) return ok("other-account" as const);
        await request(tx.objectStore("outbox").clear());
        await request(tx.objectStore("unsent").clear());
        // Counted on, so that an answer to a call made before says nothing here if the account comes back.
        // What is not known to have reached the last account stays so: a deletion from it can still be held here.
        const sentCells = state.value?.sentCells;
        await putStateIn(tx, { accountId, cursor: 0, step: "pull", answers: (state.value?.answers ?? -1) + 1, ...(sentCells === undefined ? {} : { sentCells }) });
        const joined = await shared.joinIn(tx, accountId, state.value === undefined);
        return joined.ok ? ok("started" as const) : joined;
      }),

    /** The next call: the stored cursor and the oldest entries that wait, as many as one request takes (section 9.2). */
    nextBatch: (accountId: string, sending: Sending = "all"): Promise<R<Batch | undefined>> =>
      write([...STORES], async (tx) => {
        const state = await stateIn(tx);
        if (!state.ok) return state;
        if (state.value?.accountId !== accountId) return ok(undefined);
        const meta = await deviceIn(tx);
        if (!meta.ok) return meta;
        const changes: PushedChange[] = [];
        let bytes = REQUEST_SPARE_BYTES;
        let skipped = 0;
        if (state.value.step === "push" && typeof sending === "object") {
          for (const key of await request(tx.objectStore("outbox").index("hlc").getAllKeys())) {
            const entry = await getOne(tx, "outbox", key, asOwn<OutboxEntry>);
            if (!entry.ok) return entry;
            if (entry.value?.deleted !== true) continue;
            if (skipped < sending.skip) { skipped += 1; continue; }
            changes.push(...sized([entry.value]).map(({ change }) => change));
            if (changes.length === sending.take) break;
          }
        } else if (state.value.step === "push" && sending === "all") {
          const outbox = tx.objectStore("outbox");
          // By stamp, so a device that pulls part of it holds each device's earlier entries first. But
          // a run's record goes before its entries, whatever its stamp: a device that has these, and
          // an older record from a file, could not tell that a later one, of another unit, is to come.
          // And with them, in one request: with the record alone, a device that has another branch of
          // the run whole could count that one for the unit the record names.
          const taken = new Set<string>();
          for (const key of await request(outbox.index("hlc").getAllKeys(null, MAX_CHANGES_PER_PUSH))) {
            if (taken.has(JSON.stringify(key))) continue;
            const first = await getOne(tx, "outbox", key, asOwn<OutboxEntry>);
            if (!first.ok) return first;
            if (first.value === undefined) continue;
            const { parent: run } = first.value;
            const headers = run?.startsWith("runRecord:") !== true ? [] : await request(outbox.index("record").getAllKeys(["runRecord", run.slice("runRecord:".length)]));
            const together = run === undefined || headers.length === 0 ? ok([first.value]) : await waitingIn(tx, run);
            if (!together.ok) return together;
            let group = sized(together.value);
            const tooLarge = () => changes.length + group.length > MAX_CHANGES_PER_PUSH || bytes + group.reduce((sum, { size }) => sum + size, 0) > MAX_REQUEST_BYTES;
            // A run with more than one request holds goes in several, from the start of one.
            if (changes.length > 0 && tooLarge()) break;
            // Then its record names the last entries there are, so that a device that has the first
            // request alone knows that more is to come.
            if (tooLarge() && run !== undefined && headers.length > 0) {
              const named = await nameHeadsIn(tx, run.slice("runRecord:".length), together.value);
              if (!named.ok) return named;
              const again = await waitingIn(tx, run);
              if (!again.ok) return again;
              group = sized(again.value);
            }
            let full = false;
            for (const { change, size } of group) {
              full = changes.length === MAX_CHANGES_PER_PUSH || (changes.length > 0 && bytes + size > MAX_REQUEST_BYTES);
              if (full) break;
              bytes += size;
              changes.push(change);
              taken.add(JSON.stringify([change.kind, change.id, change.hlc]));
            }
            if (full || changes.length === MAX_CHANGES_PER_PUSH) break;
          }
        }
        const settings = await shared.waitingIn(tx, accountId);
        if (!settings.ok) return settings;
        return ok({ accountId, deviceId: meta.value.deviceId, cursor: state.value.cursor, answers: state.value.answers, changes, settings: settings.value, sentAt: nowMs() });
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
     * Dropped when sync's state has come to name another account since the call was made, or to stand
     * before where the call began. An answer to a call made before the last one taken in says nothing
     * of what is still to come, so it ends nothing: where tabs cannot take turns, it can be the older.
     */
    applyPage: ({ accountId, cursor: from, answers, changes: sent, settings = [] }: Batch, page: SyncPage): Promise<R<PageOutcome>> =>
      write([...STORES], async (tx) => {
        const state = await stateIn(tx);
        if (!state.ok) return state;
        if (state.value?.accountId !== accountId || from > state.value.cursor) return ok<PageOutcome>({ kind: "dropped" });
        const meta = await deviceIn(tx);
        if (!meta.ok) return meta;
        // Before what was sent is marked: the server keeps nothing of a cell it knows to be deleted.
        const cells = await cellsBeforeIn(tx, page.changes.map((change) => ({ ...change, accounts: [accountId] })));
        if (!cells.ok) return cells;
        for (const { kind, id, hlc } of sent) {
          const entry = await getOne(tx, "outbox", [kind, id, hlc], asOwn<OutboxEntry>);
          if (!entry.ok) return entry;
          await request(tx.objectStore("outbox").delete([kind, id, hlc]));
          if (entry.value !== undefined && (entry.value.deleted || entry.value.kind === "runEvent" || entry.value.kind === "cellEvent")) {
            const noted = await exchangedIn(tx, accountId, entry.value);
            if (!noted.ok) return noted;
          }
        }
        const intake: Intake = { deviceId: meta.value.deviceId, wholeUntil: meta.value.wholeUntil, accountId, acceptAhead: false, copy: false, runs: new Set() };
        const brought = new Set<string>();
        for (const change of page.changes) {
          const outcome = await applyIn(tx, change, intake, [accountId]);
          if (!outcome.ok) return outcome;
          const noted = await noteExchangedIn(tx, accountId, change, outcome.value);
          if (!noted.ok) return noted;
          if (outcome.value === "deleted" || change.deleted) continue;
          // A run's record too: it can name another unit than before, and what else its device did
          // with the run, on the next page, can be why the run is no finished one.
          if (change.kind === "runRecord") brought.add(change.id);
          const parent = change.kind === "runEvent" ? parentOf(change, parseBody(change.body)) : undefined;
          if (parent !== undefined) brought.add(parent.slice(parent.indexOf(":") + 1));
        }
        // A tombstone later in the page took its run's entries along.
        for (const runId of brought) {
          const gone = await runDeletedIn(tx, runId);
          if (!gone.ok) return gone;
          if (gone.value) brought.delete(runId);
        }
        const noted = await noteDeletedCellsIn(tx, cells.value);
        if (!noted.ok) return noted;
        const collisions = await clearCollisionsIn(tx, page, intake);
        if (!collisions.ok) return collisions;
        const ended = !page.more && answers === state.value.answers;
        const marks = await request(tx.objectStore("runMarks").count());
        const marked = await markArrivalsIn(tx, accountId, brought, page.more, ended);
        if (!marked.ok) return marked;
        for (const runId of [...brought, ...marked.value]) intake.runs.add(runId);
        const settled = await settleIn(tx, intake);
        if (!settled.ok) return settled;
        const again = await republishAgainIn(tx, collisions.value);
        if (!again.ok) return again;
        // After the page's own settings record, so that its copy of the shared ones is the last word.
        const taken = page.settings === undefined ? ok(false) : await shared.takeIn(tx, accountId, settings, page.settings);
        if (!taken.ok) return taken;
        const finished = ended && state.value.step === "push" && (await request(tx.objectStore("outbox").count())) === 0;
        const { sentCells = {}, ...rest } = state.value;
        const sentNow = [...new Set([...(sentCells[accountId] ?? []), ...sent.filter(({ kind }) => kind === "cellEvent").map(({ id }) => id)])];
        const unsure = ended ? await deletionHeldIn(tx, sentNow) : ok(sentNow);
        if (!unsure.ok) return unsure;
        const sentTo = Object.entries({ ...sentCells, [accountId]: unsure.value }).filter(([, ids]) => ids.length > 0);
        await putStateIn(tx, { ...rest, ...(sentTo.length === 0 ? {} : { sentCells: Object.fromEntries(sentTo) }), cursor: Math.max(state.value.cursor, page.cursor), answers: state.value.answers + 1, ...(finished ? { syncedAt: new Date(nowMs()).toISOString() } : {}) });
        return ok<PageOutcome>({ kind: page.changes.length > 0 || marks > 0 || taken.value ? "applied" : "unchanged", ended });
      }),

    /**
     * Tries the held changes that can have become readable again, each from the first step on
     * (section 6, step 7). `acceptAhead`: the diver accepts the ones whose clock is ahead, and this
     * device's clock then follows them.
     */
    retryHeld: (acceptAhead = false): Promise<R<number>> => write([...STORES], async (tx) => {
      const left = await retryIn(tx, undefined, acceptAhead);
      return left.ok ? ok(left.value.length) : left;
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
        const known = new Map(exchanged.value.map(({ kind, id, hlc }) => [`${kind}:${id}`, hlc]));

        for (const kind of ["runRecord", "cellRecord", "reminder", "settings"] as const) {
          const records = await getAll<MutableRecords[MutableKind]>(tx, MUTABLE[kind].store, MUTABLE[kind].decode);
          if (!records.ok) return records;
          for (const record of records.value) {
            const id = recordId(kind, record);
            const deleted = isDeleted(kind, record);
            // The server may have another device's deletion of it, and this one is the later.
            if (deleted && known.get(`${kind}:${id}`) === record.updated) continue;
            // Under a stamp of its own like every other: a copy of this installation can have given the
            // one it has to something else, and once the outbox was cleared nothing here would show it.
            const queued = deleted && kind !== "settings" ? await deleteAgainIn(tx, kind, id) : await republishIn(tx, kind, id, record as never);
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
          const given = await giveHeaderIn(tx, runId);
          if (!given.ok) return given;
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
        const seconds = await secondsIn(tx, "cellEvent");
        if (!seconds.ok) return seconds;
        for (const event of cellEvents.value) {
          const others = seconds.value.filter(({ id }) => id === event.id);
          const winner = canonicalCellEvents([event, ...others.map((second) => second.event as CellEvent)])[0] ?? event;
          // Of two versions, the account gets the one the fold goes by, unless it sent that one here.
          const second = others.find((other) => other.event === winner && !other.accounts.includes(accountId));
          const sent = second === undefined ? event : winner;
          const gone = await parentDeletedIn(tx, parentKey("cellRecord", sent.cellId));
          if (!gone.ok) return gone;
          const queued = gone.value || (second === undefined && known.has(`cellEvent:${event.id}`)) ? ok(undefined) : await queueCellEventIn(tx, sent);
          if (!queued.ok) return queued;
        }
        const parts = await partsIn(tx);
        if (!parts.ok) return parts;
        for (const { runId } of parts.value) {
          const placed = await placeRunIn(tx, runId);
          if (!placed.ok) return placed;
        }
        // Nothing to send: the account had it all.
        if ((await request(tx.objectStore("outbox").count())) === 0) await putStateIn(tx, { ...state.value, step: "push", syncedAt: new Date(nowMs()).toISOString() });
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

  return { api, overviewIn, partialRunsIn, takeMarksIn, takeSecondsIn, retryIn };
}
