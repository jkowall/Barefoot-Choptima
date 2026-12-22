/**
 * The diving day as Today draws it: the four lists of the cycle the diver is in, in order, and where
 * each stands. Pure. It says only what the records say: a list that is finished, one in progress,
 * and the one suggested next. Callers pass the runs that count (`countedStates` in standing.ts).
 */
import type { ChecklistKind } from "../checklists/types";
import type { RunState } from "../engine";
import { AFTER_DIVE_SECTION, END_OF_DAY_SECTION, type BuildFacts, type ListChoice, type Suggestion } from "./suggest";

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
 * cycle, so once a build is what comes next, nothing finished before it is shown as done.
 */
export function dayLists(finished: readonly RunState[], active: readonly RunState[], facts: BuildFacts, suggestion: Suggestion): readonly DayList[] {
  const next = suggestion.primary;
  const building = active.find((state) => isBuild(state.kind));
  const build = building?.kind ?? (isBuild(next.kind) ? next.kind : facts.latest?.kind ?? "assembly");
  const opensCycle = isBuild(next.kind);
  const since = facts.latest === undefined ? Number.NEGATIVE_INFINITY : Date.parse(facts.latest.endedAt);
  const choices: readonly ListChoice[] = [{ kind: build }, { kind: "preflight" }, { kind: "postDive", sectionId: AFTER_DIVE_SECTION }, { kind: "postDive", sectionId: END_OF_DAY_SECTION }];
  return choices.map((choice) => {
    if (active.some((state) => matches(state, choice))) return { choice, standing: "in-progress" };
    if (matches(next, choice) && next.sectionId === choice.sectionId) return { choice, standing: "next" };
    const ended = opensCycle ? undefined : finished
      .filter((state) => state.status === "completed" && state.endedAt !== undefined && matches(state, choice) && Date.parse(state.endedAt) >= since)
      .map((state) => state.endedAt ?? "")
      .sort()
      .at(-1);
    return ended === undefined ? { choice, standing: "not-yet" } : { choice, standing: "done", endedAt: ended };
  });
}
