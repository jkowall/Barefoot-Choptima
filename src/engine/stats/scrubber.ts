/**
 * Scrubber facts for the Status dashboard: what the latest completed Assembly recorded, and the
 * dive time recorded in Post Dive since it ended. Facts only: no limit, no time remaining, no
 * judgment.
 */
import type { UnitGeneration } from "../../checklists/types";
import { valueByRole } from "../cells/readings";
import type { Hlc, Instant, RecordedValue } from "../types";
import { roleSeries } from "./series";
import type { SeriesPoint } from "./series";
import { laterFirst, liveRuns } from "./types";
import type { StatsRun } from "./types";

export interface ScrubberBuild {
  readonly runId: string;
  readonly generation: UnitGeneration;
  readonly endedAt: Instant;
  /** The stamp of its last work: what "since" is counted from, whatever the clock said. */
  readonly hlc: Hlc;
  /** The values recorded under the scrubber roles, exactly as recorded; absent when not recorded. */
  readonly kind?: RecordedValue;
  readonly sorbType?: RecordedValue;
  readonly condition?: RecordedValue;
  readonly minutesUsed?: RecordedValue;
}

export interface ScrubberFacts {
  /** The completed Assembly run that came last, by its stamps. Absent when there is none. */
  readonly build?: ScrubberBuild;
  /** Post Dive dive times completed after the build ended, oldest first, whatever the run's status. */
  readonly diveTimesSince: readonly SeriesPoint[];
  /** Their sum in minutes, from the values as typed. */
  readonly diveMinutesSince: number;
}

/** Scrubber facts over the diver's runs. Deleted runs are left out. */
export function scrubberFacts(runs: readonly StatsRun[]): ScrubberFacts {
  const live = liveRuns(runs);
  const latest = live.filter(({ state }) => state.kind === "assembly" && state.status === "completed" && state.endedAt !== undefined).sort((a, b) => laterFirst(a.state, b.state))[0];
  const endedAt = latest?.state.endedAt;
  if (latest === undefined || endedAt === undefined) return { diveTimesSince: [], diveMinutesSince: 0 };

  const { definition, state } = latest;
  const optional = (key: keyof ScrubberBuild, value: RecordedValue | undefined) => (value === undefined ? {} : { [key]: value });
  const build: ScrubberBuild = {
    runId: state.runId,
    generation: state.generation,
    endedAt,
    hlc: state.lastWorkHlc,
    ...optional("kind", valueByRole(definition, state, "scrubber-kind")),
    ...optional("sorbType", valueByRole(definition, state, "scrubber-sorb-type")),
    ...optional("condition", valueByRole(definition, state, "scrubber-condition")),
    ...optional("minutesUsed", valueByRole(definition, state, "scrubber-minutes-used")),
  };
  const diveTimesSince = roleSeries(live, "dive-time-minutes").filter((point) => point.kind === "postDive" && point.hlc > state.lastWorkHlc);
  return { build, diveTimesSince, diveMinutesSince: diveTimesSince.reduce((sum, point) => sum + (point.value ?? 0), 0) };
}
