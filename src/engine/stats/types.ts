/**
 * Inputs shared by the statistics modules. The Status dashboard reports what was recorded and
 * never judges: nothing here produces a verdict, a threshold, or a projection.
 */
import type { ChecklistDefinition } from "../../checklists/types";
import { deviceOf } from "../hlc";
import { instantMs } from "../instant";
import type { Hlc, Instant, RunState } from "../types";
import { CLOCK_SLACK_SECONDS } from "../views";

/** One of the diver's runs: its folded state, the definition it ran against, and its tombstone. */
export interface StatsRun {
  readonly definition: ChecklistDefinition;
  readonly state: RunState;
  /** From the run record. Deleted runs are left out of every statistic. */
  readonly deleted?: boolean;
}

/** The runs that count: every run not deleted, whatever its status. */
export function liveRuns(runs: readonly StatsRun[]): readonly StatsRun[] {
  return runs.filter((run) => run.deleted !== true);
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Orders by stamp, then by the given tiebreak keys, so the result never depends on input order. A
 * device stamps nothing earlier than what it has already recorded or received, so what was recorded
 * while a clock ran ahead still comes before what was recorded after it.
 */
export function byStamp(a: readonly string[], b: readonly string[]): number {
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const order = compare(a[index] ?? "", b[index] ?? "");
    if (order !== 0) return order;
  }
  return 0;
}

/**
 * Sorts the run worked on last first. It goes by the stamp of the run's last work, never by its date:
 * a device's stamps only go up, whatever its clock is set to, and rise past every record it has
 * received, so a build made while a clock ran ahead still sorts before what was done after it. Of
 * two runs with right clocks the stamps say the same as the dates. A note, an acknowledgement, or a
 * link added later is no work (engine.md 8.1), so it moves no run.
 */
export function laterFirst(a: Pick<RunState, "lastWorkHlc" | "runId">, b: Pick<RunState, "lastWorkHlc" | "runId">): number {
  return byStamp([b.lastWorkHlc, b.runId], [a.lastWorkHlc, a.runId]);
}

/** When something was recorded: what its device's clock said, and its stamp. */
export interface Moment {
  readonly at: Instant;
  readonly hlc: Hlc;
}

/**
 * Whether nobody can say which of two things that two devices recorded came first: the stamps say one
 * and the clocks the other. A device whose clock once ran ahead goes on stamping late after it is set
 * right, and another device that has not heard of that stamps by its own clock. Of one device the
 * stamps are always right.
 */
export function orderUnknown(a: Moment, b: Moment): boolean {
  if (deviceOf(a.hlc) === deviceOf(b.hlc)) return false;
  const [first, second] = [instantMs(a.at), instantMs(b.at)];
  if (first === undefined || second === undefined || Math.abs(first - second) <= CLOCK_SLACK_SECONDS * 1000) return false;
  return first < second !== a.hlc < b.hlc;
}

/** Whether the first thing may have come after the second: its stamp says so, or nobody can say (`orderUnknown`). */
export function mayFollow(a: Moment, b: Moment): boolean {
  return a.hlc > b.hlc || orderUnknown(a, b);
}

/** The moment of a run's last work. */
export function lastWork(state: Pick<RunState, "lastWorkAt" | "lastWorkHlc">): Moment {
  return { at: state.lastWorkAt, hlc: state.lastWorkHlc };
}
