/**
 * What a run that is left out keeps off the screens: an unresolved one (engine.md rule 5.17), or one
 * whose list this app does not hold. Its values stay out of every chart, count, and latest reading, but a
 * value shown as the latest must never pass over a newer one without saying so. These functions
 * find that newer one. `clocks` is what is known of the devices' clocks (`clocksOf`). They read the events, not the folded state: a completion the fold did not
 * apply still holds a reading the diver took. Pure.
 */
import type { CellPosition, ChecklistKind, ReadingGas } from "../checklists/types";
import { BY_THEMSELVES, DEFAULT_LINEARITY_THRESHOLDS, lastWork, laterFirst, runLinearity } from "../engine";
import type { ClockOrder, Moment, RunEvent } from "../engine";
import { findStep } from "./content";
import { isLeftOut } from "./standing";
import { runsInRange, type StatusRange } from "./stats";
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

/** The one stamped last. */
export function lastOf<T extends Moment>(moments: readonly T[]): T | undefined {
  return moments.reduce<T | undefined>((last, moment) => (last === undefined || moment.hlc > last.hlc ? moment : last), undefined);
}

/** The run's last completion holding a cell reading, applied or not; undefined when it has none. */
export function lastReading(run: LoadedRun): Moment | undefined {
  return lastOf(run.events.filter((event) => event.type === "step.completed" && holdsReading(run, event)));
}

/** True when an unresolved run holds a reading of `sought` in this gas that may be from after `after`, or any at all when `after` is absent. */
export function newerUnresolvedReading(runs: readonly LoadedRun[], sought: ReadingOf, gas: ReadingGas, after?: Moment, clocks: ClockOrder = BY_THEMSELVES): boolean {
  return runs.some((run) => isLeftOut(run) && run.events.some((event) =>
    event.type === "step.completed" && (after === undefined || clocks.mayFollow(event, after)) && holdsReading(run, event, sought, gas)));
}

/** The latest unresolved run of these lists whose last work may be from after `after`, or at all when `after` is absent. */
export function newerUnresolvedFinish(runs: readonly LoadedRun[], kinds: readonly ChecklistKind[], after?: Moment, clocks: ClockOrder = BY_THEMSELVES): LoadedRun | undefined {
  return runs
    .filter((run) => run.state.status === "completed" && run.state.endedAt !== undefined && kinds.includes(run.state.kind)
      && (after === undefined || clocks.mayFollow(lastWork(run.state), after)) && isLeftOut(run))
    .sort((a, b) => laterFirst(a.state, b.state))[0];
}

/** The finished run that came last of all, by `laterFirst`, when it is an unresolved one. */
export function unresolvedLast(runs: readonly LoadedRun[]): LoadedRun | undefined {
  const last = runs.filter((run) => run.state.status === "completed" && run.state.endedAt !== undefined).sort((a, b) => laterFirst(a.state, b.state))[0];
  return last !== undefined && isLeftOut(last) ? last : undefined;
}

/**
 * True when an unresolved run holds a dive time that may be from after `after`, whatever became of the run,
 * applied or not. "After" is the total's own rule (`scrubberFacts`).
 */
export function newerUnresolvedDiveTime(runs: readonly LoadedRun[], after: Moment, clocks: ClockOrder = BY_THEMSELVES): boolean {
  return runs.some((run) => run.state.kind === "postDive" && isLeftOut(run) && run.events.some((event) => {
    if (event.type !== "step.completed" || !clocks.mayFollow(event, after)) return false;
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
 * What can be the latest of a run: of one that counts, its completed steps as they stand, since a
 * reading that was reopened and then skipped is shown nowhere; of one left out, all it recorded.
 */
function recorded(run: LoadedRun): readonly (Moment & Pick<Completion, "stepId" | "values">)[] {
  if (isLeftOut(run)) return run.events.filter((event) => event.type === "step.completed");
  return Object.entries(run.state.steps).flatMap(([stepId, { status, completedAt, completedHlc, values }]) =>
    status === "completed" && completedAt !== undefined && completedHlc !== undefined ? [{ stepId, at: completedAt, hlc: completedHlc, values }] : []);
}

/**
 * True when the last run of one of the lists, or the last value recorded for one of its number
 * fields, may not be the last: the clocks of two devices do not agree on whether another came after
 * it. What the screens show as the latest is one of these. A run can have been finished last and hold
 * the older reading, so the values are looked at apart from the runs. `existing` holds the cells that
 * exist: the readings of any other are of the position's own line, as `positionSeries` puts them.
 */
export function latestUnknown(runs: readonly LoadedRun[], clocks: ClockOrder = BY_THEMSELVES, existing?: ReadonlySet<string>): boolean {
  const lineOf = (position: CellPosition, cellId: string | undefined) => (cellId === undefined || existing?.has(cellId) === false ? `no-cell/${position}` : cellId);
  const moments = new Map<string, Moment[]>();
  const add = (key: string, moment: Moment) => {
    const known = moments.get(key);
    if (known === undefined) moments.set(key, [moment]);
    else known.push(moment);
  };
  for (const run of runs) {
    // Assembly and Survival are both builds. A value with a role is shown whichever list recorded it.
    const list = run.state.kind === "survival" ? "assembly" : run.state.kind;
    add(list, lastWork(run.state));
    // The last finished one of each kind is shown too, and a run of the other kind, or one that was
    // abandoned, can hide that two of these disagree.
    if (run.state.status === "completed") add(`completed/${run.state.kind}`, lastWork(run.state));
    // The readings of the run by position: a ratio is of two of them.
    const pairs = new Map<CellPosition, Moment[]>();
    for (const { stepId, at, hlc, values } of recorded(run)) {
      const fields = run.content === undefined ? undefined : findStep(run.content.definition, stepId)?.step.fields;
      const names = Object.entries(values).flatMap(([fieldId, value]) => {
        if (value.kind !== "number") return [];
        const field = fields?.find((candidate) => candidate.id === fieldId);
        // Without the list's content, a number recorded with a cell is a reading, in either gas.
        if (field === undefined) return value.cellId === undefined ? [`${list}/${fieldId}`] : ["cell-mv", `air/${value.cellId}`, `oxygen/${value.cellId}`];
        if (field.kind !== "number" || field.cell === undefined) return [field.role ?? `${list}/${fieldId}`];
        // A check is of a run's readings together, and a chart of each cell's or position's in one gas.
        const { gas, position } = field.cell;
        pairs.set(position, [...(pairs.get(position) ?? []), { at, hlc }]);
        return ["cell-mv", `${gas}/${position}`, `${gas}/${lineOf(position, value.cellId)}`];
      });
      for (const name of new Set(names)) add(name, { at, hlc });
    }
    // Only what the engine makes a ratio of: not a reading of zero, nor two of different cells.
    const ratios = run.content === undefined || pairs.size === 0 ? [] : runLinearity(run.content.definition, run.state, DEFAULT_LINEARITY_THRESHOLDS).ratios;
    for (const { position, cellId } of ratios) {
      const last = lastOf(pairs.get(position) ?? []);
      if (last !== undefined) for (const line of [position, lineOf(position, cellId)]) add(`ratio/${line}`, last);
    }
  }
  return [...moments.values()].some((of) => {
    const last = lastOf(of);
    return last !== undefined && of.some((moment) => clocks.orderUnknown(moment, last));
  });
}

/**
 * The same for Status with this range: of all runs, and of those its charts show. A reading that no
 * chart holds, of a run before the range or one left out, can be the last of all and in no doubt,
 * and must not hide that two that a chart does hold are in doubt.
 */
export function latestShownUnknown(runs: readonly LoadedRun[], range: StatusRange, nowMs: number, clocks: ClockOrder = BY_THEMSELVES, existing?: ReadonlySet<string>): boolean {
  return latestUnknown(runs, clocks, existing) || latestUnknown(runsInRange(runs.filter((run) => !isLeftOut(run)), range, nowMs), clocks, existing);
}
