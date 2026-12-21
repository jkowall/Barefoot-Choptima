/**
 * The recent builds the unit report lists: completed Assembly and Survival runs, newest first,
 * with the counts History shows for each. Pure: it reads loaded runs and computes nothing new.
 */
import type { ChecklistKind } from "../../checklists/types";
import { activity, compareInstants, runCellReadings } from "../../engine";
import type { LinearityThresholds, StatsRun } from "../../engine";
import { cellFlagCount } from "../stats";
import { lastReadingEventAt } from "../omitted";
import { isUnresolved } from "../standing";
import type { LoadedRun } from "../store";

/** How many builds the report lists. */
export const REPORT_BUILD_COUNT = 10;

const BUILD_KINDS: ReadonlySet<ChecklistKind> = new Set(["assembly", "survival"]);

export interface ReportBuild {
  readonly run: LoadedRun;
  /** Undefined when this app does not hold the run's content version. */
  readonly counts?: { readonly skipped: number; readonly early: number; readonly flags: number };
}

/** True when a run was recorded for a different unit than `serial`: both serials known and not the same. */
export function otherUnit(run: LoadedRun, serial: string | undefined): boolean {
  const recorded = run.header?.unitSerial.trim() ?? "";
  const current = serial?.trim() ?? "";
  return recorded !== "" && current !== "" && recorded !== current;
}

function finishedBuild(run: LoadedRun): boolean {
  return run.state.status === "completed" && run.state.endedAt !== undefined && BUILD_KINDS.has(run.state.kind);
}

/**
 * A completed build (Assembly or Survival) with an end time: the runs the report lists. A run whose
 * merged records clash (engine.md 5.17) is no completed build.
 */
function isBuild(run: LoadedRun): boolean {
  return finishedBuild(run) && !isUnresolved(run);
}

/**
 * This unit's finished builds whose merged records clash or could not be checked. The report never
 * lists them, but says how many it left out, and never shows an older check as the latest past one.
 */
export function unresolvedBuilds(runs: readonly LoadedRun[], serial?: string): readonly LoadedRun[] {
  return runs.filter((run) => finishedBuild(run) && !otherUnit(run, serial) && isUnresolved(run));
}

/** How many builds were left out of the report because they were recorded for another unit serial. */
export function otherUnitBuildCount(runs: readonly LoadedRun[], serial: string | undefined): number {
  return runs.filter((run) => isBuild(run) && otherUnit(run, serial)).length;
}

/**
 * Every build for this unit, newest first, with nothing worked out for it. With a unit serial,
 * builds recorded for another serial are left out, so one unit's report never shows another's
 * builds; a build with no recorded serial stays.
 */
export function unitBuilds(runs: readonly LoadedRun[], serial?: string): readonly LoadedRun[] {
  return runs
    .filter((run) => isBuild(run) && !otherUnit(run, serial))
    .sort((a, b) => compareInstants(b.state.endedAt ?? "", a.state.endedAt ?? "") || (a.runId < b.runId ? 1 : -1));
}

export function recentBuilds(runs: readonly LoadedRun[], current: LinearityThresholds, count = REPORT_BUILD_COUNT, serial?: string): readonly ReportBuild[] {
  return unitBuilds(runs, serial)
    .slice(0, count)
    .map((run) => {
      if (run.content === undefined) return { run };
      const stats: StatsRun = { definition: run.content.definition, state: run.state };
      const counts = activity([stats]).runs[0];
      if (counts === undefined) return { run };
      return { run, counts: { skipped: counts.skippedSteps, early: counts.timersFinishedEarly, flags: counts.valuesOutOfRange + cellFlagCount(stats, current) } };
    });
}

/** The start of the oldest run on this device, or undefined when there is none. */
export function firstRunAt(runs: readonly LoadedRun[]): string | undefined {
  return [...runs].map((run) => run.state.startedAt).sort(compareInstants)[0];
}

/**
 * Whether a run whose content version this app does not have holds a reading of `cellId` (a value
 * recorded with that cell in its position) completed after `after`, or at all when `after` is
 * absent. Such a run cannot be read into points, so the report's latest reading may not be the
 * cell's latest.
 */
export function newerUnreadableReading(runs: readonly LoadedRun[], cellId: string, after?: string): boolean {
  return runs.some((run) => run.content === undefined && Object.values(run.state.steps).some((step) =>
    step.status === "completed"
    && (after === undefined || (step.completedAt !== undefined && compareInstants(step.completedAt, after) > 0))
    && Object.values(step.values).some((value) => (value.kind === "number" || value.kind === "toggle") && value.cellId === cellId)));
}

/**
 * When a run's cell readings were taken: the latest of its cell readings. For a run whose content
 * version is not held, the latest completion of a step holding a value recorded with a cell in its
 * position. For a run whose merged records clash, its last completion holding a cell reading,
 * applied or not. A run with none falls back to when it ended or started.
 */
export function cellReadingAt(run: LoadedRun): string {
  let latest: string | undefined;
  const later = (at: string) => { if (latest === undefined || compareInstants(at, latest) > 0) latest = at; };
  // An unresolved run: its folded state may lack a reading the diver took, so its events are read.
  if (isUnresolved(run)) return lastReadingEventAt(run) ?? run.state.endedAt ?? run.state.startedAt;
  // A run this app can read: every cell reading its list records, registered cell or not.
  if (run.content !== undefined) {
    for (const reading of runCellReadings(run.content.definition, run.state)) later(reading.at);
    return latest ?? run.state.endedAt ?? run.state.startedAt;
  }
  for (const step of Object.values(run.state.steps)) {
    if (step.status !== "completed" || step.completedAt === undefined) continue;
    if (!Object.values(step.values).some((value) => (value.kind === "number" || value.kind === "toggle") && value.cellId !== undefined)) continue;
    later(step.completedAt);
  }
  return latest ?? run.state.endedAt ?? run.state.startedAt;
}

/** Runs newest first by when their cell readings were taken, not by when they were finished. */
export function byReadingTime<T extends LoadedRun>(runs: readonly T[]): readonly T[] {
  return runs.map((run) => ({ run, at: cellReadingAt(run) }))
    .sort((a, b) => compareInstants(b.at, a.at) || (a.run.runId < b.run.runId ? 1 : -1))
    .map((item) => item.run);
}
