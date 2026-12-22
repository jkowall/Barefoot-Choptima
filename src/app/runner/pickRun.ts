import { compareInstants } from "../../engine";
import type { LoadedRun } from "../store";

/** The run the runner shows: the one chosen on Today, else the most recently active, else the latest that ended. */
export function pickRun(runs: readonly LoadedRun[], currentRunId: string | undefined): LoadedRun | undefined {
  const chosen = runs.find((run) => run.runId === currentRunId);
  if (chosen) return chosen;
  const active = runs.filter((run) => run.state.status === "active").sort((a, b) => compareInstants(b.state.lastEventAt, a.state.lastEventAt));
  if (active[0]) return active[0];
  return [...runs].sort((a, b) => ((a.state.endedAt ?? "") < (b.state.endedAt ?? "") ? 1 : -1))[0];
}

/** True when the runner shows a run that is still going: the navigation gives its place to the step. */
export function runInFocus(runs: readonly LoadedRun[], currentRunId: string | undefined): boolean {
  const run = pickRun(runs, currentRunId);
  return run?.content !== undefined && run.state.status === "active";
}
