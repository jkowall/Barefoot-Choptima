/**
 * A cell's trend on its page: the engine's estimate of how its oxygen reading has moved, in the
 * neutral note treatment, the limits that go with every trend, and a chart of the readings the
 * estimate used, as typed and, where the build recorded a surface pressure, normalized. Every word
 * comes from src/engine/cells/driftMessages.ts; nothing here judges the cell.
 */
import { useMemo } from "react";
import { cellDrift } from "../../engine";
import type { CellPoint } from "../../engine";
import { describeDrift, DRIFT_LIMITS } from "../../engine/cells/driftMessages";
import { Callout, LineChart, severityTone, type ChartSeriesInput } from "../../ui";
import type { LoadedRun } from "../store";
import { CELLS, STATUS } from "../words";

export function CellTrend({ points, runs }: { readonly points: readonly CellPoint[]; readonly runs: readonly LoadedRun[] }) {
  const estimate = useMemo(() => {
    const pressures = new Map(runs.map((run) => [run.runId, run.header?.surfacePressure]));
    return cellDrift(points, pressures);
  }, [points, runs]);
  const message = describeDrift(estimate);
  const series: readonly ChartSeriesInput[] = [
    {
      id: "as-typed",
      label: CELLS.trendAsTyped,
      slot: 0,
      points: estimate.points.map((point) => ({ at: Date.parse(point.at), value: point.millivolts, display: `${point.raw} mV`, ...(point.normalized === undefined ? { note: CELLS.trendNoPressure } : {}) })),
    },
    {
      id: "normalized",
      label: CELLS.trendNormalized,
      slot: 1,
      points: estimate.points.map((point) => ({
        at: Date.parse(point.at),
        value: point.normalized ?? null,
        display: point.normalized === undefined ? "" : CELLS.trendNormalizedValue(point.normalized.toFixed(1)),
        ...(point.pressureMbar === undefined ? { note: CELLS.trendNoPressure } : { note: `${String(point.pressureMbar)} mbar` }),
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
