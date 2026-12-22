/**
 * Whether a run's records count (engine.md rule 5.17), as the engine judges it (`runStanding`). A
 * run whose merged records clash, whose merged records could not be checked because this build does
 * not hold its content version, or whose records are incomplete, is unresolved: it is shown with a
 * caution and never counts as a finished list, so no suggestion, build fact, stale-build check,
 * report, or statistic reads it. The diver resolves it by starting the list again. A run that this
 * device knows it may hold only part of (its `hold`, documentation/sync.md section 7.6) is unresolved
 * too, as incomplete, though its entries fit together. Worked out once for each events array, because the engine asks the commands about every event of the run.
 */
import { runStanding } from "../engine";
import type { RunEvent, RunStanding, RunState } from "../engine";
import type { LoadedRun } from "./store";

export type Standing = RunStanding;

const known = new WeakMap<readonly RunEvent[], { readonly content: LoadedRun["content"]; readonly standing: Standing }>();

export function standingOf(run: Pick<LoadedRun, "events" | "content" | "hold">): Standing {
  const cached = known.get(run.events);
  const standing = cached !== undefined && cached.content === run.content ? cached.standing : runStanding(run.events, run.content);
  if (standing !== cached?.standing) known.set(run.events, { content: run.content, standing });
  return run.hold !== undefined && standing.kind === "clear" ? { kind: "incomplete", conflicts: [] } : standing;
}

/** True when the run's records clash, could not be checked, or are incomplete: it counts as no finished list. */
export function isUnresolved(run: Pick<LoadedRun, "events" | "content" | "hold">): boolean {
  return standingOf(run).kind !== "clear";
}

/** The runs that count, as the suggestion and build facts read them: every unresolved run left out. */
export function countedStates(runs: readonly LoadedRun[]): readonly RunState[] {
  return runs.filter((run) => !isUnresolved(run)).map((run) => run.state);
}

/** The runs that count, whole: every unresolved run left out. */
export function countedRuns(runs: readonly LoadedRun[]): readonly LoadedRun[] {
  return runs.filter((run) => !isUnresolved(run));
}

/** True for a run in progress that the diver can go on with: its records fit and this app holds its list. */
export function canGoOn(run: Pick<LoadedRun, "events" | "content" | "state" | "hold">): boolean {
  return run.state.status === "active" && run.content !== undefined && !isUnresolved(run);
}

/** True when no chart or total reads the run: it is unresolved, or this app does not hold its list. */
export function isLeftOut(run: Pick<LoadedRun, "events" | "content" | "hold">): boolean {
  return run.content === undefined || isUnresolved(run);
}
