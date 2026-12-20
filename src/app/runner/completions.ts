import type { RunEvent } from "../../engine";

/** The stamp of each step's latest completion in a run's log. */
export function latestCompletions(events: readonly RunEvent[]): ReadonlyMap<string, string> {
  const latest = new Map<string, string>();
  for (const event of events) {
    if (event.type !== "step.completed") continue;
    const seen = latest.get(event.stepId);
    if (seen === undefined || event.hlc > seen) latest.set(event.stepId, event.hlc);
  }
  return latest;
}

/**
 * The steps whose latest completion is not the one seen before: each was completed since, in this
 * tab or another. What was typed for such a step before that completion is spent.
 */
export function completedSince(seen: ReadonlyMap<string, string>, latest: ReadonlyMap<string, string>): readonly string[] {
  return [...latest].filter(([stepId, stamp]) => seen.get(stepId) !== stamp).map(([stepId]) => stepId);
}
