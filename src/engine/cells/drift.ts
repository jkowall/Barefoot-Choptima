/**
 * Cell trend estimates (documentation/cells.md section 12): how a cell's oxygen reading has moved
 * across the builds it was read in, as a straight-line fit through the readings as typed, or
 * normalized when each reading has both a usable pressure and oxygen fraction. It describes what was
 * recorded. It is never a verdict, a threshold, or a projection of when a cell will fail.
 */
import { instantMs } from "../instant";
import { parseDecimal } from "../values";
import type { CellPoint } from "../stats/cells";
import type { Instant } from "../types";

/** Standard sea-level pressure, in millibar (hectopascal). Normalized readings are scaled to it. */
export const STANDARD_PRESSURE_MBAR = 1013.25;
/** Surface pressures outside this range, in millibar, are not used to normalize. */
export const SURFACE_PRESSURE_MIN_MBAR = 500;
export const SURFACE_PRESSURE_MAX_MBAR = 1100;
/** An estimate needs at least this many oxygen readings... */
export const DRIFT_MIN_READINGS = 3;
/** ...spread over at least this many days. */
export const DRIFT_MIN_SPAN_DAYS = 14;
/** The estimate is stated per this many days. */
export const DRIFT_PER_DAYS = 30;

const MS_PER_DAY = 86_400_000;

/**
 * A surface pressure as typed, in millibar, when it parses and sits inside the usable range.
 * Undefined otherwise: the reading then counts as having no pressure.
 */
export function usableSurfacePressure(raw: string | undefined): number | undefined {
  if (raw === undefined || raw.trim() === "") return undefined;
  const parsed = parseDecimal(raw.trim());
  if (!parsed.ok) return undefined;
  return parsed.value >= SURFACE_PRESSURE_MIN_MBAR && parsed.value <= SURFACE_PRESSURE_MAX_MBAR ? parsed.value : undefined;
}

export interface DriftPoint {
  readonly runId: string;
  /** The position the cell sat in for this reading, so a view can find that run's flags for it. */
  readonly position: CellPoint["position"];
  readonly at: Instant;
  /** The oxygen reading exactly as typed. */
  readonly raw: string;
  /** The reading as typed, in millivolts. */
  readonly millivolts: number;
  /** The surface pressure the run recorded, in millibar, when usable. */
  readonly pressureMbar?: number;
  /**
   * The reading scaled to 1013.25 mbar and to 100% oxygen with the oxygen fraction that run's check
   * used. Requires usable pressure and an oxygen fraction. Never stored.
   */
  readonly normalized?: number;
  /** Distinguishes a default from a reading that prevents normalization. */
  readonly oxygenOrigin: CellPoint["oxygenFraction"]["origin"];
}

export type DriftBasis = "normalized" | "as-typed";

export type DriftEstimate =
  | {
      readonly kind: "estimate";
      /** `normalized` when every reading in the fit had a usable surface pressure and oxygen fraction. */
      readonly basis: DriftBasis;
      /** The fitted change, in millivolts per DRIFT_PER_DAYS days. Negative is a falling reading. */
      readonly changePerPeriod: number;
      readonly points: readonly DriftPoint[];
      readonly from: Instant;
      readonly to: Instant;
      readonly spanDays: number;
      /** How many readings in the fit had a usable surface pressure and oxygen fraction. */
      readonly withPressure: number;
      /** How many normalized readings assumed 100% oxygen because no analysis was recorded. */
      readonly fractionAssumed: number;
    }
  | {
      /** Too few readings, or too short a span, for an estimate. */
      readonly kind: "not-enough";
      readonly points: readonly DriftPoint[];
      readonly spanDays: number;
      readonly withPressure: number;
    };

/** The least-squares slope of y on x. Undefined when every x is the same. */
export function slope(xs: readonly number[], ys: readonly number[]): number | undefined {
  const n = xs.length;
  if (n < 2 || ys.length !== n) return undefined;
  const meanX = xs.reduce((sum, x) => sum + x, 0) / n;
  const meanY = ys.reduce((sum, y) => sum + y, 0) / n;
  let numerator = 0;
  let denominator = 0;
  for (let index = 0; index < n; index += 1) {
    const dx = (xs[index] ?? 0) - meanX;
    numerator += dx * ((ys[index] ?? 0) - meanY);
    denominator += dx * dx;
  }
  return denominator === 0 ? undefined : numerator / denominator;
}

/**
 * The trend of one cell's oxygen readings. `points` is the cell's series (`cellSeries`), oldest
 * first; `pressures` holds the surface pressure each run recorded, exactly as typed, by run id.
 * Every point with an oxygen reading counts, from any run that is not deleted.
 */
export function cellDrift(points: readonly CellPoint[], pressures: ReadonlyMap<string, string | undefined>): DriftEstimate {
  const used: DriftPoint[] = [];
  for (const point of points) {
    const oxygen = point.oxygen;
    // An unreadable or wrong-unit reading has no millivolt value: it is shown elsewhere, never fitted.
    if (oxygen === undefined || !Number.isFinite(oxygen.millivolts) || instantMs(oxygen.at) === undefined) continue;
    const pressure = usableSurfacePressure(pressures.get(point.runId));
    const fraction = point.oxygenFraction.value;
    const normalized = pressure === undefined || fraction === undefined || !(fraction > 0) ? undefined : (oxygen.millivolts * STANDARD_PRESSURE_MBAR) / pressure / fraction;
    used.push({
      runId: point.runId,
      position: point.position,
      at: oxygen.at,
      raw: oxygen.raw,
      millivolts: oxygen.millivolts,
      ...(pressure === undefined ? {} : { pressureMbar: pressure }),
      ...(normalized === undefined ? {} : { normalized }),
      oxygenOrigin: point.oxygenFraction.origin,
    });
  }
  const times = used.map((point) => instantMs(point.at) ?? 0);
  const first = Math.min(...times);
  const last = Math.max(...times);
  const spanDays = used.length === 0 ? 0 : (last - first) / MS_PER_DAY;
  const withPressure = used.filter((point) => point.normalized !== undefined).length;
  if (used.length < DRIFT_MIN_READINGS || spanDays < DRIFT_MIN_SPAN_DAYS) return { kind: "not-enough", points: used, spanDays, withPressure };
  const basis: DriftBasis = withPressure === used.length ? "normalized" : "as-typed";
  const xs = times.map((ms) => (ms - first) / MS_PER_DAY);
  const ys = used.map((point) => (basis === "normalized" ? point.normalized ?? point.millivolts : point.millivolts));
  const perDay = slope(xs, ys);
  if (perDay === undefined) return { kind: "not-enough", points: used, spanDays, withPressure };
  const fractionAssumed = basis === "normalized" ? used.filter((point) => point.oxygenOrigin === "default").length : 0;
  const ordered = [...used].sort((a, b) => (instantMs(a.at) ?? 0) - (instantMs(b.at) ?? 0));
  return {
    kind: "estimate",
    basis,
    changePerPeriod: perDay * DRIFT_PER_DAYS,
    points: used,
    from: ordered[0]?.at ?? "",
    to: ordered[ordered.length - 1]?.at ?? "",
    spanDays,
    withPressure,
    fractionAssumed,
  };
}
