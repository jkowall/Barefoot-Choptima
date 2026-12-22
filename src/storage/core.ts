/**
 * What the repository and its sync part share: every read and write of the diver's records inside
 * one transaction, with what sync needs done in the same one (documentation/sync.md sections 5, 6,
 * 8.6, and 9.1). Nothing here opens a transaction.
 */
import type { CellEvent } from "../engine/cells/types";
import type { Hlc, RunEvent, RunHeader, RunRecord } from "../engine";
import { canonicalJson, deviceOf, foldRun, linkCount, linkEntries, newDeviceId, nextHlc, observeHlc, returnGap, uncoveredEntries, uuidv7 } from "../engine";
import { DEVICE_ID_RANDOM_BYTES, UUID_RANDOM_BYTES } from "../engine";
import { maxBodyBytes } from "../sync/transport";
import type { SyncKind, TombstoneKind } from "../sync/transport";
import { asCellEvent, asCellRecord, asDevice, asDraft, asReturnDue, asRunEvent, asRunRecord, asSettings, isObject } from "./codec";
import { applyChange, changeBetween, fieldStampsOf, formChange, forSending, fromPull, isDeleted, mergeRecords, namesUnit, recordId, republished, sameFields, tombstoneOf } from "./merge";
import type { FieldChange, MutableKind, MutableRecords } from "./merge";
import { request } from "./idb";
import { MUTABLE, deleteByIndex, draftSpent, fail, getAll, getOne, isTombstone, ok, returnDueKey, wrap } from "./records";
import type { Decoder, R } from "./records";
import { DEVICE_KEY, RECORD_VERSION, SETTINGS_KEY, SYNC_STATE_KEY } from "./schema";
import { DEFAULT_IDLE_GAP_SECONDS } from "./types";
import type { RepositoryOptions } from "./repository";
import { cellsRevision, isAt } from "./revision";
import type { AwaitedEntries, CellsRevision, DeviceMeta, HeldChange, OutboxEntry, ParentKey, RunHold, RunMarks, RunRevision, SecondVersion, StoreName, StoredCells, SyncState, UnsentEntry } from "./types";

export function parentKey(kind: TombstoneKind, id: string): ParentKey {
  return `${kind}:${id}`;
}

/** What only this file and sync.ts write, in a store of its own. Read back as it was written. */
export function asOwn<T>(value: unknown): T | undefined {
  return isObject(value) ? (value as T) : undefined;
}

export function parseBody(body: string | null): Record<string, unknown> | undefined {
  if (body === null) return undefined;
  try {
    const parsed: unknown = JSON.parse(body);
    return isObject(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** The unit serial that a held version of a run's record names, "" for none, or undefined when this build cannot tell. */
function serialHeld(change: HeldChange): string | undefined {
  const body = parseBody(change.body);
  const header = body?.v === RECORD_VERSION && isObject(body.value) ? body.value.header : undefined;
  const serial = isObject(header) ? header.unitSerial : undefined;
  return typeof serial === "string" ? serial.trim() : undefined;
}

/** What a run's own entries do not show of it (sync.md 7.6 and 8.6). */
interface RunParts {
  readonly runId: string;
  /** Its entries that are held. */
  readonly held: readonly HeldChange[];
  /** Held versions of its record. */
  readonly headers: readonly HeldChange[];
  readonly arriving: RunMarks["arriving"];
  /** Entries a version of its record named that are neither stored nor held here. */
  readonly awaited: readonly AwaitedEntries[];
  readonly uncovered: readonly string[];
  readonly headerless: boolean;
  /** The second versions of its entries. Its entries show these themselves. */
  readonly seconds: readonly SecondVersion[];
}

export type Core = ReturnType<typeof createCore>;

export function createCore(options: Pick<RepositoryOptions, "nowMs" | "randomBytes">) {
  const { nowMs, randomBytes } = options;

  /** A run's header with these fields over the stored one, under a fresh stamp. */
  async function putHeaderIn(tx: IDBTransaction, runId: string, stored: RunRecord | undefined, changes: Partial<RunHeader>): Promise<R<void>> {
    const header: RunHeader = { diver: "", unitSerial: "", location: "", buddy: "", ...stored?.header };
    const next = { ...(stored ?? { id: runId, deleted: false }), header: { ...header, ...changes } };
    const change = new Map(changeBetween("runRecord", stored, next));
    // A run that starts for no named unit says so: only then is its empty serial not one still to come.
    if (stored === undefined && changes.unitSerial !== undefined && !change.has("header.unitSerial")) change.set("header.unitSerial", undefined);
    const put = await changeIn(tx, "runRecord", runId, stored, change);
    return put.ok ? ok(undefined) : put;
  }

  /**
   * Stores a change this device makes to a record, over the stored version and under a fresh stamp,
   * which only the fields whose value it alters take (sync.md 4.3). The caller read `stored` in this transaction.
   */
  async function changeIn<K extends MutableKind>(tx: IDBTransaction, kind: K, id: string, stored: MutableRecords[K] | undefined, change: FieldChange): Promise<R<MutableRecords[K]>> {
    const updated = await stampIn(tx, nowMs());
    if (!updated.ok) return updated;
    const record = applyChange(kind, stored, change, updated.value, kind === "settings" ? undefined : id);
    const { store, problems } = MUTABLE[kind];
    const bad = problems(record);
    if (bad.length > 0) return fail({ code: "invalid-input", store, problems: bad });
    await putRecordIn(tx, kind, record);
    const queued = await queueRecordIn(tx, kind, id, record);
    return queued.ok ? ok(record) : queued;
  }

  async function putRecordIn<K extends MutableKind>(tx: IDBTransaction, kind: K, record: MutableRecords[K]): Promise<void> {
    const objectStore = tx.objectStore(MUTABLE[kind].store);
    await request(kind === "settings" ? objectStore.put(wrap(record), SETTINGS_KEY) : objectStore.put(wrap(record)));
  }

  /**
   * What a deleted record leaves on the device (rule 1.3): its tombstone, and nothing that belonged
   * to it, stored, held, or waiting to be sent (sync.md 5.1, 5.2, and 6.8). A tombstone that waits
   * is still sent.
   */
  async function purgeIn(tx: IDBTransaction, kind: TombstoneKind, id: string): Promise<void> {
    if (kind === "runRecord") {
      await deleteByIndex(tx, "runEvents", "runId", id);
      await deleteByIndex(tx, "drafts", "runId", id);
      await request(tx.objectStore("device").delete(returnDueKey(id)));
      await request(tx.objectStore("runMarks").delete(id));
    }
    if (kind === "cellRecord") await deleteByIndex(tx, "cellEvents", "cellId", id);
    const parent = parentKey(kind, id);
    for (const store of ["held", "secondVersions", "unsent"] as const) await deleteByIndex(tx, store, "parent", parent);
    const outbox = tx.objectStore("outbox");
    for (const key of await request(outbox.index("parent").getAllKeys(parent))) {
      const raw: unknown = await request(outbox.get(key));
      if (!(isObject(raw) && isObject(raw.value) && raw.value.deleted === true)) await request(outbox.delete(key));
    }
  }

  function stateIn(tx: IDBTransaction): Promise<R<SyncState | undefined>> {
    return getOne(tx, "sync", SYNC_STATE_KEY, asOwn<SyncState>);
  }

  /** Whether every write is queued for sending: from the end of the first sync's pull on (sync.md 9.1). */
  async function queueingIn(tx: IDBTransaction): Promise<R<boolean>> {
    const state = await stateIn(tx);
    return state.ok ? ok(state.value?.step === "push") : state;
  }

  /**
   * Queues one version exactly as it will be sent, its body serialized once and never again (sync.md
   * 9.1), in the transaction that stores it. One that is too large for the server is listed as not
   * sent instead, so it never holds back what comes after it.
   */
  async function queueIn(tx: IDBTransaction, version: { readonly kind: SyncKind; readonly id: string; readonly hlc: Hlc; readonly parent?: ParentKey; readonly value?: unknown; readonly heads?: readonly string[] }): Promise<R<void>> {
    const queueing = await queueingIn(tx);
    if (!queueing.ok) return queueing;
    if (!queueing.value) return ok(undefined);
    const { value, heads, ...rest } = version;
    const body = value === undefined ? null : JSON.stringify({ ...wrap(value), ...(heads === undefined ? {} : { heads }) });
    const bytes = body === null ? 0 : new TextEncoder().encode(body).length;
    // A later version of a record says all an earlier one did.
    if (version.kind !== "runEvent" && version.kind !== "cellEvent") await deleteByIndex(tx, "unsent", "record", [version.kind, version.id]);
    if (bytes > maxBodyBytes(version.kind)) {
      await request(tx.objectStore("unsent").put(wrap({ ...rest, bytes, reason: "too-large" } satisfies UnsentEntry)));
    } else {
      await request(tx.objectStore("outbox").put(wrap({ ...rest, deleted: body === null, body } satisfies OutboxEntry)));
    }
    return ok(undefined);
  }

  /**
   * Queues a version of a record. A run's goes where the run's entries wait. `heads`: the run's last
   * entries here, named beside the record when they do not all fit in its request (section 9.2).
   */
  async function queueRecordIn<K extends MutableKind>(tx: IDBTransaction, kind: K, id: string, record: MutableRecords[K], heads?: readonly string[]): Promise<R<void>> {
    const parent = kind === "settings" ? {} : { parent: parentKey(kind, id) };
    const queued = await queueIn(tx, { kind, id, hlc: record.updated, ...parent, ...(isDeleted(kind, record) ? {} : { value: forSending(kind, record) }), ...(heads === undefined ? {} : { heads }) });
    return !queued.ok || kind !== "runRecord" || isDeleted(kind, record) ? queued : placeRunIn(tx, id);
  }
  /** Queues an entry of a run. The caller then settles where the run's entries wait (`placeRunIn`). */
  function queueRunEventIn(tx: IDBTransaction, event: RunEvent): Promise<R<void>> {
    return queueIn(tx, { kind: "runEvent", id: event.id, hlc: event.hlc, parent: parentKey("runRecord", event.runId), value: event });
  }
  function queueCellEventIn(tx: IDBTransaction, event: CellEvent): Promise<R<void>> {
    return queueIn(tx, { kind: "cellEvent", id: event.id, hlc: event.hlc, parent: parentKey("cellRecord", event.cellId), value: event });
  }

  /**
   * Stores a version this device makes of a record as it stands, under a fresh stamp, and queues it
   * (sync.md 9.1 and 9.4). It sets and removes no field, so no merge anywhere comes out differently.
   */
  async function republishIn<K extends MutableKind>(tx: IDBTransaction, kind: K, id: string, record: MutableRecords[K], heads?: readonly string[]): Promise<R<MutableRecords[K]>> {
    const stamp = await stampIn(tx, nowMs());
    if (!stamp.ok) return stamp;
    const next = republished(kind, record, stamp.value);
    const { store, problems } = MUTABLE[kind];
    const bad = problems(next);
    if (bad.length > 0) return fail({ code: "invalid-input", store, problems: bad });
    await putRecordIn(tx, kind, next);
    const queued = await queueRecordIn(tx, kind, id, next, heads);
    return queued.ok ? ok(next) : queued;
  }

  /** The tombstone of a deleted record, under a fresh stamp, stored and queued. */
  async function deleteAgainIn(tx: IDBTransaction, kind: TombstoneKind, id: string): Promise<R<MutableRecords[TombstoneKind]>> {
    const updated = await stampIn(tx, nowMs());
    if (!updated.ok) return updated;
    const tombstone = tombstoneOf(kind, id, updated.value);
    await putRecordIn(tx, kind, tombstone);
    const queued = await queueRecordIn(tx, kind, id, tombstone);
    return queued.ok ? ok(tombstone) : queued;
  }

  /** Deletes a record: its tombstone under a fresh stamp. One already deleted keeps the tombstone it has. */
  async function deleteIn<K extends "runRecord" | "cellRecord" | "reminder">(tx: IDBTransaction, kind: K, id: string): Promise<R<MutableRecords[K]>> {
    const { store, problems, decode } = MUTABLE[kind];
    const existing = await getOne(tx, store, id, decode);
    if (!existing.ok) return existing;
    let tombstone = existing.value;
    if (tombstone === undefined || !isTombstone(tombstone)) {
      const updated = await stampIn(tx, nowMs());
      if (!updated.ok) return updated;
      tombstone = tombstoneOf(kind, id, updated.value);
      const bad = problems(tombstone);
      if (bad.length > 0) return fail({ code: "invalid-input", store, problems: bad });
      await putRecordIn(tx, kind, tombstone);
      await purgeIn(tx, kind, id);
      const queued = await queueRecordIn(tx, kind, id, tombstone);
      if (!queued.ok) return queued;
    }
    await purgeIn(tx, kind, id);
    return ok(tombstone);
  }

  /**
   * Merges a record from outside this device's own writes with the stored one, field by field, a
   * tombstone final (sync.md 4.4). Not written when the stored one already holds all of it. When the
   * result is a tombstone, what belonged to the record leaves the device.
   *
   * On a device that syncs, what an import changed is stored and sent as a version of this device's
   * own, a deletion too, since the merge's stamp can already stand for another body (sync.md 9.1).
   * What a pull brought is never sent back.
   */
  async function mergeIn<K extends MutableKind>(tx: IDBTransaction, kind: K, record: MutableRecords[K], source: "pull" | "import" = "import"): Promise<R<{ readonly written: boolean; readonly record: MutableRecords[K] }>> {
    const { store, problems, decode } = MUTABLE[kind];
    const id = recordId(kind, record);
    const existing = await getOne(tx, store, id, decode);
    if (!existing.ok) return existing;
    const stored = existing.value;
    // Merged with itself, a tombstone takes the one form it has.
    const merged = stored !== undefined ? mergeRecords(kind, stored, record, source)
      : isDeleted(kind, record) ? mergeRecords(kind, record, record, source)
      : source === "pull" ? fromPull(kind, record) : record;
    const queueing = source === "import" ? await queueingIn(tx) : ok(false);
    if (!queueing.ok) return queueing;
    const changed = stored === undefined || !sameFields(kind, stored, merged);
    const written = changed || (!queueing.value && stored.updated !== merged.updated);
    let result = merged;
    if (written) {
      const bad = problems(merged);
      if (bad.length > 0) return fail({ code: "invalid-input", store, problems: bad });
      const observed = await observeIn(tx, merged.updated);
      if (!observed.ok) return observed;
      if (queueing.value && kind !== "settings" && isDeleted(kind, merged)) {
        const deleted = await deleteAgainIn(tx, kind, id);
        if (!deleted.ok) return deleted;
        result = deleted.value as MutableRecords[K];
      } else if (queueing.value) {
        const sent = await republishIn(tx, kind, id, merged);
        if (!sent.ok) return sent;
        result = sent.value;
      } else await putRecordIn(tx, kind, merged);
    }
    if (kind !== "settings" && isDeleted(kind, merged)) await purgeIn(tx, kind, id);
    return ok({ written, record: written ? result : (stored ?? merged) });
  }

  async function saveFormIn<K extends "cellRecord" | "reminder">(tx: IDBTransaction, kind: K, id: string, next: Omit<MutableRecords[K], "updated">, base?: MutableRecords[K]): Promise<R<{ readonly written: boolean; readonly record: MutableRecords[K] }>> {
    const existing = await getOne(tx, MUTABLE[kind].store, id, MUTABLE[kind].decode);
    if (!existing.ok) return existing;
    const stored = existing.value;
    if (stored !== undefined && (isTombstone(stored) || base === undefined || !sameFields(kind, stored, base))) return ok({ written: false, record: stored });
    const put = await changeIn(tx, kind, id, stored, formChange(kind, stored, next));
    return put.ok ? ok({ written: true, record: put.value }) : put;
  }

  /** The device record, created on first use with a fresh random id. */
  async function deviceIn(tx: IDBTransaction): Promise<R<DeviceMeta>> {
    const existing = await getOne(tx, "device", DEVICE_KEY, asDevice);
    if (!existing.ok) return existing;
    if (existing.value !== undefined) return ok(existing.value);
    const id = newDeviceId(randomBytes(DEVICE_ID_RANDOM_BYTES));
    if (!id.ok) return fail({ code: "clock", message: id.error.code });
    const meta: DeviceMeta = { deviceId: id.value };
    await request(tx.objectStore("device").put(wrap(meta), DEVICE_KEY));
    return ok(meta);
  }

  /** Advances the stored clock past `stamp` (observeHlc), when it is not already past it. */
  async function observeIn(tx: IDBTransaction, stamp: Hlc): Promise<R<void>> {
    const meta = await deviceIn(tx);
    if (!meta.ok) return meta;
    const last = meta.value.lastHlc;
    if (last !== undefined && last > stamp) return ok(undefined);
    const next = observeHlc(last, stamp, nowMs(), meta.value.deviceId);
    if (!next.ok) return fail({ code: "clock", message: next.error.code });
    await request(tx.objectStore("device").put(wrap({ ...meta.value, lastHlc: next.value }), DEVICE_KEY));
    return ok(undefined);
  }

  /** The next stamp from `nextHlc` on the last stamp this device issued or observed, persisted. */
  async function stampIn(tx: IDBTransaction, ms: number): Promise<R<Hlc>> {
    const meta = await deviceIn(tx);
    if (!meta.ok) return meta;
    const next = nextHlc(meta.value.lastHlc, ms, meta.value.deviceId);
    if (!next.ok) return fail({ code: "clock", message: next.error.code });
    await request(tx.objectStore("device").put(wrap({ ...meta.value, lastHlc: next.value }), DEVICE_KEY));
    return ok(next.value);
  }

  /** Puts an event unless one with its id exists; the same event again is harmless (one record). */
  async function putEventIn<T extends { readonly id: string }>(
    tx: IDBTransaction,
    store: "runEvents" | "cellEvents",
    event: T,
    decode: Decoder<T>,
  ): Promise<R<"added" | "present">> {
    const existing = await getOne(tx, store, event.id, decode);
    if (!existing.ok) return existing;
    if (existing.value !== undefined) {
      if (canonicalJson(existing.value) === canonicalJson(event)) return ok("present");
      // A second version that a pull brought is here too (sync.md 3.2).
      const seconds = await secondsIn(tx, store === "runEvents" ? "runEvent" : "cellEvent", event.id);
      if (!seconds.ok) return seconds;
      if (seconds.value.some((second) => canonicalJson(second.event) === canonicalJson(event))) return ok("present");
      return fail({ code: "conflicting-event", store, ids: [event.id] });
    }
    await request(tx.objectStore(store).put(wrap(event)));
    return ok("added");
  }

  /**
   * Last write wins by `updated`; a stored record with an equal or later stamp is kept. Rule 1.3: a
   * tombstone is final. A stored tombstone is never replaced by a record that is not deleted, and a
   * tombstone replaces a record that is not deleted whatever the stamps, so every device ends with
   * the tombstone. Between two tombstones the stamp decides.
   */
  async function putLatestIn<T extends { readonly updated: Hlc }>(
    tx: IDBTransaction,
    store: StoreName,
    key: IDBValidKey,
    record: T,
    decode: Decoder<T>,
    outOfLineKey = false,
  ): Promise<R<{ readonly written: boolean; readonly record: T }>> {
    const existing = await getOne(tx, store, key, decode);
    if (!existing.ok) return existing;
    const stored = existing.value;
    const keep =
      stored !== undefined &&
      (isTombstone(stored) === isTombstone(record) ? stored.updated >= record.updated : isTombstone(stored));
    if (stored !== undefined && keep) return ok({ written: false, record: stored });
    const objectStore = tx.objectStore(store);
    await request(outOfLineKey ? objectStore.put(wrap(record), key) : objectStore.put(wrap(record)));
    const observed = await observeIn(tx, record.updated);
    if (!observed.ok) return observed;
    return ok({ written: true, record });
  }

  /** True when the run, or the cell, has a stored tombstone. */
  async function runDeletedIn(tx: IDBTransaction, runId: string): Promise<R<boolean>> {
    const record = await getOne(tx, "runRecords", runId, asRunRecord);
    return record.ok ? ok(isTombstone(record.value)) : record;
  }
  async function cellDeletedIn(tx: IDBTransaction, cellId: string): Promise<R<boolean>> {
    const record = await getOne(tx, "cellRecords", cellId, asCellRecord);
    return record.ok ? ok(isTombstone(record.value)) : record;
  }

  /** The other versions of an event that a pull brought, or of every event of a kind (sync.md 3.2). */
  async function secondsIn(tx: IDBTransaction, kind: SecondVersion["kind"], id?: string): Promise<R<SecondVersion[]>> {
    const all = await getAll(tx, "secondVersions", asOwn<SecondVersion>, id === undefined ? undefined : { name: "record", key: [kind, id] });
    return all.ok ? ok(all.value.filter((second) => second.kind === kind)) : all;
  }

  /** A run's entries, second versions included, which the fold reads and lists. */
  async function eventsIn(tx: IDBTransaction, runId: string): Promise<R<RunEvent[]>> {
    const events = await getAll(tx, "runEvents", asRunEvent, { name: "runId", key: runId });
    if (!events.ok) return events;
    const seconds = await getAll(tx, "secondVersions", asOwn<SecondVersion>, { name: "parent", key: parentKey("runRecord", runId) });
    return seconds.ok ? ok([...events.value, ...seconds.value.flatMap((second) => (second.kind === "runEvent" ? [second.event] : []))]) : seconds;
  }
  async function allRunEventsIn(tx: IDBTransaction): Promise<R<RunEvent[]>> {
    const events = await getAll(tx, "runEvents", asRunEvent);
    if (!events.ok) return events;
    const seconds = await secondsIn(tx, "runEvent");
    return seconds.ok ? ok([...events.value, ...seconds.value.map((second) => second.event as RunEvent)]) : seconds;
  }
  async function allCellEventsIn(tx: IDBTransaction): Promise<R<CellEvent[]>> {
    const events = await getAll(tx, "cellEvents", asCellEvent);
    if (!events.ok) return events;
    const seconds = await secondsIn(tx, "cellEvent");
    return seconds.ok ? ok([...events.value, ...seconds.value.map((second) => second.event as CellEvent)]) : seconds;
  }

  async function marksIn(tx: IDBTransaction, runId: string): Promise<R<RunMarks>> {
    const marks = await getOne(tx, "runMarks", runId, asOwn<RunMarks>);
    return marks.ok ? ok(marks.value ?? { runId, arriving: [], arrived: [], foreign: [] }) : marks;
  }
  function saysNothing(marks: RunMarks): boolean {
    return marks.headerless !== true && marks.headerTold !== true && (marks.awaited ?? []).length === 0 && [marks.arriving, marks.arrived, marks.foreign].every((list) => list.length === 0);
  }
  async function putMarksIn(tx: IDBTransaction, marks: RunMarks): Promise<void> {
    const store = tx.objectStore("runMarks");
    if (saysNothing(marks)) await request(store.delete(marks.runId));
    else await request(store.put(wrap(marks)));
  }

  /**
   * Why each run that is not whole here is not, where its entries do not show it (sync.md 7.6 and
   * 8.6): an entry of it is held, the pull that brings it goes on, nothing vouches for an entry of
   * version 0.1.0, or nothing here says which unit it is of. With `runId`, that run's alone.
   */
  async function holdsIn(tx: IDBTransaction, runId?: string): Promise<R<readonly RunHold[]>> {
    const parts = await partsIn(tx, runId);
    if (!parts.ok) return parts;
    // A deletion that is held says that the run is gone, though it cannot be applied yet.
    const holds = parts.value.map(({ runId: id, held, headers, arriving, awaited, uncovered, headerless }): RunHold => ({ runId: id, held: [...new Set([...held, ...headers.filter(({ deleted }) => deleted)].map((change) => change.id))], arriving: arriving.length > 0 || awaited.length > 0, uncovered, headerless }));
    return ok(holds.filter((hold) => hold.arriving || hold.headerless || hold.held.length > 0 || hold.uncovered.length > 0));
  }

  /** Of the entries that records named, those that have not come here. One that is held says so itself. */
  async function missingIn(tx: IDBTransaction, awaited: readonly AwaitedEntries[], held: readonly HeldChange[] = []): Promise<readonly AwaitedEntries[]> {
    const missing: AwaitedEntries[] = [];
    for (const { accountId, ids } of awaited) {
      const left: string[] = [];
      for (const id of ids) if (!held.some((change) => change.id === id) && (await request(tx.objectStore("runEvents").getKey(id))) === undefined) left.push(id);
      if (left.length > 0) missing.push({ accountId, ids: left });
    }
    return missing;
  }

  /** What this device has word of for each run and does not hold in it, whichever store says so, and from which accounts. */
  async function partsIn(tx: IDBTransaction, runId?: string): Promise<R<readonly RunParts[]>> {
    const only = runId === undefined ? undefined : parentKey("runRecord", runId);
    const heldAll = await getAll(tx, "held", asOwn<HeldChange>, only === undefined ? undefined : { name: "parent", key: only });
    if (!heldAll.ok) return heldAll;
    const marksAll = runId === undefined ? await getAll(tx, "runMarks", asOwn<RunMarks>) : await marksIn(tx, runId);
    if (!marksAll.ok) return marksAll;
    const secondsAll = await getAll(tx, "secondVersions", asOwn<SecondVersion>, only === undefined ? undefined : { name: "parent", key: only });
    if (!secondsAll.ok) return secondsAll;
    const marks = new Map((Array.isArray(marksAll.value) ? marksAll.value : [marksAll.value]).filter((mark) => !saysNothing(mark)).map((mark) => [mark.runId, mark]));
    const byRun = <T extends { readonly parent?: ParentKey }>(entries: readonly T[]) => {
      const lists = new Map<string, T[]>();
      for (const entry of entries) {
        if (entry.parent?.startsWith("runRecord:") !== true) continue;
        const run = entry.parent.slice("runRecord:".length);
        lists.set(run, [...(lists.get(run) ?? []), entry]);
      }
      return lists;
    };
    const [held, seconds] = [byRun(heldAll.value), byRun(secondsAll.value)];
    const parts: RunParts[] = [];
    for (const id of new Set([...marks.keys(), ...held.keys(), ...seconds.keys()])) {
      const mark = marks.get(id);
      const heldHere = held.get(id) ?? [];
      const headers = heldHere.filter((change) => change.kind === "runRecord");
      let headerless = false;
      if (headers.length > 0 || mark?.headerless === true || mark?.headerTold === true) {
        const record = await getOne(tx, "runRecords", id, asRunRecord);
        if (!record.ok) return record;
        const named = record.value?.header.unitSerial.trim();
        const namedAt = record.value === undefined ? undefined : fieldStampsOf("runRecord", record.value).get("header.unitSerial");
        headerless = record.value === undefined || (mark?.headerTold === true && !namesUnit(record.value))
          // One this build cannot read, or that names another unit, can hold a later serial than the one here.
          || headers.some((change) => !change.deleted && (namedAt === undefined || change.hlc >= namedAt) && serialHeld(change) !== named);
      }
      const foreign = new Set(mark?.foreign ?? []);
      const events = foreign.size === 0 ? ok<RunEvent[]>([]) : await eventsIn(tx, id);
      if (!events.ok) return events;
      parts.push({
        runId: id,
        held: heldHere.filter((change) => change.kind === "runEvent"),
        headers,
        arriving: mark?.arriving ?? [],
        awaited: await missingIn(tx, mark?.awaited ?? [], heldHere),
        uncovered: uncoveredEntries(events.value).filter((event) => foreign.has(event)),
        headerless,
        seconds: seconds.get(id) ?? [],
      });
    }
    return ok(parts);
  }

  /**
   * Puts the entries of a run that wait to be sent where they belong (sync.md 9.1). While another
   * account has more of the run than this device, as after a pull from it that was cut off, a device
   * that took these entries from this account could not tell that they are a part. Nor could it with the
   * run's record alone, which can name another unit than the one there. So they are listed
   * as not sent, and go to the outbox once the run is whole here. What this account's own server has
   * yet to bring here, it brings to every device.
   */
  async function placeRunIn(tx: IDBTransaction, runId: string): Promise<R<void>> {
    const state = await stateIn(tx);
    if (!state.ok) return state;
    if (state.value?.step !== "push") return ok(undefined);
    const { accountId } = state.value;
    const parts = await partsIn(tx, runId);
    if (!parts.ok) return parts;
    const elsewhere = (entries: readonly { readonly accounts: readonly string[] }[]) => entries.some(({ accounts }) => !accounts.includes(accountId));
    const isPart = parts.value.some((part) => [...part.arriving, ...part.awaited].some((more) => more.accountId !== accountId) || elsewhere(part.held) || elsewhere(part.headers) || elsewhere(part.seconds));
    const [from, to] = [tx.objectStore(isPart ? "outbox" : "unsent"), tx.objectStore(isPart ? "unsent" : "outbox")];
    for (const key of await request(from.index("parent").getAllKeys(parentKey("runRecord", runId)))) {
      const entry = asOwn<{ readonly value: OutboxEntry | UnsentEntry }>(await request(from.get(key)))?.value;
      if (entry === undefined || ("deleted" in entry && entry.deleted) || (!isPart && !("reason" in entry && entry.reason === "partial"))) continue;
      if (entry.kind === "runRecord" && !isPart) {
        // As it is now, whatever came to it meanwhile. It goes before the run's entries (section 9.2).
        await request(from.delete(key));
        const record = await getOne(tx, "runRecords", runId, asRunRecord);
        if (!record.ok) return record;
        const sent = record.value === undefined || isTombstone(record.value) ? ok(undefined) : await republishIn(tx, "runRecord", runId, record.value);
        if (!sent.ok) return sent;
        continue;
      }
      if (entry.kind === "runRecord") {
        await request(from.delete(key));
        const { kind, id, hlc, parent } = entry;
        const bytes = "body" in entry && entry.body !== null ? new TextEncoder().encode(entry.body).length : 0;
        await request(to.put(wrap({ kind, id, hlc, bytes, reason: "partial", ...(parent === undefined ? {} : { parent }) } satisfies UnsentEntry)));
        continue;
      }
      if (entry.kind !== "runEvent") continue;
      const stored = await getOne(tx, "runEvents", entry.id, asRunEvent);
      if (!stored.ok) return stored;
      await request(from.delete(key));
      if (stored.value === undefined) continue;
      if (isPart) {
        const { kind, id, hlc, parent } = entry;
        const bytes = "body" in entry && entry.body !== null ? new TextEncoder().encode(entry.body).length : 0;
        await request(to.put(wrap({ kind, id, hlc, bytes, reason: "partial", ...(parent === undefined ? {} : { parent }) } satisfies UnsentEntry)));
      } else {
        const queued = await queueRunEventIn(tx, stored.value);
        if (!queued.ok) return queued;
      }
    }
    return ok(undefined);
  }

  /**
   * Links the entries of version 0.1.0 that this device recorded or took from a file, and that
   * nothing covers, before they are first sent (sync.md 8.4). Entries that only a pull brought stay
   * as they are: this device's copy of that run may be the partial one. Nothing for a run with none.
   */
  async function linkRunIn(tx: IDBTransaction, runId: string): Promise<R<readonly RunEvent[]>> {
    const events = await eventsIn(tx, runId);
    if (!events.ok) return events;
    const uncovered = uncoveredEntries(events.value);
    if (uncovered.length === 0) return ok([]);
    const marks = await marksIn(tx, runId);
    if (!marks.ok) return marks;
    const ids = uncovered.filter((id) => !marks.value.foreign.includes(id));
    const contexts: { now: string; hlc: Hlc; newId: string }[] = [];
    for (let index = 0; index < linkCount(ids.length); index += 1) {
      const ms = nowMs();
      const hlc = await stampIn(tx, ms);
      if (!hlc.ok) return hlc;
      const id = uuidv7(ms, randomBytes(UUID_RANDOM_BYTES));
      if (!id.ok) return fail({ code: "clock", message: id.error.code });
      contexts.push({ now: new Date(ms).toISOString(), hlc: hlc.value, newId: id.value });
    }
    const links = linkEntries(runId, ids, contexts);
    for (const link of links) {
      const put = await putEventIn(tx, "runEvents", link, asRunEvent);
      if (!put.ok) return put;
    }
    return ok(links);
  }

  /** Deletes a run's drafts that an entry stored meanwhile spent (`draftSpent`), and says how many. */
  async function dropSpentDraftsIn(tx: IDBTransaction, runId: string, events: readonly RunEvent[]): Promise<R<number>> {
    const stored = await getAll(tx, "drafts", asDraft, { name: "runId", key: runId });
    if (!stored.ok) return stored;
    const spent = stored.value.filter((draft) => draftSpent(draft, events));
    for (const draft of spent) await request(tx.objectStore("drafts").delete([draft.runId, draft.stepId]));
    return ok(spent.length);
  }

  /** The stamp of the last work a return on this run was found due after (rule 8.2), if one was. */
  async function returnDueIn(tx: IDBTransaction, runId: string): Promise<R<Hlc | undefined>> {
    const stored = await getOne(tx, "device", returnDueKey(runId), asReturnDue);
    return stored.ok ? ok(stored.value?.lastWorkHlc) : stored;
  }

  /** Keeps that a return is due on this run after the work with this stamp. False when that, or later, was kept already. */
  async function keepReturnDueIn(tx: IDBTransaction, runId: string, lastWorkHlc: Hlc): Promise<R<boolean>> {
    const known = await returnDueIn(tx, runId);
    if (!known.ok) return known;
    if (known.value !== undefined && known.value >= lastWorkHlc) return ok(false);
    await request(tx.objectStore("device").put(wrap({ lastWorkHlc }), returnDueKey(runId)));
    return ok(true);
  }

  /** The diver's idle-gap threshold as stored now, or the default. The same for a command's context and for the check of its event. */
  async function idleGapIn(tx: IDBTransaction): Promise<R<number>> {
    const settings = await getOne(tx, "settings", SETTINGS_KEY, asSettings);
    return settings.ok ? ok(settings.value?.idleGapThresholdSeconds ?? DEFAULT_IDLE_GAP_SECONDS) : settings;
  }

  /** Whether this stamp is of the id this device has now. */
  async function isCurrentIn(tx: IDBTransaction, hlc: Hlc): Promise<R<boolean>> {
    const meta = await deviceIn(tx);
    return meta.ok ? ok(deviceOf(hlc) === meta.value.deviceId) : meta;
  }

  /**
   * Whether an event may be stored on the run as its log, the settings, and the returns found due
   * stand in this transaction. `stale`: the log is no longer the one the event was built from.
   * `return-due`: the event is work, and a return is due first (rule 8.2), which the caller could
   * not know if it fell due, another tab found it due, or the threshold changed, after the command
   * was checked.
   * That a return is due is then kept in the same transaction.
   */
  async function admitIn(tx: IDBTransaction, event: RunEvent, basedOn: RunRevision): Promise<R<"ok" | "stale" | "return-due" | "cells-stale">> {
    const stored = await eventsIn(tx, event.runId);
    if (!stored.ok) return stored;
    if (!isAt(basedOn, stored.value)) return ok("stale");
    if (basedOn.cells !== undefined) {
      const admitted = await admitCellsIn(tx, basedOn.cells);
      if (!admitted.ok || admitted.value !== "ok") return admitted;
    }
    // Section 9.5 of sync.md: once a page showed that this id is another installation's too, nothing
    // more is recorded under it. The command is made again, with the new one.
    const current = await isCurrentIn(tx, event.hlc);
    if (!current.ok) return current;
    if (!current.value) return ok("stale");
    if (event.type === "run.abandoned") return ok("ok");
    // Rule 5.18 for a run that its entries alone show as whole: only a note or an abandonment is
    // recorded on it. The tab reads it again and shows why.
    if (event.type !== "note.added") {
      const holds = await holdsIn(tx, event.runId);
      if (!holds.ok) return holds;
      if (holds.value.length > 0) return ok("stale");
    }
    if (event.type === "run.resumed") return ok("ok");
    const state = foldRun(stored.value);
    const threshold = await idleGapIn(tx);
    if (!threshold.ok) return threshold;
    const kept = await returnDueIn(tx, event.runId);
    if (!kept.ok) return kept;
    if (state === null) return ok("ok");
    // At the event's own time, and by the clock now: the transaction can have waited past the threshold.
    const times = [event.at, new Date(nowMs()).toISOString()];
    if (!times.some((now) => returnGap(state, now, deviceOf(event.hlc) ?? "", threshold.value, kept.value).due)) return ok("ok");
    // Kept with a note too: a note is taken while a return is due, and settles nothing (rule 8.2).
    const noted = await keepReturnDueIn(tx, event.runId, state.lastWorkHlc);
    if (!noted.ok) return noted;
    return ok(event.type === "note.added" ? "ok" : "return-due");
  }

  /** Every cell record and event, second versions included, and what is held. */
  async function cellsIn(tx: IDBTransaction): Promise<R<StoredCells>> {
    const records = await getAll(tx, "cellRecords", asCellRecord);
    if (!records.ok) return records;
    const events = await allCellEventsIn(tx);
    if (!events.ok) return events;
    const held = await getAll(tx, "held", asOwn<HeldChange>);
    return held.ok ? ok({ records: records.value, events: events.value, held: held.value }) : held;
  }

  /** Whether the cells and their events are still the ones that a screen was read from. */
  async function admitCellsIn(tx: IDBTransaction, basedOn: CellsRevision): Promise<R<"ok" | "cells-stale">> {
    const stored = await cellsIn(tx);
    return stored.ok ? ok(basedOn === cellsRevision(stored.value.records, stored.value.events, stored.value.held) ? "ok" : "cells-stale") : stored;
  }

  return {
    putHeaderIn,
    changeIn,
    putRecordIn,
    stateIn,
    queueingIn,
    queueRecordIn,
    queueRunEventIn,
    queueCellEventIn,
    republishIn,
    deleteAgainIn,
    deleteIn,
    mergeIn,
    saveFormIn,
    deviceIn,
    observeIn,
    stampIn,
    putEventIn,
    putLatestIn,
    runDeletedIn,
    cellDeletedIn,
    secondsIn,
    eventsIn,
    allRunEventsIn,
    allCellEventsIn,
    marksIn,
    putMarksIn,
    holdsIn,
    partsIn,
    missingIn,
    placeRunIn,
    linkRunIn,
    dropSpentDraftsIn,
    returnDueIn,
    keepReturnDueIn,
    idleGapIn,
    admitIn,
    isCurrentIn,
    admitCellsIn,
    cellsIn,
  };
}
