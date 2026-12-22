/**
 * The recent builds the unit report lists: completed Assembly and Survival runs, newest first,
 * with the counts History shows for each. Pure: it reads loaded runs and computes nothing new.
 */
import type { ChecklistKind } from "../../checklists/types";
import { activity, BY_THEMSELVES, compareInstants, laterFirst, runCellReadings } from "../../engine";
import type { ClockOrder, Hlc, LinearityThresholds, Moment, StatsRun } from "../../engine";
import type { Settings } from "../../storage";
import { cellFlagCount } from "../stats";
import { lastOf, lastReading } from "../omitted";
import { isUnresolved } from "../standing";
import type { LoadedRun } from "../store";
import { otherUnit } from "../unit";

/** How many builds the report lists. */
export const REPORT_BUILD_COUNT = 10;

const BUILD_KINDS: ReadonlySet<ChecklistKind> = new Set(["assembly", "survival"]);

export interface ReportBuild {
  readonly run: LoadedRun;
  /** Undefined when this app does not hold the run's content version. */
  readonly counts?: { readonly skipped: number; readonly early: number; readonly flags: number };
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
export function unresolvedBuilds(runs: readonly LoadedRun[], settings?: Settings): readonly LoadedRun[] {
  return runs.filter((run) => finishedBuild(run) && !otherUnit(run, settings) && isUnresolved(run));
}

/** How many builds were left out of the report because they are of another unit: another serial, or the other generation. */
export function otherUnitBuildCount(runs: readonly LoadedRun[], settings: Settings | undefined): number {
  return runs.filter((run) => isBuild(run) && otherUnit(run, settings)).length;
}

/**
 * Every build of the unit in Settings, newest first, with nothing worked out for it: the ones Today
 * goes by (`otherUnit`), so one unit's report never shows another's builds.
 */
export function unitBuilds(runs: readonly LoadedRun[], settings?: Settings): readonly LoadedRun[] {
  return runs
    .filter((run) => isBuild(run) && !otherUnit(run, settings))
    .sort((a, b) => laterFirst(a.state, b.state));
}

export function recentBuilds(runs: readonly LoadedRun[], current: LinearityThresholds, count = REPORT_BUILD_COUNT, settings?: Settings): readonly ReportBuild[] {
  return unitBuilds(runs, settings)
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
 * recorded with that cell in its position) that may have been completed after `after`, or any at all
 * when `after` is absent. Such a run cannot be read into points, so the report's latest reading may not be the
 * cell's latest.
 */
export function newerUnreadableReading(runs: readonly LoadedRun[], cellId: string, after?: Moment, clocks: ClockOrder = BY_THEMSELVES): boolean {
  return runs.some((run) => run.content === undefined && Object.values(run.state.steps).some((step) =>
    step.status === "completed"
    && (after === undefined || (step.completedAt !== undefined && step.completedHlc !== undefined && clocks.mayFollow({ at: step.completedAt, hlc: step.completedHlc }, after)))
    && Object.values(step.values).some((value) => (value.kind === "number" || value.kind === "toggle") && value.cellId === cellId)));
}

/**
 * The stamp a run's cell readings were taken under: the latest of them. For a run whose content
 * version is not held, the latest completion of a step holding a value recorded with a cell in its
 * position. For a run whose merged records clash, its last completion holding a cell reading,
 * applied or not. A run with none falls back to its last work.
 */
export function cellReadingStamp(run: LoadedRun): Hlc {
  // An unresolved run: its folded state may lack a reading the diver took, so its events are read.
  if (isUnresolved(run)) return lastReading(run)?.hlc ?? run.state.lastWorkHlc;
  // A run this app can read: every cell reading its list records, registered cell or not.
  if (run.content !== undefined) return lastOf(runCellReadings(run.content.definition, run.state))?.hlc ?? run.state.lastWorkHlc;
  const read = Object.values(run.state.steps).flatMap((step) =>
    step.status === "completed" && step.completedAt !== undefined && step.completedHlc !== undefined
    && Object.values(step.values).some((value) => (value.kind === "number" || value.kind === "toggle") && value.cellId !== undefined)
      ? [{ at: step.completedAt, hlc: step.completedHlc }] : []);
  return lastOf(read)?.hlc ?? run.state.lastWorkHlc;
}

/** Runs newest first by when their cell readings were taken, not by when they were finished. */
export function byReadingTime<T extends LoadedRun>(runs: readonly T[]): readonly T[] {
  return runs.map((run) => ({ run, stamp: cellReadingStamp(run) }))
    .sort((a, b) => (a.stamp === b.stamp ? (a.run.runId < b.run.runId ? 1 : -1) : a.stamp < b.stamp ? 1 : -1))
    .map((item) => item.run);
}
