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
import { CLOCK_SLACK_SECONDS, deviceOf, lastWork, laterFirst, orderUnknown } from "../engine";
import type { Moment, RunState } from "../engine";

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
 * When each run was last worked on, with what its device showed later: of one device the stamps are
 * always right, so a date later than that of work done after it is from a clock that ran ahead. The
 * earliest date from then on stands in for it. Without this, such a date could settle an order that
 * nobody can tell.
 */
function correctedWork(runs: readonly RunState[]): (state: RunState) => Moment {
  const earliest = new Map<string | undefined, Moment>();
  const corrected = new Map<string, Moment>();
  for (const run of [...runs].sort(laterFirst)) {
    const [work, device] = [lastWork(run), deviceOf(run.lastWorkHlc)];
    const after = earliest.get(device);
    const at = after !== undefined && Date.parse(after.at) < Date.parse(work.at) ? after.at : work.at;
    const moment = { at, hlc: work.hlc };
    earliest.set(device, moment);
    corrected.set(run.runId, moment);
  }
  return (state) => corrected.get(state.runId) ?? lastWork(state);
}

/**
 * The latest completed run decides where the diver is in the day. The age of the last build
 * changes only which list comes before the next dive: never the after-dive items that follow a
 * Preflight, and never the end-of-day items that close the day.
 *
 * | Latest completed run                               | Suggested | Alternatives                  |
 * | -------------------------------------------------- | --------- | ----------------------------- |
 * | none, or no build and no row below applies         | Assembly  | Survival                      |
 * | Preflight (whatever the build's age, or none)      | after-dive| Assembly, Survival            |
 * | Post Dive with the end-of-day items                | Assembly  | Survival                      |
 * | Post Dive, after-dive items only, build not stale  | Survival  | Assembly, end-of-day          |
 * | Post Dive, after-dive items only, build stale/none | Assembly  | Survival, end-of-day          |
 * | a build, not stale                                 | Preflight |                               |
 * | a build, stale                                     | Assembly  | Survival                      |
 * | a build, and after-dive items perhaps after it     | Survival  | Assembly                      |
 * | a build, and end-of-day items perhaps after it     | Assembly  | Survival                      |
 *
 * `unresolved` holds the finished runs that do not count (engine.md 5.17). Such a run never leads on
 * to anything, but one that finished after every run that counts must not leave Preflight suggested
 * on an earlier build: a dive, or another build, came between. So a later Post Dive decides the day
 * as one that counts would, and a later build is suggested again, Survival only while a build that
 * counts is not stale. A later Preflight decides nothing, and the lists before it do.
 *
 * `others` are runs that say nothing of the day, such as active ones, and still show that their
 * device's clock was set right.
 */
export function suggestNext(states: readonly RunState[], nowMs: number, staleBuildSeconds: number, unresolved: readonly RunState[] = [], others: readonly RunState[] = []): Suggestion {
  const facts = buildFacts(states, nowMs, staleBuildSeconds);
  const work = correctedWork([...states, ...unresolved, ...others]);
  const inDoubt = (a: RunState, b: RunState) => orderUnknown(work(a), work(b));
  /** True when `state` may have come after `other`, in the order of `laterFirst` or by the clocks of two devices. */
  const mayFollow = (state: RunState, other: RunState) => laterFirst(state, other) < 0 || inDoubt(state, other);
  const counted = completedRuns(states)[0];
  const later = completedRuns(unresolved).find((state) => state.kind !== "preflight" && (counted === undefined || mayFollow(state, counted)));
  if (later !== undefined && BUILD_KINDS.has(later.kind)) {
    return later.kind === "survival" && !facts.stale
      ? { reason: "build-unresolved", primary: SURVIVAL, alternatives: [ASSEMBLY] }
      : { reason: "build-unresolved", primary: ASSEMBLY, alternatives: [SURVIVAL] };
  }
  const lastDone = later ?? counted;
  // A build known to have followed a Post Dive began a new day after it, whatever else is in doubt.
  const everyRun = completedRuns([...states, ...unresolved]);
  const mayBeSinceBuilds = (state: RunState) => everyRun.every((other) => !BUILD_KINDS.has(other.kind) || mayFollow(state, other));
  // The end-of-day items close the day, also when it is only possible that they came last.
  const closing = lastDone?.kind !== "postDive" ? undefined : everyRun.find((state) => state.kind === "postDive" && covers(state, END_OF_DAY_SECTION) && mayFollow(state, lastDone) && mayBeSinceBuilds(state));
  const latest = closing ?? lastDone;
  // A Preflight is followed by a dive, so its after-dive items come next. A new diving day starts
  // with a build, so both builds are offered beside them, with no time window to choose between.
  if (latest?.kind === "preflight") return { reason: "after-preflight", primary: AFTER_DIVE, alternatives: [ASSEMBLY, SURVIVAL] };
  if (latest?.kind === "postDive") {
    // The end-of-day items close the diving day, alone or with the after-dive items.
    if (covers(latest, END_OF_DAY_SECTION)) return { reason: "after-day", primary: ASSEMBLY, alternatives: [SURVIVAL] };
    // The after-dive items only. Survival holds the critical checks before each further dive of
    // the day, whichever list did the build (its purpose line). A stale build needs a new build first.
    // Preflight is not offered here: the manuals put Survival, or Assembly, before the next
    // Preflight (owner's decision, 20 December 2026).
    if (facts.stale) return { reason: facts.latest === undefined ? "after-dive-no-build" : facts.latest.ageSeconds === undefined ? "after-dive-ahead" : "after-dive-stale", primary: ASSEMBLY, alternatives: [SURVIVAL, END_OF_DAY] };
    return { reason: "after-dive", primary: SURVIVAL, alternatives: [ASSEMBLY, END_OF_DAY] };
  }
  if (facts.latest === undefined) return { reason: "no-build", primary: ASSEMBLY, alternatives: [SURVIVAL] };
  if (facts.stale) return { reason: facts.latest.ageSeconds === undefined ? "build-ahead" : "build-stale", primary: ASSEMBLY, alternatives: [SURVIVAL] };
  // Preflight only when no dive can have come between: two devices' clocks can leave that open.
  const doubtful = completedRuns(states).filter((state) => state.kind === "postDive" && latest !== undefined && inDoubt(state, latest) && mayBeSinceBuilds(state));
  if (doubtful.some((state) => covers(state, END_OF_DAY_SECTION))) return { reason: "order-unknown", primary: ASSEMBLY, alternatives: [SURVIVAL] };
  if (doubtful.length > 0) return { reason: "order-unknown", primary: SURVIVAL, alternatives: [ASSEMBLY] };
  return { reason: "after-build", primary: PREFLIGHT, alternatives: [] };
}
