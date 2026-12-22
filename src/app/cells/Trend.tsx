/**
 * A cell's trend on its page: the engine's estimate of how its oxygen reading has moved, in the
 * neutral note treatment, the limits that go with every trend, and a chart of the readings the
 * estimate used, as typed and, where pressure and oxygen fraction are available, normalized. Every word
 * comes from src/engine/cells/driftMessages.ts; nothing here judges the cell.
 */
import { useMemo } from "react";
import { cellDrift } from "../../engine";
import type { CellPoint } from "../../engine";
import { describeDrift, DRIFT_LIMITS, TREND_INVALID_OXYGEN } from "../../engine/cells/driftMessages";
import { Callout, LineChart, severityTone, type ChartSeriesInput } from "../../ui";
import { cellReadingRangeWords, statsRuns } from "../stats";
import type { LoadedRun } from "../store";
import { CELLS, STATUS } from "../words";

export function CellTrend({ points, runs }: { readonly points: readonly CellPoint[]; readonly runs: readonly LoadedRun[] }) {
  const estimate = useMemo(() => {
    const pressures = new Map(runs.map((run) => [run.runId, run.header?.surfacePressure]));
    return cellDrift(points, pressures);
  }, [points, runs]);
  // An out-of-range reading keeps its recorded flag here, with the same words as the oxygen chart.
  const flagFor = useMemo(() => {
    const words = cellReadingRangeWords(statsRuns(runs), "oxygen");
    const byKey = new Map(points.map((point) => [`${point.runId}|${point.position}`, point]));
    return (runId: string, position: string): { readonly flagged?: string } => {
      const source = byKey.get(`${runId}|${position}`);
      const flag = source === undefined ? undefined : words(source);
      return flag === undefined ? {} : { flagged: flag };
    };
  }, [points, runs]);
  const message = describeDrift(estimate);
  const unavailable = (point: (typeof estimate.points)[number]) =>
    point.oxygenOrigin === "invalid" ? TREND_INVALID_OXYGEN : CELLS.trendNoPressure;
  const series: readonly ChartSeriesInput[] = [
    {
      id: "as-typed",
      label: CELLS.trendAsTyped,
      slot: 0,
      points: estimate.points.map((point) => ({ at: Date.parse(point.at), value: point.millivolts, display: `${point.raw} mV`, ...flagFor(point.runId, point.position), ...(point.normalized === undefined ? { note: unavailable(point) } : {}) })),
    },
    {
      id: "normalized",
      label: CELLS.trendNormalized,
      slot: 1,
      points: estimate.points.map((point) => ({
        at: Date.parse(point.at),
        value: point.normalized ?? null,
        display: point.normalized === undefined ? "" : CELLS.trendNormalizedValue(point.normalized.toFixed(1)),
        ...flagFor(point.runId, point.position),
        note: point.normalized === undefined ? unavailable(point) : `${String(point.pressureMbar)} mbar`,
      })),
    },
  ];
  return (
    <section aria-labelledby="cell-trend" className="bf-panel">
      <h2 className="bf-panel__title" id="cell-trend">{CELLS.trendTitle}</h2>
      <Callout title={message.headline} tone={severityTone(message.severity)}>
        {[message.detail, message.basis].filter((line) => line !== "").map((line) => <p key={line}>{line}</p>)}
      </Callout>
      <p className="bf-panel__note">{DRIFT_LIMITS.text}</p>
      {estimate.points.length > 0 && (
        <LineChart axisLabel={STATUS.millivolts} flagLegend={CELLS.trendFlagLegend} series={series} title={CELLS.trendChart} />
      )}
    </section>
  );
}
