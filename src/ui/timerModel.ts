/**
 * Pure timer display rules. A timer has no ticking state of its own (engine.md 7): the caller
 * passes when it started and the current time, and this module says what to show.
 */

export type TimerPhase = "idle" | "running" | "reached" | "finished-early" | "finished";

export interface TimerInput {
  readonly minimumSeconds: number;
  /** When the timer started, epoch milliseconds. Absent before it starts. */
  readonly startedAt?: number;
  /** When the step completed, epoch milliseconds. Absent while the timer runs. */
  readonly endedAt?: number;
  /** The current time, epoch milliseconds. */
  readonly now: number;
}

export interface TimerView {
  readonly phase: TimerPhase;
  readonly elapsedSeconds: number;
  /** Seconds left to the minimum, never negative. */
  readonly remainingSeconds: number;
  /** Seconds past the minimum, never negative. */
  readonly overSeconds: number;
  /** Share of the minimum elapsed, from 0 to 1. */
  readonly fraction: number;
  readonly minimumReached: boolean;
}

export function timerView({ minimumSeconds, startedAt, endedAt, now }: TimerInput): TimerView {
  const minimum = Math.max(0, minimumSeconds);
  if (startedAt === undefined) {
    return { phase: "idle", elapsedSeconds: 0, remainingSeconds: minimum, overSeconds: 0, fraction: 0, minimumReached: false };
  }
  const end = endedAt ?? now;
  // An elapsed time below zero counts as zero (engine.md 7.4).
  const elapsedSeconds = Math.max(0, Math.floor((end - startedAt) / 1000));
  const minimumReached = elapsedSeconds >= minimum;
  const phase: TimerPhase = endedAt !== undefined
    ? (minimumReached ? "finished" : "finished-early")
    : (minimumReached ? "reached" : "running");
  return {
    phase,
    elapsedSeconds,
    remainingSeconds: Math.max(0, minimum - elapsedSeconds),
    overSeconds: Math.max(0, elapsedSeconds - minimum),
    fraction: minimum === 0 ? 1 : Math.min(1, elapsedSeconds / minimum),
    minimumReached,
  };
}

/** "2:05", or "1:02:05" past an hour. Whole seconds; never negative. */
export function formatDuration(totalSeconds: number): string {
  const total = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
    : `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/** Spoken form for assistive technology: "2 minutes 5 seconds". */
export function spokenDuration(totalSeconds: number): string {
  const total = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const parts = [
    hours ? `${hours} ${hours === 1 ? "hour" : "hours"}` : "",
    minutes ? `${minutes} ${minutes === 1 ? "minute" : "minutes"}` : "",
    seconds || (!hours && !minutes) ? `${seconds} ${seconds === 1 ? "second" : "seconds"}` : "",
  ];
  return parts.filter(Boolean).join(" ");
}
