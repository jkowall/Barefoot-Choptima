import { runOutcome } from "../../engine";
import { standingOf } from "../standing";
import type { LoadedRun } from "../store";
import { HISTORY } from "../words";

/**
 * How History and the build sheet name a run's status. A run whose merged records clash, and one
 * whose merged records could not be checked, each say so first (engine.md 5.17), and a completed run that merged records left
 * with steps pending or stale says so (5.12), as the summary does, both in the caution tone.
 * Never a verdict: completed means every step was done or skipped.
 */
export function runStatus(run: Pick<LoadedRun, "content" | "state" | "events">): { readonly label: string; readonly tone: "neutral" | "caution" } {
  const standing = standingOf(run).kind;
  if (standing === "conflict") return { label: HISTORY.clash, tone: "caution" };
  if (standing === "unchecked") return { label: HISTORY.unchecked, tone: "caution" };
  // One device's run that ended with steps open names that, which says more than incomplete does.
  if (run.content !== undefined && runOutcome(run.content.definition, run.content.text, run.state).kind === "completed-with-open-steps") {
    return { label: HISTORY.openSteps, tone: "caution" };
  }
  if (standing === "incomplete") return { label: HISTORY.incomplete, tone: "caution" };
  return { label: HISTORY.status[run.state.status], tone: "neutral" };
}
