/**
 * Today's suggestion of the next list, from the runs this device has recorded and the purposes in
 * the checklist content (documentation/checklist-content.md, section 2): a build is Assembly, or
 * Survival as the short form; Preflight comes before every entry; the after-dive items follow every
 * dive; the end-of-day items run once. It is a suggestion only: every list can always be started.
 *
 * Pure. Only completed runs count; an abandoned or active run records no finished list.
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

export type SuggestionReason = "no-build" | "build-stale" | "after-build" | "after-preflight" | "after-dive" | "after-dive-survival" | "after-day";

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

function coversOnly(state: RunState, sectionId: string): boolean {
  return state.sectionIds !== undefined && state.sectionIds.length === 1 && state.sectionIds[0] === sectionId;
}

const BUILD: readonly ListChoice[] = [{ kind: "assembly" }, { kind: "survival" }];

export function suggestNext(states: readonly RunState[], nowMs: number, staleBuildSeconds: number): Suggestion {
  const facts = buildFacts(states, nowMs, staleBuildSeconds);
  if (facts.latest === undefined) return { reason: "no-build", primary: { kind: "assembly" }, alternatives: [{ kind: "survival" }] };
  if (facts.stale) return { reason: "build-stale", primary: BUILD[0] ?? { kind: "assembly" }, alternatives: BUILD.slice(1) };
  const latest = completedRuns(states)[0];
  if (latest === undefined || BUILD_KINDS.has(latest.kind)) return { reason: "after-build", primary: { kind: "preflight" }, alternatives: [] };
  if (latest.kind === "preflight") {
    return { reason: "after-preflight", primary: { kind: "postDive", sectionId: AFTER_DIVE_SECTION }, alternatives: [] };
  }
  // Post Dive. The end-of-day items close the diving day; the next day starts with a build.
  if (coversOnly(latest, END_OF_DAY_SECTION)) return { reason: "after-day", primary: { kind: "assembly" }, alternatives: [{ kind: "survival" }] };
  const endOfDay: ListChoice = { kind: "postDive", sectionId: END_OF_DAY_SECTION };
  // Survival is run again before each further dive of the day (its purpose line).
  if (facts.latest.kind === "survival") {
    return { reason: "after-dive-survival", primary: { kind: "survival" }, alternatives: [{ kind: "preflight" }, endOfDay] };
  }
  return { reason: "after-dive", primary: { kind: "preflight" }, alternatives: [endOfDay] };
}
