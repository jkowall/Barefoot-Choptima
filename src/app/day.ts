/**
 * The diving day as Today draws it: the four lists of the cycle the diver is in, in order, and where
 * each stands. Pure. It says only what the records say: a list that is finished, one in progress,
 * and the one suggested next. Callers pass the runs that count (`countedStates` in standing.ts).
 */
import type { ChecklistKind } from "../checklists/types";
import { laterFirst } from "../engine";
import type { RunState } from "../engine";
import { AFTER_DIVE_SECTION, END_OF_DAY_SECTION, type ListChoice, type Suggestion } from "./suggest";

export interface DayList {
  readonly choice: ListChoice;
  readonly standing: "done" | "in-progress" | "next" | "not-yet";
  /** When a done list was finished. */
  readonly endedAt?: string;
}

const isBuild = (kind: ChecklistKind) => kind === "assembly" || kind === "survival";

function matches(state: Pick<RunState, "kind" | "sectionIds">, choice: ListChoice): boolean {
  return state.kind === choice.kind && (choice.sectionId === undefined || state.sectionIds === undefined || state.sectionIds.includes(choice.sectionId));
}

/**
 * `finished` are the runs that count, `active` the runs in progress that can go on. A build opens a
 * cycle, so once a build is what comes next, nothing finished before it is shown as done. The cycle is
 * that of the build recorded last. Of two that may be the last one, the build whose age is judged
 * (`buildFacts`) can be the earlier, and what came between would then stand in the wrong cycle.
 */
export function dayLists(finished: readonly RunState[], active: readonly RunState[], suggestion: Suggestion): readonly DayList[] {
  const next = suggestion.primary;
  const building = active.find((state) => isBuild(state.kind));
  const last = finished.filter((state) => state.status === "completed" && state.endedAt !== undefined && isBuild(state.kind)).sort(laterFirst)[0];
  const build = building?.kind ?? (isBuild(next.kind) ? next.kind : last?.kind ?? "assembly");
  const opensCycle = isBuild(next.kind);
  const choices: readonly ListChoice[] = [{ kind: build }, { kind: "preflight" }, { kind: "postDive", sectionId: AFTER_DIVE_SECTION }, { kind: "postDive", sectionId: END_OF_DAY_SECTION }];
  return choices.map((choice) => {
    if (active.some((state) => matches(state, choice))) return { choice, standing: "in-progress" };
    if (matches(next, choice) && next.sectionId === choice.sectionId) return { choice, standing: "next" };
    const ended = opensCycle ? undefined : finished
      .filter((state) => state.status === "completed" && state.endedAt !== undefined && matches(state, choice) && (last === undefined || laterFirst(state, last) <= 0))
      .sort(laterFirst)[0]?.endedAt;
    return ended === undefined ? { choice, standing: "not-yet" } : { choice, standing: "done", endedAt: ended };
  });
}
