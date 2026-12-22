/**
 * The repository the app calls: run events and records, cell events and records, reminders, drafts, settings,
 * the device id, the device clock, export, and import. Every read is validated; a malformed or
 * newer-version record is reported as a typed error and left untouched. See documentation/storage.md.
 *
 * Time and randomness are injected, so tests are deterministic and the engine stays pure.
 */
import type { CellEvent, CellRecord } from "../engine/cells/types";
import type { ReminderRecord } from "../engine/reminders/types";
import type { CommandContext, Hlc, Result, RunEvent, RunHeader, RunRecord, RunState } from "../engine";
import { canonicalJson, compareInstants, deviceOf, foldRun, newDeviceId, nextHlc, observeHlc, progress, returnGap, runOutcome, runStanding, uuidv7 } from "../engine";
import { DEVICE_ID_RANDOM_BYTES, UUID_RANDOM_BYTES } from "../engine";
import {
  asCellEvent,
  asCellRecord,
  asDevice,
  asDraft,
  asReminder,
  asReturnDue,
  asRunEvent,
  asRunRecord,
  asSettings,
  cellEventProblems,
  cellRecordProblems,
  draftProblems,
  isObject,
  reminderProblems,
  runEventProblems,
  runRecordProblems,
  settingsProblems,
} from "./codec";
import { applyChange, changeBetween, formChange, mergeRecords, sameFields, tombstoneOf } from "./merge";
import type { FieldChange, MutableKind, MutableRecords } from "./merge";
import { futureStamps, futureStampsError, parseExport, runsToCsv } from "./exportFormat";
import { inTransaction, openDatabase, request, toStorageError } from "./idb";
import { DATABASE_NAME, DATABASE_VERSION, DEVICE_KEY, RECORD_VERSION, SETTINGS_KEY, STORES, upgrade } from "./schema";
import type { Envelope } from "./schema";
import type { AppendOutcome, ContentLookup, RunRevision, DeviceMeta, ExportDocument, ImportOptions, ImportReport, RunSummary, Settings, SettingsChange, StepDraft, StorageError, StoredRecords, StoreName } from "./types";
import { EXPORT_FORMAT, EXPORT_VERSION } from "./types";

export interface RepositoryOptions {
  readonly indexedDB: IDBFactory;
  /** Database name; tests use a fresh one each. */
  readonly name?: string;
  /** The device wall clock in Unix milliseconds. */
  readonly nowMs: () => number;
  /** Cryptographic random bytes of the given length. */
  readonly randomBytes: (length: number) => Uint8Array;
  readonly contentFor: ContentLookup;
}

/** What a form edits of a cell or a reminder: everything but the id, the stamps, and the deletion. */
export type CellFields = Omit<CellRecord, "id" | "updated" | "deleted" | "fieldStamps">;
export type ReminderFields = Omit<ReminderRecord, "id" | "updated" | "deleted" | "fieldStamps">;

type R<T> = Result<T, StorageError>;
type Decoder<T> = (value: unknown) => T | undefined;

const ok = <T>(value: T): R<T> => ({ ok: true, value });
const fail = <T>(error: StorageError): R<T> => ({ ok: false, error });

function wrap(value: unknown): Envelope {
  return { v: RECORD_VERSION, value };
}

function keyText(key: IDBValidKey): string {
  return typeof key === "string" ? key : JSON.stringify(key);
}

/** Decodes stored envelopes; any malformed or newer record fails the whole read, naming its keys. */
function decodeAll<T>(store: StoreName, raws: readonly unknown[], keys: readonly IDBValidKey[], decode: Decoder<T>): R<T[]> {
  const values: T[] = [];
  const invalid: string[] = [];
  const newer: string[] = [];
  raws.forEach((raw, index) => {
    const key = keyText(keys[index] ?? index);
    if (!isObject(raw) || typeof raw.v !== "number" || !Number.isInteger(raw.v) || raw.v < 1) {
      invalid.push(key);
      return;
    }
    if (raw.v > RECORD_VERSION) {
      newer.push(key);
      return;
    }
    const value = decode(raw.value);
    if (value === undefined) invalid.push(key);
    else values.push(value);
  });
  if (invalid.length > 0) return fail({ code: "invalid-record", store, keys: invalid });
  if (newer.length > 0) return fail({ code: "newer-record", store, keys: newer });
  return ok(values);
}

async function getOne<T>(tx: IDBTransaction, store: StoreName, key: IDBValidKey, decode: Decoder<T>): Promise<R<T | undefined>> {
  const raw: unknown = await request(tx.objectStore(store).get(key));
  if (raw === undefined) return ok(undefined);
  const decoded = decodeAll(store, [raw], [key], decode);
  return decoded.ok ? ok(decoded.value[0]) : decoded;
}

async function getAll<T>(tx: IDBTransaction, store: StoreName, decode: Decoder<T>, index?: { name: string; key: IDBValidKey }): Promise<R<T[]>> {
  const source = index === undefined ? tx.objectStore(store) : tx.objectStore(store).index(index.name);
  const range = index?.key;
  const raws: unknown[] = await request(source.getAll(range));
  const keys = await request(source.getAllKeys(range));
  return decodeAll(store, raws, keys, decode);
}

/** True for a run or cell record that is a tombstone. */
function isTombstone(record: object | undefined): boolean {
  return record !== undefined && "deleted" in record && record.deleted === true;
}

/** Deletes every record an index holds under a key: a run's events or drafts, a cell's events. */
async function deleteByIndex(tx: IDBTransaction, store: StoreName, index: string, key: string): Promise<void> {
  const keys = await request(tx.objectStore(store).index(index).getAllKeys(key));
  for (const primary of keys) await request(tx.objectStore(store).delete(primary));
}

/** Rule 1.3: a deleted run keeps only its tombstone. Its events and drafts leave the device. */
async function purgeRun(tx: IDBTransaction, runId: string): Promise<void> {
  await deleteByIndex(tx, "runEvents", "runId", runId);
  await deleteByIndex(tx, "drafts", "runId", runId);
  await request(tx.objectStore("device").delete(returnDueKey(runId)));
}

/** Where each kind of mutable record is stored, and how one is checked. */
const MUTABLE: { readonly [K in MutableKind]: { readonly store: StoreName; readonly problems: (value: unknown) => readonly string[]; readonly decode: Decoder<MutableRecords[K]> } } = {
  runRecord: { store: "runRecords", problems: runRecordProblems, decode: asRunRecord },
  cellRecord: { store: "cellRecords", problems: cellRecordProblems, decode: asCellRecord },
  reminder: { store: "reminders", problems: reminderProblems, decode: asReminder },
  settings: { store: "settings", problems: settingsProblems, decode: asSettings },
};

const RETURN_DUE_PREFIX = "return-due:";

/** Where the device store keeps that a return is due on a run (engine.md 8.2), beside the device record. */
function returnDueKey(runId: string): string {
  return `${RETURN_DUE_PREFIX}${runId}`;
}

/** Rule 1.3: a deleted cell keeps only its tombstone. Its events leave the device. */
async function purgeCell(tx: IDBTransaction, cellId: string): Promise<void> {
  await deleteByIndex(tx, "cellEvents", "cellId", cellId);
}

/** The steps whose typed values an event spends: a completion's own, and those a reopening names in `alsoReopened` (rule 8.7). */
function stepsSpentBy(event: RunEvent): readonly string[] {
  if (event.type === "step.completed") return [event.stepId];
  return event.type === "step.reopened" ? (event.alsoReopened ?? []) : [];
}

/**
 * The ids of the events of a run that spend what was typed for a step (`stepsSpentBy`). Ids, not a
 * count: a writer has seen every such event only when it has seen each of these, whatever their
 * stamps, and a list that holds an event twice, as an export may, or another event in its place,
 * must not pass for it.
 */
function spendingIds(events: readonly RunEvent[], stepId: string): ReadonlySet<string> {
  return new Set(events.filter((event) => stepsSpentBy(event).includes(stepId)).map((event) => event.id));
}

/**
 * Whether a draft is spent: the run's log holds an event that spends what is typed for its step
 * (`stepsSpentBy`) and that the draft does not name in `seen`, so whoever typed it had not heard of
 * that event. A completion recorded the values; a reopening of an earlier step took the unit apart
 * (rule 8.7), so what was typed for a later one no longer describes it. The step then asks for
 * fresh values.
 *
 * Judged by what the draft's writer had seen and never by stamps. A stamp is taken before the write
 * it goes with, so a draft can carry a later one than an event it was typed before. A draft with no
 * `seen`, as 0.1.0 wrote, cannot show that it was typed after such an event, so any one spends it.
 */
function draftSpent(draft: StepDraft, events: readonly RunEvent[]): boolean {
  const seen = new Set(draft.seen ?? []);
  return [...spendingIds(events, draft.stepId)].some((id) => !seen.has(id));
}

function invalidInput<T>(store: StoreName, problems: readonly string[]): R<T> | undefined {
  return problems.length > 0 ? fail({ code: "invalid-input", store, problems }) : undefined;
}

/** Opens (and creates or upgrades) the database. A database from a newer app is a typed error. */
export async function openRepository(options: RepositoryOptions): Promise<R<Repository>> {
  let db: IDBDatabase;
  try {
    db = await openDatabase({ factory: options.indexedDB, name: options.name ?? DATABASE_NAME, version: DATABASE_VERSION, upgrade });
  } catch (cause) {
    const name = typeof cause === "object" && cause !== null && "name" in cause ? String(cause.name) : "";
    if (name === "VersionError") return fail({ code: "newer-database", version: DATABASE_VERSION });
    return fail(toStorageError(cause));
  }
  return ok(createRepository(db, options));
}

export type Repository = ReturnType<typeof createRepository>;

function createRepository(db: IDBDatabase, options: RepositoryOptions) {
  const { nowMs, randomBytes, contentFor } = options;

  /** A run's header with these fields over the stored one, under a fresh stamp. */
  async function putHeaderIn(tx: IDBTransaction, runId: string, stored: RunRecord | undefined, changes: Partial<RunHeader>): Promise<R<void>> {
    const header: RunHeader = { diver: "", unitSerial: "", location: "", buddy: "", ...stored?.header };
    const next = { ...(stored ?? { id: runId, deleted: false }), header: { ...header, ...changes } };
    const put = await changeIn(tx, "runRecord", runId, stored, changeBetween("runRecord", stored, next));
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
    return ok(record);
  }

  async function putRecordIn<K extends MutableKind>(tx: IDBTransaction, kind: K, record: MutableRecords[K]): Promise<void> {
    const objectStore = tx.objectStore(MUTABLE[kind].store);
    await request(kind === "settings" ? objectStore.put(wrap(record), SETTINGS_KEY) : objectStore.put(wrap(record)));
  }

  /** What a deleted record leaves on the device: its tombstone, and nothing that belonged to it (rule 1.3). */
  async function purgeIn(tx: IDBTransaction, kind: MutableKind, id: string): Promise<void> {
    if (kind === "runRecord") await purgeRun(tx, id);
    if (kind === "cellRecord") await purgeCell(tx, id);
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
    }
    await purgeIn(tx, kind, id);
    return ok(tombstone);
  }

  /**
   * Merges a record from outside this device's own writes with the stored one, field by field, a
   * tombstone final (sync.md 4.4). Not written when the stored one already holds all of it. When the
   * result is a tombstone, what belonged to the record leaves the device.
   */
  async function mergeIn<K extends MutableKind>(tx: IDBTransaction, kind: K, record: MutableRecords[K]): Promise<R<{ readonly written: boolean; readonly record: MutableRecords[K] }>> {
    const { store, problems, decode } = MUTABLE[kind];
    const id = "id" in record ? record.id : SETTINGS_KEY;
    const existing = await getOne(tx, store, id, decode);
    if (!existing.ok) return existing;
    const stored = existing.value;
    // Merged with itself, a tombstone takes the one form it has.
    const merged = stored !== undefined ? mergeRecords(kind, stored, record, "import") : isTombstone(record) ? mergeRecords(kind, record, record, "import") : record;
    const written = stored === undefined || stored.updated !== merged.updated || !sameFields(kind, stored, merged);
    if (written) {
      const bad = problems(merged);
      if (bad.length > 0) return fail({ code: "invalid-input", store, problems: bad });
      await putRecordIn(tx, kind, merged);
      const observed = await observeIn(tx, merged.updated);
      if (!observed.ok) return observed;
    }
    if (isTombstone(merged)) await purgeIn(tx, kind, id);
    return ok({ written, record: written ? merged : (stored ?? merged) });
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
    await request(tx.objectStore("device").put(wrap({ deviceId: meta.value.deviceId, lastHlc: next.value }), DEVICE_KEY));
    return ok(undefined);
  }

  /** The next stamp from `nextHlc` on the last stamp this device issued or observed, persisted. */
  async function stampIn(tx: IDBTransaction, ms: number): Promise<R<Hlc>> {
    const meta = await deviceIn(tx);
    if (!meta.ok) return meta;
    const next = nextHlc(meta.value.lastHlc, ms, meta.value.deviceId);
    if (!next.ok) return fail({ code: "clock", message: next.error.code });
    await request(tx.objectStore("device").put(wrap({ deviceId: meta.value.deviceId, lastHlc: next.value }), DEVICE_KEY));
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

  function eventsIn(tx: IDBTransaction, runId: string): Promise<R<RunEvent[]>> {
    return getAll(tx, "runEvents", asRunEvent, { name: "runId", key: runId });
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

  /** The diver's idle-gap threshold as stored now, or the one the caller applies when none is. */
  async function idleGapIn(tx: IDBTransaction, whenNone: number): Promise<R<number>> {
    const settings = await getOne(tx, "settings", SETTINGS_KEY, asSettings);
    return settings.ok ? ok(settings.value?.idleGapThresholdSeconds ?? whenNone) : settings;
  }

  /**
   * Whether an event may be stored on the run as its log, the settings, and the returns found due
   * stand in this transaction. `stale`: the log is no longer the one the event was built from.
   * `return-due`: the event is work, and a return is due first (rule 8.2), which the caller could
   * not know if it fell due, another tab found it due, or the threshold changed, after the command
   * was checked.
   * That a return is due is then kept in the same transaction.
   */
  async function admitIn(tx: IDBTransaction, event: RunEvent, basedOn: RunRevision): Promise<R<"ok" | "stale" | "return-due">> {
    const stored = await eventsIn(tx, event.runId);
    if (!stored.ok) return stored;
    const latest = stored.value.reduce<Hlc>((max, other) => (other.hlc > max ? other.hlc : max), "");
    if (latest !== basedOn.lastHlc || stored.value.length !== basedOn.eventCount) return ok("stale");
    if (event.type === "run.resumed" || event.type === "run.abandoned") return ok("ok");
    const state = foldRun(stored.value);
    const threshold = await idleGapIn(tx, Number.POSITIVE_INFINITY);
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

  const read = <T>(stores: readonly StoreName[], work: (tx: IDBTransaction) => Promise<R<T>>) => inTransaction(db, stores, "readonly", work);
  const write = <T>(stores: readonly StoreName[], work: (tx: IDBTransaction) => Promise<R<T>>) => inTransaction(db, stores, "readwrite", work);

  async function appendEventTo<T extends { readonly id: string; readonly hlc: Hlc }>(
    store: "runEvents" | "cellEvents",
    event: T,
    problems: readonly string[],
    decode: Decoder<T>,
    deleted: (tx: IDBTransaction) => Promise<R<boolean>>,
    admit?: (tx: IDBTransaction) => Promise<R<"ok" | "stale" | "return-due">>,
    added?: (tx: IDBTransaction) => Promise<void>,
  ): Promise<R<AppendOutcome>> {
    const bad = invalidInput<AppendOutcome>(store, problems);
    if (bad !== undefined) return bad;
    return write(store === "runEvents" ? [...STORES] : [store, "runRecords", "cellRecords", "device"], async (tx) => {
      // Rule 1.3: an event for a deleted run or cell is not stored.
      const gone = await deleted(tx);
      if (!gone.ok) return gone;
      if (gone.value) return ok("skipped-deleted" as const);
      // Checked in the same transaction as the write, so no other tab can append in between.
      if (admit !== undefined) {
        const admitted = await admit(tx);
        if (!admitted.ok) return admitted;
        if (admitted.value !== "ok") return ok(admitted.value);
      }
      const put = await putEventIn(tx, store, event, decode);
      if (!put.ok) return put;
      if (put.value === "added" && added !== undefined) await added(tx);
      const observed = await observeIn(tx, event.hlc);
      return observed.ok ? put : observed;
    });
  }

  function summarize(runId: string, events: readonly RunEvent[], record: RunRecord | undefined): RunSummary {
    const state: RunState | null = foldRun(events);
    const base = { runId, eventCount: new Set(events.map((event) => event.id)).size, ...(record === undefined ? {} : { record }) };
    if (state === null) return base;
    const content = contentFor(state.content);
    return {
      ...base,
      started: {
        content: state.content,
        kind: state.kind,
        generation: state.generation,
        ...(state.sectionIds === undefined ? {} : { sectionIds: state.sectionIds }),
        startedAt: state.startedAt,
        status: state.status,
        ...(state.endedAt === undefined ? {} : { endedAt: state.endedAt }),
        ...(content === undefined
          ? {}
          : {
              progress: progress(content.definition, state),
              openSteps: runOutcome(content.definition, content.text, state).kind === "completed-with-open-steps",
            }),
        anomalies: state.anomalies.length,
      },
    };
  }

  return {
    close: (): void => db.close(),

    /** This installation's device id, created once and kept. */
    deviceId: (): Promise<R<string>> =>
      write(["device"], async (tx) => {
        const meta = await deviceIn(tx);
        return meta.ok ? ok(meta.value.deviceId) : meta;
      }),

    /** A new stamp, strictly later than every stamp this device issued or observed (engine.md 5.13). */
    nextStamp: (): Promise<R<Hlc>> => write(["device"], (tx) => stampIn(tx, nowMs())),

    /**
     * Everything a command needs: now, a fresh stamp, a fresh UUIDv7, the idle-gap threshold as
     * stored now (`idleGapSeconds` when none is), and, for a command on a run, the stamp of the last
     * work a return on it was already found due after (engine.md 8.2).
     */
    commandContext: (idleGapSeconds: number, runId?: string): Promise<R<CommandContext>> =>
      write(["device", "settings"], async (tx) => {
        const ms = nowMs();
        const hlc = await stampIn(tx, ms);
        if (!hlc.ok) return hlc;
        const id = uuidv7(ms, randomBytes(UUID_RANDOM_BYTES));
        if (!id.ok) return fail({ code: "clock", message: id.error.code });
        const threshold = await idleGapIn(tx, idleGapSeconds);
        if (!threshold.ok) return threshold;
        const due = runId === undefined ? ok(undefined) : await returnDueIn(tx, runId);
        if (!due.ok) return due;
        return ok({ now: new Date(ms).toISOString(), hlc: hlc.value, newId: id.value, idleGapThresholdSeconds: threshold.value, ...(due.value === undefined ? {} : { returnDueHlc: due.value }) });
      }),

    /**
     * As `commandContext`, for a run's start and what is recorded with it: this many contexts at one
     * moment of the clock, each with a later stamp than the one before. A run being started has no
     * return due.
     */
    startContexts: (count: number, idleGapSeconds: number): Promise<R<readonly CommandContext[]>> =>
      write(["device", "settings"], async (tx) => {
        const ms = nowMs();
        const threshold = await idleGapIn(tx, idleGapSeconds);
        if (!threshold.ok) return threshold;
        const contexts: CommandContext[] = [];
        for (let index = 0; index < count; index += 1) {
          const hlc = await stampIn(tx, ms);
          if (!hlc.ok) return hlc;
          const id = uuidv7(ms, randomBytes(UUID_RANDOM_BYTES));
          if (!id.ok) return fail({ code: "clock", message: id.error.code });
          contexts.push({ now: new Date(ms).toISOString(), hlc: hlc.value, newId: id.value, idleGapThresholdSeconds: threshold.value });
        }
        return ok(contexts);
      }),

    /**
     * Keeps that a return is due on a run after the work with this stamp, until work after it is
     * recorded (engine.md 8.2). It is a fact about this device: it is neither exported nor synced.
     * One entry for each run, so tabs that find different returns due never overwrite each other.
     * False when it was kept already, or the run is deleted.
     */
    keepReturnDue: (runId: string, lastWorkHlc: Hlc): Promise<R<boolean>> =>
      write(["device", "runRecords"], async (tx) => {
        const gone = await runDeletedIn(tx, runId);
        if (!gone.ok) return gone;
        return gone.value ? ok(false) : keepReturnDueIn(tx, runId, lastWorkHlc);
      }),

    /** The returns found due, as `keepReturnDue` stored them: the stamp of the last work then, by run. */
    listReturnsDue: (): Promise<R<Readonly<Record<string, Hlc>>>> =>
      read(["device"], async (tx) => {
        const due: Record<string, Hlc> = {};
        for (const key of await request(tx.objectStore("device").getAllKeys())) {
          if (typeof key !== "string" || !key.startsWith(RETURN_DUE_PREFIX)) continue;
          const runId = key.slice(RETURN_DUE_PREFIX.length);
          const stored = await returnDueIn(tx, runId);
          if (!stored.ok) return stored;
          if (stored.value !== undefined) due[runId] = stored.value;
        }
        return ok(due);
      }),

    /** A fresh UUIDv7, for a new run or cell. */
    newId: (): R<string> => {
      const id = uuidv7(nowMs(), randomBytes(UUID_RANDOM_BYTES));
      return id.ok ? ok(id.value) : fail({ code: "clock", message: id.error.code });
    },

    /**
     * Appends a run event. An event of a deleted run is not stored (engine.md 1.3).
     *
     * With `basedOn`, the revision of the run's log the event was built from (its latest stamp and
     * event count), the event is stored only if the stored log is still at that revision; otherwise
     * nothing is stored and the outcome is `stale`. The count catches an import that added an event
     * stamped before the latest one. A command checked against a tab's copy of the run is so never
     * appended after another tab changed the run, such as completing step 15 with readings from
     * before a recalibration. Whether a return is due first is judged again in the same transaction
     * (`admitIn`); if one is, nothing but that is stored and the outcome is `return-due`.
     *
     * The event also deletes the stored drafts of every step it spends (`stepsSpentBy`): each was
     * typed before the event was in the log. A draft written later by a tab that has not heard of
     * the event is not stored (`writeDraft`). A return, or the run's end, settles a return found due.
     */
    appendEvent: (event: RunEvent, basedOn?: RunRevision): Promise<R<AppendOutcome>> =>
      appendEventTo(
        "runEvents",
        event,
        runEventProblems(event),
        asRunEvent,
        (tx) => runDeletedIn(tx, event.runId),
        basedOn === undefined ? undefined : (tx) => admitIn(tx, event, basedOn),
        async (tx) => {
          for (const stepId of stepsSpentBy(event)) await request(tx.objectStore("drafts").delete([event.runId, stepId]));
          if (event.type === "run.resumed" || event.type === "run.completed" || event.type === "run.abandoned") await request(tx.objectStore("device").delete(returnDueKey(event.runId)));
        },
      ),

    /**
     * Starts a run: its first events (the start, then what the diver acknowledged for it) and its
     * header, all in one transaction or not at all, so a run never stands without an acknowledgement
     * it was started on. `settle` is given everything stored as it stands in this transaction, and
     * returns the header the run starts with, or undefined when what the diver was shown and confirmed
     * (the last build, the cells in service, the unit, and the settings) no longer holds. Then, or when
     * the run exists already, nothing is stored and the outcome is `stale`.
     */
    startRun: async (events: readonly RunEvent[], settle: (stored: StoredRecords) => RunHeader | undefined): Promise<R<"added" | "stale">> => {
      const runId = events[0]?.runId;
      const problems = [...events.flatMap((event) => runEventProblems(event)), ...(runId === undefined || events.some((event) => event.runId !== runId) ? ["events: must be of one run"] : [])];
      if (runId === undefined || problems.length > 0) return fail({ code: "invalid-input", store: "runEvents", problems });
      return write([...STORES], async (tx) => {
        const runEvents = await getAll(tx, "runEvents", asRunEvent);
        if (!runEvents.ok) return runEvents;
        const runRecords = await getAll(tx, "runRecords", asRunRecord);
        if (!runRecords.ok) return runRecords;
        const cellRecords = await getAll(tx, "cellRecords", asCellRecord);
        if (!cellRecords.ok) return cellRecords;
        const cellEvents = await getAll(tx, "cellEvents", asCellEvent);
        if (!cellEvents.ok) return cellEvents;
        const settings = await getOne(tx, "settings", SETTINGS_KEY, asSettings);
        if (!settings.ok) return settings;
        const exists = runEvents.value.some((other) => other.runId === runId) || runRecords.value.some((other) => other.id === runId);
        const header = exists ? undefined : settle({ runEvents: runEvents.value, runRecords: runRecords.value, cellRecords: cellRecords.value, cellEvents: cellEvents.value, ...(settings.value === undefined ? {} : { settings: settings.value }) });
        if (header === undefined) return ok("stale" as const);
        for (const event of events) {
          const put = await putEventIn(tx, "runEvents", event, asRunEvent);
          if (!put.ok) return put;
          const observed = await observeIn(tx, event.hlc);
          if (!observed.ok) return observed;
        }
        const put = await putHeaderIn(tx, runId, undefined, header);
        return put.ok ? ok("added" as const) : put;
      });
    },

    listEvents: (runId: string): Promise<R<RunEvent[]>> => read(["runEvents"], (tx) => eventsIn(tx, runId)),

    /** The run folded from its stored log, or null when the log holds no `run.started`. */
    loadRun: async (runId: string): Promise<R<RunState | null>> => {
      const events = await read(["runEvents"], (tx) => eventsIn(tx, runId));
      return events.ok ? ok(foldRun(events.value)) : events;
    },

    readRunRecord: (id: string): Promise<R<RunRecord | undefined>> => read(["runRecords"], (tx) => getOne(tx, "runRecords", id, asRunRecord)),

    writeRunRecord: async (record: RunRecord): Promise<R<{ readonly written: boolean; readonly record: RunRecord }>> =>
      invalidInput<{ readonly written: boolean; readonly record: RunRecord }>("runRecords", runRecordProblems(record)) ??
      await write(["runRecords", "runEvents", "drafts", "device"], (tx) => mergeIn(tx, "runRecord", record)),

    /**
     * Changes fields of an active run's header, over whatever is stored now and in one transaction,
     * so a field another tab stored since stays. A finished run's record does not change: once the
     * run ended nothing is written, however long ago the change was typed, and the result says so. The
     * same goes for a run whose records do not fit together by now (engine.md 5.17): it only stays or
     * is abandoned.
     */
    changeRunHeader: (runId: string, changes: Partial<RunHeader>): Promise<R<"written" | "ended" | "unresolved" | "deleted">> =>
      write(["runRecords", "runEvents", "drafts", "device"], async (tx) => {
        const record = await getOne(tx, "runRecords", runId, asRunRecord);
        if (!record.ok) return record;
        if (isTombstone(record.value)) return ok("deleted" as const);
        const events = await eventsIn(tx, runId);
        if (!events.ok) return events;
        const state = foldRun(events.value);
        if (state?.status !== "active") return ok("ended" as const);
        if (runStanding(events.value, contentFor(state.content)).kind !== "clear") return ok("unresolved" as const);
        const put = await putHeaderIn(tx, runId, record.value, changes);
        return put.ok ? ok("written" as const) : put;
      }),

    /**
     * Deletes a run (engine.md 1.3): writes its tombstone, with the header emptied, and removes its
     * events and drafts, in one transaction. Deleting a deleted run returns its tombstone unchanged.
     */
    deleteRun: (runId: string): Promise<R<RunRecord>> =>
      write(["runRecords", "runEvents", "drafts", "device"], (tx) => deleteIn(tx, "runRecord", runId)),

    /** Every run, summarized from its log on each read, newest first. */
    listRuns: (): Promise<R<RunSummary[]>> =>
      read(["runEvents", "runRecords"], async (tx) => {
        const events = await getAll(tx, "runEvents", asRunEvent);
        if (!events.ok) return events;
        const records = await getAll(tx, "runRecords", asRunRecord);
        if (!records.ok) return records;
        const byRun = new Map<string, RunEvent[]>();
        for (const event of events.value) byRun.set(event.runId, [...(byRun.get(event.runId) ?? []), event]);
        const ids = new Set([...byRun.keys(), ...records.value.map((record) => record.id)]);
        const summaries = [...ids].map((runId) =>
          summarize(
            runId,
            byRun.get(runId) ?? [],
            records.value.find((record) => record.id === runId),
          ),
        );
        summaries.sort((a, b) => compareInstants(b.started?.startedAt ?? "", a.started?.startedAt ?? "") || (a.runId < b.runId ? -1 : 1));
        return ok(summaries);
      }),

    /** Stores one cell event. An event of a deleted cell is not stored (engine.md 1.3). */
    appendCellEvent: (event: CellEvent): Promise<R<AppendOutcome>> =>
      appendEventTo("cellEvents", event, cellEventProblems(event), asCellEvent, (tx) => cellDeletedIn(tx, event.cellId)),

    /** One cell's events, or every cell event when no id is given. */
    listCellEvents: (cellId?: string): Promise<R<CellEvent[]>> =>
      read(["cellEvents"], (tx) => getAll(tx, "cellEvents", asCellEvent, cellId === undefined ? undefined : { name: "cellId", key: cellId })),

    readCellRecord: (id: string): Promise<R<CellRecord | undefined>> => read(["cellRecords"], (tx) => getOne(tx, "cellRecords", id, asCellRecord)),

    writeCellRecord: async (record: CellRecord): Promise<R<{ readonly written: boolean; readonly record: CellRecord }>> =>
      invalidInput<{ readonly written: boolean; readonly record: CellRecord }>("cellRecords", cellRecordProblems(record)) ??
      await write(["cellRecords", "cellEvents", "device"], (tx) => mergeIn(tx, "cellRecord", record)),

    /**
     * Deletes a cell (engine.md 1.3): writes its tombstone, with its details emptied, and removes
     * its events, in one transaction. Deleting a deleted cell returns its tombstone unchanged.
     */
    deleteCell: (cellId: string): Promise<R<CellRecord>> =>
      write(["cellRecords", "cellEvents", "device"], (tx) => deleteIn(tx, "cellRecord", cellId)),

    listCellRecords: (): Promise<R<CellRecord[]>> => read(["cellRecords"], (tx) => getAll(tx, "cellRecords", asCellRecord)),

    readDraft: (runId: string, stepId: string): Promise<R<StepDraft | undefined>> => read(["drafts"], (tx) => getOne(tx, "drafts", [runId, stepId], asDraft)),

    /** A run's drafts, less any that is spent (`draftSpent`). */
    listDrafts: (runId: string): Promise<R<StepDraft[]>> =>
      read(["drafts", "runEvents"], async (tx) => {
        const drafts = await getAll(tx, "drafts", asDraft, { name: "runId", key: runId });
        if (!drafts.ok) return drafts;
        const events = await eventsIn(tx, runId);
        if (!events.ok) return events;
        return ok(drafts.value.filter((draft) => !draftSpent(draft, events.value)));
      }),

    /**
     * Writes a draft, last write wins by its stamp among drafts that are not spent. Its `seen` names
     * the events that spend the step's typed values in the run's log as the tab held it when the
     * values were typed. When the log holds another one by now (a completion of the step, or a
     * reopening that names it, that the tab had not heard of, from this device or imported), the draft
     * is spent (`draftSpent`) and is not stored.
     */
    writeDraft: async (draft: StepDraft): Promise<R<{ readonly written: boolean; readonly record: StepDraft }>> =>
      invalidInput<{ readonly written: boolean; readonly record: StepDraft }>("drafts", draftProblems(draft)) ??
      await write(["drafts", "runRecords", "runEvents", "device"], async (tx) => {
        // A draft of a deleted run is not stored.
        const gone = await runDeletedIn(tx, draft.runId);
        if (!gone.ok) return gone;
        if (gone.value) return ok({ written: false, record: draft });
        const events = await eventsIn(tx, draft.runId);
        if (!events.ok) return events;
        if (draftSpent(draft, events.value)) return ok({ written: false, record: draft });
        const key = [draft.runId, draft.stepId];
        const stored = await getOne(tx, "drafts", key, asDraft);
        if (!stored.ok) return stored;
        // One an older version left behind never stands in the way, whatever its stamp.
        if (stored.value !== undefined && draftSpent(stored.value, events.value)) await request(tx.objectStore("drafts").delete(key));
        return putLatestIn(tx, "drafts", key, draft, asDraft);
      }),

    /** Removes a draft, for example once its step is completed. Drafts are never part of the run log. */
    deleteDraft: (runId: string, stepId: string): Promise<R<void>> =>
      write(["drafts"], async (tx) => {
        await request(tx.objectStore("drafts").delete([runId, stepId]));
        return ok(undefined);
      }),

    /**
     * Deletes the drafts of these steps that are spent (`draftSpent`), and returns the ones that
     * stay. The run's events are read in the same
     * transaction, so a draft typed after the completion, once the step was reopened, in this tab or
     * another, is never deleted, however late a tab learns of the completion.
     */
    deleteSupersededDrafts: (runId: string, stepIds: readonly string[]): Promise<R<StepDraft[]>> =>
      write(["drafts", "runEvents"], async (tx) => {
        const events = await eventsIn(tx, runId);
        if (!events.ok) return events;
        const kept: StepDraft[] = [];
        for (const stepId of new Set(stepIds)) {
          const draft = await getOne(tx, "drafts", [runId, stepId], asDraft);
          if (!draft.ok) return draft;
          if (draft.value === undefined) continue;
          if (draftSpent(draft.value, events.value)) await request(tx.objectStore("drafts").delete([runId, stepId]));
          else kept.push(draft.value);
        }
        return ok(kept);
      }),

    /** Every stored reminder, tombstones included. */
    listReminders: (): Promise<R<ReminderRecord[]>> => read(["reminders"], (tx) => getAll(tx, "reminders", asReminder)),

    /**
     * Stores a cell's record from a form: a new one, or the fields the diver changed since `base`, the
     * version the form opened with (sync.md 4.3). When the stored version holds another value or stamp
     * by now, because another tab or an import changed it, nothing is written and that version comes
     * back, so a form never puts an older value back over a newer one.
     */
    saveCellRecord: (id: string, fields: CellFields, base?: CellRecord): Promise<R<{ readonly written: boolean; readonly record: CellRecord }>> =>
      write(["cellRecords", "device"], (tx) => saveFormIn(tx, "cellRecord", id, { ...fields, id, deleted: false }, base)),

    /** As `saveCellRecord`, for a reminder. */
    saveReminder: (id: string, fields: ReminderFields, base?: ReminderRecord): Promise<R<{ readonly written: boolean; readonly record: ReminderRecord }>> =>
      write(["reminders", "device"], (tx) => saveFormIn(tx, "reminder", id, { ...fields, id, deleted: false }, base)),

    /** Merges one reminder, as an import merges each. */
    writeReminder: async (record: ReminderRecord): Promise<R<{ readonly written: boolean; readonly record: ReminderRecord }>> =>
      invalidInput<{ readonly written: boolean; readonly record: ReminderRecord }>("reminders", reminderProblems(record)) ??
      await write(["reminders", "device"], (tx) => mergeIn(tx, "reminder", record)),

    /** Deletes a reminder: its tombstone, with the title and notes emptied, so the deletion can sync. */
    deleteReminder: (id: string): Promise<R<ReminderRecord>> =>
      write(["reminders", "device"], (tx) => deleteIn(tx, "reminder", id)),

    readSettings: (): Promise<R<Settings | undefined>> => read(["settings"], (tx) => getOne(tx, "settings", SETTINGS_KEY, asSettings)),

    /**
     * Changes settings: `update` is given the record as stored and names the fields to set or remove,
     * all in one transaction, so a setting that another tab or an import changed meanwhile stays.
     */
    changeSettings: (update: (stored: Settings | undefined) => SettingsChange): Promise<R<Settings>> =>
      write(["settings", "device"], async (tx) => {
        const stored = await getOne(tx, "settings", SETTINGS_KEY, asSettings);
        if (!stored.ok) return stored;
        const change = update(stored.value);
        const next: Record<string, unknown> = { ...stored.value, ...change };
        // A threshold or a signal is a field of its own: one that is not named stays.
        for (const key of ["linearityThresholds", "signals"] as const) if (change[key] !== undefined) next[key] = { ...stored.value?.[key], ...change[key] };
        return changeIn(tx, "settings", SETTINGS_KEY, stored.value, changeBetween("settings", stored.value, next as unknown as Omit<Settings, "updated">));
      }),

    writeSettings: async (settings: Settings): Promise<R<{ readonly written: boolean; readonly record: Settings }>> =>
      invalidInput<{ readonly written: boolean; readonly record: Settings }>("settings", settingsProblems(settings)) ??
      await write(["settings", "device"], (tx) => mergeIn(tx, "settings", settings)),

    /** One versioned JSON document of everything stored, except this device's identity. */
    exportAll: (): Promise<R<ExportDocument>> =>
      write([...STORES], async (tx) => {
        const meta = await deviceIn(tx);
        if (!meta.ok) return meta;
        const runRecords = await getAll(tx, "runRecords", asRunRecord);
        if (!runRecords.ok) return runRecords;
        const runEvents = await getAll(tx, "runEvents", asRunEvent);
        if (!runEvents.ok) return runEvents;
        const cellRecords = await getAll(tx, "cellRecords", asCellRecord);
        if (!cellRecords.ok) return cellRecords;
        const cellEvents = await getAll(tx, "cellEvents", asCellEvent);
        if (!cellEvents.ok) return cellEvents;
        const drafts = await getAll(tx, "drafts", asDraft);
        if (!drafts.ok) return drafts;
        const settings = await getOne(tx, "settings", SETTINGS_KEY, asSettings);
        if (!settings.ok) return settings;
        const reminders = await getAll(tx, "reminders", asReminder);
        if (!reminders.ok) return reminders;
        // Rule 1.3: tombstones travel; nothing else of a deleted run or cell does.
        const deletedRuns = new Set(runRecords.value.filter((record) => record.deleted).map((record) => record.id));
        const deletedCells = new Set(cellRecords.value.filter((record) => record.deleted).map((record) => record.id));
        return ok({
          format: EXPORT_FORMAT,
          version: EXPORT_VERSION,
          exportedAt: new Date(nowMs()).toISOString(),
          sourceDeviceId: meta.value.deviceId,
          runRecords: runRecords.value,
          runEvents: runEvents.value.filter((event) => !deletedRuns.has(event.runId)),
          cellRecords: cellRecords.value,
          cellEvents: cellEvents.value.filter((event) => !deletedCells.has(event.cellId)),
          ...(settings.value === undefined ? {} : { settings: settings.value }),
          drafts: drafts.value.filter((draft) => !deletedRuns.has(draft.runId)),
          reminders: reminders.value,
        });
      }),

    /** CSV of runs: one row per recorded value, as typed, with the formula guard. No row for a deleted run. */
    exportRunsCsv: (): Promise<R<string>> =>
      read(["runEvents", "runRecords"], async (tx) => {
        const events = await getAll(tx, "runEvents", asRunEvent);
        if (!events.ok) return events;
        const records = await getAll(tx, "runRecords", asRunRecord);
        if (!records.ok) return records;
        const deleted = new Set(records.value.filter((record) => record.deleted).map((record) => record.id));
        return ok(runsToCsv(events.value.filter((event) => !deleted.has(event.runId)), contentFor));
      }),

    /**
     * Merges an export document by the engine's rules: records last write wins by their stamp, a
     * tombstone final; events by id. Records go first, so a tombstone in the document removes that
     * run's or cell's events and drafts here, and no event or draft of a deleted run or cell is
     * stored (engine.md 1.3). A document whose latest stamp is more than 24 hours ahead of this
     * device's clock is refused as `future-stamps` before anything is written, unless
     * `allowFutureStamps` is set and it is at most 10 years ahead. All or nothing: any malformed record,
     * conflicting event, or unreadable stored record aborts the import and nothing is written.
     * Afterwards the clock has observed the highest event stamp in the document (engine.md 5.13).
     */
    importAll: async (value: unknown, options: ImportOptions = {}): Promise<R<ImportReport>> => {
      const parsed = parseExport(value);
      if (!parsed.ok) return parsed;
      const doc = parsed.value;
      const ahead = futureStamps(doc, nowMs());
      const refused = futureStampsError(ahead, options.allowFutureStamps === true);
      if (refused !== undefined) return fail(refused);
      return write([...STORES], async (tx) => {
        let eventsAdded = 0;
        let eventsAlreadyPresent = 0;
        let eventsSkippedDeleted = 0;
        let draftsSkippedDeleted = 0;
        let draftsSuperseded = 0;
        let recordsWritten = 0;
        let recordsKept = 0;
        const tally = (result: R<{ readonly written: boolean }>): R<void> => {
          if (!result.ok) return result;
          if (result.value.written) recordsWritten += 1;
          else recordsKept += 1;
          return ok(undefined);
        };
        for (const record of doc.runRecords) {
          const result = tally(await mergeIn(tx, "runRecord", record));
          if (!result.ok) return result;
        }
        for (const record of doc.cellRecords) {
          const result = tally(await mergeIn(tx, "cellRecord", record));
          if (!result.ok) return result;
        }
        for (const record of doc.reminders ?? []) {
          const result = tally(await mergeIn(tx, "reminder", record));
          if (!result.ok) return result;
        }

        const conflicts: string[] = [];
        const count = (put: R<"added" | "present">, id: string): R<void> => {
          if (put.ok) {
            if (put.value === "added") eventsAdded += 1;
            else eventsAlreadyPresent += 1;
            return ok(undefined);
          }
          if (put.error.code !== "conflicting-event") return put;
          conflicts.push(id);
          return ok(undefined);
        };
        for (const event of doc.runEvents) {
          const gone = await runDeletedIn(tx, event.runId);
          if (!gone.ok) return gone;
          if (gone.value) {
            eventsSkippedDeleted += 1;
            continue;
          }
          const result = count(await putEventIn(tx, "runEvents", event, asRunEvent), event.id);
          if (!result.ok) return result;
        }
        if (conflicts.length > 0) return fail({ code: "conflicting-event", store: "runEvents", ids: conflicts.sort() });
        for (const event of doc.cellEvents) {
          const gone = await cellDeletedIn(tx, event.cellId);
          if (!gone.ok) return gone;
          if (gone.value) {
            eventsSkippedDeleted += 1;
            continue;
          }
          const result = count(await putEventIn(tx, "cellEvents", event, asCellEvent), event.id);
          if (!result.ok) return result;
        }
        if (conflicts.length > 0) return fail({ code: "conflicting-event", store: "cellEvents", ids: conflicts.sort() });

        // Drafts are judged against the events as merged. First the ones stored here, which an event
        // this file brought in may spend, so that none of them stands in the way of the file's.
        const eventsByRun = new Map<string, readonly RunEvent[]>();
        for (const runId of new Set([...doc.runEvents.map((event) => event.runId), ...doc.drafts.map((draft) => draft.runId)])) {
          const events = await eventsIn(tx, runId);
          if (!events.ok) return events;
          eventsByRun.set(runId, events.value);
          const stored = await getAll(tx, "drafts", asDraft, { name: "runId", key: runId });
          if (!stored.ok) return stored;
          for (const draft of stored.value) {
            if (!draftSpent(draft, events.value)) continue;
            await request(tx.objectStore("drafts").delete([draft.runId, draft.stepId]));
            draftsSuperseded += 1;
          }
        }
        for (const draft of doc.drafts) {
          const gone = await runDeletedIn(tx, draft.runId);
          if (!gone.ok) return gone;
          if (gone.value) {
            draftsSkippedDeleted += 1;
            continue;
          }
          if (draftSpent(draft, eventsByRun.get(draft.runId) ?? [])) {
            draftsSuperseded += 1;
            continue;
          }
          const result = tally(await putLatestIn(tx, "drafts", [draft.runId, draft.stepId], draft, asDraft));
          if (!result.ok) return result;
        }
        if (doc.settings !== undefined) {
          const result = tally(await mergeIn(tx, "settings", doc.settings));
          if (!result.ok) return result;
        }
        const stamps = [...doc.runEvents, ...doc.cellEvents].map((event) => event.hlc);
        const highest = stamps.reduce<Hlc | undefined>((max, stamp) => (max === undefined || stamp > max ? stamp : max), undefined);
        if (highest !== undefined) {
          const observed = await observeIn(tx, highest);
          if (!observed.ok) return observed;
        }
        return ok({ eventsAdded, eventsAlreadyPresent, eventsSkippedDeleted, draftsSkippedDeleted, draftsSuperseded, recordsWritten, recordsKept, futureStampsAccepted: ahead.count });
      });
    },
  };
}
