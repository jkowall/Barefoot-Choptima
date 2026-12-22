/**
 * Whether a run is owed a return (engine.md rules 8.1 and 8.2), as the screens show it. What the
 * clock shows is kept once it calls for a return (`keepReturnDue`), so a gap that was on screen, or
 * passed while another screen was open, does not go away when the clock is corrected.
 */
import { useEffect, useMemo } from "react";
import { returnGap } from "../engine";
import type { ReturnGap } from "../engine";
import { clockNow, useNow } from "./hooks";
import { idleThreshold, keepReturnDue, useApp, type LoadedRun } from "./store";

type Run = Pick<LoadedRun, "runId" | "state">;

/** A device id not read yet matches no entry, so the gap reads as unknown rather than as none. */
function gapAt({ runId, state }: Run, nowMs: number): ReturnGap {
  const { settings, deviceId, returnsDue } = useApp.getState();
  return returnGap(state, new Date(nowMs).toISOString(), deviceId ?? "", idleThreshold(settings), returnsDue[runId]);
}

/**
 * The gap of the run a screen shows. What is shown and what is kept come from one reading of the
 * clock, so a return on screen is always kept. The clock is read again whenever the run changes,
 * and never taken from the last tick: a tab in the background may not have ticked since before
 * another tab's latest entry, which would then seem to come from the future.
 */
export function useReturnGap(run: LoadedRun, tick: number): ReturnGap {
  const reading = useMemo(() => ({ run, tick, at: clockNow() }), [run, tick]);
  const gap = gapAt(run, reading.at);
  useEffect(() => { if (gap.due) keepReturnDue(run); }, [run, gap.due]);
  return gap;
}

/** Watches every run in progress, whichever screen is open. */
export function useReturnsDue(): void {
  const { runs, phase } = useApp();
  const now = useNow();
  useEffect(() => {
    if (phase !== "ready") return;
    for (const run of runs) if (run.state.status === "active" && gapAt(run, clockNow()).due) keepReturnDue(run);
  }, [runs, now, phase]);
}
