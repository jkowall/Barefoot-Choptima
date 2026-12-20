/**
 * Inputs shared by the statistics modules. The Status dashboard reports what was recorded and
 * never judges: nothing here produces a verdict, a threshold, or a projection.
 */
import type { ChecklistDefinition } from "../../checklists/types";
import { compareInstants } from "../instant";
import type { RunState } from "../types";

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
 * Orders by instant (the first key, compared as a time), then by the given tiebreak keys, so the
 * result never depends on input order.
 */
export function byInstant(a: readonly string[], b: readonly string[]): number {
  const time = compareInstants(a[0] ?? "", b[0] ?? "");
  if (time !== 0) return time;
  for (let index = 1; index < Math.max(a.length, b.length); index += 1) {
    const order = compare(a[index] ?? "", b[index] ?? "");
    if (order !== 0) return order;
  }
  return 0;
}
