/**
 * The repository the app calls: run events and records, cell events and records, reminders, drafts, settings,
 * the device id, the device clock, export, and import. Every read is validated; a malformed or
 * newer-version record is reported as a typed error and left untouched. See documentation/storage.md.
 *
 * Time and randomness are injected, so tests are deterministic and the engine stays pure.
 */
import type { CellEvent, CellRecord } from "../engine/cells/types";
import type { ReminderRecord } from "../engine/reminders/types";
import type { CommandContext, Hlc, Result, RunEvent, RunRecord, RunState } from "../engine";
import { canonicalJson, compareInstants, foldRun, newDeviceId, nextHlc, observeHlc, progress, runOutcome, uuidv7 } from "../engine";
import { DEVICE_ID_RANDOM_BYTES, UUID_RANDOM_BYTES } from "../engine";
import {
  asCellEvent,
  asCellRecord,
  asDevice,
  asDraft,
  asReminder,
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
import { futureStamps, futureStampsError, parseExport, runsToCsv } from "./exportFormat";
import { inTransaction, openDatabase, request, toStorageError } from "./idb";
import { DATABASE_NAME, DATABASE_VERSION, DEVICE_KEY, RECORD_VERSION, SETTINGS_KEY, STORES, upgrade } from "./schema";
import type { Envelope } from "./schema";
import type { AppendOutcome, ContentLookup, RunRevision, DeviceMeta, ExportDocument, ImportOptions, ImportReport, RunSummary, Settings, StepDraft, StorageError, StoreName } from "./types";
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

/** True when `held` holds an id that `seen` lacks. */
function spentUnseen(held: ReadonlySet<string>, seen: Iterable<string>): boolean {
  const known = new Set(seen);
  return [...held].some((id) => !known.has(id));
}

/** The stamp of the latest event that spends what was typed for each step of a run (`stepsSpentBy`). */
function latestSpends(events: readonly RunEvent[]): ReadonlyMap<string, Hlc> {
  const latest = new Map<string, Hlc>();
  for (const event of events) {
    for (const stepId of stepsSpentBy(event)) {
      const seen = latest.get(stepId);
      if (seen === undefined || event.hlc > seen) latest.set(stepId, event.hlc);
    }
  }
  return latest;
}

/**
 * A draft typed before its step's latest completion, or before a reopening of an earlier step
 * that named it (rule 8.7: recalibrating takes the unit apart, so what was typed for a later step
 * no longer describes it). The completion recorded the values, and the runner deletes the draft
 * then (`deleteSupersededDrafts`), so such a draft is spent: the step asks for fresh values. A
 * draft typed after that event is newer and stays.
 */
function supersededDraft(draft: StepDraft, completions: ReadonlyMap<string, Hlc>): boolean {
  const completed = completions.get(draft.stepId);
  return completed !== undefined && completed > draft.updated;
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

  /** Writes a run record by the merge rules; when the stored result is a tombstone, purges the run. */
  async function putRunRecordIn(tx: IDBTransaction, record: RunRecord): Promise<R<{ readonly written: boolean; readonly record: RunRecord }>> {
    const result = await putLatestIn(tx, "runRecords", record.id, record, asRunRecord);
    if (result.ok && result.value.record.deleted) await purgeRun(tx, record.id);
    return result;
  }

  /** Writes a cell record by the merge rules; when the stored result is a tombstone, purges the cell. */
  async function putCellRecordIn(tx: IDBTransaction, record: CellRecord): Promise<R<{ readonly written: boolean; readonly record: CellRecord }>> {
    const result = await putLatestIn(tx, "cellRecords", record.id, record, asCellRecord);
    if (result.ok && result.value.record.deleted) await purgeCell(tx, record.id);
    return result;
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

  /** True when the run's stored log is no longer at `basedOn` (null: a run with no events yet). */
  async function runMovedIn(tx: IDBTransaction, runId: string, basedOn: RunRevision | null): Promise<R<boolean>> {
    const stored = await getAll(tx, "runEvents", asRunEvent, { name: "runId", key: runId });
    if (!stored.ok) return stored;
    if (stored.value.length === 0) return ok(basedOn !== null);
    const latest = stored.value.reduce<Hlc>((max, other) => (other.hlc > max ? other.hlc : max), stored.value[0]?.hlc ?? "");
    return ok(basedOn === null || latest !== basedOn.lastHlc || stored.value.length !== basedOn.eventCount);
  }

  const read = <T>(stores: readonly StoreName[], work: (tx: IDBTransaction) => Promise<R<T>>) => inTransaction(db, stores, "readonly", work);
  const write = <T>(stores: readonly StoreName[], work: (tx: IDBTransaction) => Promise<R<T>>) => inTransaction(db, stores, "readwrite", work);

  async function appendEventTo<T extends { readonly id: string; readonly hlc: Hlc }>(
    store: "runEvents" | "cellEvents",
    event: T,
    problems: readonly string[],
    decode: Decoder<T>,
    deleted: (tx: IDBTransaction) => Promise<R<boolean>>,
    moved?: (tx: IDBTransaction) => Promise<R<boolean>>,
    added?: (tx: IDBTransaction) => Promise<void>,
  ): Promise<R<AppendOutcome>> {
    const bad = invalidInput<AppendOutcome>(store, problems);
    if (bad !== undefined) return bad;
    return write([store, "runRecords", "cellRecords", "drafts", "device"], async (tx) => {
      // Rule 1.3: an event for a deleted run or cell is not stored.
      const gone = await deleted(tx);
      if (!gone.ok) return gone;
      if (gone.value) return ok("skipped-deleted" as const);
      // Checked in the same transaction as the write, so no other tab can append in between.
      if (moved !== undefined) {
        const changed = await moved(tx);
        if (!changed.ok) return changed;
        if (changed.value) return ok("stale" as const);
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

    /** Everything a command needs: now, a fresh stamp, a fresh UUIDv7, and the idle-gap threshold. */
    commandContext: (idleGapThresholdSeconds: number): Promise<R<CommandContext>> =>
      write(["device"], async (tx) => {
        const ms = nowMs();
        const hlc = await stampIn(tx, ms);
        if (!hlc.ok) return hlc;
        const id = uuidv7(ms, randomBytes(UUID_RANDOM_BYTES));
        if (!id.ok) return fail({ code: "clock", message: id.error.code });
        return ok({ now: new Date(ms).toISOString(), hlc: hlc.value, newId: id.value, idleGapThresholdSeconds });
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
     * event count, or null for a run with no events yet), the event is stored only if the stored log
     * is still at that revision; otherwise nothing is stored and the outcome is `stale`. The count
     * catches an import that added an event stamped before the latest one. A command checked against
     * a tab's copy of the run is so never appended after another tab changed the run, such as
     * completing step 15 with readings from before a recalibration.
     *
     * With `relies`, another run the caller judged this event by, such as the build a Preflight
     * follows, the event is stored only if that run too is still at the given revision.
     *
     * The event also deletes the stored drafts of every step it spends (`stepsSpentBy`), in the same
     * transaction and whatever their stamps. Each was typed before the event was in the log, though
     * another tab may have written it after the event's stamp was taken. A draft written later by a
     * tab that has not heard of the event is dropped by `writeDraft`.
     */
    appendEvent: (event: RunEvent, basedOn?: RunRevision | null, relies?: { readonly runId: string; readonly revision: RunRevision }): Promise<R<AppendOutcome>> =>
      appendEventTo(
        "runEvents",
        event,
        runEventProblems(event),
        asRunEvent,
        (tx) => runDeletedIn(tx, event.runId),
        async (tx) => {
          const own = basedOn === undefined ? ok(false) : await runMovedIn(tx, event.runId, basedOn);
          return !own.ok || own.value || relies === undefined ? own : runMovedIn(tx, relies.runId, relies.revision);
        },
        async (tx) => {
          for (const stepId of stepsSpentBy(event)) await request(tx.objectStore("drafts").delete([event.runId, stepId]));
        },
      ),

    listEvents: (runId: string): Promise<R<RunEvent[]>> => read(["runEvents"], (tx) => getAll(tx, "runEvents", asRunEvent, { name: "runId", key: runId })),

    /** The run folded from its stored log, or null when the log holds no `run.started`. */
    loadRun: async (runId: string): Promise<R<RunState | null>> => {
      const events = await read(["runEvents"], (tx) => getAll(tx, "runEvents", asRunEvent, { name: "runId", key: runId }));
      return events.ok ? ok(foldRun(events.value)) : events;
    },

    readRunRecord: (id: string): Promise<R<RunRecord | undefined>> => read(["runRecords"], (tx) => getOne(tx, "runRecords", id, asRunRecord)),

    writeRunRecord: async (record: RunRecord): Promise<R<{ readonly written: boolean; readonly record: RunRecord }>> =>
      invalidInput<{ readonly written: boolean; readonly record: RunRecord }>("runRecords", runRecordProblems(record)) ??
      await write(["runRecords", "runEvents", "drafts", "device"], (tx) => putRunRecordIn(tx, record)),

    /**
     * Deletes a run (engine.md 1.3): writes its tombstone, with the header emptied, and removes its
     * events and drafts, in one transaction. Deleting a deleted run returns its tombstone unchanged.
     */
    deleteRun: (runId: string): Promise<R<RunRecord>> =>
      write(["runRecords", "runEvents", "drafts", "device"], async (tx) => {
        const existing = await getOne(tx, "runRecords", runId, asRunRecord);
        if (!existing.ok) return existing;
        if (existing.value?.deleted === true) {
          await purgeRun(tx, runId);
          return ok(existing.value);
        }
        const updated = await stampIn(tx, nowMs());
        if (!updated.ok) return updated;
        const tombstone: RunRecord = { id: runId, header: { diver: "", buddy: "", location: "", unitSerial: "" }, updated: updated.value, deleted: true };
        const bad = runRecordProblems(tombstone);
        if (bad.length > 0) return fail({ code: "invalid-input", store: "runRecords", problems: bad });
        const put = await putRunRecordIn(tx, tombstone);
        return put.ok ? ok(put.value.record) : put;
      }),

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
      await write(["cellRecords", "cellEvents", "device"], (tx) => putCellRecordIn(tx, record)),

    /**
     * Deletes a cell (engine.md 1.3): writes its tombstone, with its details emptied, and removes
     * its events, in one transaction. Deleting a deleted cell returns its tombstone unchanged.
     */
    deleteCell: (cellId: string): Promise<R<CellRecord>> =>
      write(["cellRecords", "cellEvents", "device"], async (tx) => {
        const existing = await getOne(tx, "cellRecords", cellId, asCellRecord);
        if (!existing.ok) return existing;
        if (existing.value?.deleted === true) {
          await purgeCell(tx, cellId);
          return ok(existing.value);
        }
        const updated = await stampIn(tx, nowMs());
        if (!updated.ok) return updated;
        const tombstone: CellRecord = { id: cellId, serial: "", sensorType: "", notes: "", updated: updated.value, deleted: true };
        const bad = cellRecordProblems(tombstone);
        if (bad.length > 0) return fail({ code: "invalid-input", store: "cellRecords", problems: bad });
        const put = await putCellRecordIn(tx, tombstone);
        return put.ok ? ok(put.value.record) : put;
      }),

    listCellRecords: (): Promise<R<CellRecord[]>> => read(["cellRecords"], (tx) => getAll(tx, "cellRecords", asCellRecord)),

    readDraft: (runId: string, stepId: string): Promise<R<StepDraft | undefined>> => read(["drafts"], (tx) => getOne(tx, "drafts", [runId, stepId], asDraft)),

    /** A run's drafts, less any that a later completion of its step spent (`supersededDraft`). */
    listDrafts: (runId: string): Promise<R<StepDraft[]>> =>
      read(["drafts", "runEvents"], async (tx) => {
        const drafts = await getAll(tx, "drafts", asDraft, { name: "runId", key: runId });
        if (!drafts.ok) return drafts;
        const events = await getAll(tx, "runEvents", asRunEvent, { name: "runId", key: runId });
        if (!events.ok) return events;
        const completions = latestSpends(events.value);
        return ok(drafts.value.filter((draft) => !supersededDraft(draft, completions)));
      }),

    /**
     * Writes a draft, last write wins by its stamp. With `seenSpends`, the ids of the events that
     * spend the step's typed values (`spendingIds`) in the run's log as the tab held it when the
     * values were typed, a draft whose step has been spent since (a completion of it, or a
     * reopening that names it, that the tab had not seen, from this device or imported) is not
     * stored: it was typed before that event, even if its own stamp, taken when the write ran, is
     * later, and whatever that event's stamp.
     */
    writeDraft: async (draft: StepDraft, seenSpends?: readonly string[]): Promise<R<{ readonly written: boolean; readonly record: StepDraft }>> =>
      invalidInput<{ readonly written: boolean; readonly record: StepDraft }>("drafts", draftProblems(draft)) ??
      await write(["drafts", "runRecords", "runEvents", "device"], async (tx) => {
        // A draft of a deleted run is not stored.
        const gone = await runDeletedIn(tx, draft.runId);
        if (!gone.ok) return gone;
        if (gone.value) return ok({ written: false, record: draft });
        if (seenSpends !== undefined) {
          const events = await getAll(tx, "runEvents", asRunEvent, { name: "runId", key: draft.runId });
          if (!events.ok) return events;
          if (spentUnseen(spendingIds(events.value, draft.stepId), seenSpends)) return ok({ written: false, record: draft });
        }
        return putLatestIn(tx, "drafts", [draft.runId, draft.stepId], draft, asDraft);
      }),

    /** Removes a draft, for example once its step is completed. Drafts are never part of the run log. */
    deleteDraft: (runId: string, stepId: string): Promise<R<void>> =>
      write(["drafts"], async (tx) => {
        await request(tx.objectStore("drafts").delete([runId, stepId]));
        return ok(undefined);
      }),

    /**
     * Deletes the drafts of these steps that a later completion of their step spent
     * (`supersededDraft`), and returns the ones that stay. The run's events are read in the same
     * transaction, so a draft typed after the completion, once the step was reopened, in this tab or
     * another, is never deleted, however late a tab learns of the completion.
     */
    deleteSupersededDrafts: (runId: string, stepIds: readonly string[]): Promise<R<StepDraft[]>> =>
      write(["drafts", "runEvents"], async (tx) => {
        const events = await getAll(tx, "runEvents", asRunEvent, { name: "runId", key: runId });
        if (!events.ok) return events;
        const completions = latestSpends(events.value);
        const kept: StepDraft[] = [];
        for (const stepId of new Set(stepIds)) {
          const draft = await getOne(tx, "drafts", [runId, stepId], asDraft);
          if (!draft.ok) return draft;
          if (draft.value === undefined) continue;
          if (supersededDraft(draft.value, completions)) await request(tx.objectStore("drafts").delete([runId, stepId]));
          else kept.push(draft.value);
        }
        return ok(kept);
      }),

    /** Every stored reminder, tombstones included. */
    listReminders: (): Promise<R<ReminderRecord[]>> => read(["reminders"], (tx) => getAll(tx, "reminders", asReminder)),

    /**
     * Writes a reminder by the merge rules: last write wins by its stamp, a tombstone final. An edit
     * passes `basedOn`, the stamp of the version it was made from: when the stored version is a
     * different one (another tab wrote in between), nothing is written and the stored one comes
     * back, checked in the same transaction as the write, so a stale form cannot overwrite it.
     */
    writeReminder: async (record: ReminderRecord, basedOn?: Hlc): Promise<R<{ readonly written: boolean; readonly record: ReminderRecord }>> =>
      invalidInput<{ readonly written: boolean; readonly record: ReminderRecord }>("reminders", reminderProblems(record)) ??
      await write(["reminders", "device"], async (tx) => {
        if (basedOn !== undefined) {
          const existing = await getOne(tx, "reminders", record.id, asReminder);
          if (!existing.ok) return existing;
          if (existing.value !== undefined && existing.value.updated !== basedOn) return ok({ written: false, record: existing.value });
        }
        return putLatestIn(tx, "reminders", record.id, record, asReminder);
      }),

    /** Deletes a reminder: its tombstone, with the title and notes emptied, so the deletion can sync. */
    deleteReminder: (id: string): Promise<R<ReminderRecord>> =>
      write(["reminders", "device"], async (tx) => {
        const existing = await getOne(tx, "reminders", id, asReminder);
        if (!existing.ok) return existing;
        if (existing.value?.deleted === true) return ok(existing.value);
        const updated = await stampIn(tx, nowMs());
        if (!updated.ok) return updated;
        const tombstone: ReminderRecord = { id, title: "", interval: existing.value?.interval ?? { count: 1, unit: "days" }, noticeDays: 0, notes: "", updated: updated.value, deleted: true };
        const bad = reminderProblems(tombstone);
        if (bad.length > 0) return fail({ code: "invalid-input", store: "reminders", problems: bad });
        const put = await putLatestIn(tx, "reminders", id, tombstone, asReminder);
        return put.ok ? ok(put.value.record) : put;
      }),

    readSettings: (): Promise<R<Settings | undefined>> => read(["settings"], (tx) => getOne(tx, "settings", SETTINGS_KEY, asSettings)),

    writeSettings: async (settings: Settings): Promise<R<{ readonly written: boolean; readonly record: Settings }>> =>
      invalidInput<{ readonly written: boolean; readonly record: Settings }>("settings", settingsProblems(settings)) ??
      await write(["settings", "device"], (tx) => putLatestIn(tx, "settings", SETTINGS_KEY, settings, asSettings, true)),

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
          const result = tally(await putRunRecordIn(tx, record));
          if (!result.ok) return result;
        }
        for (const record of doc.cellRecords) {
          const result = tally(await putCellRecordIn(tx, record));
          if (!result.ok) return result;
        }
        for (const record of doc.reminders ?? []) {
          const result = tally(await putLatestIn(tx, "reminders", record.id, record, asReminder));
          if (!result.ok) return result;
        }

        // Steps that an event new to this device spends (a completion, or a reopening that names
        // them). No tab here had heard of that event, so a draft stored here before the import was
        // typed before it, whatever the two stamps say: an event from another device may carry an
        // earlier stamp than a draft typed here later.
        const newlySpent = new Set<string>();
        const draftKey = (runId: string, stepId: string) => JSON.stringify([runId, stepId]);
        const fileDrafts = new Map<string, StepDraft>();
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
          const put = await putEventIn(tx, "runEvents", event, asRunEvent);
          if (put.ok && put.value === "added") {
            for (const stepId of stepsSpentBy(event)) newlySpent.add(draftKey(event.runId, stepId));
          }
          const result = count(put, event.id);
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

        // Read after the events are merged, so a completion from either side spends a draft.
        const completionsByRun = new Map<string, ReadonlyMap<string, Hlc>>();
        const eventsByRun = new Map<string, readonly RunEvent[]>();
        const eventsOf = async (runId: string): Promise<R<readonly RunEvent[]>> => {
          const known = eventsByRun.get(runId);
          if (known !== undefined) return ok(known);
          const events = await getAll(tx, "runEvents", asRunEvent, { name: "runId", key: runId });
          if (!events.ok) return events;
          eventsByRun.set(runId, events.value);
          return ok(events.value);
        };
        const completionsOf = async (runId: string): Promise<R<ReadonlyMap<string, Hlc>>> => {
          const known = completionsByRun.get(runId);
          if (known !== undefined) return ok(known);
          const events = await eventsOf(runId);
          if (!events.ok) return events;
          const latest = latestSpends(events.value);
          completionsByRun.set(runId, latest);
          return ok(latest);
        };
        for (const draft of doc.drafts) {
          const gone = await runDeletedIn(tx, draft.runId);
          if (!gone.ok) return gone;
          if (gone.value) {
            draftsSkippedDeleted += 1;
            continue;
          }
          const completions = await completionsOf(draft.runId);
          if (!completions.ok) return completions;
          if (supersededDraft(draft, completions.value)) {
            draftsSuperseded += 1;
            continue;
          }
          // The file's device had seen only the events the file holds. A draft whose step is spent
          // by an event the file lacks was typed before that event, whatever its stamp: the file is
          // older than a reset stored here, or was exported before it reached that device.
          const merged = await eventsOf(draft.runId);
          if (!merged.ok) return merged;
          const known = doc.runEvents.filter((event) => event.runId === draft.runId);
          if (spentUnseen(spendingIds(merged.value, draft.stepId), spendingIds(known, draft.stepId))) {
            draftsSuperseded += 1;
            continue;
          }
          // The file's draft is judged against the merged events, not against this device's tabs.
          fileDrafts.set(draftKey(draft.runId, draft.stepId), draft);
          const put = await putLatestIn(tx, "drafts", [draft.runId, draft.stepId], draft, asDraft);
          if (put.ok && put.value.written) newlySpent.delete(draftKey(draft.runId, draft.stepId));
          const result = tally(put);
          if (!result.ok) return result;
        }
        // A completion this file brings in also spends a draft already stored here.
        for (const runId of new Set([...doc.runEvents.map((event) => event.runId), ...doc.drafts.map((draft) => draft.runId)])) {
          const stored = await getAll(tx, "drafts", asDraft, { name: "runId", key: runId });
          if (!stored.ok) return stored;
          if (stored.value.length === 0) continue;
          const completions = await completionsOf(runId);
          if (!completions.ok) return completions;
          for (const draft of stored.value) {
            const key = draftKey(draft.runId, draft.stepId);
            if (!supersededDraft(draft, completions.value) && !newlySpent.has(key)) continue;
            await request(tx.objectStore("drafts").delete([draft.runId, draft.stepId]));
            draftsSuperseded += 1;
            // The file's own draft of the step, typed on its device after that event, takes its place.
            const fromFile = fileDrafts.get(key);
            if (fromFile !== undefined && fromFile !== draft && newlySpent.has(key) && !supersededDraft(fromFile, completions.value)) {
              await request(tx.objectStore("drafts").put(wrap(fromFile)));
            }
          }
        }
        if (doc.settings !== undefined) {
          const result = tally(await putLatestIn(tx, "settings", SETTINGS_KEY, doc.settings, asSettings, true));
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
