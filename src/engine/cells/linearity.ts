/**
 * The surface linearity check (documentation/cells.md section 3), per position, against the
 * contract in ./types.ts: readings pair by position when both carry the same cell id or neither
 * carries one, and flags name positions. It never says a cell is fit to dive.
 */
import type { CellPosition } from "../../checklists/types";
import { parseDecimal } from "../values";
import type { CellRatio, CellReading, LinearityFlag, LinearityResult, LinearityThresholds } from "./types";

/** Cell positions in check order (3.3). */
export const CELL_POSITIONS: readonly CellPosition[] = ["1", "2", "3C", "3H"];

/** The oxygen fraction of dry air (3.4.3). */
export const AIR_OXYGEN_FRACTION = 0.2095;

/** Section 4 defaults. Both are settings; every flag carries the threshold it was compared with. */
export const DEFAULT_LINEARITY_THRESHOLDS: LinearityThresholds = { betweenCells: 0.03, absolute: 0.05 };

export interface LinearityInput {
  /** The cell readings of one run (3.2). */
  readonly readings: readonly CellReading[];
  /** The analyzed oxygen percentage from the same run, exactly as typed, when the run has one. */
  readonly oxygenPercent?: string;
  readonly thresholds: LinearityThresholds;
}

interface Measured extends CellRatio {
  readonly air: CellReading;
  readonly oxygen: CellReading;
}

/** Decimals typed after the separator; "11" and "11." have none. */
function decimals(raw: string): number {
  const match = /[.,]([0-9]*)$/.exec(raw);
  return match?.[1]?.length ?? 0;
}

/**
 * 3.7.5: how far rounding of the readings as typed can move one cell's ratio, as a fraction.
 * Infinity when the air reading's half unit is not below the reading itself.
 */
export function readingResolution(airRaw: string, airMv: number, oxygenRaw: string, oxygenMv: number): number {
  const hAir = 0.5 * 10 ** -decimals(airRaw);
  const hOxygen = 0.5 * 10 ** -decimals(oxygenRaw);
  if (hAir >= airMv) return Number.POSITIVE_INFINITY;
  return (1 + hOxygen / oxygenMv) / (1 - hAir / airMv) - 1;
}

/**
 * A percentage as a fraction, divided by 100 in decimal before it is read as a number: 94.99 gives
 * the number written 0.9499. Binary division can land just below it (0.35 / 100 is
 * 0.0034999999999999996), which would show a typed analysis one hundredth low once display
 * rounding works on written digits.
 */
function percentToFraction(percent: number): number {
  const [mantissa = "0", exponent = "0"] = percent.toExponential().split("e");
  return Number(`${mantissa}e${Number(exponent) - 2}`);
}

/** 3.4.2: the analyzed fraction when the percentage parses and is above zero, else 1 by default. */
export function oxygenFraction(percent: string | undefined): LinearityResult["oxygenFraction"] {
  const parsed = percent === undefined ? undefined : parseDecimal(percent.trim());
  if (parsed === undefined || !parsed.ok || !(parsed.value > 0)) return { value: 1, origin: "default" };
  return { value: percentToFraction(Math.min(parsed.value, 100)), origin: "analyzed" };
}

/** 3.4.4: the median; with an even count, the mean of the two middle values. */
function median(values: readonly number[]): number | undefined {
  if (values.length < 2) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle];
  const lower = sorted[middle - 1];
  if (upper === undefined || lower === undefined) return undefined;
  return sorted.length % 2 === 0 ? (lower + upper) / 2 : upper;
}

/** A reading usable in a pair: a finite value above zero (3.3.2 and 3.3.3). */
function usable(reading: CellReading): boolean {
  return parseDecimal(reading.raw).ok && Number.isFinite(reading.millivolts) && reading.millivolts > 0;
}

/**
 * 3.3: a position is measured when it has exactly one air and one oxygen reading, both usable,
 * from the same run, and both carry the same cell id or neither carries one.
 */
function measure(position: CellPosition, readings: readonly CellReading[]): Measured | undefined {
  const air = readings.filter((reading) => reading.gas === "air");
  const oxygen = readings.filter((reading) => reading.gas === "oxygen");
  const [a] = air;
  const [o] = oxygen;
  if (air.length !== 1 || oxygen.length !== 1 || a === undefined || o === undefined) return undefined;
  if (!usable(a) || !usable(o) || a.runId !== o.runId || a.cellId !== o.cellId) return undefined;
  return { position, ratio: o.millivolts / a.millivolts, ...(a.cellId === undefined ? {} : { cellId: a.cellId }), air: a, oxygen: o };
}

const directionOf = (value: number, reference: number): "low" | "high" => (value < reference ? "low" : "high");

/** The linearity check for one run (sections 3.3 to 3.7). */
export function checkLinearity(input: LinearityInput): LinearityResult {
  const { thresholds } = input;
  const measured: Measured[] = [];
  const notMeasured: CellPosition[] = [];
  for (const position of CELL_POSITIONS) {
    const atPosition = input.readings.filter((reading) => reading.position === position);
    if (atPosition.length === 0) continue;
    const pair = measure(position, atPosition);
    if (pair === undefined) notMeasured.push(position);
    else measured.push(pair);
  }

  const fraction = oxygenFraction(input.oxygenPercent);
  const expectedRatio = fraction.value / AIR_OXYGEN_FRACTION;
  const medianRatio = median(measured.map((cell) => cell.ratio));
  const n = measured.length;

  // 3.5: between-cell check.
  const betweenFlags: LinearityFlag[] = [];
  if (medianRatio !== undefined && n >= 3) {
    for (const cell of measured) {
      const deviation = Math.abs(cell.ratio - medianRatio) / medianRatio;
      if (deviation > thresholds.betweenCells) {
        betweenFlags.push({ kind: "ratio-outlier", positions: [cell.position], direction: directionOf(cell.ratio, medianRatio), deviation, threshold: thresholds.betweenCells });
      }
    }
  }
  const [first, second] = measured;
  if (medianRatio !== undefined && n === 2 && first !== undefined && second !== undefined) {
    const deviation = Math.abs(first.ratio - second.ratio) / medianRatio;
    if (deviation > thresholds.betweenCells) {
      betweenFlags.push({ kind: "cells-disagree", positions: [first.position, second.position], deviation, threshold: thresholds.betweenCells });
    }
  }

  // 3.6: absolute check.
  const absolute = measured.map((cell) => ({
    cell,
    deviation: Math.abs(cell.ratio - expectedRatio) / expectedRatio,
    direction: directionOf(cell.ratio, expectedRatio),
  }));
  const exceeding = absolute.filter((entry) => entry.deviation > thresholds.absolute);
  const sharedDirection = exceeding[0]?.direction;
  const wholeSet =
    medianRatio !== undefined && n >= 2 && exceeding.length === n && exceeding.every((entry) => entry.direction === sharedDirection) && sharedDirection !== undefined;

  const flags: LinearityFlag[] = [];
  if (wholeSet) {
    flags.push({
      kind: "all-cells-off-expected",
      positions: [],
      direction: sharedDirection,
      deviation: Math.abs(medianRatio - expectedRatio) / expectedRatio,
      threshold: thresholds.absolute,
    });
  }
  flags.push(...betweenFlags);
  if (!wholeSet) {
    for (const entry of exceeding) {
      flags.push({ kind: "ratio-off-expected", positions: [entry.cell.position], direction: entry.direction, deviation: entry.deviation, threshold: thresholds.absolute });
    }
  }

  const resolutions = measured.map((cell) => readingResolution(cell.air.raw, cell.air.millivolts, cell.oxygen.raw, cell.oxygen.millivolts));
  return {
    ratios: measured.map((cell) => ({ position: cell.position, ratio: cell.ratio, ...(cell.cellId === undefined ? {} : { cellId: cell.cellId }) })),
    notMeasured,
    thresholds,
    ...(resolutions.length === 0 ? {} : { resolution: Math.max(...resolutions) }),
    ...(medianRatio === undefined ? {} : { medianRatio }),
    expectedRatio,
    oxygenFraction: fraction,
    flags,
    betweenCellsChecked: n >= 3,
  };
}

/**
 * The flags that concern one position, for that cell's own page (documentation/cells.md, section
 * 7): each flag that names the position and each flag about the whole set, in the result's order.
 * None for a position the check did not measure. Two flags on one position stay two flags,
 * whatever their wording.
 */
export function flagsForPosition(result: LinearityResult, position: CellPosition): readonly LinearityFlag[] {
  if (!result.ratios.some((ratio) => ratio.position === position)) return [];
  return result.flags.filter((flag) => flag.positions.length === 0 || flag.positions.includes(position));
}

/** 3.8: the band a ratio chart draws for a run. */
export function ratioBand(fraction: number, thresholds: LinearityThresholds): { readonly low: number; readonly high: number } {
  const expected = fraction / AIR_OXYGEN_FRACTION;
  return { low: expected * (1 - thresholds.absolute), high: expected * (1 + thresholds.absolute) };
}
