/**
 * What the Status and History screens take from the statistics: the runs that count, the range the
 * diver chose, and chart points. Every figure comes from src/engine/stats/ or the engine's own
 * checks; this module only selects runs and shapes points for the chart primitive. Each point keeps
 * the value exactly as typed for display; the parsed number only places it.
 */
import type { ChecklistDefinition, FieldRole } from "../checklists/types";
import { rangeFlags, runLinearity } from "../engine";
import type { CellPoint, LinearityThresholds, SeriesPoint, StatsRun } from "../engine";
import type { ChartPointInput } from "../ui";
import type { LoadedRun } from "./store";

export type StatusRange = "30d" | "90d" | "1y" | "all";

export const STATUS_RANGES: readonly StatusRange[] = ["30d", "90d", "1y", "all"];

const DAY_MS = 24 * 60 * 60 * 1000;
const RANGE_DAYS: Readonly<Record<Exclude<StatusRange, "all">, number>> = { "30d": 30, "90d": 90, "1y": 365 };

/** The runs the statistics can read: those whose content version this build holds. */
export function statsRuns(runs: readonly LoadedRun[]): readonly StatsRun[] {
  return runs.flatMap((run) => (run.content === undefined ? [] : [{ definition: run.content.definition, state: run.state }]));
}

/**
 * The runs started inside the range, counted back from `nowMs`. A run whose start cannot be read
 * is kept only in "all".
 */
export function runsInRange<T extends { readonly state: { readonly startedAt: string } }>(runs: readonly T[], range: StatusRange, nowMs: number): readonly T[] {
  if (range === "all") return runs;
  const from = nowMs - RANGE_DAYS[range] * DAY_MS;
  return runs.filter((run) => {
    const started = Date.parse(run.state.startedAt);
    return !Number.isNaN(started) && started >= from;
  });
}

function ms(instant: string): number {
  return Date.parse(instant);
}

/** A value as typed with its unit, joined by a no-break space so the two stay on one line. */
export function typed(raw: string, unit: string): string {
  return `${raw}\u00a0${unit}`;
}

export type ReadingKind = "air" | "oxygen";

/** One cell or position's air or oxygen readings, for the chart: the millivolts place the point, the typed string is shown. */
export function readingPoints(points: readonly CellPoint[], kind: ReadingKind, note: (point: CellPoint) => string | undefined): readonly ChartPointInput[] {
  return points.flatMap((point) => {
    const reading = kind === "air" ? point.air : point.oxygen;
    if (reading === undefined) return [];
    const extra = note(point);
    return [{ at: ms(reading.at), value: reading.millivolts, display: typed(reading.raw, "mV"), ...(extra === undefined ? {} : { note: extra }) }];
  });
}

/**
 * The ratio points, one per paired reading. A point is drawn with the alert treatment only when
 * its own run's check flagged this cell: `flagged` is that run's report, not a judgment here.
 */
export function ratioPoints(points: readonly CellPoint[], flagged: (point: CellPoint) => boolean, note: (point: CellPoint) => string | undefined): readonly ChartPointInput[] {
  return points.flatMap((point) => {
    if (point.ratio === undefined) return [];
    const extra = note(point);
    return [{
      at: ms(point.at),
      value: point.ratio,
      // The ratio is computed, not typed: it is shown to two places, the precision of the expected-ratio caption.
      display: point.ratio.toFixed(2),
      ...(flagged(point) ? { outOfRange: true } : {}),
      ...(extra === undefined ? {} : { note: extra }),
    }];
  });
}

/** Points for a field role: each value as typed with its unit; `place` gives the chart position (a pressure converted only to place it). */
export function seriesPoints<P extends SeriesPoint>(points: readonly P[], outside: (point: P) => boolean, place: (point: P) => number | undefined = (point) => point.value, note?: (point: P) => string | undefined): readonly ChartPointInput[] {
  return points.map((point) => {
    const value = place(point);
    const extra = note?.(point);
    return {
      at: ms(point.at),
      value: value ?? null,
      display: typed(point.raw, point.unit),
      ...(outside(point) ? { outOfRange: true } : {}),
      ...(extra === undefined ? {} : { note: extra }),
    };
  });
}

/** True when the engine's range check flags this recorded value in its own run. */
export function outsideRange(runs: readonly StatsRun[]): (point: SeriesPoint) => boolean {
  const byId = new Map(runs.map((run) => [run.state.runId, run]));
  return (point) => {
    const run = byId.get(point.runId);
    if (run === undefined) return false;
    const step = run.definition.sections.flatMap((section) => section.steps).find((candidate) => candidate.id === point.stepId);
    const values = run.state.steps[point.stepId]?.values;
    if (step === undefined || values === undefined) return false;
    return rangeFlags(step, values).some((flag) => flag.fieldId === point.fieldId);
  };
}

/** The minimum a number field with this role carries in the content, if any. */
export function fieldMinimum(definition: ChecklistDefinition, role: FieldRole): number | undefined {
  for (const section of definition.sections) {
    for (const step of section.steps) {
      for (const field of step.fields) {
        if (field.kind === "number" && field.role === role && field.expected?.min !== undefined) return field.expected.min;
      }
    }
  }
  return undefined;
}

/** The number of flags a run's own cell check raised, with the thresholds that run recorded. */
export function cellFlagCount(run: StatsRun, current: LinearityThresholds): number {
  const hasCells = run.definition.sections.some((section) => section.steps.some((step) => step.fields.some((field) => field.role === "cell-mv")));
  return hasCells ? runLinearity(run.definition, run.state, current).flags.length : 0;
}
