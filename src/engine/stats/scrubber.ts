/**
 * Scrubber facts for the Status dashboard: what the latest completed Assembly recorded, and the
 * dive time recorded in Post Dive since it ended. Facts only: no limit, no time remaining, no
 * judgment.
 */
import type { UnitGeneration } from "../../checklists/types";
import { valueByRole } from "../cells/readings";
import { instantMs } from "../instant";
import type { Instant, RecordedValue } from "../types";
import { roleSeries } from "./series";
import type { SeriesPoint } from "./series";
import { liveRuns } from "./types";
import type { StatsRun } from "./types";

export interface ScrubberBuild {
  readonly runId: string;
  readonly generation: UnitGeneration;
  readonly endedAt: Instant;
  /** The values recorded under the scrubber roles, exactly as recorded; absent when not recorded. */
  readonly kind?: RecordedValue;
  readonly sorbType?: RecordedValue;
  readonly condition?: RecordedValue;
  readonly minutesUsed?: RecordedValue;
}

export interface ScrubberFacts {
  /** The latest completed Assembly run, by the instant it ended. Absent when there is none. */
  readonly build?: ScrubberBuild;
  /** Post Dive dive times completed after the build ended, oldest first, whatever the run's status. */
  readonly diveTimesSince: readonly SeriesPoint[];
  /** Their sum in minutes, from the values as typed. */
  readonly diveMinutesSince: number;
}

/** Scrubber facts over the diver's runs. Deleted runs are left out. */
export function scrubberFacts(runs: readonly StatsRun[]): ScrubberFacts {
  const live = liveRuns(runs);
  let latest: StatsRun | undefined;
  for (const run of live) {
    const { state } = run;
    if (state.kind !== "assembly" || state.status !== "completed" || state.endedAt === undefined) continue;
    const current = latest?.state;
    if (current?.endedAt === undefined || (instantMs(state.endedAt) ?? 0) > (instantMs(current.endedAt) ?? 0) || (state.endedAt === current.endedAt && state.runId > current.runId)) latest = run;
  }
  const endedAt = latest?.state.endedAt;
  if (latest === undefined || endedAt === undefined) return { diveTimesSince: [], diveMinutesSince: 0 };

  const { definition, state } = latest;
  const optional = (key: keyof ScrubberBuild, value: RecordedValue | undefined) => (value === undefined ? {} : { [key]: value });
  const build: ScrubberBuild = {
    runId: state.runId,
    generation: state.generation,
    endedAt,
    ...optional("kind", valueByRole(definition, state, "scrubber-kind")),
    ...optional("sorbType", valueByRole(definition, state, "scrubber-sorb-type")),
    ...optional("condition", valueByRole(definition, state, "scrubber-condition")),
    ...optional("minutesUsed", valueByRole(definition, state, "scrubber-minutes-used")),
  };
  const since = instantMs(endedAt) ?? 0;
  const diveTimesSince = roleSeries(live, "dive-time-minutes").filter((point) => point.kind === "postDive" && (instantMs(point.at) ?? 0) > since);
  return { build, diveTimesSince, diveMinutesSince: diveTimesSince.reduce((sum, point) => sum + (point.value ?? 0), 0) };
}
