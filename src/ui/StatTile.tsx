import type { ReactNode } from "react";
import { buildSparklineModel, type ChartPointInput } from "./lineChartModel";

/**
 * A compact trend with no axes. The line is in the de-emphasis ink, the latest point is marked,
 * and any point outside its expected range wears the alert ring. Its accessible name is the
 * summary the caller writes, because a sparkline alone carries no values.
 */
export function Sparkline({ points, label, width = 120, height = 36, reference }: {
  readonly points: readonly ChartPointInput[];
  readonly label: string;
  readonly width?: number;
  readonly height?: number;
  readonly reference?: number;
}) {
  const model = buildSparklineModel(points, { width, height, reference });
  return (
    <svg aria-label={label} className="bf-sparkline" focusable="false" height={height} role="img" viewBox={`0 0 ${width} ${height}`} width={width}>
      {model.referenceY !== undefined && <line className="bf-sparkline__reference" x1={0} x2={width} y1={model.referenceY} y2={model.referenceY} />}
      {model.path && <path className="bf-sparkline__line" d={model.path} />}
      {model.points.filter((point) => point.isolated && point !== model.points.at(-1)).map((point) => (
        <circle className="bf-sparkline__point" cx={point.x} cy={point.y} key={`i-${point.x}`} r={2} />
      ))}
      {model.points.filter((point) => point.outOfRange).map((point) => (
        <circle className="bf-sparkline__alert" cx={point.x} cy={point.y} key={`a-${point.x}`} r={4.5} />
      ))}
      {model.last && <circle className="bf-sparkline__last" cx={model.last.x} cy={model.last.y} r={3} />}
    </svg>
  );
}

export interface StatTileProps {
  readonly label: string;
  readonly icon?: ReactNode;
  /** One value, exactly as recorded. */
  readonly value: string;
  readonly unit?: string;
  /** When, and from which list: for example "19 Dec, 09:14 · Preflight". */
  readonly context: ReactNode;
  /** A StatusBadge or InlineFlag about the value. */
  readonly status?: ReactNode;
  readonly trend?: readonly ChartPointInput[];
  /** The sparkline's accessible summary, required with a trend. */
  readonly trendLabel?: string;
}

/** A Status dashboard figure: a label, one value as recorded, its context, and an optional trend. */
export function StatTile({ label, icon, value, unit, context, status, trend, trendLabel }: StatTileProps) {
  return (
    <article className="bf-stat">
      <h3 className="bf-stat__label">{icon}{label}</h3>
      <p className="bf-stat__value">
        <span className="bf-stat__number">{value}</span>
        {unit && <span className="bf-stat__unit">{unit}</span>}
      </p>
      <p className="bf-stat__context">{context}</p>
      {(status || (trend && trend.length > 0)) && (
        <div className="bf-stat__foot">
          {status && <div className="bf-stat__status">{status}</div>}
          {trend && trend.length > 0 && <Sparkline label={trendLabel ?? `${label} trend`} points={trend} />}
        </div>
      )}
    </article>
  );
}
