/**
 * Whether a run is owed a return (engine.md rules 8.1 and 8.2), as the screens show it. What the
 * clock shows is kept once it calls for a return (src/platform/returnsDue.ts), so a gap that was on
 * screen, or passed while another screen was open, does not go away when the clock is corrected.
 */
import { useEffect } from "react";
import { returnGap } from "../engine";
import type { ReturnGap } from "../engine";
import { forgetReturnsDue, noteReturnDue, returnDueHlc } from "../platform/returnsDue";
import { useNow } from "./hooks";
import { idleThreshold, useApp, type LoadedRun } from "./store";

/** A device id not read yet matches no entry, so the gap reads as unknown rather than as none. */
function gapAt({ runId, state }: Pick<LoadedRun, "runId" | "state">, nowMs: number): ReturnGap {
  const { settings, deviceId } = useApp.getState();
  return returnGap(state, new Date(nowMs).toISOString(), deviceId ?? "", idleThreshold(settings), returnDueHlc(runId));
}

/**
 * Keeps the return when one is due by the clock as it reads now. Never by a screen's own time: a tab
 * in the background may not have ticked since before another tab's latest entry, and that entry would
 * then seem to come from the future.
 */
function keepIfDue(run: Pick<LoadedRun, "runId" | "state">): void {
  if (gapAt(run, Date.now()).due) noteReturnDue(run.runId, run.state.lastWorkHlc);
}

/** The gap of the run a screen shows, at the screen's own time. A return found due is kept. */
export function useReturnGap(run: LoadedRun, now: number): ReturnGap {
  useEffect(() => { keepIfDue(run); }, [run, now]);
  return gapAt(run, now);
}

/** Watches every run in progress, whichever screen is open, and lets go of the ones that ended. */
export function useReturnsDue(): void {
  const { runs, phase } = useApp();
  const now = useNow();
  useEffect(() => {
    if (phase !== "ready") return;
    for (const run of runs) if (run.state.status === "active") keepIfDue(run);
    forgetReturnsDue(runs.filter((run) => run.state.status !== "active").map((run) => run.runId));
  }, [runs, now, phase]);
}
