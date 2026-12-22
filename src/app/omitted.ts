/**
 * What a run that is left out keeps off the screens: an unresolved one (engine.md rule 5.17), or one
 * whose list this app does not hold. Its values stay out of every chart, count, and latest reading, but a
 * value shown as the latest must never pass over a newer one without saying so. These functions
 * find that newer one. They read the events, not the folded state: a completion the fold did not
 * apply still holds a reading the diver took. Pure.
 */
import type { CellPosition, ChecklistKind } from "../checklists/types";
import { compareInstants } from "../engine";
import type { RunEvent } from "../engine";
import { findStep } from "./content";
import { isLeftOut } from "./standing";
import type { LoadedRun } from "./store";
import { laterFirst } from "./suggest";

/** The readings of one registered cell, or those at a position. */
export type ReadingOf = { readonly cellId: string } | { readonly position: CellPosition };

type Completion = Extract<RunEvent, { readonly type: "step.completed" }>;

/** True when the completion records a cell reading, of `sought` when it is given. */
function holdsReading(run: LoadedRun, event: Completion, sought?: ReadingOf): boolean {
  const fields = run.content === undefined ? undefined : findStep(run.content.definition, event.stepId)?.step.fields;
  return Object.entries(event.values).some(([fieldId, value]) => {
    if (value.kind !== "number" && value.kind !== "toggle") return false;
    const field = fields?.find((candidate) => candidate.id === fieldId);
    // Without the list's content only a value recorded with a registered cell is known to be a reading.
    const reading = field === undefined ? value.cellId !== undefined : field.role === "cell-mv";
    if (sought === undefined) return reading;
    if ("cellId" in sought) return value.cellId === sought.cellId;
    // Its position is not known without the content, so any reading may be this position's.
    if (field === undefined) return reading;
    return reading && field.kind === "number" && field.cell?.position === sought.position;
  });
}

/** When the run's last completion holding a cell reading was recorded, applied or not; undefined when none was. */
export function lastReadingEventAt(run: LoadedRun, sought?: ReadingOf): string | undefined {
  let latest: string | undefined;
  for (const event of run.events) {
    if (event.type !== "step.completed" || !holdsReading(run, event, sought)) continue;
    if (latest === undefined || compareInstants(event.at, latest) > 0) latest = event.at;
  }
  return latest;
}

/** True when an unresolved run holds a reading of `sought` taken after `after`, or any at all when `after` is absent. */
export function newerUnresolvedReading(runs: readonly LoadedRun[], sought: ReadingOf, after?: string): boolean {
  return runs.some((run) => {
    if (!isLeftOut(run)) return false;
    const at = lastReadingEventAt(run, sought);
    return at !== undefined && (after === undefined || compareInstants(at, after) > 0);
  });
}

/** The latest unresolved run of these lists that finished after `after`, or at all when `after` is absent. */
export function newerUnresolvedFinish(runs: readonly LoadedRun[], kinds: readonly ChecklistKind[], after?: string): LoadedRun | undefined {
  return runs
    .filter((run) => run.state.status === "completed" && run.state.endedAt !== undefined && kinds.includes(run.state.kind)
      && (after === undefined || compareInstants(run.state.endedAt, after) > 0) && isLeftOut(run))
    .sort((a, b) => compareInstants(b.state.endedAt ?? "", a.state.endedAt ?? ""))[0];
}

/** The finished run that came last of all, by `laterFirst`, when it is an unresolved one. */
export function unresolvedLast(runs: readonly LoadedRun[]): LoadedRun | undefined {
  const last = runs.filter((run) => run.state.status === "completed" && run.state.endedAt !== undefined).sort((a, b) => laterFirst(a.state, b.state))[0];
  return last !== undefined && isLeftOut(last) ? last : undefined;
}

/**
 * True when an unresolved run holds a dive time recorded after `after`, whatever became of the run,
 * applied or not. "After" is the total's own rule (`scrubberFacts`): a later instant, however written.
 */
export function newerUnresolvedDiveTime(runs: readonly LoadedRun[], after: string): boolean {
  return runs.some((run) => run.state.kind === "postDive" && isLeftOut(run) && run.events.some((event) => {
    if (event.type !== "step.completed" || !(Date.parse(event.at) > Date.parse(after))) return false;
    const fields = run.content === undefined ? undefined : findStep(run.content.definition, event.stepId)?.step.fields;
    // Without the list's content only a number in minutes may be the dive time.
    return Object.entries(event.values).some(([fieldId, value]) => value.kind === "number" && (fields === undefined ? value.unit === "min" : fields.some((field) => field.id === fieldId && field.role === "dive-time-minutes")));
  }));
}

/** True when leaving the run out can hide something: it recorded a step, or it was finished. */
export function hidesRecords(run: LoadedRun): boolean {
  return isLeftOut(run) && (run.state.status === "completed" || run.events.some((event) => event.type === "step.completed"));
}
