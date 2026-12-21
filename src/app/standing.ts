/**
 * Whether a run's merged records fit together (engine.md rule 5.17). A run whose records clash, or
 * whose records from more than one device could not be checked because this build does not hold
 * its content version, is unresolved: it is shown with a caution and never counts as a finished
 * list, so no suggestion, build fact, stale-build check, report, or statistic reads it. The diver
 * resolves it by starting the list again. Pure; worked out once for each events array.
 */
import { parseHlc, runConflicts } from "../engine";
import type { RunConflict, RunEvent, RunState } from "../engine";
import type { LoadedRun } from "./store";

export type Standing =
  | { readonly kind: "clear" }
  /** The commands, asked about each merged event, refused some, or the fold set some aside. */
  | { readonly kind: "conflict"; readonly conflicts: readonly RunConflict[] }
  /** Records from more than one device, and no content to ask the commands with. */
  | { readonly kind: "unchecked"; readonly conflicts: readonly RunConflict[] };

const CLEAR: Standing = { kind: "clear" };
const known = new WeakMap<readonly RunEvent[], { readonly content: LoadedRun["content"]; readonly standing: Standing }>();

/** How many devices stamped the events. One device's own log never clashes (rule 5.17). */
function deviceCount(events: readonly RunEvent[]): number {
  const devices = new Set<string>();
  for (const event of events) {
    const parsed = parseHlc(event.hlc);
    if (parsed.ok) devices.add(parsed.value.deviceId);
  }
  return devices.size;
}

export function standingOf(run: Pick<LoadedRun, "events" | "content">): Standing {
  const cached = known.get(run.events);
  if (cached !== undefined && cached.content === run.content) return cached.standing;
  let standing: Standing;
  const merged = deviceCount(run.events) > 1;
  if (merged && run.content !== undefined) {
    const conflicts = runConflicts(run.events, run.content);
    standing = conflicts.length > 0 ? { kind: "conflict", conflicts } : CLEAR;
  } else {
    // One device's log needs no command asked again: each event was checked against all of it when
    // it was recorded, by version 0.1.0 as by this build, and exports carry whole logs, so asking
    // would list nothing more (src/engine/conflicts.test.ts, src/engine/release010.test.ts). A copy
    // that synced can hold part of one, so the sync client has to ask then (documentation/sync.md,
    // section 7.6). The fold's anomalies are still read, as they cost nothing.
    const anomalies = runConflicts(run.events);
    standing = merged ? { kind: "unchecked", conflicts: anomalies } : anomalies.length > 0 ? { kind: "conflict", conflicts: anomalies } : CLEAR;
  }
  known.set(run.events, { content: run.content, standing });
  return standing;
}

/** True when the run's records clash or could not be checked: it counts as no finished list. */
export function isUnresolved(run: Pick<LoadedRun, "events" | "content">): boolean {
  return standingOf(run).kind !== "clear";
}

/** The runs that count, as the suggestion and build facts read them: every unresolved run left out. */
export function countedStates(runs: readonly LoadedRun[]): readonly RunState[] {
  return runs.filter((run) => !isUnresolved(run)).map((run) => run.state);
}

/** The runs that count, whole: every unresolved run left out. */
export function countedRuns(runs: readonly LoadedRun[]): readonly LoadedRun[] {
  return runs.filter((run) => !isUnresolved(run));
}
