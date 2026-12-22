/**
 * Today's suggestion of the next list, from the runs this device has recorded and the purposes in
 * the checklist content (documentation/checklist-content.md, section 2): a build is Assembly, or
 * Survival as the short form; Preflight comes before every entry; the after-dive items follow every
 * dive; the end-of-day items run once. It is a suggestion only: every list can always be started.
 *
 * Pure. Only completed runs count; an abandoned or active run records no finished list. Callers
 * pass the states that count (`countedStates` in standing.ts), so a run whose merged records clash
 * (engine.md 5.17) is never a finished build here, nor the latest list of the day. They pass those
 * runs apart, because one that finished later still says that the unit was dived or built since.
 */
import type { ChecklistKind } from "../checklists/types";
import { CLOCK_SLACK_SECONDS, deviceOf, laterFirst } from "../engine";
import type { RunState } from "../engine";

/** Post Dive's two sections, as the content names them. Each is run as its own scoped run. */
export const AFTER_DIVE_SECTION = "after-dive";
export const END_OF_DAY_SECTION = "end-of-day";

export interface ListChoice {
  readonly kind: ChecklistKind;
  /** For Post Dive: the one section the run covers. */
  readonly sectionId?: string;
}

export type SuggestionReason = "no-build" | "build-stale" | "build-ahead" | "build-unresolved" | "order-unknown" | "after-build" | "after-preflight" | "after-dive" | "after-dive-stale" | "after-dive-ahead" | "after-dive-no-build" | "after-day";

export interface Suggestion {
  readonly reason: SuggestionReason;
  /** The list suggested first. */
  readonly primary: ListChoice;
  /** Other lists the same records point to, in order. */
  readonly alternatives: readonly ListChoice[];
}

export interface BuildFacts {
  /** The latest completed build, Assembly or Survival. */
  readonly latest?: { readonly runId: string; readonly kind: ChecklistKind; readonly endedAt: string; /** Absent when the build is dated later than the clock now: its age cannot be told. */ readonly ageSeconds?: number };
  /** True when the latest build is older than the stale-build setting, or of an age that cannot be told, or there is none. */
  readonly stale: boolean;
}

const BUILD_KINDS: ReadonlySet<ChecklistKind> = new Set(["assembly", "survival"]);

function endedMs(state: RunState): number {
  return state.endedAt === undefined ? Number.NaN : Date.parse(state.endedAt);
}

function completedRuns(states: readonly RunState[]): RunState[] {
  return states.filter((state) => state.status === "completed" && !Number.isNaN(endedMs(state))).sort(laterFirst);
}

export function buildFacts(states: readonly RunState[], nowMs: number, staleBuildSeconds: number): BuildFacts {
  const last = completedRuns(states).find((state) => BUILD_KINDS.has(state.kind));
  if (last?.endedAt === undefined) return { stale: true };
  const latest = { runId: last.runId, kind: last.kind, endedAt: last.endedAt };
  if (endedMs(last) > nowMs + CLOCK_SLACK_SECONDS * 1000) return { latest, stale: true };
  const ageSeconds = Math.max(0, Math.floor((nowMs - endedMs(last)) / 1000));
  return { latest: { ...latest, ageSeconds }, stale: ageSeconds > staleBuildSeconds };
}

/** True when the run covers the section: a run with no section scope covers the whole list. */
function covers(state: RunState, sectionId: string): boolean {
  return state.sectionIds === undefined || state.sectionIds.includes(sectionId);
}

const ASSEMBLY: ListChoice = { kind: "assembly" };
const SURVIVAL: ListChoice = { kind: "survival" };
const PREFLIGHT: ListChoice = { kind: "preflight" };
const AFTER_DIVE: ListChoice = { kind: "postDive", sectionId: AFTER_DIVE_SECTION };
const END_OF_DAY: ListChoice = { kind: "postDive", sectionId: END_OF_DAY_SECTION };

/**
 * Whether one run is known to have come after another, for each pair of these runs. Of one device the
 * stamps are always right. Of two, the stamps and the dates have to agree, as in `orderUnknown`, and
 * more is known of a date when the same device recorded something later under an earlier one: its
 * clock was changed, and nothing says which of the two dates is wrong. So the later run is taken to be
 * no later than the earliest date its device gave from then on, and the earlier run no earlier than
 * the latest date its device had given by then. A date still to come says nothing: that clock was
 * wrong, and it would leave every later run of the device in doubt until that date.
 */
function knownOrder(runs: readonly RunState[], nowMs: number): (later: RunState, earlier: RunState) => boolean {
  const slack = CLOCK_SLACK_SECONDS * 1000;
  const inOrder = [...runs].sort((a, b) => laterFirst(b, a));
  /** For each run, the date that `pick` chooses of its own and those of its device's runs before it in `list`. */
  const datesOver = (list: readonly RunState[], pick: (a: number, b: number) => number): ReadonlyMap<string, number> => {
    const byDevice = new Map<string | undefined, number>();
    return new Map(list.map((run) => {
      const [device, own] = [deviceOf(run.lastWorkHlc), Date.parse(run.lastWorkAt)];
      const known = byDevice.get(device);
      const date = known === undefined ? own : pick(known, own);
      if (own <= nowMs + slack) byDevice.set(device, date);
      return [run.runId, date];
    }));
  };
  const latest = datesOver(inOrder, Math.max);
  const earliest = datesOver([...inOrder].reverse(), Math.min);
  return (later, earlier) => {
    if (laterFirst(later, earlier) >= 0) return false;
    if (deviceOf(later.lastWorkHlc) === deviceOf(earlier.lastWorkHlc)) return true;
    return (latest.get(earlier.runId) ?? Number.NaN) <= (earliest.get(later.runId) ?? Number.NaN) + slack;
  };
}

/** The more careful list first: a full build, then Survival, then Preflight. */
const CARE: readonly ChecklistKind[] = ["assembly", "survival", "preflight", "postDive"];

/**
 * The completed run that came last decides where the diver is in the day. The age of the last build
 * changes only which list comes before the next dive: never the after-dive items that follow a
 * Preflight, and never the end-of-day items that close the day.
 *
 * | Last completed run                                 | Suggested | Alternatives                  |
 * | -------------------------------------------------- | --------- | ----------------------------- |
 * | none                                               | Assembly  | Survival                      |
 * | Preflight (whatever the build's age, or none)      | after-dive| Assembly, Survival            |
 * | Post Dive with the end-of-day items                | Assembly  | Survival                      |
 * | Post Dive, after-dive items only, build not stale  | Survival  | Assembly, end-of-day          |
 * | Post Dive, after-dive items only, build stale/none | Assembly  | Survival, end-of-day          |
 * | a build, not stale                                 | Preflight |                               |
 * | a build, stale                                     | Assembly  | Survival                      |
 *
 * Two devices' clocks can leave open which run that is. Then every run that may have come last is
 * asked, and the most careful of their answers is given: a doubt never leads to a lesser list. A run
 * that another is known to have followed did not come last. A Preflight that counts leads on to the
 * after-dive items unless its stamp is not the last, and then it says nothing here.
 *
 * `unresolved` holds the finished runs that do not count (engine.md 5.17). Such a run never leads on
 * to anything, but one that finished after every run that counts must not leave Preflight suggested
 * on an earlier build: a dive, or another build, came between. So a Post Dive among them decides the
 * day as one that counts would, and a build is suggested again, Survival only while a build that
 * counts is not stale. A Preflight among them decides nothing, and the lists before it do.
 *
 * `others` are runs that say nothing of the day, such as active ones, and still show that their
 * device's clock was changed.
 */
export function suggestNext(states: readonly RunState[], nowMs: number, staleBuildSeconds: number, unresolved: readonly RunState[] = [], others: readonly RunState[] = []): Suggestion {
  const facts = buildFacts(states, nowMs, staleBuildSeconds);
  const known = knownOrder([...states, ...unresolved, ...others], nowMs);
  const uncounted = new Set(unresolved.map((state) => state.runId));
  const counted = completedRuns(states)[0];
  // Last first, by stamp, so of two answers that are as careful the one of the later run is given.
  const deciding = completedRuns([...states, ...unresolved]).filter((state) => state.kind !== "preflight");
  const maybeLast = deciding.filter((state) => !deciding.some((other) => known(other, state)));

  /** What comes next if this run came last. */
  const after = (state: RunState): Suggestion => {
    if (state.kind === "postDive") {
      // The end-of-day items close the diving day, alone or with the after-dive items.
      if (covers(state, END_OF_DAY_SECTION)) return { reason: "after-day", primary: ASSEMBLY, alternatives: [SURVIVAL] };
      // The after-dive items only. Survival holds the critical checks before each further dive of
      // the day, whichever list did the build (its purpose line). A stale build needs a new build first.
      // Preflight is not offered here: the manuals put Survival, or Assembly, before the next
      // Preflight (owner's decision, 20 December 2026).
      if (facts.stale) return { reason: facts.latest === undefined ? "after-dive-no-build" : facts.latest.ageSeconds === undefined ? "after-dive-ahead" : "after-dive-stale", primary: ASSEMBLY, alternatives: [SURVIVAL, END_OF_DAY] };
      return { reason: "after-dive", primary: SURVIVAL, alternatives: [ASSEMBLY, END_OF_DAY] };
    }
    if (uncounted.has(state.runId)) {
      return state.kind === "survival" && !facts.stale
        ? { reason: "build-unresolved", primary: SURVIVAL, alternatives: [ASSEMBLY] }
        : { reason: "build-unresolved", primary: ASSEMBLY, alternatives: [SURVIVAL] };
    }
    if (facts.stale) return { reason: facts.latest?.ageSeconds === undefined ? "build-ahead" : "build-stale", primary: ASSEMBLY, alternatives: [SURVIVAL] };
    return { reason: "after-build", primary: PREFLIGHT, alternatives: [] };
  };

  // A Preflight is followed by a dive, so its after-dive items come next. A new diving day starts
  // with a build, so both builds are offered beside them, with no time window to choose between.
  const preflight = counted?.kind === "preflight" ? counted : undefined;
  const candidates = preflight === undefined ? maybeLast : maybeLast.filter((state) => uncounted.has(state.runId) && !known(preflight, state));
  const answers = candidates.map((state) => ({ state, suggestion: after(state) }));
  const care = ({ suggestion }: (typeof answers)[number]) => CARE.indexOf(suggestion.primary.kind);
  const chosen = [...answers].sort((a, b) => care(a) - care(b))[0];
  if (chosen === undefined) {
    return preflight === undefined ? { reason: "no-build", primary: ASSEMBLY, alternatives: [SURVIVAL] } : { reason: "after-preflight", primary: AFTER_DIVE, alternatives: [ASSEMBLY, SURVIVAL] };
  }
  // The stamps put a build that counts last, and a dive may have come after it all the same.
  const last = answers[0]?.state;
  if (chosen.state.kind === "postDive" && last !== undefined && BUILD_KINDS.has(last.kind) && last === counted && !uncounted.has(chosen.state.runId)) {
    return { reason: "order-unknown", primary: chosen.suggestion.primary, alternatives: [chosen.suggestion.primary === ASSEMBLY ? SURVIVAL : ASSEMBLY] };
  }
  return chosen.suggestion;
}
