/**
 * What a run that is left out keeps off the screens: an unresolved one (engine.md rule 5.17), or one
 * whose list this app does not hold. Its values stay out of every chart, count, and latest reading, but a
 * value shown as the latest must never pass over a newer one without saying so. These functions
 * find that newer one. They read the events, not the folded state: a completion the fold did not
 * apply still holds a reading the diver took. Pure.
 */
import type { CellPosition, ChecklistKind, ReadingGas } from "../checklists/types";
import { lastWork, laterFirst, orderUnknown } from "../engine";
import type { Hlc, Moment, RunEvent } from "../engine";
import { findStep } from "./content";
import { isLeftOut } from "./standing";
import type { LoadedRun } from "./store";

/** The readings of one registered cell, or those at a position. */
export type ReadingOf = { readonly cellId: string } | { readonly position: CellPosition };

type Completion = Extract<RunEvent, { readonly type: "step.completed" }>;

/** True when the completion records a cell reading, of `sought` and in this gas when they are given. */
function holdsReading(run: LoadedRun, event: Completion, sought?: ReadingOf, gas?: ReadingGas): boolean {
  const fields = run.content === undefined ? undefined : findStep(run.content.definition, event.stepId)?.step.fields;
  return Object.entries(event.values).some(([fieldId, value]) => {
    if (value.kind !== "number" && value.kind !== "toggle") return false;
    const field = fields?.find((candidate) => candidate.id === fieldId);
    // Without the list's content only a value recorded with a registered cell is known to be a reading.
    const reading = field === undefined ? value.cellId !== undefined : field.role === "cell-mv";
    if (sought === undefined || !reading) return reading;
    // Nor is its gas known without the content, so it may be this one's.
    if (gas !== undefined && field?.kind === "number" && field.cell !== undefined && field.cell.gas !== gas) return false;
    if ("cellId" in sought) return value.cellId === sought.cellId;
    // Its position is not known without the content, so any reading may be this position's.
    if (field === undefined) return reading;
    return field.kind === "number" && field.cell?.position === sought.position;
  });
}

/** The stamp of the run's last completion holding a cell reading, applied or not; undefined when it has none. */
export function lastReadingStamp(run: LoadedRun, sought?: ReadingOf, gas?: ReadingGas): Hlc | undefined {
  let latest: Hlc | undefined;
  for (const event of run.events) {
    if (event.type !== "step.completed" || !holdsReading(run, event, sought, gas)) continue;
    if (latest === undefined || event.hlc > latest) latest = event.hlc;
  }
  return latest;
}

/** True when an unresolved run holds a reading of `sought` in this gas stamped after `after`, or any at all when `after` is absent. */
export function newerUnresolvedReading(runs: readonly LoadedRun[], sought: ReadingOf, gas: ReadingGas, after?: Hlc): boolean {
  return runs.some((run) => {
    if (!isLeftOut(run)) return false;
    const stamp = lastReadingStamp(run, sought, gas);
    return stamp !== undefined && (after === undefined || stamp > after);
  });
}

/** The latest unresolved run of these lists whose last work is stamped after `after`, or at all when `after` is absent. */
export function newerUnresolvedFinish(runs: readonly LoadedRun[], kinds: readonly ChecklistKind[], after?: Hlc): LoadedRun | undefined {
  return runs
    .filter((run) => run.state.status === "completed" && run.state.endedAt !== undefined && kinds.includes(run.state.kind)
      && (after === undefined || run.state.lastWorkHlc > after) && isLeftOut(run))
    .sort((a, b) => laterFirst(a.state, b.state))[0];
}

/** The finished run that came last of all, by `laterFirst`, when it is an unresolved one. */
export function unresolvedLast(runs: readonly LoadedRun[]): LoadedRun | undefined {
  const last = runs.filter((run) => run.state.status === "completed" && run.state.endedAt !== undefined).sort((a, b) => laterFirst(a.state, b.state))[0];
  return last !== undefined && isLeftOut(last) ? last : undefined;
}

/**
 * True when an unresolved run holds a dive time stamped after `after`, whatever became of the run,
 * applied or not. "After" is the total's own rule (`scrubberFacts`).
 */
export function newerUnresolvedDiveTime(runs: readonly LoadedRun[], after: Moment): boolean {
  return runs.some((run) => run.state.kind === "postDive" && isLeftOut(run) && run.events.some((event) => {
    if (event.type !== "step.completed" || (event.hlc <= after.hlc && !orderUnknown(event, after))) return false;
    const fields = run.content === undefined ? undefined : findStep(run.content.definition, event.stepId)?.step.fields;
    // Without the list's content only a number in minutes may be the dive time.
    return Object.entries(event.values).some(([fieldId, value]) => value.kind === "number" && (fields === undefined ? value.unit === "min" : fields.some((field) => field.id === fieldId && field.role === "dive-time-minutes")));
  }));
}

/** True when leaving the run out can hide something: it recorded a step, or it was finished. */
export function hidesRecords(run: LoadedRun): boolean {
  return isLeftOut(run) && (run.state.status === "completed" || run.events.some((event) => event.type === "step.completed"));
}

/**
 * True when the last run of one of the lists may not be the last: the clocks of two devices do not
 * agree on whether another run came after it. What the screens show as the latest is of such a run.
 */
export function lastRunUnknown(runs: readonly LoadedRun[]): boolean {
  // Assembly and Survival are both builds, and hold the same readings.
  const lists: readonly (readonly ChecklistKind[])[] = [["assembly", "survival"], ["preflight"], ["postDive"]];
  return lists.some((kinds) => {
    const listed = runs.filter((run) => kinds.includes(run.state.kind)).sort((a, b) => laterFirst(a.state, b.state));
    const last = listed[0];
    return last !== undefined && listed.some((run) => orderUnknown(lastWork(run.state), lastWork(last.state)));
  });
}
