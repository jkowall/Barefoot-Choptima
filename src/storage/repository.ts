/**
 * The repository the app calls: run events and records, cell events and records, reminders, drafts, settings,
 * the device id, the device clock, export, and import. Every read is validated; a malformed or
 * newer-version record is reported as a typed error and left untouched. See documentation/storage.md.
 *
 * Time and randomness are injected, so tests are deterministic and the engine stays pure.
 */
import type { CellEvent, CellRecord } from "../engine/cells/types";
import type { ReminderRecord } from "../engine/reminders/types";
import type { CommandContext, Hlc, RunEvent, RunHeader, RunRecord, RunState } from "../engine";
import { UUID_RANDOM_BYTES, compareInstants, foldRun, progress, runOutcome, runStanding, uuidv7 } from "../engine";
import { asDevice, asCellEvent, asCellRecord, asDraft, asReminder, asRunEvent, asRunRecord, asSettings, cellEventProblems, cellRecordProblems, draftProblems, reminderProblems, runEventProblems, runRecordProblems, settingsProblems } from "./codec";
import { asOwn, createCore } from "./core";
import { changeBetween } from "./merge";
import { futureStamps, futureStampsError, parseExport, runsToCsv } from "./exportFormat";
import { inTransaction, openDatabase, request, toStorageError } from "./idb";
import { RETURN_DUE_PREFIX, draftSpent, fail, getAll, getOne, invalidInput, isTombstone, ok, returnDueKey, stepsSpentBy } from "./records";
import type { Decoder, R } from "./records";
import { DEVICE_KEY, DATABASE_NAME, DATABASE_VERSION, SETTINGS_KEY, STORES, upgrade } from "./schema";
import { createShared } from "./shared";
import { createSyncStore } from "./sync";
import type { AppendOutcome, CellsRevision, ContentLookup, RunRevision, ExportDocument, ImportOptions, ImportReport, RunHold, RunSummary, Settings, SettingsChange, HeldChange, StepDraft, StoredCells, StoredRecords, StoredRun, StoredState, StoreName } from "./types";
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
  const core = createCore(options);
  const { putHeaderIn, changeIn, deleteIn, mergeIn, saveFormIn, deviceIn, observeIn, stampIn, putEventIn, putLatestIn, runDeletedIn, cellDeletedIn, eventsIn, allRunEventsIn, allCellEventsIn, holdsIn, placeRunIn, queueRunEventIn, queueCellEventIn, dropSpentDraftsIn, returnDueIn, keepReturnDueIn, idleGapIn, admitIn, isCurrentIn, admitCellsIn, cellsIn } = core;

  const read = <T>(stores: readonly StoreName[], work: (tx: IDBTransaction) => Promise<R<T>>) => inTransaction(db, stores, "readonly", work);
  const write = <T>(stores: readonly StoreName[], work: (tx: IDBTransaction) => Promise<R<T>>) => inTransaction(db, stores, "readwrite", work);

  const shared = createShared(core, nowMs);
  const sync = createSyncStore(options, core, shared, read, write);

  async function appendEventTo<T extends { readonly id: string; readonly hlc: Hlc }>(
    store: "runEvents" | "cellEvents",
    event: T,
    problems: readonly string[],
    decode: Decoder<T>,
    deleted: (tx: IDBTransaction) => Promise<R<boolean>>,
    queue: (tx: IDBTransaction) => Promise<R<void>>,
    admit?: (tx: IDBTransaction) => Promise<R<"ok" | "stale" | "return-due" | "cells-stale">>,
    added?: (tx: IDBTransaction) => Promise<void>,
  ): Promise<R<AppendOutcome>> {
    const bad = invalidInput<AppendOutcome>(store, problems);
    if (bad !== undefined) return bad;
    return write([...STORES], async (tx) => {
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
      if (put.value === "added") {
        if (added !== undefined) await added(tx);
        const queued = await queue(tx);
        if (!queued.ok) return queued;
      }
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

  async function returnsDueIn(tx: IDBTransaction): Promise<R<Readonly<Record<string, Hlc>>>> {
    const due: Record<string, Hlc> = {};
    for (const key of await request(tx.objectStore("device").getAllKeys())) {
      if (typeof key !== "string" || !key.startsWith(RETURN_DUE_PREFIX)) continue;
      const runId = key.slice(RETURN_DUE_PREFIX.length);
      const stored = await returnDueIn(tx, runId);
      if (!stored.ok) return stored;
      if (stored.value !== undefined) due[runId] = stored.value;
    }
    return ok(due);
  }

  async function recordsIn(tx: IDBTransaction): Promise<R<StoredRecords>> {
    const runEvents = await allRunEventsIn(tx);
    if (!runEvents.ok) return runEvents;
    const holds = await holdsIn(tx);
    if (!holds.ok) return holds;
    const runRecords = await getAll(tx, "runRecords", asRunRecord);
    if (!runRecords.ok) return runRecords;
    const cellRecords = await getAll(tx, "cellRecords", asCellRecord);
    if (!cellRecords.ok) return cellRecords;
    const cellEvents = await allCellEventsIn(tx);
    if (!cellEvents.ok) return cellEvents;
    const settings = await shared.settingsIn(tx);
    if (!settings.ok) return settings;
    const held = await getAll(tx, "held", asOwn<HeldChange>);
    if (!held.ok) return held;
    return ok({ runEvents: runEvents.value, runRecords: runRecords.value, cellRecords: cellRecords.value, cellEvents: cellEvents.value, holds: holds.value, held: held.value, ...(settings.value === undefined ? {} : { settings: settings.value }) });
  }

  return {
    close: (): void => db.close(),

    /**
     * Everything the app shows, read in one transaction. A page of a sync changes a run's entries
     * and what says that more of them are to come together, so reading the two apart could show a
     * part of a run as all of it.
     */
    readAll: (): Promise<R<StoredState>> =>
      read([...STORES], async (tx) => {
        const records = await recordsIn(tx);
        if (!records.ok) return records;
        const reminders = await getAll(tx, "reminders", asReminder);
        if (!reminders.ok) return reminders;
        const returnsDue = await returnsDueIn(tx);
        if (!returnsDue.ok) return returnsDue;
        const overview = await sync.overviewIn(tx);
        if (!overview.ok) return overview;
        const device = await getOne(tx, "device", DEVICE_KEY, asDevice);
        if (!device.ok) return device;
        return ok({ ...records.value, reminders: reminders.value, returnsDue: returnsDue.value, sync: overview.value, ...(device.value === undefined ? {} : { deviceId: device.value.deviceId }) });
      }),

    /** One run, read in one transaction, as `readAll` reads every one. */
    readRun: (runId: string): Promise<R<StoredRun>> =>
      read(["runEvents", "secondVersions", "held", "runMarks", "runRecords"], async (tx) => {
        const events = await eventsIn(tx, runId);
        if (!events.ok) return events;
        const record = await getOne(tx, "runRecords", runId, asRunRecord);
        if (!record.ok) return record;
        const holds = await holdsIn(tx, runId);
        if (!holds.ok) return holds;
        const [hold] = holds.value;
        return ok({ events: events.value, ...(record.value === undefined ? {} : { record: record.value }), ...(hold === undefined ? {} : { hold }) });
      }),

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
     * stored now, and, for a command on a run, the stamp of the last
     * work a return on it was already found due after (engine.md 8.2).
     */
    commandContext: (runId?: string): Promise<R<CommandContext>> =>
      write(["device", "settings"], async (tx) => {
        const ms = nowMs();
        const hlc = await stampIn(tx, ms);
        if (!hlc.ok) return hlc;
        const id = uuidv7(ms, randomBytes(UUID_RANDOM_BYTES));
        if (!id.ok) return fail({ code: "clock", message: id.error.code });
        const threshold = await idleGapIn(tx);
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
    startContexts: (count: number): Promise<R<readonly CommandContext[]>> =>
      write(["device", "settings"], async (tx) => {
        const ms = nowMs();
        const threshold = await idleGapIn(tx);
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
    listReturnsDue: (): Promise<R<Readonly<Record<string, Hlc>>>> => read(["device"], returnsDueIn),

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
        async (tx) => {
          const queued = await queueRunEventIn(tx, event);
          return queued.ok ? placeRunIn(tx, event.runId) : queued;
        },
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
     * the run exists already, or this device has another id by now, nothing is stored and the outcome is `stale`.
     */
    startRun: async (events: readonly RunEvent[], settle: (stored: StoredRecords) => RunHeader | undefined): Promise<R<"added" | "stale">> => {
      const runId = events[0]?.runId;
      const problems = [...events.flatMap((event) => runEventProblems(event)), ...(runId === undefined || events.some((event) => event.runId !== runId) ? ["events: must be of one run"] : [])];
      if (runId === undefined || problems.length > 0) return fail({ code: "invalid-input", store: "runEvents", problems });
      return write([...STORES], async (tx) => {
        const stored = await recordsIn(tx);
        if (!stored.ok) return stored;
        const exists = stored.value.runEvents.some((other) => other.runId === runId) || stored.value.runRecords.some((other) => other.id === runId);
        const current = await isCurrentIn(tx, events[0]?.hlc ?? "");
        if (!current.ok) return current;
        const header = exists || !current.value ? undefined : settle(stored.value);
        if (header === undefined) return ok("stale" as const);
        for (const event of events) {
          const put = await putEventIn(tx, "runEvents", event, asRunEvent);
          if (!put.ok) return put;
          const queued = await queueRunEventIn(tx, event);
          if (!queued.ok) return queued;
          const observed = await observeIn(tx, event.hlc);
          if (!observed.ok) return observed;
        }
        const put = await putHeaderIn(tx, runId, undefined, header);
        return put.ok ? ok("added" as const) : put;
      });
    },

    listEvents: (runId: string): Promise<R<RunEvent[]>> => read(["runEvents", "secondVersions"], (tx) => eventsIn(tx, runId)),

    /** The run folded from its stored log, or null when the log holds no `run.started`. */
    loadRun: async (runId: string): Promise<R<RunState | null>> => {
      const events = await read(["runEvents", "secondVersions"], (tx) => eventsIn(tx, runId));
      return events.ok ? ok(foldRun(events.value)) : events;
    },

    readRunRecord: (id: string): Promise<R<RunRecord | undefined>> => read(["runRecords"], (tx) => getOne(tx, "runRecords", id, asRunRecord)),

    writeRunRecord: async (record: RunRecord): Promise<R<{ readonly written: boolean; readonly record: RunRecord }>> =>
      invalidInput<{ readonly written: boolean; readonly record: RunRecord }>("runRecords", runRecordProblems(record)) ??
      await write([...STORES], (tx) => mergeIn(tx, "runRecord", record)),

    /**
     * Changes fields of an active run's header, over whatever is stored now and in one transaction,
     * so a field another tab stored since stays. A finished run's record does not change: once the
     * run ended nothing is written, however long ago the change was typed, and the result says so. The
     * same goes for a run whose records do not fit together by now (engine.md 5.17): it only stays or
     * is abandoned.
     */
    changeRunHeader: (runId: string, changes: Partial<RunHeader>): Promise<R<"written" | "ended" | "unresolved" | "deleted">> =>
      write([...STORES], async (tx) => {
        const record = await getOne(tx, "runRecords", runId, asRunRecord);
        if (!record.ok) return record;
        if (isTombstone(record.value)) return ok("deleted" as const);
        const events = await eventsIn(tx, runId);
        if (!events.ok) return events;
        const state = foldRun(events.value);
        if (state?.status !== "active") return ok("ended" as const);
        const holds = await holdsIn(tx, runId);
        if (!holds.ok) return holds;
        if (holds.value.length > 0 || runStanding(events.value, contentFor(state.content)).kind !== "clear") return ok("unresolved" as const);
        const put = await putHeaderIn(tx, runId, record.value, changes);
        return put.ok ? ok("written" as const) : put;
      }),

    /**
     * Deletes a run (engine.md 1.3): writes its tombstone, with the header emptied, and removes its
     * events and drafts, in one transaction. Deleting a deleted run returns its tombstone unchanged.
     */
    deleteRun: (runId: string): Promise<R<RunRecord>> =>
      write([...STORES], (tx) => deleteIn(tx, "runRecord", runId)),

    /** Every run, summarized from its log on each read, newest first. */
    listRuns: (): Promise<R<RunSummary[]>> =>
      read(["runEvents", "secondVersions", "runRecords"], async (tx) => {
        const events = await allRunEventsIn(tx);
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

    /**
     * Stores one cell event. An event of a deleted cell is not stored (engine.md 1.3), nor is one
     * whose ground changed: `basedOn` is the version of the cells that it was built from, and
     * `holds` says whether what the clock had a part in, such as a cell's expiry, still stands. It is
     * asked last, as the transaction can have waited past midnight.
     */
    appendCellEvent: (event: CellEvent, basedOn?: CellsRevision, holds: () => boolean = () => true): Promise<R<AppendOutcome>> =>
      appendEventTo("cellEvents", event, cellEventProblems(event), asCellEvent, (tx) => cellDeletedIn(tx, event.cellId), (tx) => queueCellEventIn(tx, event), async (tx) => {
        if (basedOn === undefined) return ok("ok" as const);
        // As for a run's entry (`admitIn`): not under an id that was found to be another installation's too.
        const current = await isCurrentIn(tx, event.hlc);
        if (!current.ok) return current;
        if (!current.value) return ok("stale" as const);
        const admitted = await admitCellsIn(tx, basedOn);
        return admitted.ok && admitted.value === "ok" && !holds() ? ok("cells-stale" as const) : admitted;
      }),

    /** One cell's events, or every cell event when no id is given. */
    listCellEvents: (cellId?: string): Promise<R<CellEvent[]>> =>
      read(["cellEvents", "secondVersions"], async (tx) => {
        const events = await allCellEventsIn(tx);
        return events.ok && cellId !== undefined ? ok(events.value.filter((event) => event.cellId === cellId)) : events;
      }),

    readCellRecord: (id: string): Promise<R<CellRecord | undefined>> => read(["cellRecords"], (tx) => getOne(tx, "cellRecords", id, asCellRecord)),

    writeCellRecord: async (record: CellRecord): Promise<R<{ readonly written: boolean; readonly record: CellRecord }>> =>
      invalidInput<{ readonly written: boolean; readonly record: CellRecord }>("cellRecords", cellRecordProblems(record)) ??
      await write([...STORES], (tx) => mergeIn(tx, "cellRecord", record)),

    /**
     * Deletes a cell (engine.md 1.3): writes its tombstone, with its details emptied, and removes
     * its events, in one transaction. Deleting a deleted cell returns its tombstone unchanged.
     */
    deleteCell: (cellId: string, basedOn?: CellsRevision): Promise<R<CellRecord | "cells-stale">> =>
      write<CellRecord | "cells-stale">([...STORES], async (tx) => {
        const admitted = basedOn === undefined ? ok("ok" as const) : await admitCellsIn(tx, basedOn);
        if (!admitted.ok) return admitted;
        return admitted.value === "ok" ? deleteIn(tx, "cellRecord", cellId) : ok("cells-stale" as const);
      }),

    /** Every cell record and event, second versions included, as they stand together. */
    readCells: (): Promise<R<StoredCells>> => read(["cellRecords", "cellEvents", "secondVersions", "held"], cellsIn),

    listCellRecords: (): Promise<R<CellRecord[]>> => read(["cellRecords"], (tx) => getAll(tx, "cellRecords", asCellRecord)),

    readDraft: (runId: string, stepId: string): Promise<R<StepDraft | undefined>> => read(["drafts"], (tx) => getOne(tx, "drafts", [runId, stepId], asDraft)),

    /** A run's drafts, less any that is spent (`draftSpent`). */
    listDrafts: (runId: string): Promise<R<StepDraft[]>> =>
      read(["drafts", "runEvents", "secondVersions"], async (tx) => {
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
      await write(["drafts", "runRecords", "runEvents", "secondVersions", "device"], async (tx) => {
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
      write(["drafts", "runEvents", "secondVersions"], async (tx) => {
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
      write([...STORES], (tx) => saveFormIn(tx, "cellRecord", id, { ...fields, id, deleted: false }, base)),

    /** As `saveCellRecord`, for a reminder. */
    saveReminder: (id: string, fields: ReminderFields, base?: ReminderRecord): Promise<R<{ readonly written: boolean; readonly record: ReminderRecord }>> =>
      write([...STORES], (tx) => saveFormIn(tx, "reminder", id, { ...fields, id, deleted: false }, base)),

    /** Merges one reminder, as an import merges each. */
    writeReminder: async (record: ReminderRecord): Promise<R<{ readonly written: boolean; readonly record: ReminderRecord }>> =>
      invalidInput<{ readonly written: boolean; readonly record: ReminderRecord }>("reminders", reminderProblems(record)) ??
      await write([...STORES], (tx) => mergeIn(tx, "reminder", record)),

    /** Deletes a reminder: its tombstone, with the title and notes emptied, so the deletion can sync. */
    deleteReminder: (id: string): Promise<R<ReminderRecord>> =>
      write([...STORES], (tx) => deleteIn(tx, "reminder", id)),

    readSettings: (): Promise<R<Settings | undefined>> => read(["settings", "sync"], (tx) => shared.settingsIn(tx)),

    /**
     * Changes settings: `update` is given the record as stored and names the fields to set or remove,
     * all in one transaction, so a setting that another tab or an import changed meanwhile stays.
     * The ones shared with the other Barefoot apps are read and kept apart (shared.ts).
     */
    changeSettings: (update: (stored: Settings | undefined) => SettingsChange): Promise<R<Settings>> =>
      write([...STORES], async (tx) => {
        const stored = await getOne(tx, "settings", SETTINGS_KEY, asSettings);
        if (!stored.ok) return stored;
        const before = await shared.settingsIn(tx);
        if (!before.ok) return before;
        const own = await shared.changeIn(tx, before.value, update(before.value));
        if (!own.ok) return own;
        const change = own.value;
        // Nothing is left for the record, as when only this device's own theme changed.
        if (before.value !== undefined && Object.keys(change).length === 0) {
          const kept = await shared.settingsIn(tx);
          return kept.ok ? ok(kept.value ?? before.value) : kept;
        }
        const next: Record<string, unknown> = { ...stored.value, ...change };
        // A threshold or a signal is a field of its own: one that is not named stays.
        // One named as undefined is removed, also when none is stored here: another copy may hold one.
        const removed: [string, undefined][] = [];
        for (const key of ["linearityThresholds", "signals"] as const) {
          const members = change[key];
          if (members === undefined) continue;
          next[key] = { ...stored.value?.[key], ...members };
          for (const [member, value] of Object.entries(members)) if (value === undefined) removed.push([`${key}.${member}`, undefined]);
        }
        // A serial of another generation is not shown, so the same one can be entered for this one.
        const serial = change.unitSerial === undefined ? [] : [["unitSerial", change.unitSerial] as const];
        const written = await changeIn(tx, "settings", SETTINGS_KEY, stored.value, new Map<string, unknown>([...changeBetween("settings", stored.value, next as unknown as Omit<Settings, "updated">), ...removed, ...serial]));
        if (!written.ok) return written;
        const after = await shared.settingsIn(tx);
        return after.ok ? ok(after.value ?? written.value) : after;
      }),

    /** Keeps this device's theme out of the shared settings, or goes back to the shared one. Does nothing on a device that shares none. */
    keepThemeApart: (apart: boolean): Promise<R<void>> => write([...STORES], (tx) => shared.keepThemeIn(tx, apart)),

    writeSettings: async (settings: Settings): Promise<R<{ readonly written: boolean; readonly record: Settings }>> =>
      invalidInput<{ readonly written: boolean; readonly record: Settings }>("settings", settingsProblems(settings)) ??
      await write([...STORES], (tx) => mergeIn(tx, "settings", settings)),

    /** Why runs that their entries show as whole are not (documentation/sync.md section 7.6). */
    listRunHolds: (runId?: string): Promise<R<readonly RunHold[]>> => read(["runEvents", "runRecords", "secondVersions", "held", "runMarks"], (tx) => holdsIn(tx, runId)),

    /** What sync keeps and does here (documentation/sync.md). */
    sync: sync.api,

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
        const overview = await sync.overviewIn(tx);
        if (!overview.ok) return overview;
        const partialRuns = await sync.partialRunsIn(tx);
        if (!partialRuns.ok) return partialRuns;
        const { held, seconds } = overview.value;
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
          ...(partialRuns.value.length === 0 ? {} : { partialRuns: partialRuns.value }),
          ...(held.length === 0 ? {} : { held }),
          ...(seconds.length === 0 ? {} : { secondVersions: seconds }),
        });
      }),

    /** CSV of runs: one row per recorded value, as typed, with the formula guard. No row for a deleted run. */
    exportRunsCsv: (): Promise<R<string>> =>
      read(["runEvents", "runRecords", "secondVersions", "held", "runMarks"], async (tx) => {
        const events = await allRunEventsIn(tx);
        if (!events.ok) return events;
        const holds = await holdsIn(tx);
        if (!holds.ok) return holds;
        const records = await getAll(tx, "runRecords", asRunRecord);
        if (!records.ok) return records;
        const deleted = new Set(records.value.filter((record) => record.deleted).map((record) => record.id));
        return ok(runsToCsv(events.value.filter((event) => !deleted.has(event.runId)), contentFor, new Set(holds.value.map((hold) => hold.runId))));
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
        const added = new Set<string>();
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
          const result = count(put, event.id);
          if (!result.ok) return result;
          if (!put.ok || put.value !== "added") continue;
          added.add(event.id);
          const queued = await queueRunEventIn(tx, event);
          if (!queued.ok) return queued;
        }
        if (conflicts.length > 0) return fail({ code: "conflicting-event", store: "runEvents", ids: conflicts.sort() });
        for (const event of doc.cellEvents) {
          const gone = await cellDeletedIn(tx, event.cellId);
          if (!gone.ok) return gone;
          if (gone.value) {
            eventsSkippedDeleted += 1;
            continue;
          }
          const put = await putEventIn(tx, "cellEvents", event, asCellEvent);
          const result = count(put, event.id);
          if (!result.ok) return result;
          if (!put.ok || put.value !== "added") continue;
          const queued = await queueCellEventIn(tx, event);
          if (!queued.ok) return queued;
        }
        if (conflicts.length > 0) return fail({ code: "conflicting-event", store: "cellEvents", ids: conflicts.sort() });
        // What the file's device held of the server's, and could not apply or keeps beside another.
        const seconds = await sync.takeSecondsIn(tx, doc.secondVersions ?? []);
        if (!seconds.ok) return seconds;
        const retried = await sync.retryIn(tx, doc, false);
        if (!retried.ok) return retried;
        eventsAdded += retried.value.filter((outcome) => outcome === "added").length;
        recordsWritten += retried.value.filter((outcome) => outcome === "merged").length;

        // Drafts are judged against the events as merged. First the ones stored here, which an event
        // this file brought in may spend, so that none of them stands in the way of the file's.
        const eventsByRun = new Map<string, readonly RunEvent[]>();
        for (const runId of new Set([...doc.runEvents.map((event) => event.runId), ...doc.drafts.map((draft) => draft.runId)])) {
          const events = await eventsIn(tx, runId);
          if (!events.ok) return events;
          eventsByRun.set(runId, events.value);
          const dropped = await dropSpentDraftsIn(tx, runId, events.value);
          if (!dropped.ok) return dropped;
          draftsSuperseded += dropped.value;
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
          const before = await getOne(tx, "settings", SETTINGS_KEY, asSettings);
          if (!before.ok) return before;
          const result = tally(await mergeIn(tx, "settings", doc.settings));
          if (!result.ok) return result;
          const taken = await shared.importedIn(tx, doc.settings, before.value);
          if (!taken.ok) return taken;
        }
        const stamps = [...doc.runEvents, ...doc.cellEvents].map((event) => event.hlc);
        const highest = stamps.reduce<Hlc | undefined>((max, stamp) => (max === undefined || stamp > max ? stamp : max), undefined);
        if (highest !== undefined) {
          const observed = await observeIn(tx, highest);
          if (!observed.ok) return observed;
        }
        // After the clock has seen every stamp in the file, so a link sorts after what it names.
        const marked = await sync.takeMarksIn(tx, doc, added);
        if (!marked.ok) return marked;
        return ok({ eventsAdded, eventsAlreadyPresent, eventsSkippedDeleted, draftsSkippedDeleted, draftsSuperseded, recordsWritten, recordsKept, futureStampsAccepted: ahead.count });
      });
    },
  };
}
