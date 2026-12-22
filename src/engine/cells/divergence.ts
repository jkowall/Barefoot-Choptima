/**
 * In-water cell comparison from a dive log (documentation/cells.md). Pure.
 *
 * With three or more readings at a sample, a cell is apart when its partial pressure differs from
 * the median of the readings by more than the threshold, a percentage of that median. With two,
 * the two disagree when they differ by more than the threshold, a percentage of their middle (the
 * mean of the two), and nothing shows which one is off. A stretch counts only
 * when it lasts at least the minimum time, so a single noisy sample raises nothing. Millivolt
 * logs are never compared: each cell's millivolts scale differently.
 */
import type { DiveLogSample } from "./diveLog";

export interface DivergenceThresholds {
  /** Percent of the middle reading at each sample: 20 is 20%. */
  readonly percent: number;
  /** Seconds a stretch must last. */
  readonly seconds: number;
}

/**
 * Defaults the diver can change for each comparison. They are this app's starting point, not a
 * published limit, and the screen says so. On an expert's advice (2026-12-21) the difference is a
 * percentage of the middle reading, and ten minutes stays, so only a lasting difference is flagged.
 * 20% is the figure Shearwater's controllers vote with, against either other sensor and
 * with no time window.
 */
export const DEFAULT_DIVERGENCE_THRESHOLDS: DivergenceThresholds = { percent: 20, seconds: 600 };
/** The percentage is a whole number, so the threshold a report states is the one compared. */
export const DIVERGENCE_PERCENT_MIN = 5;
export const DIVERGENCE_PERCENT_MAX = 100;
export const DIVERGENCE_SECONDS_MIN = 5;
export const DIVERGENCE_SECONDS_MAX = 3600;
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
  return sample.afterGap === true || !withinInterval(previous.seconds, sample.seconds);
}
const GAP_TOLERANCE = 1e-9;
/** The same rounding allowance as the thresholds: 65.9 - 5.9 is exactly 60 seconds, not a gap. */
function withinInterval(from: number, to: number): boolean {
  return to - from - DIVERGENCE_MAX_SAMPLE_GAP_SECONDS <= GAP_TOLERANCE;
}

/**
 * Differences are computed in binary floating point, so 1.2 - 1 is a hair under 0.2. A gap
 * counts as more than the threshold only past this tolerance, far below any cell's resolution.
 */
const TOLERANCE = 1e-9;

export interface DivergenceStretch {
  /**
   * "apart": one cell against the median of three or more readings; the largest difference is its
   * distance from the median. "disagree": two cells apart from each other where no apart stretch of
   * either covers the time, so nothing shows which one is off; the largest difference is their
   * distance from each other.
   */
  readonly kind: "apart" | "disagree";
  /** Zero-based cell numbers as the log numbers them (0 is cell 1): one for "apart", two for "disagree". */
  readonly cells: readonly number[];
  readonly fromSeconds: number;
  readonly toSeconds: number;
  /** Indexes of the stretch's first and last sample, which tell readings that share a time apart. */
  readonly fromSample: number;
  readonly toSample: number;
  /** The largest difference in the stretch, in percent of the middle reading. Infinity when that reading was 0. */
  readonly largestPercent: number;
  /** The largest difference in the stretch, in bar. The middle reading moves, so it can fall at another sample than the largest percentage. */
  readonly largestBar: number;
  /** True when the largest percentage and the largest bar are the same sample's. */
  readonly largestTogether: boolean;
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

interface Gap { readonly percent: number; readonly bar: number }

/**
 * The difference `bar` as a gap when it is more than the threshold's share of the middle reading.
 * The comparison is made in bar, so a middle reading of 0 needs no division.
 */
function gapOver(bar: number, middle: number, thresholds: DivergenceThresholds): Gap | undefined {
  if (bar - (middle * thresholds.percent) / 100 <= TOLERANCE) return undefined;
  return { percent: middle > 0 ? (bar / middle) * 100 : Infinity, bar };
}

/** The largest percentage and the largest bar so far, kept apart, each with the sample it was at. */
interface Largest { readonly percent: number; readonly percentAt: number; readonly bar: number; readonly barAt: number }

function larger(largest: Largest, gap: Gap, at: number): Largest {
  const { percent, percentAt, bar, barAt } = largest;
  return {
    ...(gap.percent > percent ? { percent: gap.percent, percentAt: at } : { percent, percentAt }),
    ...(gap.bar > bar ? { bar: gap.bar, barAt: at } : { bar, barAt }),
  };
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] ?? 0 : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

interface Open { readonly key: string; readonly kind: DivergenceStretch["kind"]; readonly cells: readonly number[]; readonly from: number; to: number; readonly fromSample: number; toSample: number; largest: Largest; /** The cells with a reading at toSample. */ present: string }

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
  // Candidates long enough to count. "apart" stretches are reported as they are; a pair's
  // disagreement is reported only where no apart stretch of either cell covers it.
  const candidates: DivergenceStretch[] = [];
  const close = (item: Open) => {
    if (item.to - item.from >= thresholds.seconds - TOLERANCE) {
      candidates.push({ kind: item.kind, cells: item.cells, fromSeconds: item.from, toSeconds: item.to, fromSample: item.fromSample, toSample: item.toSample, largestPercent: item.largest.percent, largestBar: item.largest.bar, largestTogether: item.largest.percentAt === item.largest.barAt });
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
    const presentKey = present.map((item) => item.cell).join(" ");
    // Pairs still apart by their own lower reading, though not by this sample's middle reading.
    const held = new Set<string>();
    const apart = new Map<string, { kind: DivergenceStretch["kind"]; cells: number[]; gap: Gap }>();
    // The one reference for every comparison at this sample: the median of three or more readings,
    // or the mean of two. Pairs are measured against it too, so a cell within the threshold of the
    // median is never reported as disagreeing with the median cell itself.
    const middle = median(present.map((item) => item.value));
    if (present.length >= 3) {
      compared++;
      for (const { cell, value } of present) {
        const gap = gapOver(Math.abs(value - middle), middle, thresholds);
        if (gap !== undefined) apart.set(`apart-${String(cell)}`, { kind: "apart", cells: [cell], gap });
      }
    } else if (present.length === 2) {
      compared++;
    }
    // Every pair of readings present is tracked on its own, whatever the number of readings, so a
    // reading that drops out or returns for a moment never breaks a disagreement the other two still show.
    for (const [i, a] of present.entries()) {
      for (const b of present.slice(i + 1)) {
        const key = `pair-${String(a.cell)}-${String(b.cell)}`;
        const gap = gapOver(Math.abs(a.value - b.value), middle, thresholds);
        if (gap === undefined) {
          if (gapOver(Math.abs(a.value - b.value), Math.min(a.value, b.value), thresholds) !== undefined) held.add(key);
        } else apart.set(key, { kind: "disagree", cells: [a.cell, b.cell], gap });
      }
    }
    longestSpan = Math.max(longestSpan, sample.seconds - spanStart);
    const next = new Map<string, Open>();
    for (const [key, item] of apart) {
      let running = open.get(key);
      // A pair held open below is not joined to a sample past the longest interval either.
      if (running !== undefined && !withinInterval(running.to, sample.seconds)) {
        close(running);
        running = undefined;
      }
      if (running === undefined) next.set(key, { key, kind: item.kind, cells: item.cells, from: sample.seconds, to: sample.seconds, fromSample: index, toSample: index, largest: { percent: item.gap.percent, percentAt: index, bar: item.gap.bar, barAt: index }, present: presentKey });
      else {
        running.to = sample.seconds;
        running.toSample = index;
        running.largest = larger(running.largest, item.gap, index);
        running.present = presentKey;
        next.set(key, running);
      }
    }
    // Another cell's reading dropping out or returning moves the middle reading, and that alone can
    // put a pair just inside the threshold. Such a pair stays open for as long as the longest
    // interval between samples, without counting these samples as its end. With the same cells
    // present, a pair inside the threshold ends at once.
    for (const [key, item] of open) {
      if (next.has(key)) continue;
      if (held.has(key) && item.present !== presentKey && withinInterval(item.to, sample.seconds)) next.set(key, item);
      else close(item);
    }
    open = next;
  }
  for (const item of open.values()) close(item);
  const aparts = candidates.filter((item) => item.kind === "apart");
  // One cell's apart stretches never overlap, so they are kept in time order per cell and the only
  // one that can cover a pair's stretch is the last to start at or before it: a binary search.
  const apartByCell = new Map<number, DivergenceStretch[]>();
  for (const item of aparts) {
    const cell = item.cells[0] ?? -1;
    const list = apartByCell.get(cell) ?? [];
    list.push(item);
    apartByCell.set(cell, list);
  }
  for (const list of apartByCell.values()) list.sort((a, b) => a.fromSeconds - b.fromSeconds);
  const coveredFor = (cell: number, pair: DivergenceStretch) => {
    const list = apartByCell.get(cell);
    if (list === undefined) return false;
    let lo = 0, hi = list.length - 1, found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if ((list[mid]?.fromSeconds ?? Infinity) <= pair.fromSeconds + TOLERANCE) { found = mid; lo = mid + 1; } else hi = mid - 1;
    }
    const item = list[found];
    return item !== undefined && item.toSeconds >= pair.toSeconds - TOLERANCE;
  };
  const covered = (pair: DivergenceStretch) => pair.cells.some((cell) => coveredFor(cell, pair));
  // Appended one at a time: spreading a large log's stretches into push can pass the engine's argument limit.
  for (const item of aparts) stretches.push(item);
  for (const item of candidates) if (item.kind === "disagree" && !covered(item)) stretches.push(item);
  stretches.sort((a, b) => a.fromSeconds - b.fromSeconds || (a.cells[0] ?? 0) - (b.cells[0] ?? 0));
  return { thresholds, stretches, comparedSamples: compared, totalSamples: samples.length, gaps, longestSpanSeconds: longestSpan, coverage };
}
