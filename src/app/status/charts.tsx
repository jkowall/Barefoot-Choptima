/**
 * The three cell charts (oxygen, air, ratio) Status and a cell's page share. Every caption comes from
 * src/engine/stats/messages.ts or src/engine/cells/messages.ts; nothing here interprets a reading.
 */
import { useState, type ReactNode } from "react";
import { AIR_OXYGEN_FRACTION, ratioBand, runLinearity } from "../../engine";
import type { CellPoint, LinearityResult, LinearityThresholds, StatsRun } from "../../engine";
import { describeLinearityResult, formatPercent, INVALID_OXYGEN_NOTE, type LinearityReport } from "../../engine/cells/messages";
import { ABANDONED_RUN_POINT_NOTE, airChartNotes, describeLowerOxygenPoint, oxygenChartNotes, POSITION_SERIES_NOTE, ratioChartNotes } from "../../engine/stats/messages";
import { LineChart, SegmentedChoice, type ChartSeriesInput, type SeriesSlot } from "../../ui";
import { NoticeLines } from "../NoticeLines";
import { cellReadingRangeWords, ratioPoints, readingPoints } from "../stats";
import { STATUS } from "../words";

/** The oxygen fraction a chart over many runs draws its ratio band for. */
const PURE_OXYGEN = 1;

export interface CellLine {
  /** A cell id, or "position-1" for a position series. */
  readonly id: string;
  readonly label: string;
  readonly slot: SeriesSlot;
  readonly points: readonly CellPoint[];
  readonly byPosition: boolean;
}

/** The caption on a point: an abandoned run, and a run whose oxygen was below 100%. Both are the stats module's words. */
function pointNote(point: CellPoint, withOxygen: boolean): string | undefined {
  const parts: string[] = [];
  if (point.runStatus === "abandoned") parts.push(ABANDONED_RUN_POINT_NOTE.text);
  if (withOxygen) {
    const lower = point.oxygenFraction.origin === "invalid" ? INVALID_OXYGEN_NOTE : describeLowerOxygenPoint(point.oxygenFraction.value);
    if (lower !== undefined) parts.push(lower.text);
  }
  return parts.length === 0 ? undefined : parts.join(" ");
}

/**
 * The words for a flagged ratio point: the headline of the first flag its own run's check raised
 * that concerns this position, from the cell message module, when that message is an alert.
 * Undefined when the run raised none for this cell.
 */
function cellFlagWords(runs: readonly StatsRun[], current: LinearityThresholds): (point: CellPoint) => string | undefined {
  const reports = new Map<string, { readonly result: LinearityResult; readonly report: LinearityReport } | undefined>();
  return (point) => {
    if (point.flags.length === 0) return undefined;
    if (!reports.has(point.runId)) {
      const run = runs.find((candidate) => candidate.state.runId === point.runId);
      const result = run === undefined ? undefined : runLinearity(run.definition, run.state, current);
      reports.set(point.runId, result === undefined ? undefined : { result, report: describeLinearityResult(result) });
    }
    const found = reports.get(point.runId);
    if (found === undefined) return undefined;
    const index = found.result.flags.findIndex((flag) => flag.positions.length === 0 || flag.positions.includes(point.position));
    const message = index < 0 ? undefined : found.report.flags[index];
    return message?.severity === "alert" ? message.headline : undefined;
  };
}

export type CellMeasure = "oxygen" | "air" | "ratio";

/** The measures, in the order the screens offer them. */
export const CELL_MEASURES: readonly CellMeasure[] = ["oxygen", "air", "ratio"];

export const MEASURE_TITLES: Readonly<Record<CellMeasure, string>> = { oxygen: STATUS.oxygenChart, air: STATUS.airChart, ratio: STATUS.ratioChart };

export interface CellChartProps {
  readonly measure: CellMeasure;
  readonly lines: readonly CellLine[];
  readonly runs: readonly StatsRun[];
  readonly current: LinearityThresholds;
  readonly emptyText: ReactNode;
  readonly level?: 2 | 3;
}

/** One measure's points for up to four lines, each flagged point carrying its own run's words. */
export function cellSeriesFor(measure: CellMeasure, lines: readonly CellLine[], runs: readonly StatsRun[], current: LinearityThresholds): readonly ChartSeriesInput[] {
  const make = (points: (line: CellLine) => ChartSeriesInput["points"]) => lines.map((line) => ({ id: line.id, label: line.label, slot: line.slot, points: points(line) }));
  if (measure === "ratio") {
    const flag = cellFlagWords(runs, current);
    return make((line) => ratioPoints(line.points, flag, (point) => pointNote(point, true)));
  }
  const flag = cellReadingRangeWords(runs, measure);
  return make((line) => readingPoints(line.points, measure, (point) => pointNote(point, measure === "oxygen"), flag));
}

/** The air, oxygen, or ratio chart for up to four lines, with its standing notes. Each line follows its cell, or its position when no cell was registered. */
export function CellChart({ measure, lines, runs, current, emptyText, level }: CellChartProps) {
  const series = cellSeriesFor(measure, lines, runs, current);
  const shared = { emptyText, flagLegend: STATUS.flagLegend, series, title: MEASURE_TITLES[measure], ...(level === undefined ? {} : { level }) };
  const positionNote = lines.some((line) => line.byPosition) ? [POSITION_SERIES_NOTE] : [];
  if (measure !== "ratio") {
    return (
      <div className="bf-cell-charts__chart">
        <LineChart axisLabel={STATUS.millivolts} {...shared} />
        <NoticeLines notices={[...(measure === "air" ? airChartNotes() : oxygenChartNotes()), ...positionNote]} quiet />
      </div>
    );
  }
  const latest = lines.flatMap((line) => line.points).filter((point) => point.ratio !== undefined).reduce<CellPoint | undefined>((last, point) => (last === undefined || point.hlc >= last.hlc ? point : last), undefined);
  // The band and the expected ratio are drawn for 100% oxygen (documentation/cells.md, section 3.8),
  // with the thresholds that the check of the latest ratio used, by its stamp. A point from a run on weaker oxygen sits
  // below the band by design; it carries the stats module's caption, and the band caption says so.
  const fraction = PURE_OXYGEN;
  const bandThresholds = latest?.thresholds ?? current;
  const band = ratioBand(fraction, bandThresholds);
  const expected = fraction / AIR_OXYGEN_FRACTION;
  return (
    <div className="bf-cell-charts__chart">
      <LineChart
        axisLabel={STATUS.ratioAxis}
        band={{ from: band.low, to: band.high, label: STATUS.band(formatPercent(bandThresholds.absolute)) }}
        reference={{ value: expected, label: STATUS.expectedRatio(expected.toFixed(2), formatPercent(fraction)) }}
        {...shared}
      />
      <NoticeLines notices={[...ratioChartNotes(fraction, bandThresholds), ...positionNote]} quiet />
    </div>
  );
}

/** A cell's three charts, one at a time. */
export function CellCharts(props: Omit<CellChartProps, "measure" | "level">) {
  const [measure, setMeasure] = useState<CellMeasure>("oxygen");
  return (
    <div className="bf-cell-charts">
      <SegmentedChoice joined label={STATUS.measureLabel} onChange={setMeasure} options={CELL_MEASURES.map((value) => ({ value, label: STATUS.measures[value] }))} value={measure} />
      <CellChart measure={measure} {...props} />
    </div>
  );
}
