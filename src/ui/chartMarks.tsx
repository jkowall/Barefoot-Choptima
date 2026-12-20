import type { SeriesSlot } from "./lineChartModel";

/**
 * Series identity, in three channels: color (slot class), marker shape, and line pattern. The
 * shape and the pattern carry identity alone in grayscale and for any color vision.
 *
 * slot 1  circle   solid
 * slot 2  square   long dash
 * slot 3  triangle dotted
 * slot 4  diamond  dash and dot
 */
export const SERIES_SHAPES = ["circle", "square", "triangle", "diamond"] as const;
export const SERIES_PATTERNS = ["solid", "dashed", "dotted", "dash-dot"] as const;

export function MarkerShape({ slot, x, y, size = 1, className }: { readonly slot: SeriesSlot; readonly x: number; readonly y: number; readonly size?: number; readonly className?: string }) {
  const classes = `bf-mark bf-mark--slot-${slot + 1}${className ? ` ${className}` : ""}`;
  const r = 4.75 * size;
  switch (slot) {
    case 1:
      return <rect className={classes} height={r * 1.7} width={r * 1.7} x={x - r * 0.85} y={y - r * 0.85} />;
    case 2:
      return <polygon className={classes} points={`${x},${y - r * 1.2} ${x + r * 1.1},${y + r * 0.8} ${x - r * 1.1},${y + r * 0.8}`} />;
    case 3:
      return <polygon className={classes} points={`${x},${y - r * 1.25} ${x + r * 1.25},${y} ${x},${y + r * 1.25} ${x - r * 1.25},${y}`} />;
    default:
      return <circle className={classes} cx={x} cy={y} r={r} />;
  }
}

/** A legend or table key: a short stretch of the line pattern with the marker in its middle. */
export function SeriesKey({ slot }: { readonly slot: SeriesSlot }) {
  return (
    <svg aria-hidden="true" className="bf-series-key" focusable="false" height="14" viewBox="0 0 32 14" width="32">
      <line className={`bf-chart__line bf-chart__line--slot-${slot + 1}`} x1="1" x2="31" y1="7" y2="7" />
      <MarkerShape slot={slot} x={16} y={7} size={0.85} />
    </svg>
  );
}

/** The legend key for an out-of-range point: the alert ring. */
export function AlertRingKey() {
  return (
    <svg aria-hidden="true" className="bf-series-key bf-series-key--ring" focusable="false" height="14" viewBox="0 0 18 14" width="18">
      <circle className="bf-chart__alert-ring" cx="9" cy="7" r="5.5" />
      <circle className="bf-chart__alert-dot" cx="9" cy="7" r="1.75" />
    </svg>
  );
}
