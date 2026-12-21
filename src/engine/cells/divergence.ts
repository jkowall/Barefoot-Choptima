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
/**
 * The longest time between two samples that a stretch runs across. A longer interval, or rows left
 * out between two samples, ends every open stretch: what happened in between was not observed.
 */
export const DIVERGENCE_MAX_SAMPLE_GAP_SECONDS = 60;
/** True when the log has a gap just before sample `index`: rows left out, or a longer interval than the comparison runs across. */
export function gapBefore(samples: readonly DiveLogSample[], index: number): boolean {
  const sample = samples[index];
  const previous = samples[index - 1];
  if (sample === undefined || previous === undefined) return false;
  return sample.afterGap === true || sample.seconds - previous.seconds > DIVERGENCE_MAX_SAMPLE_GAP_SECONDS;
}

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
  /** Gaps in the log: places where rows were left out or more than the longest interval passed. No stretch runs across one. */
  readonly gaps: number;
  /** The longest stretch of the log without a gap, in seconds. Shorter than the minimum time means nothing could be flagged. */
  readonly longestSpanSeconds: number;
  /** For each cell compared, by its number in the log (0 is cell 1), how many samples held its reading. */
  readonly coverage: readonly { readonly cell: number; readonly readings: number }[];
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] ?? 0 : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

interface Open { readonly key: string; readonly kind: DivergenceStretch["kind"]; readonly cells: readonly number[]; readonly from: number; to: number; largest: number }

/**
 * Compare the cells sample by sample. `cells` names the cell numbers the log maps (0 is cell 1);
 * left out, every position in the first sample counts.
 */
export function compareCells(samples: readonly DiveLogSample[], thresholds: DivergenceThresholds = DEFAULT_DIVERGENCE_THRESHOLDS, cells?: readonly number[]): DivergenceResult {
  const stretches: DivergenceStretch[] = [];
  let open = new Map<string, Open>();
  let compared = 0;
  let gaps = 0;
  let longestSpan = 0;
  let spanStart = samples[0]?.seconds ?? 0;
  const mapped = cells ?? (samples[0]?.values.map((_, cell) => cell) ?? []);
  const coverage = mapped.map((cell) => ({ cell, readings: samples.filter((sample) => sample.values[cell] !== undefined).length }));
  const close = (item: Open) => {
    if (item.to - item.from >= thresholds.seconds) {
      stretches.push({ kind: item.kind, cells: item.cells, fromSeconds: item.from, toSeconds: item.to, largestBar: item.largest });
    }
  };
  for (const [index, sample] of samples.entries()) {
    // A gap in the log ends every stretch: an unobserved interval is never counted as time apart.
    if (gapBefore(samples, index)) {
      gaps++;
      spanStart = sample.seconds;
      for (const item of open.values()) close(item);
      open = new Map();
    }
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
        if (gap - thresholds.bar > TOLERANCE) {
          // A cell already apart from the others stays apart while the one other reading present
          // still differs from it: the third reading missing for a moment does not end the stretch.
          const running = [a, b].find((item) => open.has(`apart-${String(item.cell)}`));
          if (running !== undefined) apart.set(`apart-${String(running.cell)}`, { kind: "apart", cells: [running.cell], gap });
          else apart.set(`disagree-${String(a.cell)}-${String(b.cell)}`, { kind: "disagree", cells: [a.cell, b.cell], gap });
        }
      }
    }
    longestSpan = Math.max(longestSpan, sample.seconds - spanStart);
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
  return { thresholds, stretches, comparedSamples: compared, totalSamples: samples.length, gaps, longestSpanSeconds: longestSpan, coverage };
}
