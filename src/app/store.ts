/**
 * App state: the open repository, the diver's settings, the runs and cells folded from what is
 * stored, and the run the runner shows. Every change to a run goes through `issue`, which takes its
 * time and stamp from the repository's clock, asks the engine for the one event, and appends it.
 * Nothing here builds an event or decides whether an action is allowed: the engine does.
 */
import { create } from "zustand";
import { DEFAULT_LINEARITY_THRESHOLDS, foldCells, foldRun } from "../engine";
import type { CellRecord, CellState, CommandContext, CommandError, CommandResult, LinearityThresholds, RunEvent, RunState } from "../engine";
import type { UnitGeneration } from "../checklists/types";
import { openRepository } from "../storage";
import type { Repository, Settings, StepDraft, StorageError } from "../storage";
import { contentFor, type RunContent } from "./content";

/** engine.md 8.2: the diver's own choice; 30 minutes until Settings changes it. */
export const DEFAULT_IDLE_GAP_SECONDS = 30 * 60;
/**
 * The stale-build threshold, 24 hours. `Settings` has no field for it yet, so Part 1 uses the
 * default; the brief's Settings screen needs a storage field to make it the diver's choice.
 */
export const DEFAULT_STALE_BUILD_SECONDS = 24 * 60 * 60;

export interface LoadedRun {
  readonly runId: string;
  readonly state: RunState;
  readonly events: readonly RunEvent[];
  /** Undefined when this app does not hold the content version the run started with. */
  readonly content?: RunContent;
}

export interface CellEntry {
  readonly record: CellRecord;
  readonly state: CellState;
}

export type IssueOutcome =
  | { readonly ok: true; readonly event: RunEvent }
  | { readonly ok: false; readonly error: CommandError }
  | { readonly ok: false; readonly storage: StorageError }
  /** Another command is still being written; this one was not sent. */
  | { readonly ok: false; readonly busy: true };

/** Every way a command can end without an event. */
export type IssueFailure = Exclude<IssueOutcome, { readonly ok: true }>;

interface AppState {
  readonly phase: "loading" | "error" | "ready";
  readonly repo?: Repository;
  readonly storageError?: StorageError;
  /** Undefined until first run is complete. */
  readonly settings?: Settings;
  readonly runs: readonly LoadedRun[];
  readonly cells: readonly CellEntry[];
  /** The run the runner shows, chosen on Today. Never in the address bar. */
  readonly currentRunId?: string;
  readonly busy: boolean;
}

export const useApp = create<AppState>(() => ({ phase: "loading", runs: [], cells: [], busy: false }));

function repo(): Repository {
  const value = useApp.getState().repo;
  if (value === undefined) throw new Error("The repository is not open");
  return value;
}

export function idleThreshold(settings: Settings | undefined): number {
  return settings?.idleGapThresholdSeconds ?? DEFAULT_IDLE_GAP_SECONDS;
}

export function thresholds(settings: Settings | undefined): LinearityThresholds {
  return settings?.linearityThresholds ?? DEFAULT_LINEARITY_THRESHOLDS;
}

async function loadRunFrom(repository: Repository, runId: string): Promise<LoadedRun | undefined> {
  const events = await repository.listEvents(runId);
  if (!events.ok) throw events.error;
  const state = foldRun(events.value);
  if (state === null) return undefined;
  const content = contentFor(state.content);
  return { runId, state, events: events.value, ...(content === undefined ? {} : { content }) };
}

async function loadEverything(repository: Repository): Promise<Pick<AppState, "settings" | "runs" | "cells">> {
  const settings = await repository.readSettings();
  if (!settings.ok) throw settings.error;
  const summaries = await repository.listRuns();
  if (!summaries.ok) throw summaries.error;
  const runs: LoadedRun[] = [];
  for (const summary of summaries.value) {
    if (summary.record?.deleted === true || summary.started === undefined) continue;
    const run = await loadRunFrom(repository, summary.runId);
    if (run !== undefined) runs.push(run);
  }
  const records = await repository.listCellRecords();
  if (!records.ok) throw records.error;
  const events = await repository.listCellEvents();
  if (!events.ok) throw events.error;
  const states = foldCells(events.value);
  const cells = records.value
    .filter((record) => !record.deleted)
    .map((record) => ({ record, state: states[record.id] ?? { cellId: record.id, status: "spare" as const, suspect: false, history: [] } }));
  return { ...(settings.value === undefined ? {} : { settings: settings.value }), runs, cells };
}

function isStorageError(value: unknown): value is StorageError {
  return typeof value === "object" && value !== null && "code" in value;
}

/** Opens the repository on this device and loads what it holds. */
export async function openApp(indexedDB: IDBFactory | undefined = globalThis.indexedDB): Promise<void> {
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
  } catch (cause) {
    useApp.setState({ phase: "error", storageError: isStorageError(cause) ? cause : { code: "unavailable", message: String(cause) } });
  }
}

/**
 * Reads everything again: at open, after an import, and after a delete. A command touches one run,
 * so `issue` reads only that run again (`reloadRun`).
 */
export async function reload(): Promise<void> {
  try {
    const loaded = await loadEverything(repo());
    useApp.setState({ ...loaded, settings: loaded.settings });
  } catch (cause) {
    useApp.setState({ phase: "error", storageError: isStorageError(cause) ? cause : { code: "unavailable", message: String(cause) } });
  }
}

/** Reads one run again after a command appended to it, and replaces only that run in app state. */
export async function reloadRun(runId: string): Promise<void> {
  try {
    const loaded = await loadRunFrom(repo(), runId);
    const others = useApp.getState().runs.filter((run) => run.runId !== runId);
    useApp.setState({ runs: loaded === undefined ? others : [...others, loaded] });
  } catch (cause) {
    useApp.setState({ phase: "error", storageError: isStorageError(cause) ? cause : { code: "unavailable", message: String(cause) } });
  }
}

/** Writes the settings from first run. The stamp comes from the repository's clock. */
export async function saveSettings(values: { readonly generation: UnitGeneration; readonly pressureUnit: Settings["pressureUnit"] }): Promise<StorageError | undefined> {
  const stamp = await repo().nextStamp();
  if (!stamp.ok) return stamp.error;
  const current = useApp.getState().settings;
  const settings: Settings = {
    pressureUnit: values.pressureUnit,
    idleGapThresholdSeconds: current?.idleGapThresholdSeconds ?? DEFAULT_IDLE_GAP_SECONDS,
    generation: values.generation,
    ...(current?.linearityThresholds === undefined ? {} : { linearityThresholds: current.linearityThresholds }),
    updated: stamp.value,
  };
  const written = await repo().writeSettings(settings);
  if (!written.ok) return written.error;
  useApp.setState({ settings });
  return undefined;
}

export function selectRun(runId: string | undefined): void {
  useApp.setState(runId === undefined ? { currentRunId: undefined } : { currentRunId: runId });
}

/**
 * Asks the engine for one event with a fresh context from the repository's clock, and appends it.
 * When the engine refuses, nothing is written and the error is returned for the screen to show.
 */
export async function issue(make: (context: CommandContext) => CommandResult): Promise<IssueOutcome> {
  const state = useApp.getState();
  if (state.busy) return { ok: false, busy: true };
  useApp.setState({ busy: true });
  try {
    const context = await repo().commandContext(idleThreshold(state.settings));
    if (!context.ok) return { ok: false, storage: context.error };
    const result = make(context.value);
    if (!result.ok) return { ok: false, error: result.error };
    const appended = await repo().appendEvent(result.value);
    if (!appended.ok) return { ok: false, storage: appended.error };
    await reloadRun(result.value.runId);
    return { ok: true, event: result.value };
  } finally {
    useApp.setState({ busy: false });
  }
}

/** A fresh UUIDv7 for a new run, from the repository. */
export function newRunId(): string | StorageError {
  const id = repo().newId();
  return id.ok ? id.value : id.error;
}

// Drafts: what the diver typed but has not completed. Writes are queued in order, so a later
// keystroke never lands before an earlier one, and a completion waits for the queue.

let draftQueue: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const next = draftQueue.then(task, task);
  draftQueue = next.catch(() => undefined);
  return next;
}

export function writeDraft(draft: Omit<StepDraft, "updated">): Promise<void> {
  return enqueue(async () => {
    const stamp = await repo().nextStamp();
    if (!stamp.ok) return;
    await repo().writeDraft({ ...draft, updated: stamp.value });
  });
}

export function deleteDraft(runId: string, stepId: string): Promise<void> {
  return enqueue(async () => {
    await repo().deleteDraft(runId, stepId);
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
