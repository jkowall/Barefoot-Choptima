import { runOutcome } from "../../engine";
import type { LoadedRun } from "../store";
import { HISTORY } from "../words";

/**
 * How History and the build sheet name a run's status. A completed run that merged records left
 * with steps pending or stale says so (engine.md 5.12), as the summary does, in the caution tone.
 * Never a verdict: completed means every step was done or skipped.
 */
export function runStatus(run: Pick<LoadedRun, "content" | "state">): { readonly label: string; readonly tone: "neutral" | "caution" } {
  if (run.content !== undefined && runOutcome(run.content.definition, run.content.text, run.state).kind === "completed-with-open-steps") {
    return { label: HISTORY.openSteps, tone: "caution" };
  }
  return { label: HISTORY.status[run.state.status], tone: "neutral" };
}
