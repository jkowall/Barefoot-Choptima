/**
 * App state: the open repository, the diver's settings, the runs and cells folded from what is
 * stored, and the run the runner shows. Every change to a run goes through `issue`, which takes its
 * time and stamp from the repository's clock, asks the engine for the one event, and appends it.
 * Nothing here builds an event or decides whether an action is allowed: the engine does.
 */
import { create } from "zustand";
import { DEFAULT_LINEARITY_THRESHOLDS, deviceOf, foldCells, foldRun, spareCell } from "../engine";
import type { CellEvent, CellRecord, CellState, CommandContext, CommandError, CommandResult, LinearityThresholds, RunEvent, RunHeader, RunRecord, RunState } from "../engine";
import { heldCellChanges } from "./due";
import { announceChange, listenForChanges, tellOtherTabs } from "../platform/changes";
import { DEFAULT_IDLE_GAP_SECONDS, DEFAULT_SIGNALS, DEFAULT_STALE_BUILD_SECONDS, cellsRevision, openRepository } from "../storage";
import type { AppendOutcome, CellFields, CellsRevision, HeldChange, ImportReport, ReminderFields, Repository, RunHold, RunRevision, Settings, SettingsChange, StepDraft, StorageError, StoredRecords, SyncOverview } from "../storage";
import type { ReminderRecord } from "../engine/reminders/types";
import type { RecordGroup } from "../rig/parts";
import { contentFor, type RunContent } from "./content";
import { unitSerialOf } from "./unit";
import { NOTICE_VERSION } from "./words";

export interface LoadedRun {
  readonly runId: string;
  readonly state: RunState;
  readonly events: readonly RunEvent[];
  /** Undefined when this app does not hold the content version the run started with. */
  readonly content?: RunContent;
  /**
   * The run's header as recorded with it: diver, unit serial, location, buddy. Undefined when the
   * run has no record (older data, or an import without one); a screen then shows none of them.
   */
  readonly header?: RunHeader;
  /** Why the run may lack records its entries do not show (documentation/sync.md section 7.6). Undefined for most runs. */
  readonly hold?: RunHold;
}

export interface CellEntry {
  readonly record: CellRecord;
  readonly state: CellState;
}

export type IssueOutcome =
  | { readonly ok: true; readonly event: RunEvent }
  | { readonly ok: false; readonly error: CommandError }
  | { readonly ok: false; readonly storage: StorageError }
  /** The run was deleted, in another tab or window, before the event was written: nothing was stored. */
  | { readonly ok: false; readonly deleted: true }
  /** Another command is still being written; this one was not sent. */
  | { readonly ok: false; readonly busy: true }
  /** Another tab or window changed the run after this tab checked the command: nothing was stored. */
  | { readonly ok: false; readonly changed: true }
  /** Another tab or window changed the cells since, and the command names the ones in service: nothing was stored. */
  | { readonly ok: false; readonly cellsChanged: true };

/** Every way a command can end without an event. */
export type IssueFailure = Exclude<IssueOutcome, { readonly ok: true }>;

/** The rows of Settings that open as screens of their own. Maintenance is a route. */
export type SettingsSection = "unit" | "rig" | "global" | "times" | "thresholds" | "signals" | "account" | "subscription" | "tag" | "records" | "about";

export interface AppState {
  readonly phase: "loading" | "error" | "ready";
  readonly repo?: Repository;
  readonly storageError?: StorageError;
  /** The stored settings record, exactly as the repository returned it. Undefined until one is written. */
  readonly settings?: Settings;
  readonly runs: readonly LoadedRun[];
  readonly cells: readonly CellEntry[];
  /** Every stored cell event, as the cells were folded from. The delete confirmation reads them. */
  readonly cellEvents: readonly CellEvent[];
  /** Which version of the stored cells `cells` and `cellEvents` were read from. */
  readonly cellsRevision: CellsRevision;
  /** The changes to cells that are held, from the same read: what a screen says of them is what an answer is judged by. */
  readonly cellsHeld: readonly HeldChange[];
  /** The maintenance reminders that are not deleted. */
  readonly reminders: readonly ReminderRecord[];
  /** The run the runner shows, chosen on Today. Never in the address bar. */
  readonly currentRunId?: string;
  /** The cell the Cells screen shows in detail. Never in the address bar. */
  readonly currentCellId?: string;
  /** The run History shows as a build sheet. Never in the address bar. */
  readonly currentSheetRunId?: string;
  /** The screen the rig explorer was opened from, where its way back leads. Without one, Today. */
  readonly explorerFrom?: "today" | "status";
  /** The records Status opens on, when the rig explorer asked for them. */
  readonly statusRecords?: RecordGroup;
  /** The Settings row that is open. Without one, Settings shows its list. Never in the address bar. */
  readonly settingsSection?: SettingsSection;
  /** True after the app was opened from a Preflight tag, until the diver acts on Today's prompt or closes it. */
  readonly openedFromTag?: boolean;
  /** True while History shows the unit report. Never in the address bar. */
  readonly showingUnitReport?: boolean;
  /**
   * This device's id, as its clock stamps carry it. Rule 7.5: a timer started on another device,
   * whose start came here in an import, never shows its minimum as met. Undefined until read.
   */
  readonly deviceId?: string;
  /**
   * The runs a return was found due on (engine.md 8.2), each with the stamp of its last work then,
   * as storage keeps them and as this tab found them since.
   */
  readonly returnsDue: Readonly<Record<string, string>>;
  /** What sync keeps on this device: the account, what waits, and what could not be applied. Undefined until read. */
  readonly sync?: SyncOverview;
  /** By run, the steps that another device's reopening made pending again, until the diver has seen them. */
  readonly reopenedElsewhere: Readonly<Record<string, readonly string[]>>;
  readonly busy: boolean;
}

export const useApp = create<AppState>(() => ({ phase: "loading", runs: [], cells: [], cellEvents: [], cellsRevision: "", cellsHeld: [], reminders: [], returnsDue: {}, reopenedElsewhere: {}, busy: false }));

function repo(): Repository {
  const value = useApp.getState().repo;
  if (value === undefined) throw new Error("The repository is not open");
  return value;
}

export function idleThreshold(settings: Settings | undefined): number {
  return settings?.idleGapThresholdSeconds ?? DEFAULT_IDLE_GAP_SECONDS;
}

export function thresholds(settings: Settings | undefined): LinearityThresholds {
  return { ...DEFAULT_LINEARITY_THRESHOLDS, ...settings?.linearityThresholds };
}

/** When a completed build counts as stale: the diver's setting, else storage's default. */
export function staleThreshold(settings: Settings | undefined): number {
  return settings?.staleBuildThresholdSeconds ?? DEFAULT_STALE_BUILD_SECONDS;
}

/** Sound and vibration at a timer's minimum: the diver's setting, else storage's default. */
export function signalSettings(settings: Settings | undefined): { readonly sound: boolean; readonly vibration: boolean } {
  return { ...DEFAULT_SIGNALS, ...settings?.signals };
}

/**
 * First run is complete only when the settings record holds an acknowledgement of the current
 * notice version and a unit generation. A record without either, from an older build or an import,
 * sends the diver back through first run with the stored choices kept. No screen picks a generation.
 */
export function firstRunComplete(settings: Settings | undefined): settings is Settings & { readonly generation: NonNullable<Settings["generation"]> } {
  return settings !== undefined && settings.generation !== undefined && settings.acknowledgement?.noticeVersion === NOTICE_VERSION;
}

/** Trimmed text, or undefined when nothing is left: storage refuses text with surrounding space. */
export function trimmedOrAbsent(text: string): string | undefined {
  const trimmed = text.trim();
  return trimmed === "" ? undefined : trimmed;
}

async function loadRunFrom(repository: Repository, runId: string): Promise<LoadedRun | undefined> {
  const stored = await repository.readRun(runId);
  if (!stored.ok) throw stored.error;
  const { events, record, hold } = stored.value;
  return runFrom(runId, events, record, hold);
}

/** A run as the screens hold it, from its events and its record. Undefined for a log with no start. */
function runFrom(runId: string, events: readonly RunEvent[], record: RunRecord | undefined, hold: RunHold | undefined): LoadedRun | undefined {
  const state = foldRun(events);
  if (state === null) return undefined;
  const content = contentFor(state.content);
  const header = record === undefined || record.deleted ? undefined : record.header;
  return { runId, state, events, ...(content === undefined ? {} : { content }), ...(header === undefined ? {} : { header }), ...(hold === undefined ? {} : { hold }) };
}

async function loadEverything(repository: Repository): Promise<Pick<AppState, "settings" | "runs" | "reminders" | "returnsDue" | "sync" | "deviceId"> & CellsRead> {
  const read = await repository.readAll();
  if (!read.ok) throw read.error;
  const { reminders, returnsDue, sync, cellRecords, cellEvents } = read.value;
  // Sync gives a copied installation an id of its own, so this can change while the app is open. A
  // device without one gets it here.
  const device = read.value.deviceId === undefined ? await repository.deviceId() : { ok: true as const, value: read.value.deviceId };
  return { ...recordsFrom(read.value), cellEvents, cellsRevision: cellsRevision(cellRecords, cellEvents, read.value.held), reminders: live(reminders), returnsDue, sync, ...(device.ok ? { deviceId: device.value } : {}) };
}

function live(reminders: readonly ReminderRecord[]): readonly ReminderRecord[] {
  return reminders.filter((record) => !record.deleted);
}

async function loadReminders(repository: Repository): Promise<readonly ReminderRecord[]> {
  const records = await repository.listReminders();
  if (!records.ok) throw records.error;
  return live(records.value);
}

/** The cells, their events, and which version of the two this is, all from one read. */
type CellsRead = Pick<AppState, "cells" | "cellEvents" | "cellsRevision" | "cellsHeld">;

/** Every cell that is not deleted, with its state folded from every cell event (an install moves others). */
async function loadCells(repository: Repository): Promise<CellsRead> {
  const stored = await repository.readCells();
  if (!stored.ok) throw stored.error;
  const { records, events, held } = stored.value;
  return { cells: cellsFrom(records, events), cellEvents: events, cellsRevision: cellsRevision(records, events, held), cellsHeld: heldCellChanges(held) };
}

function cellsFrom(records: readonly CellRecord[], events: readonly CellEvent[]): readonly CellEntry[] {
  const states = foldCells(events);
  return records.filter((record) => !record.deleted).map((record) => ({ record, state: states[record.id] ?? spareCell(record.id) }));
}

/** What a list's start is judged by (startBasis.ts): the runs, the cells, and the settings. */
export type StartRecords = Pick<AppState, "runs" | "cells" | "cellEvents" | "cellsHeld" | "settings">;

/** Everything stored, as app state holds it after a full read. */
function recordsFrom(stored: StoredRecords): StartRecords {
  const byRun = new Map<string, RunEvent[]>();
  for (const event of stored.runEvents) {
    const events = byRun.get(event.runId);
    if (events === undefined) byRun.set(event.runId, [event]);
    else events.push(event);
  }
  const records = new Map(stored.runRecords.map((record) => [record.id, record]));
  const holds = new Map(stored.holds.map((hold) => [hold.runId, hold]));
  const runs = [...byRun].flatMap(([runId, events]) => runFrom(runId, events, records.get(runId), holds.get(runId)) ?? []);
  return { runs, cells: cellsFrom(stored.cellRecords, stored.cellEvents), cellEvents: stored.cellEvents, cellsHeld: heldCellChanges(stored.held), ...(stored.settings === undefined ? {} : { settings: stored.settings }) };
}

function isStorageError(value: unknown): value is StorageError {
  return typeof value === "object" && value !== null && "code" in value;
}

// The listener for other tabs' writes. Opening again replaces it, so there is only ever one.
let stopListening: (() => void) | undefined;

/** Opens the repository on this device and loads what it holds. */
export async function openApp(indexedDB: IDBFactory | undefined = globalThis.indexedDB): Promise<void> {
  storedReturns.clear();
  if (indexedDB === undefined) {
    useApp.setState({ phase: "error", storageError: { code: "unavailable", message: "IndexedDB is not available" } });
    return;
  }
  const opened = await openRepository({
    indexedDB,
    nowMs: () => Date.now(),
    randomBytes: (length) => crypto.getRandomValues(new Uint8Array(length)),
    contentFor,
  });
  if (!opened.ok) {
    useApp.setState({ phase: "error", storageError: opened.error });
    return;
  }
  try {
    const loaded = await loadEverything(opened.value);
    useApp.setState({ phase: "ready", repo: opened.value, ...loaded, settings: loaded.settings });
    // Another tab of the app wrote something: read everything again, so this tab is never stale.
    stopListening?.();
    stopListening = listenForChanges(() => { void reload(); });
  } catch (cause) {
    useApp.setState({ phase: "error", storageError: isStorageError(cause) ? cause : { code: "unavailable", message: String(cause) } });
  }
}

// Reads of the stored records overlap: a reload after another tab's write reads every store, one
// after another, while a command here writes and reads its own run again. So each read takes a
// ticket before it starts (a settings write takes one once its write is stored), and it puts a
// slice of app state in place (one run, the cells, or the settings) only if no read that started
// later has put that slice in place already. A read that starts later sees every write stored
// before it, so the newest read wins, whichever finishes first.
let lastTicket = 0;
const sliceTickets = new Map<string, number>();

function takeTicket(): number {
  lastTicket += 1;
  return lastTicket;
}

/** Whether a read with this ticket may put this slice in place. If it may, its ticket is now the slice's. */
function claim(slice: string, ticket: number): boolean {
  if ((sliceTickets.get(slice) ?? 0) > ticket) return false;
  sliceTickets.set(slice, ticket);
  return true;
}

/** For each run, the later of two stamps. One of work since recorded over holds nothing back, so none has to go. */
function laterOf(one: AppState["returnsDue"], other: AppState["returnsDue"]): AppState["returnsDue"] {
  const later: Record<string, string> = { ...one };
  for (const [runId, hlc] of Object.entries(other)) if ((later[runId] ?? "") < hlc) later[runId] = hlc;
  return later;
}

/**
 * Keeps that a return is due on this run after its last work (engine.md 8.2). This tab holds it at
 * once, and storage keeps it for every tab and for a reload.
 */
export function keepReturnDue({ runId, state }: Pick<LoadedRun, "runId" | "state">): void {
  const { returnsDue, repo: repository } = useApp.getState();
  const { lastWorkHlc } = state;
  if ((returnsDue[runId] ?? "") < lastWorkHlc) useApp.setState({ returnsDue: { ...returnsDue, [runId]: lastWorkHlc } });
  if (repository === undefined || (storedReturns.get(runId) ?? "") >= lastWorkHlc) return;
  storedReturns.set(runId, lastWorkHlc);
  void repository.keepReturnDue(runId, lastWorkHlc).then((kept) => {
    // A write that failed is tried again the next time the return is seen due, each second.
    if (!kept.ok) storedReturns.delete(runId);
    else if (kept.value) announceChange();
  });
}

/** By run, the returns due that storage holds, or that are being written to it now. */
const storedReturns = new Map<string, string>();

type Snapshot = Awaited<ReturnType<typeof loadEverything>>;

/**
 * App state after a full read: each slice as the read found it, unless a read that started later
 * has put that slice in place already (a run that a command here read again meanwhile, for
 * example). Then the newer slice stays, a run this read did not find included.
 */
function newestOf(current: AppState, loaded: Snapshot, ticket: number): Partial<AppState> {
  const settings = claim("settings", ticket) ? { settings: loaded.settings } : {};
  const cells = claim("cells", ticket) ? { cells: loaded.cells, cellEvents: loaded.cellEvents, cellsRevision: loaded.cellsRevision, cellsHeld: loaded.cellsHeld } : {};
  const reminders = claim("reminders", ticket) ? { reminders: loaded.reminders } : {};
  const ids = [...new Set([...loaded.runs, ...current.runs].map((run) => run.runId))];
  const runs = ids.flatMap((runId) => {
    const source = claim(`run:${runId}`, ticket) ? loaded.runs : current.runs;
    const run = source.find((candidate) => candidate.runId === runId);
    return run === undefined ? [] : [run];
  });
  const sync = claim("sync", ticket) ? { sync: loaded.sync } : {};
  // A slice of its own: what waits is read again and again while a sync goes on, and that reads no id.
  const device = loaded.deviceId !== undefined && claim("device", ticket) ? { deviceId: loaded.deviceId } : {};
  return { ...settings, ...cells, ...reminders, ...sync, ...device, runs, returnsDue: laterOf(current.returnsDue, loaded.returnsDue), reopenedElsewhere: reopenedBy(current, runs) };
}

/**
 * The steps that a reopening on another device made pending again since this tab last read the run
 * (documentation/sync.md section 7.3), beside those the diver has yet to see. A step that is done
 * again, and a run that ended or was deleted, leave the list.
 */
function reopenedBy(current: AppState, runs: readonly LoadedRun[]): AppState["reopenedElsewhere"] {
  const reopened: Record<string, readonly string[]> = {};
  for (const run of runs) {
    const before = current.runs.find((candidate) => candidate.runId === run.runId);
    if (run.state.status !== "active" || before === undefined) continue;
    const known = new Set(before.events.map((event) => event.id));
    const fromElsewhere = before.events !== run.events && run.events.some((event) => event.type === "step.reopened" && !known.has(event.id) && deviceOf(event.hlc) !== current.deviceId);
    const isDone = (state: RunState, stepId: string) => ["completed", "skipped"].includes(state.steps[stepId]?.status ?? "pending");
    const now = fromElsewhere ? Object.keys(before.state.steps).filter((stepId) => isDone(before.state, stepId)) : [];
    const steps = [...new Set([...(current.reopenedElsewhere[run.runId] ?? []), ...now])].filter((stepId) => !isDone(run.state, stepId));
    if (steps.length > 0) reopened[run.runId] = steps;
  }
  return reopened;
}

/** The diver has seen which steps another device reopened in this run. */
export function dismissReopened(runId: string): void {
  useApp.setState(({ reopenedElsewhere }) => ({ reopenedElsewhere: Object.fromEntries(Object.entries(reopenedElsewhere).filter(([id]) => id !== runId)) }));
}

/** Reads what sync keeps again: what waits changes without any record changing. */
export async function reloadSync(): Promise<void> {
  const ticket = takeTicket();
  const { repo: repository } = useApp.getState();
  const sync = await repository?.sync.overview();
  if (sync?.ok === true && claim("sync", ticket)) useApp.setState({ sync: sync.value });
}

/** The diver has read which cells a deletion on another device put back in service. */
export async function dismissCellNotice(cellId: string): Promise<StorageError | undefined> {
  const dismissed = await repo().sync.dismissCellNotice(cellId);
  if (!dismissed.ok) return dismissed.error;
  tellOtherTabs();
  await reloadSync();
  return undefined;
}

/** Takes in the held changes whose clock is ahead: the diver accepts them, and this device's clock follows. */
export async function acceptHeldAhead(): Promise<StorageError | undefined> {
  const applied = await repo().sync.retryHeld(true);
  if (!applied.ok) return applied.error;
  tellOtherTabs();
  await reload();
  return undefined;
}

/**
 * Reads everything again: at open, after an import, after a delete, and when another tab says it
 * wrote something. A command touches one run, so `issue` reads only that run again (`reloadRun`).
 */
export async function reload(): Promise<void> {
  const ticket = takeTicket();
  try {
    const repository = repo();
    const loaded = await loadEverything(repository);
    // The records were opened anew meanwhile: what this read found, a device id included, is of the old ones.
    if (useApp.getState().repo !== repository) return;
    useApp.setState((current) => newestOf(current, loaded, ticket));
  } catch (cause) {
    useApp.setState({ phase: "error", storageError: isStorageError(cause) ? cause : { code: "unavailable", message: String(cause) } });
  }
}

/** Reads the cells again after a cell write. */
async function reloadCells(): Promise<void> {
  const ticket = takeTicket();
  try {
    const loaded = await loadCells(repo());
    if (claim("cells", ticket)) useApp.setState(loaded);
  } catch (cause) {
    useApp.setState({ phase: "error", storageError: isStorageError(cause) ? cause : { code: "unavailable", message: String(cause) } });
  }
}

/** Reads one run again after a command appended to it, and replaces only that run in app state. */
export async function reloadRun(runId: string): Promise<void> {
  const ticket = takeTicket();
  try {
    const loaded = await loadRunFrom(repo(), runId);
    if (!claim(`run:${runId}`, ticket)) return;
    const others = useApp.getState().runs.filter((run) => run.runId !== runId);
    useApp.setState({ runs: loaded === undefined ? others : [...others, loaded] });
  } catch (cause) {
    useApp.setState({ phase: "error", storageError: isStorageError(cause) ? cause : { code: "unavailable", message: String(cause) } });
  }
}

/** A change of settings, or a function that makes one from the record as stored when it is written. */
export type SettingsUpdate = SettingsChange | ((stored: Settings | undefined) => SettingsChange);

/**
 * Changes the stored settings, in the write queue and in one transaction, so a save never puts back
 * a setting that an earlier save, another tab, or an import changed. App state then holds the record
 * as stored, so a screen never shows a setting that was not written.
 */
export function updateSettings(update: SettingsUpdate): Promise<StorageError | undefined> {
  return enqueue(async () => {
    const written = await repo().changeSettings((stored) => (typeof update === "function" ? update(stored) : update));
    if (!written.ok) return written.error;
    announceChange();
    // The ticket is taken once the write is stored, so a reload that started earlier, and may have
    // read the record before this write, cannot put that older record back.
    if (claim("settings", takeTicket())) useApp.setState({ settings: written.value });
    // What this device shares with the other apps is kept with what sync keeps.
    if (useApp.getState().sync?.shared !== undefined) await reloadSync();
    return undefined;
  });
}

/** Keeps this device's theme apart from the diver's other devices and apps, or goes back to the shared one. */
export function keepThemeApart(apart: boolean): Promise<StorageError | undefined> {
  return enqueue(async () => {
    const kept = await repo().keepThemeApart(apart);
    if (!kept.ok) return kept.error;
    tellOtherTabs();
    await reload();
    return undefined;
  });
}

export function selectRun(runId: string | undefined): void {
  useApp.setState(runId === undefined ? { currentRunId: undefined } : { currentRunId: runId });
}

export function selectSheet(runId: string | undefined): void {
  useApp.setState(runId === undefined ? { currentSheetRunId: undefined } : { currentSheetRunId: runId });
}

/**
 * Deletes a run from this device permanently: storage writes its tombstone and removes its events
 * and drafts. Then every screen reads its data again, so the run leaves History, Status, and Today.
 */
export async function deleteRun(runId: string): Promise<StorageError | undefined> {
  const deleted = await repo().deleteRun(runId);
  if (!deleted.ok) return deleted.error;
  // Told as soon as it is stored, here and after every other write: this tab can be closed or loaded
  // again while it still reads its own data back.
  announceChange();
  const { currentRunId, currentSheetRunId } = useApp.getState();
  useApp.setState({
    ...(currentRunId === runId ? { currentRunId: undefined } : {}),
    ...(currentSheetRunId === runId ? { currentSheetRunId: undefined } : {}),
  });
  await reload();
  return undefined;
}

export function selectCell(cellId: string | undefined): void {
  useApp.setState(cellId === undefined ? { currentCellId: undefined } : { currentCellId: cellId });
}

/** Notes the screen the rig explorer is opened from. The model loads only once its screen shows. */
export function exploreFrom(screen: "today" | "status"): void {
  useApp.setState({ explorerFrom: screen });
}

/** Has Status open on one group of records, or on its first chart. */
export function openStatusRecords(records: RecordGroup | undefined): void {
  useApp.setState(records === undefined ? { statusRecords: undefined } : { statusRecords: records });
}

/** Opens a row of Settings as its own screen, or its list of rows. */
export function openSettingsSection(section: SettingsSection | undefined): void {
  useApp.setState(section === undefined ? { settingsSection: undefined } : { settingsSection: section });
}

/** Today's prompt after a Preflight tag opened the app. Setting it starts nothing. */
export function noteOpenedFromTag(opened: boolean): void {
  useApp.setState({ openedFromTag: opened });
}

/** History's unit report, open or closed. */
export function showUnitReport(open: boolean): void {
  useApp.setState({ showingUnitReport: open });
}

// Cells. There is no engine command layer for cells: src/app/cellActions.ts builds each event, and
// the cell fold decides the state. These functions only take the clock from the repository, store
// what they are given, and read the cells again.

export type CellOutcome =
  | { readonly ok: true; readonly cellId: string }
  | { readonly ok: false; readonly storage: StorageError }
  /** The cell was deleted, in another tab or window, before this write: nothing was stored. */
  | { readonly ok: false; readonly deleted: true }
  /** The record changed after the form opened, so nothing was stored. */
  | { readonly ok: false; readonly conflict: true }
  /** Another tab or window changed the cells after the screen showed them: nothing was stored. */
  | { readonly ok: false; readonly cellsChanged: true }
  | { readonly ok: false; readonly busy: true };

/**
 * Writes a cell record. A new cell gets a fresh UUIDv7; an edit passes `base`, the record the form
 * opened with, and stores only the fields the diver changed.
 */
export async function saveCellRecord(fields: CellFields, base?: CellRecord): Promise<CellOutcome> {
  let id = base?.id;
  if (id === undefined) {
    const fresh = repo().newId();
    if (!fresh.ok) return { ok: false, storage: fresh.error };
    id = fresh.value;
  }
  const written = await repo().saveCellRecord(id, fields, base);
  if (!written.ok) return { ok: false, storage: written.error };
  // A deletion is final: an edit of a cell deleted since this tab read it is not stored.
  if (!written.value.written && written.value.record.deleted) return { ok: false, deleted: true };
  if (written.value.written) announceChange();
  await reloadCells();
  if (!written.value.written) return { ok: false, conflict: true };
  return { ok: true, cellId: id };
}

/**
 * Stores one cell event, built by `make` from a fresh context taken from the repository's clock
 * (the instant, a stamp, and a UUIDv7). `make` returns undefined when the action is not offered.
 * `seen`: the version of the cells that the screen showed when the diver chose the action. Storage
 * appends the event only while it still stands, so nothing another tab stored in between, such as a
 * newer suspect mark or an earlier expiry date, is acted on unseen. `holds` says whether what the
 * diver was asked still fits the date, as storage is about to write: given the time the entry is dated.
 */
export async function recordCellEvent(make: (context: CommandContext) => CellEvent | undefined, seen: CellsRevision, holds?: (at: string) => boolean): Promise<CellOutcome | undefined> {
  const state = useApp.getState();
  if (state.busy) return { ok: false, busy: true };
  useApp.setState({ busy: true });
  try {
    const context = await repo().commandContext();
    if (!context.ok) return { ok: false, storage: context.error };
    const event = make(context.value);
    if (event === undefined) return undefined;
    const appended = await repo().appendCellEvent(event, seen, holds === undefined ? undefined : () => holds(event.at));
    if (!appended.ok) return { ok: false, storage: appended.error };
    // Only a stored event is a success: storage skips one for a cell deleted in another tab.
    if (appended.value === "skipped-deleted") return { ok: false, deleted: true };
    if (appended.value === "cells-stale" || appended.value === "stale") {
      await reload();
      return { ok: false, cellsChanged: true };
    }
    announceChange();
    await reloadCells();
    return { ok: true, cellId: event.cellId };
  } finally {
    useApp.setState({ busy: false });
  }
}

/**
 * Deletes a cell from this device permanently, then reads everything again. `seen` as for
 * `recordCellEvent`: the confirmation names the cells that the deletion puts back in service.
 */
export async function deleteCell(cellId: string, seen: CellsRevision): Promise<CellOutcome> {
  const deleted = await repo().deleteCell(cellId, seen);
  if (!deleted.ok) return { ok: false, storage: deleted.error };
  if (deleted.value === "cells-stale") {
    await reload();
    return { ok: false, cellsChanged: true };
  }
  announceChange();
  useApp.setState({ currentCellId: undefined });
  await reload();
  return { ok: true, cellId };
}

// Maintenance reminders. The due logic is the engine's (src/engine/reminders); these functions take
// the clock from the repository, store what they are given, and read the reminders again.

export type { ReminderFields };

async function reloadReminders(): Promise<void> {
  const ticket = takeTicket();
  try {
    const reminders = await loadReminders(repo());
    if (claim("reminders", ticket)) useApp.setState({ reminders });
  } catch (cause) {
    useApp.setState({ phase: "error", storageError: isStorageError(cause) ? cause : { code: "unavailable", message: String(cause) } });
  }
}

/**
 * Writes a reminder: a new one gets a fresh UUIDv7; an edit stores the fields that differ from
 * `base`, the version it started from. `deleted` in the outcome: the reminder was deleted before this
 * write. `conflict`: the stored version is no longer `base`, so nothing was kept of this one; the
 * stored version is read back into the list.
 */
export async function saveReminder(
  fields: ReminderFields,
  base?: ReminderRecord,
): Promise<{ readonly ok: true; readonly id: string } | { readonly ok: false; readonly storage: StorageError } | { readonly ok: false; readonly deleted: true } | { readonly ok: false; readonly conflict: true }> {
  let id = base?.id;
  if (id === undefined) {
    const fresh = repo().newId();
    if (!fresh.ok) return { ok: false, storage: fresh.error };
    id = fresh.value;
  }
  const written = await repo().saveReminder(id, fields, base);
  if (!written.ok) return { ok: false, storage: written.error };
  if (!written.value.written) {
    await reloadReminders();
    return written.value.record.deleted ? { ok: false, deleted: true } : { ok: false, conflict: true };
  }
  announceChange();
  await reloadReminders();
  return { ok: true, id };
}

/** Deletes a reminder from this device: storage writes its tombstone. */
export async function deleteReminder(reminderId: string): Promise<StorageError | undefined> {
  const deleted = await repo().deleteReminder(reminderId);
  if (!deleted.ok) return deleted.error;
  announceChange();
  await reloadReminders();
  return undefined;
}

// Export and import.

export async function exportEverything(): Promise<{ readonly ok: true; readonly json: string; readonly at: string } | { readonly ok: false; readonly storage: StorageError }> {
  const exported = await repo().exportAll();
  if (!exported.ok) return { ok: false, storage: exported.error };
  return { ok: true, json: JSON.stringify(exported.value, null, 2), at: exported.value.exportedAt };
}

export async function exportRunsCsv(): Promise<{ readonly ok: true; readonly csv: string } | { readonly ok: false; readonly storage: StorageError }> {
  const exported = await repo().exportRunsCsv();
  return exported.ok ? { ok: true, csv: exported.value } : { ok: false, storage: exported.error };
}

/** Imports an export document, all or nothing, then every screen reads its data again. */
export async function importDocument(document: unknown, allowFutureStamps: boolean): Promise<{ readonly ok: true; readonly report: ImportReport } | { readonly ok: false; readonly storage: StorageError }> {
  const imported = await repo().importAll(document, { allowFutureStamps });
  if (!imported.ok) return { ok: false, storage: imported.error };
  announceChange();
  await reload();
  return { ok: true, report: imported.value };
}

/**
 * The revision of a run as this tab holds it: its latest stamp and how many events it has. Of the
 * events, as storage reads it, not of the state: of two versions of one entry the state has one.
 */
export function revisionOf(run: LoadedRun): RunRevision {
  return { lastHlc: run.events.reduce<string>((latest, { hlc }) => (hlc > latest ? hlc : latest), ""), eventCount: run.events.length };
}

/**
 * Issues a command on a run as the caller holds it. A screen passes the run it shows, so what the
 * diver pressed is checked against what the screen said, and storage appends the event only while
 * the log is still that one: an import, or another tab's entry, that lands in between is never
 * acted on unseen, and the outcome says that the run changed. `cells`: the version of the cells that
 * a command naming the ones in service was built from. It is stored only while that still stands too.
 */
export function issueOn(run: LoadedRun, make: (context: CommandContext, state: RunState) => CommandResult, cells?: CellsRevision): Promise<IssueOutcome> {
  return issue(run.runId, (context) => {
    // Rule 8.2: a return once found due stays due, whatever the clock reads now, until it is recorded.
    // Storage read its own in the context; this tab may have found one it has not stored yet.
    const here = useApp.getState().returnsDue[run.runId] ?? "";
    const result = make(here > (context.returnDueHlc ?? "") ? { ...context, returnDueHlc: here } : context, run.state);
    if (!result.ok && result.error.code === "idle-gap") keepReturnDue(run);
    return result;
  }, (event) => repo().appendEvent(event, { ...revisionOf(run), ...(cells === undefined ? {} : { cells }) }), async (outcome) => {
    if (outcome === "cells-stale") await reloadCells();
    // Another tab found a return due, or the threshold changed, while this command was on its way.
    if (outcome === "return-due") keepReturnDue(run);
    await reloadRun(run.runId);
  });
}

/**
 * Issues a run's start and what is recorded with it, one event for each of `then`, each checked
 * against the run as the ones before it leave it. All are stored with the run's header, or none:
 * only while `stillHolds` accepts what storage holds at that moment. It gets the time then, never
 * before the start's own. The header comes from the settings it accepted. When it does not hold,
 * everything is read again, and the outcome says that something changed.
 */
export async function issueStart(
  make: (context: CommandContext) => CommandResult,
  then: readonly ((context: CommandContext, state: RunState) => CommandResult)[],
  stillHolds: (records: StartRecords, nowMs: number) => boolean,
): Promise<{ readonly ok: true; readonly runId: string } | IssueFailure> {
  const app = useApp.getState();
  if (app.busy) return { ok: false, busy: true };
  useApp.setState({ busy: true });
  try {
    const contexts = await repo().startContexts(1 + then.length);
    if (!contexts.ok) return { ok: false, storage: contexts.error };
    const [context, ...others] = contexts.value;
    const start = context === undefined ? undefined : make(context);
    if (start === undefined || !start.ok) return { ok: false, error: start?.error ?? { code: "invalid-input", field: "runId" } };
    const first = start.value;
    const events = [first];
    learnDeviceId(first.hlc);
    for (const [index, command] of then.entries()) {
      const [state, next] = [foldRun(events), others[index]];
      if (state === null || next === undefined) return { ok: false, error: { code: "invalid-input", field: "runId" } };
      const result = command(next, state);
      if (!result.ok) return { ok: false, error: result.error };
      events.push(result.value);
    }
    const started = await repo().startRun(events, (stored) =>
      stillHolds(recordsFrom(stored), Math.max(Date.parse(first.at), Date.now())) ? headerFromSettings(stored.settings) : undefined);
    if (!started.ok) return { ok: false, storage: started.error };
    if (started.value === "stale") {
      await reload();
      return { ok: false, changed: true };
    }
    announceChange();
    await reloadRun(first.runId);
    return { ok: true, runId: first.runId };
  } finally {
    useApp.setState({ busy: false });
  }
}

/**
 * A device whose id could not be read when the app opened learns it from its own stamp, whether or
 * not the command goes through: until then every run reads as last worked on elsewhere.
 */
function learnDeviceId(hlc: string): void {
  const deviceId = deviceOf(hlc);
  if (deviceId !== undefined && useApp.getState().deviceId === undefined) useApp.setState({ deviceId });
}

/**
 * Asks the engine for one event and has storage append it: one command at a time in this tab. Only a
 * stored event is a success. Storage skips an event of a run deleted in another tab, and refuses one
 * whose ground changed since the command was checked; `refused` then brings this tab up to date.
 */
async function issue(
  runId: string,
  make: (context: CommandContext) => CommandResult,
  append: (event: RunEvent) => ReturnType<Repository["appendEvent"]>,
  refused: (outcome: AppendOutcome) => Promise<void>,
): Promise<IssueOutcome> {
  const state = useApp.getState();
  if (state.busy) return { ok: false, busy: true };
  useApp.setState({ busy: true });
  try {
    const context = await repo().commandContext(runId);
    if (!context.ok) return { ok: false, storage: context.error };
    learnDeviceId(context.value.hlc);
    const result = make(context.value);
    if (!result.ok) return { ok: false, error: result.error };
    const appended = await append(result.value);
    if (!appended.ok) return { ok: false, storage: appended.error };
    if (appended.value === "skipped-deleted") return { ok: false, deleted: true };
    if (appended.value === "stale" || appended.value === "return-due" || appended.value === "cells-stale") {
      await refused(appended.value);
      if (appended.value === "cells-stale") return { ok: false, cellsChanged: true };
      return appended.value === "stale" ? { ok: false, changed: true } : { ok: false, error: { code: "idle-gap" } };
    }
    announceChange();
    await reloadRun(result.value.runId);
    return { ok: true, event: result.value };
  } finally {
    useApp.setState({ busy: false });
  }
}

/**
 * The header a run starts with: the diver name and unit serial in Settings at that moment, location
 * and buddy empty. Copied into the run's record, so a later change in Settings never rewrites it.
 */
export function headerFromSettings(settings: Settings | undefined): RunHeader {
  return { diver: settings?.diverName ?? "", unitSerial: unitSerialOf(settings) ?? "", location: "", buddy: "" };
}

/**
 * Writes the given fields of a run's header, stamped by the repository's clock, then reads the run
 * again. The other fields keep what is stored, so an edit here never puts back a field another tab
 * changed since this one read it. Writes are queued in order with the drafts, so a later edit never
 * lands before an earlier one. Once the run ended, in this tab or another, or its records no longer
 * fit together, nothing is written and the answer says which.
 */
export function writeRunHeader(runId: string, changes: Partial<RunHeader>): Promise<StorageError | "ended" | "unresolved" | undefined> {
  return enqueue(async () => {
    const written = await repo().changeRunHeader(runId, changes);
    if (!written.ok) return written.error;
    if (written.value === "written") announceChange();
    await reloadRun(runId);
    if (written.value === "ended" || written.value === "unresolved") return written.value;
    return undefined;
  });
}

/** A fresh UUIDv7 for a new run, from the repository. */
export function newRunId(): string | StorageError {
  const id = repo().newId();
  return id.ok ? id.value : id.error;
}

// The write queue: drafts (what the diver typed but has not completed), run headers, and settings.
// Writes are queued in order, so a later keystroke or save never lands before an earlier one, and a
// completion waits for the queue.

let draftQueue: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const next = draftQueue.then(task, task);
  draftQueue = next.catch(() => undefined);
  return next;
}

/** A draft write storage did not store, though nothing failed. */
export interface DraftDropped {
  readonly dropped: true;
  /**
   * The draft storage holds instead, when one typed later in another tab stands: last write wins.
   * Absent when the step was spent (completed, or reopened along with an earlier step) since the
   * values were typed, or the run was deleted: then storage holds nothing for it from this write.
   */
  readonly stored?: StepDraft;
}

/**
 * Writes what was typed for a step. An error says the draft is not stored, so a reload would lose
 * it. `seen` is the ids of the events spending the step's typed values that the run's log
 * held in this tab when the values were typed (`spendIds`): storage drops the draft if the log
 * holds one more by the time the queued write runs, here or from another tab or an import, and
 * says so.
 */
export function writeDraft(draft: Omit<StepDraft, "updated">, seen: readonly string[] = []): Promise<StorageError | DraftDropped | undefined> {
  return enqueue(async () => {
    const stamp = await repo().nextStamp();
    if (!stamp.ok) return stamp.error;
    const written = await repo().writeDraft({ ...draft, ...(seen.length === 0 ? {} : { seen }), updated: stamp.value });
    if (!written.ok) return written.error;
    if (written.value.written) return undefined;
    const stored = written.value.record;
    return stored.updated === stamp.value ? { dropped: true } : { dropped: true, stored };
  });
}

/**
 * Deletes the drafts of these steps that a later completion of their step spent, and returns the
 * drafts that stay: one typed after the completion, once its step was reopened, here or in another
 * tab, is newer and is kept. Queued after every earlier write, so each is judged as stored. When
 * storage fails, nothing is returned, and a spent draft left behind is never listed again.
 */
export function deleteSpentDrafts(runId: string, stepIds: readonly string[]): Promise<readonly StepDraft[] | undefined> {
  return enqueue(async () => {
    const kept = await repo().deleteSupersededDrafts(runId, stepIds);
    return kept.ok ? kept.value : undefined;
  });
}

export function listDrafts(runId: string): Promise<readonly StepDraft[]> {
  return enqueue(async () => {
    const drafts = await repo().listDrafts(runId);
    return drafts.ok ? drafts.value : [];
  });
}

/** Waits for every queued draft write, before a completion reads or clears them. */
export function draftsSettled(): Promise<unknown> {
  return enqueue(async () => undefined);
}
