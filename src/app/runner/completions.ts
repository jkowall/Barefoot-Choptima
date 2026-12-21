import type { RunEvent } from "../../engine";

/**
 * The stamp of the latest event in a run's log that spends what was typed for each step: the
 * step's own completion, which recorded the values, or a reopening that names the step in
 * `alsoReopened` (rule 8.7), which undoes the work the values described. A reopening of the step
 * itself spends nothing: the step was completed or skipped, so nothing was typed for it since.
 */
export function latestSpends(events: readonly RunEvent[]): ReadonlyMap<string, string> {
  const latest = new Map<string, string>();
  const note = (stepId: string, hlc: string) => {
    const seen = latest.get(stepId);
    if (seen === undefined || hlc > seen) latest.set(stepId, hlc);
  };
  for (const event of events) {
    if (event.type === "step.completed") note(event.stepId, event.hlc);
    else if (event.type === "step.reopened") for (const stepId of event.alsoReopened ?? []) note(stepId, event.hlc);
  }
  return latest;
}

/**
 * The steps whose latest spending event is not the one seen before: each was completed, or
 * reopened along with an earlier step, since, in this tab or another. What was typed for such a
 * step before that event is spent.
 */
export function spentSince<T extends string | number>(seen: ReadonlyMap<string, T>, latest: ReadonlyMap<string, T>): readonly string[] {
  return [...latest].filter(([stepId, stamp]) => seen.get(stepId) !== stamp).map(([stepId]) => stepId);
}

/**
 * For each step, how many events in a run's log spend what was typed for it (`spendCount`). The
 * log only grows, so a step whose count rose has been spent since, even by an event stamped before
 * the latest one seen, as an import from another device can bring in.
 */
export function spendCounts(events: readonly RunEvent[]): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  const note = (stepId: string) => counts.set(stepId, (counts.get(stepId) ?? 0) + 1);
  for (const event of events) {
    if (event.type === "step.completed") note(event.stepId);
    else if (event.type === "step.reopened") for (const stepId of event.alsoReopened ?? []) note(stepId);
  }
  return counts;
}

/**
 * How many events in a run's log spend what was typed for this step (as `latestSpends` counts
 * them). The log only grows, so a store that holds more such events than a tab has seen holds one
 * that tab has not heard of, whatever its stamp: an event imported from another device may carry
 * an earlier one.
 */
export function spendCount(events: readonly RunEvent[], stepId: string): number {
  let count = 0;
  for (const event of events) {
    if (event.type === "step.completed" && event.stepId === stepId) count += 1;
    else if (event.type === "step.reopened" && (event.alsoReopened ?? []).includes(stepId)) count += 1;
  }
  return count;
}
