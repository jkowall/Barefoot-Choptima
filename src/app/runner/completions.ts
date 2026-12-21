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
 * For each step, the ids of the events in a run's log that spend what was typed for it, sorted and
 * joined into one key. A step whose key changed has been spent since, even by an event stamped
 * before the latest one seen, as an import from another device can bring in. Ids, not a count: a
 * log that held some other event in its place, or one event twice, must not pass for it.
 */
export function spendKeys(events: readonly RunEvent[]): ReadonlyMap<string, string> {
  const ids = new Map<string, Set<string>>();
  const note = (stepId: string, id: string) => {
    const held = ids.get(stepId) ?? new Set<string>();
    held.add(id);
    ids.set(stepId, held);
  };
  for (const event of events) {
    if (event.type === "step.completed") note(event.stepId, event.id);
    else if (event.type === "step.reopened") for (const stepId of event.alsoReopened ?? []) note(stepId, event.id);
  }
  return new Map([...ids].map(([stepId, held]) => [stepId, [...held].sort().join(",")]));
}

/**
 * The ids of the events in a run's log that spend what was typed for this step (as `latestSpends`
 * finds them), sorted, each once. Storage holds a draft back when its log holds one that is not on
 * this list: the tab had not heard of it, whatever its stamp, since an event imported from another
 * device may carry an earlier one.
 */
export function spendIds(events: readonly RunEvent[], stepId: string): readonly string[] {
  const ids = new Set<string>();
  for (const event of events) {
    if (event.type === "step.completed" && event.stepId === stepId) ids.add(event.id);
    else if (event.type === "step.reopened" && (event.alsoReopened ?? []).includes(stepId)) ids.add(event.id);
  }
  return [...ids].sort();
}
