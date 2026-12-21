/**
 * In-water cell comparison from a dive log (documentation/cells.md). Pure.
 *
 * With three or more readings at a sample, a cell is apart when its partial pressure differs from
 * the median of the readings by more than the threshold. With two, the two disagree when they
 * differ by more than the threshold, and nothing shows which one is off. A stretch counts only
 * when it lasts at least the minimum time, so a single noisy sample raises nothing. Millivolt
 * logs are never compared: each cell's millivolts scale differently.
 */
import type { DiveLogSample } from "./diveLog";

export interface DivergenceThresholds {
  /** Bar of partial pressure. */
  readonly bar: number;
  /** Seconds a stretch must last. */
  readonly seconds: number;
}

/**
 * Defaults the diver can change for each comparison. They are this app's starting point, not a
 * published limit, and the screen says so. Owner decision pending before release.
 */
export const DEFAULT_DIVERGENCE_THRESHOLDS: DivergenceThresholds = { bar: 0.2, seconds: 30 };
export const DIVERGENCE_BAR_MIN = 0.05;
export const DIVERGENCE_BAR_MAX = 1;
export const DIVERGENCE_SECONDS_MIN = 5;
export const DIVERGENCE_SECONDS_MAX = 600;
/** Decimal places a bar threshold may carry, so the threshold a report states is the one compared. */
export const DIVERGENCE_BAR_DECIMALS = 2;

/**
 * Differences are computed in binary floating point, so 1.1 - 0.9 is a hair over 0.2. A gap
 * counts as more than the threshold only past this tolerance, far below any cell's resolution.
 */
const TOLERANCE = 1e-9;

export interface DivergenceStretch {
  /** "apart": one cell against the median of three or more. "disagree": two readings, no third. */
  readonly kind: "apart" | "disagree";
  /** Zero-based cell numbers as the log numbers them (0 is cell 1): one for "apart", two for "disagree". */
  readonly cells: readonly number[];
  readonly fromSeconds: number;
  readonly toSeconds: number;
  /** The largest difference in the stretch, in bar. */
  readonly largestBar: number;
}

export interface DivergenceResult {
  readonly thresholds: DivergenceThresholds;
  readonly stretches: readonly DivergenceStretch[];
  /** Samples with at least two readings, the ones that could be compared. */
  readonly comparedSamples: number;
  readonly totalSamples: number;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] ?? 0 : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

interface Open { readonly key: string; readonly kind: DivergenceStretch["kind"]; readonly cells: readonly number[]; readonly from: number; to: number; largest: number }

export function compareCells(samples: readonly DiveLogSample[], thresholds: DivergenceThresholds = DEFAULT_DIVERGENCE_THRESHOLDS): DivergenceResult {
  const stretches: DivergenceStretch[] = [];
  let open = new Map<string, Open>();
  let compared = 0;
  const close = (item: Open) => {
    if (item.to - item.from >= thresholds.seconds) {
      stretches.push({ kind: item.kind, cells: item.cells, fromSeconds: item.from, toSeconds: item.to, largestBar: item.largest });
    }
  };
  for (const sample of samples) {
    const present = sample.values.flatMap((value, cell) => (value === undefined ? [] : [{ cell, value }]));
    const apart = new Map<string, { kind: DivergenceStretch["kind"]; cells: number[]; gap: number }>();
    if (present.length >= 3) {
      compared++;
      const middle = median(present.map((item) => item.value));
      for (const { cell, value } of present) {
        const gap = Math.abs(value - middle);
        if (gap - thresholds.bar > TOLERANCE) apart.set(`apart-${String(cell)}`, { kind: "apart", cells: [cell], gap });
      }
    } else if (present.length === 2) {
      compared++;
      const [a, b] = present;
      if (a !== undefined && b !== undefined) {
        const gap = Math.abs(a.value - b.value);
        if (gap - thresholds.bar > TOLERANCE) apart.set(`disagree-${String(a.cell)}-${String(b.cell)}`, { kind: "disagree", cells: [a.cell, b.cell], gap });
      }
    }
    const next = new Map<string, Open>();
    for (const [key, item] of apart) {
      const running = open.get(key);
      if (running === undefined) next.set(key, { key, kind: item.kind, cells: item.cells, from: sample.seconds, to: sample.seconds, largest: item.gap });
      else {
        running.to = sample.seconds;
        running.largest = Math.max(running.largest, item.gap);
        next.set(key, running);
      }
    }
    for (const [key, item] of open) if (!next.has(key)) close(item);
    open = next;
  }
  for (const item of open.values()) close(item);
  stretches.sort((a, b) => a.fromSeconds - b.fromSeconds || (a.cells[0] ?? 0) - (b.cells[0] ?? 0));
  return { thresholds, stretches, comparedSamples: compared, totalSamples: samples.length };
}
