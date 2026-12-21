/**
 * Chart pieces Status and a cell's page share: the standing notes in the treatment their severity
 * names, and the three cell charts (air, oxygen, ratio). Every caption comes from
 * src/engine/stats/messages.ts or src/engine/cells/messages.ts; nothing here interprets a reading.
 */
import type { ReactNode } from "react";
import { AIR_OXYGEN_FRACTION, compareInstants, ratioBand, runLinearity } from "../../engine";
import type { CellPoint, LinearityResult, LinearityThresholds, StatsRun } from "../../engine";
import { describeLinearityResult, formatPercent, type LinearityReport } from "../../engine/cells/messages";
import { ABANDONED_RUN_POINT_NOTE, airChartNotes, describeLowerOxygenPoint, oxygenChartNotes, POSITION_SERIES_NOTE, ratioChartNotes, type Notice } from "../../engine/stats/messages";
import { Callout, InfoIcon, LineChart, severityTone, type ChartSeriesInput, type SeriesSlot } from "../../ui";
import { cellReadingRangeWords, ratioPoints, readingPoints } from "../stats";
import { STATUS } from "../words";

/** The oxygen fraction a chart over many runs draws its ratio band for. */
const PURE_OXYGEN = 1;

/** Standing notes: a note reads as information; a caution or an alert takes its callout. */
export function NoticeLines({ notices }: { readonly notices: readonly Notice[] }) {
  return (
    <div className="bf-chart-notes">
      {notices.map((notice) =>
        notice.severity === "note" ? (
          <p className="bf-notice bf-notice--compact" key={notice.text}><InfoIcon />{notice.text}</p>
        ) : (
          <Callout key={notice.text} title={notice.text} tone={severityTone(notice.severity)} />
        ),
      )}
    </div>
  );
}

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
    const lower = describeLowerOxygenPoint(point.oxygenFraction.value);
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

/** The air, oxygen, and ratio charts for up to four lines. Each line follows its cell, or its position when no cell was registered. */
export function CellCharts({ lines, runs, current, emptyText, initialView }: {
  readonly lines: readonly CellLine[];
  readonly runs: readonly StatsRun[];
  readonly current: LinearityThresholds;
  readonly emptyText: ReactNode;
  readonly initialView?: "chart" | "table";
}) {
  const ratioFlag = cellFlagWords(runs, current);
  const airFlag = cellReadingRangeWords(runs, "air");
  const oxygenFlag = cellReadingRangeWords(runs, "oxygen");
  const series = (make: (line: CellLine) => ChartSeriesInput["points"]): readonly ChartSeriesInput[] =>
    lines.map((line) => ({ id: line.id, label: line.label, slot: line.slot, points: make(line) }));
  const all = lines.flatMap((line) => line.points);
  const latest = [...all].sort((a, b) => compareInstants(a.at, b.at)).at(-1);
  // The band and the expected ratio are drawn for 100% oxygen (documentation/cells.md, section 3.8),
  // with the thresholds the latest point's check used. A point from a run on weaker oxygen sits
  // below the band by design; it carries the stats module's caption, and the band caption says so.
  const fraction = PURE_OXYGEN;
  const bandThresholds = latest?.thresholds ?? current;
  const band = ratioBand(fraction, bandThresholds);
  const expected = fraction / AIR_OXYGEN_FRACTION;
  const positionNote = lines.some((line) => line.byPosition) ? [POSITION_SERIES_NOTE] : [];
  const view = initialView === undefined ? {} : { initialView };
  return (
    <div className="bf-cell-charts">
      <div className="bf-cell-charts__pair">
        <div className="bf-cell-charts__chart">
          <LineChart flagLegend={STATUS.flagLegend} axisLabel={STATUS.millivolts} emptyText={emptyText} series={series((line) => readingPoints(line.points, "air", (point) => pointNote(point, false), airFlag))} title={STATUS.airChart} {...view} />
          <NoticeLines notices={[...airChartNotes(), ...positionNote]} />
        </div>
        <div className="bf-cell-charts__chart">
          <LineChart flagLegend={STATUS.flagLegend} axisLabel={STATUS.millivolts} emptyText={emptyText} series={series((line) => readingPoints(line.points, "oxygen", (point) => pointNote(point, true), oxygenFlag))} title={STATUS.oxygenChart} {...view} />
          <NoticeLines notices={oxygenChartNotes()} />
        </div>
      </div>
      <div className="bf-cell-charts__chart">
        <LineChart flagLegend={STATUS.flagLegend}
          axisLabel={STATUS.ratioAxis}
          band={{ from: band.low, to: band.high, label: STATUS.band(formatPercent(bandThresholds.absolute)) }}
          emptyText={emptyText}
          reference={{ value: expected, label: STATUS.expectedRatio(expected.toFixed(2), formatPercent(fraction)) }}
          series={series((line) => ratioPoints(line.points, ratioFlag, (point) => pointNote(point, true)))}
          title={STATUS.ratioChart}
          {...view}
        />
        <NoticeLines notices={ratioChartNotes(fraction, bandThresholds)} />
      </div>
    </div>
  );
}
