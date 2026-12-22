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
import { BY_THEMSELVES, CLOCK_SLACK_SECONDS, deviceOf, lastWork, laterFirst } from "../engine";
import type { ClockOrder, RunState } from "../engine";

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
  /** The other builds that may be the last one instead, because two devices' clocks do not agree. Absent when there is none. */
  readonly others?: readonly string[];
}

const BUILD_KINDS: ReadonlySet<ChecklistKind> = new Set(["assembly", "survival"]);

function endedMs(state: RunState): number {
  return state.endedAt === undefined ? Number.NaN : Date.parse(state.endedAt);
}

function completedRuns(states: readonly RunState[]): RunState[] {
  return states.filter((state) => state.status === "completed" && !Number.isNaN(endedMs(state))).sort(laterFirst);
}

/** Whether the first run is known to have come after the second, by the stamps and all that is known of the clocks. */
function knownAfter(later: RunState, earlier: RunState, clocks: ClockOrder): boolean {
  return laterFirst(later, earlier) < 0 && !clocks.orderUnknown(lastWork(later), lastWork(earlier));
}

/**
 * Those of these runs, last first by stamp, that may have come last: the ones that no other is known
 * to have followed. A later run of the same device always shows that. One of another device does only
 * if it may be last itself, since two clocks may differ by a minute, and over a run in between that
 * would be two, and only while its own place before the last stamp is not in doubt, since then its date is.
 */
function mayBeLast(runs: readonly RunState[], clocks: ClockOrder): readonly RunState[] {
  const [last] = runs;
  const settled = (state: RunState) => last === undefined || !clocks.orderUnknown(lastWork(state), lastWork(last));
  const sameDevice = (a: RunState, b: RunState) => deviceOf(a.lastWorkHlc) === deviceOf(b.lastWorkHlc);
  return runs.reduce<readonly RunState[]>((kept, state) =>
    runs.some((other) => sameDevice(other, state) && knownAfter(other, state, clocks)) || kept.some((other) => settled(other) && knownAfter(other, state, clocks)) ? kept : [...kept, state], []);
}

/**
 * The Post Dives whose own date and stamp say that they may have come after every build and after one
 * of the runs that may be the last (`asked`), whatever else is known. They are asked too: another run
 * of the same device can have come after one of these and be misdated itself, and then this one is all
 * that shows the doubt. So are those that may have come after another Post Dive in such doubt, whether
 * or not a build came after that one: end-of-day items can have closed the day it was in. One that a
 * Preflight of its own device followed is not, since that day went on, but only while that Preflight
 * or a later run of the device may be the last: else this one is all that is left of the doubt.
 */
function divesInDoubt(runs: readonly RunState[], asked: readonly RunState[]): readonly RunState[] {
  const followed = (later: RunState, state: RunState) => deviceOf(later.lastWorkHlc) === deviceOf(state.lastWorkHlc) && laterFirst(later, state) < 0;
  const wentOn = (state: RunState) => runs.some((other) => other.kind === "preflight" && followed(other, state) && asked.some((last) => last === other || followed(last, other)));
  const mayFollow = (state: RunState, other: RunState) => BY_THEMSELVES.mayFollow(lastWork(state), lastWork(other));
  let open = runs.filter((state) => state.kind === "postDive");
  const found: RunState[] = [];
  for (let from = asked; from.length > 0;) {
    const since = from;
    const next = open.filter((state) => since.some((other) => mayFollow(state, other)));
    open = open.filter((state) => !next.includes(state));
    found.push(...next);
    from = next;
  }
  return found.filter((state) => !wentOn(state) && runs.every((other) => !BUILD_KINDS.has(other.kind) || mayFollow(state, other)));
}

/**
 * The completed builds that may be the last one: more than one when two devices' clocks leave it
 * open. One dated later than the clock now is none of them once a build with a date that can be true
 * has a later stamp: its date says nothing, and it would stay in doubt until that date.
 */
export function possibleLastBuilds(states: readonly RunState[], nowMs: number, clocks: ClockOrder = BY_THEMSELVES): readonly RunState[] {
  const builds = completedRuns(states).filter((state) => BUILD_KINDS.has(state.kind));
  const ahead = (state: RunState) => endedMs(state) > nowMs + CLOCK_SLACK_SECONDS * 1000;
  return mayBeLast(builds, clocks).filter((state) => !ahead(state) || !builds.some((other) => !ahead(other) && laterFirst(other, state) < 0));
}

/** The last build. Of several that may be it, the oldest, or one whose age cannot be told, so that a doubt never makes a build look recent. */
export function buildFacts(states: readonly RunState[], nowMs: number, staleBuildSeconds: number, clocks: ClockOrder = BY_THEMSELVES): BuildFacts {
  const facts = possibleLastBuilds(states, nowMs, clocks).flatMap((last): readonly BuildFacts[] => {
    if (last.endedAt === undefined) return [];
    const latest = { runId: last.runId, kind: last.kind, endedAt: last.endedAt };
    if (endedMs(last) > nowMs + CLOCK_SLACK_SECONDS * 1000) return [{ latest, stale: true }];
    const ageSeconds = Math.max(0, Math.floor((nowMs - endedMs(last)) / 1000));
    return [{ latest: { ...latest, ageSeconds }, stale: ageSeconds > staleBuildSeconds }];
  });
  const age = ({ latest }: BuildFacts) => latest?.ageSeconds ?? Number.POSITIVE_INFINITY;
  const oldest = facts.reduce<BuildFacts | undefined>((found, next) => (found === undefined || age(next) > age(found) ? next : found), undefined);
  if (oldest === undefined) return { stale: true };
  const others = facts.flatMap(({ latest }) => (latest === undefined || latest.runId === oldest.latest?.runId ? [] : [latest.runId]));
  return others.length === 0 ? oldest : { ...oldest, others };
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

/** The more careful list first: a full build, then Survival, then the after-dive items, then Preflight. */
const CARE: readonly ChecklistKind[] = ["assembly", "survival", "postDive", "preflight"];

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
 * that another is known to have followed did not come last.
 *
 * `unresolved` holds the finished runs that do not count (engine.md 5.17). Such a run never leads on
 * to anything, but one that finished after every run that counts must not leave Preflight suggested
 * on an earlier build: a dive, or another build, came between. So a Post Dive among them decides the
 * day as one that counts would, and a build is suggested again, Survival only while a build that
 * counts is not stale. A Preflight among them decides nothing, and the lists before it do.
 *
 * `clocks`: what every entry held says of the devices' clocks (`clocksOf`).
 */
export function suggestNext(states: readonly RunState[], nowMs: number, staleBuildSeconds: number, unresolved: readonly RunState[] = [], clocks: ClockOrder = BY_THEMSELVES): Suggestion {
  const facts = buildFacts(states, nowMs, staleBuildSeconds, clocks);
  const uncounted = new Set(unresolved.map((state) => state.runId));
  const counted = completedRuns(states)[0];
  // Last first, by stamp, so of two answers that are as careful the one of the later run is given.
  const relevant = completedRuns([...states, ...unresolved]).filter((state) => state.kind !== "preflight" || !uncounted.has(state.runId));

  /** What comes next if this run came last. */
  const after = (state: RunState): Suggestion => {
    // A Preflight is followed by a dive, so its after-dive items come next. A new diving day starts
    // with a build, so both builds are offered beside them, with no time window to choose between.
    if (state.kind === "preflight") return { reason: "after-preflight", primary: AFTER_DIVE, alternatives: [ASSEMBLY, SURVIVAL] };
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

  const maybeLast = mayBeLast(relevant, clocks);
  const asked = new Set([...maybeLast, ...divesInDoubt(relevant, maybeLast)]);
  const answers = relevant.filter((state) => asked.has(state)).map((state) => ({ state, suggestion: after(state) }));
  const care = ({ suggestion }: (typeof answers)[number]) => CARE.indexOf(suggestion.primary.kind);
  const chosen = [...answers].sort((a, b) => care(a) - care(b))[0];
  if (chosen === undefined) return { reason: "no-build", primary: ASSEMBLY, alternatives: [SURVIVAL] };
  // The stamps put a build that counts last, and a dive may have come after it all the same. Nor is a
  // dive whose run does not count, and that may not be the last, said to be finished. A dive known to
  // have followed every build is in doubt with none, and what follows it is said as for any other.
  const last = answers[0]?.state;
  if (relevant.some((state) => BUILD_KINDS.has(state.kind) && !knownAfter(chosen.state, state, clocks)) && chosen.state.kind === "postDive" && last !== undefined && chosen.state !== last && (uncounted.has(chosen.state.runId) || (BUILD_KINDS.has(last.kind) && last === counted))) {
    return { reason: "order-unknown", primary: chosen.suggestion.primary, alternatives: [chosen.suggestion.primary === ASSEMBLY ? SURVIVAL : ASSEMBLY] };
  }
  return chosen.suggestion;
}
