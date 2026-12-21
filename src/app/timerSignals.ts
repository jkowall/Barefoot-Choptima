import { useEffect, useRef, useState } from "react";
import { instantMs } from "../engine/instant";
import { parseHlc } from "../engine";
import { signalMinimumReached } from "../platform/signal";
import { isUnresolved } from "./standing";
import { signalSettings, useApp, type LoadedRun } from "./store";

/** A started timer of a pending step in an active run. */
export interface RunningTimer {
  /** The run, the step, and the start: a timer started again is a new timer. */
  readonly key: string;
  /** When the timer reaches its minimum, in milliseconds since the epoch. */
  readonly minimumAtMs: number;
}

/**
 * Every timer of a pending step in an active run that this device started, with when it reaches its
 * minimum. A timer started on another device is left out (rule 7.5): this device cannot tell how
 * long it has run, so it never signals that the minimum was reached. So is every timer while this
 * device's id could not be read, because none can be shown to be its own, and any in a run whose
 * records are unresolved (rule 5.17), which cannot go on.
 */
export function runningTimers(runs: readonly LoadedRun[], deviceId?: string): readonly RunningTimer[] {
  const timers: RunningTimer[] = [];
  if (deviceId === undefined) return timers;
  for (const run of runs) {
    if (run.state.status !== "active" || run.content === undefined || isUnresolved(run)) continue;
    for (const section of run.content.definition.sections) {
      for (const step of section.steps) {
        const stepState = run.state.steps[step.id];
        if (step.timer === undefined || stepState?.status !== "pending" || stepState.timerStartedAt === undefined) continue;
        const start = instantMs(stepState.timerStartedAt);
        if (start === undefined) continue;
        const stamp = stepState.timerStartedHlc === undefined ? undefined : parseHlc(stepState.timerStartedHlc);
        if (stamp?.ok === true && stamp.value.deviceId !== deviceId) continue;
        timers.push({ key: `${run.runId} ${step.id} ${stepState.timerStartedAt}`, minimumAtMs: start + step.timer.minimumSeconds * 1000 });
      }
    }
  }
  return timers;
}

/** The timers seen before their minimum, and those already signaled. */
export interface SignalMemory {
  readonly armed: ReadonlySet<string>;
  readonly signaled: ReadonlySet<string>;
}

export const EMPTY_SIGNAL_MEMORY: SignalMemory = { armed: new Set(), signaled: new Set() };

/**
 * At `nowMs`: whether a timer reached its minimum since it was last seen short of it, the memory
 * to keep, and when to look again. A timer first seen past its minimum, after a reload for
 * example, never signals, and a timer signals once. Only running timers are remembered.
 */
export function evaluateTimers(
  timers: readonly RunningTimer[],
  nowMs: number,
  memory: SignalMemory,
): { readonly signal: boolean; readonly memory: SignalMemory; readonly nextMs?: number } {
  const armed = new Set<string>();
  const signaled = new Set<string>();
  let signal = false;
  let nextMs: number | undefined;
  for (const timer of timers) {
    if (memory.signaled.has(timer.key)) {
      signaled.add(timer.key);
    } else if (timer.minimumAtMs > nowMs) {
      armed.add(timer.key);
      nextMs = nextMs === undefined ? timer.minimumAtMs : Math.min(nextMs, timer.minimumAtMs);
    } else if (memory.armed.has(timer.key)) {
      signal = true;
      signaled.add(timer.key);
    }
  }
  return { signal, memory: { armed, signaled }, ...(nextMs === undefined ? {} : { nextMs }) };
}

/**
 * The longest delay a browser timer holds, about 24.8 days: the delay is stored as a signed 32-bit
 * number of milliseconds, and a longer one overflows and fires at once.
 */
export const LONGEST_TIMER_DELAY_MS = 2_147_483_647;

/**
 * How long to wait before looking again at `nextMs`: never negative, and never longer than a
 * browser timer holds. A minimum further ahead, as in an import whose timer starts in the future
 * or after the device clock moved back, is reached in steps: each wake looks again and waits
 * again, rather than firing at once and again without end.
 */
export function wakeDelayMs(nextMs: number, nowMs: number): number {
  return Math.min(LONGEST_TIMER_DELAY_MS, Math.max(0, nextMs - nowMs));
}

/**
 * The tone and vibration when a timer reaches its minimum, wherever the app is showing: the
 * runner's step, its list of steps, or another screen. Mounted once, at the app's root.
 */
export function useTimerSignals(): void {
  const runs = useApp((state) => state.runs);
  const deviceId = useApp((state) => state.deviceId);
  const memory = useRef<SignalMemory>(EMPTY_SIGNAL_MEMORY);
  const [wake, setWake] = useState(0);
  useEffect(() => {
    const result = evaluateTimers(runningTimers(runs, deviceId), Date.now(), memory.current);
    memory.current = result.memory;
    if (result.signal) signalMinimumReached(signalSettings(useApp.getState().settings));
    if (result.nextMs === undefined) return undefined;
    const id = setTimeout(() => setWake((count) => count + 1), wakeDelayMs(result.nextMs, Date.now()));
    return () => clearTimeout(id);
  }, [runs, deviceId, wake]);
}
