import { compareInstants } from "../../engine";
import type { LoadedRun } from "../store";

/**
 * The run the runner shows: the one chosen on Today, else the most recently active, else the latest
 * that ended. It never comes by itself to a run whose list this app does not hold.
 */
export function pickRun(runs: readonly LoadedRun[], currentRunId: string | undefined): LoadedRun | undefined {
  const chosen = runs.find((run) => run.runId === currentRunId);
  if (chosen) return chosen;
  const held = runs.filter((run) => run.content !== undefined);
  const active = held.filter((run) => run.state.status === "active").sort((a, b) => compareInstants(b.state.lastEventAt, a.state.lastEventAt));
  if (active[0]) return active[0];
  return [...held].sort((a, b) => ((a.state.endedAt ?? "") < (b.state.endedAt ?? "") ? 1 : -1))[0];
}

/**
 * Whether the run that was on screen is gone: deleted in another tab or on another device. The
 * runner says so, and never goes on with another run in its place.
 */
export function chosenRunGone(runs: readonly LoadedRun[], currentRunId: string | undefined): boolean {
  return currentRunId !== undefined && !runs.some((run) => run.runId === currentRunId);
}

/** True when the runner shows a run that is still going: the navigation gives its place to the step. */
export function runInFocus(runs: readonly LoadedRun[], currentRunId: string | undefined): boolean {
  if (chosenRunGone(runs, currentRunId)) return false;
  const run = pickRun(runs, currentRunId);
  return run?.content !== undefined && run.state.status === "active";
}
