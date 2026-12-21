/**
 * Today's suggestion of the next list, from the runs this device has recorded and the purposes in
 * the checklist content (documentation/checklist-content.md, section 2): a build is Assembly, or
 * Survival as the short form; Preflight comes before every entry; the after-dive items follow every
 * dive; the end-of-day items run once. It is a suggestion only: every list can always be started.
 *
 * Pure. Only completed runs count; an abandoned or active run records no finished list. Callers
 * pass the states that count (`countedStates` in standing.ts), so a run whose merged records clash
 * (engine.md 5.17) is never a finished build here, nor the latest list of the day.
 */
import type { ChecklistKind } from "../checklists/types";
import type { RunState } from "../engine";

/** Post Dive's two sections, as the content names them. Each is run as its own scoped run. */
export const AFTER_DIVE_SECTION = "after-dive";
export const END_OF_DAY_SECTION = "end-of-day";

export interface ListChoice {
  readonly kind: ChecklistKind;
  /** For Post Dive: the one section the run covers. */
  readonly sectionId?: string;
}

export type SuggestionReason = "no-build" | "build-stale" | "after-build" | "after-preflight" | "after-dive" | "after-dive-stale" | "after-day";

export interface Suggestion {
  readonly reason: SuggestionReason;
  /** The list suggested first. */
  readonly primary: ListChoice;
  /** Other lists the same records point to, in order. */
  readonly alternatives: readonly ListChoice[];
}

export interface BuildFacts {
  /** The latest completed build, Assembly or Survival. */
  readonly latest?: { readonly runId: string; readonly kind: ChecklistKind; readonly endedAt: string; readonly ageSeconds: number };
  /** True when the latest build is older than the stale-build setting, or there is none. */
  readonly stale: boolean;
}

const BUILD_KINDS: ReadonlySet<ChecklistKind> = new Set(["assembly", "survival"]);

function endedMs(state: RunState): number {
  return state.endedAt === undefined ? Number.NaN : Date.parse(state.endedAt);
}

function completedRuns(states: readonly RunState[]): RunState[] {
  return states
    .filter((state) => state.status === "completed" && !Number.isNaN(endedMs(state)))
    .sort((a, b) => endedMs(b) - endedMs(a) || (a.runId < b.runId ? 1 : -1));
}

export function buildFacts(states: readonly RunState[], nowMs: number, staleBuildSeconds: number): BuildFacts {
  const build = completedRuns(states).find((state) => BUILD_KINDS.has(state.kind));
  if (build === undefined || build.endedAt === undefined) return { stale: true };
  const ageSeconds = Math.max(0, Math.floor((nowMs - endedMs(build)) / 1000));
  return { latest: { runId: build.runId, kind: build.kind, endedAt: build.endedAt, ageSeconds }, stale: ageSeconds > staleBuildSeconds };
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
 * | Post Dive, after-dive items only, build stale      | Assembly  | Survival, end-of-day          |
 * | a build, not stale                                 | Preflight |                               |
 * | a build, stale                                     | Assembly  | Survival                      |
 */
export function suggestNext(states: readonly RunState[], nowMs: number, staleBuildSeconds: number): Suggestion {
  const facts = buildFacts(states, nowMs, staleBuildSeconds);
  const latest = completedRuns(states)[0];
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
    if (facts.stale) return { reason: "after-dive-stale", primary: ASSEMBLY, alternatives: [SURVIVAL, END_OF_DAY] };
    return { reason: "after-dive", primary: SURVIVAL, alternatives: [ASSEMBLY, END_OF_DAY] };
  }
  if (facts.latest === undefined) return { reason: "no-build", primary: ASSEMBLY, alternatives: [SURVIVAL] };
  if (facts.stale) return { reason: "build-stale", primary: ASSEMBLY, alternatives: [SURVIVAL] };
  return { reason: "after-build", primary: PREFLIGHT, alternatives: [] };
}
