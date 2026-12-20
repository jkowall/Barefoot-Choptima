/**
 * Counts of what was recorded, for the Status dashboard. They are not a score: nothing here judges
 * a build, a run, or the unit.
 */
import type { ChecklistKind, UnitGeneration } from "../../checklists/types";
import { allSteps } from "../content";
import { instantMs } from "../instant";
import type { Instant, RunStatus } from "../types";
import { rangeFlags } from "../views";
import { roleSeries } from "./series";
import { byInstant, liveRuns } from "./types";
import type { StatsRun } from "./types";

export interface RunCounts {
  readonly runId: string;
  readonly kind: ChecklistKind;
  readonly generation: UnitGeneration;
  readonly status: RunStatus;
  readonly startedAt: Instant;
  readonly endedAt?: Instant;
  readonly skippedSteps: number;
  /** Timed steps completed before their minimum, with an override written to the log. */
  readonly timersFinishedEarly: number;
  /** Values in standing completions outside their field's expected range (engine.md 5.9). */
  readonly valuesOutOfRange: number;
}

export interface LatestRun {
  readonly runId: string;
  readonly generation: UnitGeneration;
  readonly endedAt: Instant;
}

export interface Activity {
  /** Runs per list and status. */
  readonly byList: Readonly<Record<ChecklistKind, Readonly<Record<RunStatus, number>>>>;
  /** The latest completed run of each list, by the instant it ended. */
  readonly latestCompleted: Readonly<Partial<Record<ChecklistKind, LatestRun>>>;
  /** Post Dive runs that recorded a dive time, whatever their status. */
  readonly dives: number;
  /** The sum of those dive times, in minutes, from the values as typed. */
  readonly diveMinutes: number;
  /** One entry per run, oldest first. */
  readonly runs: readonly RunCounts[];
}

const KINDS: readonly ChecklistKind[] = ["assembly", "survival", "preflight", "postDive"];

function countsFor({ definition, state }: StatsRun): RunCounts {
  let skippedSteps = 0;
  let timersFinishedEarly = 0;
  let valuesOutOfRange = 0;
  for (const { step } of allSteps(definition)) {
    const stepState = state.steps[step.id];
    if (stepState === undefined) continue;
    if (stepState.status === "skipped") skippedSteps += 1;
    if (stepState.status !== "completed") continue;
    if (stepState.timer?.override !== undefined) timersFinishedEarly += 1;
    valuesOutOfRange += rangeFlags(step, stepState.values).length;
  }
  return {
    runId: state.runId,
    kind: state.kind,
    generation: state.generation,
    status: state.status,
    startedAt: state.startedAt,
    ...(state.endedAt === undefined ? {} : { endedAt: state.endedAt }),
    skippedSteps,
    timersFinishedEarly,
    valuesOutOfRange,
  };
}

/** Activity over the diver's runs. Deleted runs are left out. */
export function activity(runs: readonly StatsRun[]): Activity {
  const live = liveRuns(runs);
  const byList = Object.fromEntries(KINDS.map((kind) => [kind, { active: 0, completed: 0, abandoned: 0 }])) as Record<ChecklistKind, Record<RunStatus, number>>;
  const latestCompleted: Partial<Record<ChecklistKind, LatestRun>> = {};
  for (const { state } of live) {
    byList[state.kind][state.status] += 1;
    if (state.status !== "completed" || state.endedAt === undefined) continue;
    const current = latestCompleted[state.kind];
    const later = current === undefined || (instantMs(state.endedAt) ?? 0) > (instantMs(current.endedAt) ?? 0) || (state.endedAt === current.endedAt && state.runId > current.runId);
    if (later) latestCompleted[state.kind] = { runId: state.runId, generation: state.generation, endedAt: state.endedAt };
  }
  const diveTimes = roleSeries(live, "dive-time-minutes").filter((point) => point.kind === "postDive");
  return {
    byList,
    latestCompleted,
    dives: new Set(diveTimes.map((point) => point.runId)).size,
    diveMinutes: diveTimes.reduce((sum, point) => sum + (point.value ?? 0), 0),
    runs: live.map(countsFor).sort((a, b) => byInstant([a.startedAt, a.runId], [b.startedAt, b.runId])),
  };
}
