/**
 * The words for an in-water cell comparison from a dive log. Same rules as the surface check's
 * wording in messages.ts (AGENTS.md, "Verdicts and claims"): a flag says "possible", lists likely
 * causes in order under the shared title, shows the threshold beside it, and ends with the
 * replacement rule; a comparison with no flag is never called good, and it says what agreement
 * between cells cannot show. A screen picks no severity: it comes from here.
 *
 * Owner proofread and the safety review of this wording are pending before release.
 */
import type { DiveLogUnit } from "./diveLog";
import { DIVERGENCE_MAX_SAMPLE_GAP_SECONDS, type DivergenceResult, type DivergenceStretch, type DivergenceThresholds } from "./divergence";
import { CAUSES_TITLE, REPLACEMENT_RULE_NOTE, type CellMessage, type LinearityReport, type Notice } from "./messages";

/** "12:05": minutes and seconds into the dive, from the log's first sample. */
export function formatDiveTime(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(whole / 60);
  return `${String(minutes)}:${String(whole % 60).padStart(2, "0")}`;
}

/**
 * A measured difference in percent of the middle reading, rounded up to one decimal, so a
 * difference that is more than the threshold never reads as equal to it (20.01 reads 20.1%, not 20%).
 */
export function formatGapPercent(value: number): string {
  return `${String(Math.ceil(value * 10 - 1e-9) / 10)}%`;
}

/** A measured difference in bar, rounded up to two decimals as the percentage is. */
export function formatGap(value: number): string {
  return (Math.ceil(value * 100 - 1e-9) / 100).toFixed(2);
}

export function cellInLog(index: number): string {
  return `cell ${String(index + 1)} in the log`;
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function thresholdLine(thresholds: DivergenceThresholds): string {
  return `Threshold: a difference of more than ${String(thresholds.percent)}% of the middle reading for ${String(thresholds.seconds)} seconds or longer.`;
}

/** Always shown: what the comparison cannot show. */
export const AGREEMENT_NOTE: Notice = {
  severity: "note",
  text: "Cells that agree can still be wrong together. Agreement in the water does not show that any cell reads correctly, and this comparison cannot rule out a current-limited cell.",
};

/** Shown with every comparison: where the file went. */
export const NOT_SAVED_NOTE: Notice = {
  severity: "note",
  text: "The file was read on this device and nothing from it was saved. Closing this view forgets it.",
};

/** Shown for a millivolt log, which is charted and not compared. */
export const MILLIVOLT_NOTE: Notice = {
  severity: "caution",
  text: "This log holds millivolts. Each cell's millivolts scale differently, so a gap between the lines does not mean a cell is apart. Nothing was compared. A log with each cell's PPO2 can be compared.",
};

const APART_CAUSES = [
  "A cell near the end of its life, or current-limited at higher PO2",
  "Water or condensation on the cell face",
  "A loose, wet, or corroded cell connector or wire",
  "That cell's calibration in the controller",
];

const DISAGREE_CAUSES = [
  "One of the two cells near the end of its life, or current-limited at higher PO2",
  "Water or condensation on a cell face",
  "A loose, wet, or corroded cell connector or wire",
  "The calibration of one cell in the controller",
];

/**
 * "25% (0.30 bar)", with `of` after the percentage. When the two were largest at different samples,
 * each is stated on its own; with a middle reading of 0, which has no percentage, the bar is.
 */
function largestDifference(stretch: DivergenceStretch, of = ""): string {
  const bar = `${formatGap(stretch.largestBar)} bar`;
  if (!Number.isFinite(stretch.largestPercent)) return `${bar}, with a middle reading of 0 at least once`;
  const percent = `${formatGapPercent(stretch.largestPercent)}${of}`;
  return stretch.largestTogether ? `${percent} (${bar})` : `${percent} and, in another sample, by up to ${bar}`;
}

export function describeStretch(stretch: DivergenceStretch, thresholds: DivergenceThresholds): CellMessage {
  const span = `From ${formatDiveTime(stretch.fromSeconds)} to ${formatDiveTime(stretch.toSeconds)} into the dive`;
  if (stretch.kind === "apart") {
    const cell = cellInLog(stretch.cells[0] ?? 0);
    return {
      severity: "alert",
      headline: `Possible divergence: ${cell}`,
      detail: `${span}, ${cell} differed from the middle reading by up to ${largestDifference(stretch)}. ${thresholdLine(thresholds)}`,
      causesTitle: CAUSES_TITLE,
      causes: APART_CAUSES,
      action: `Check ${cell} on the surface before the next dive. ${REPLACEMENT_RULE_NOTE.text}`,
    };
  }
  const [a = 0, b = 1] = stretch.cells;
  return {
    severity: "alert",
    headline: `Possible divergence: ${cellInLog(a)} and ${cellInLog(b)} disagree`,
    detail: `${span}, ${cellInLog(a)} and ${cellInLog(b)} differed from each other by up to ${largestDifference(stretch, " of the middle reading")}. No third reading showed which one is off for the whole time. ${thresholdLine(thresholds)}`,
    causesTitle: CAUSES_TITLE,
    causes: DISAGREE_CAUSES,
    action: `Check both cells on the surface before the next dive. ${REPLACEMENT_RULE_NOTE.text}`,
  };
}

/** The whole comparison, in words, in the same shape as a surface check's report. */
export function describeComparison(result: DivergenceResult | undefined, unit: DiveLogUnit, cellCount: number, skippedRows = 0): LinearityReport {
  if (unit === "mv" || result === undefined) {
    return {
      severity: "caution",
      headline: "Not compared",
      summary: [`Cells in the log: ${String(cellCount)}.`],
      flags: [],
      notes: [MILLIVOLT_NOTE, AGREEMENT_NOTE, NOT_SAVED_NOTE],
    };
  }
  const unchecked = result.totalSamples - result.comparedSamples;
  // A cell missing from some samples was not checked there; with no flag, that keeps the result a caution.
  const partial = result.coverage.filter((item) => item.readings < result.totalSamples);
  // No unbroken part of the log lasts the minimum time: nothing could have been flagged at all.
  // The same rounding allowance as the detector, so a stretch it flags is never called too short.
  const tooShort = result.longestSpanSeconds < result.thresholds.seconds - 1e-9;
  const summary = [
    `Cells in the log: ${String(cellCount)}. Samples compared: ${String(result.comparedSamples)} of ${String(result.totalSamples)}.`,
    ...(cellCount === 2 ? ["The log has two cells. They were compared with each other only, so a gap cannot show which one is off."] : []),
    ...(unchecked > 0 ? [`${String(unchecked)} ${unchecked === 1 ? "sample had" : "samples had"} fewer than two readings and could not be compared.`] : []),
    ...(result.gaps > 0 ? [`The log has ${String(result.gaps)} ${result.gaps === 1 ? "gap" : "gaps"}: rows left out, or more than ${String(DIVERGENCE_MAX_SAMPLE_GAP_SECONDS)} seconds between samples. Nothing was compared across a gap, so a cell apart there would not be flagged.`] : []),
    ...(skippedRows > 0 ? [`${String(skippedRows)} ${skippedRows === 1 ? "row was" : "rows were"} left out of the log without a readable time, so what they held was not compared.`] : []),
    ...(tooShort ? [`No part of the log without a gap lasts ${String(result.thresholds.seconds)} seconds, so no stretch could be long enough to flag.`] : []),
    ...partial.map((item) => `${capital(cellInLog(item.cell))} had a reading in ${String(item.readings)} of ${String(result.totalSamples)} samples, and was not checked in the others.`),
    capital(thresholdLine(result.thresholds)),
  ];
  if (result.comparedSamples === 0) {
    return { severity: "caution", headline: "Not compared", summary, flags: [], notes: [AGREEMENT_NOTE, NOT_SAVED_NOTE] };
  }
  const flags = result.stretches.map((stretch) => describeStretch(stretch, result.thresholds));
  // With no flag, the headline never speaks for the whole log when part of it went unchecked.
  const incomplete = unchecked > 0 || partial.length > 0 || result.gaps > 0 || skippedRows > 0;
  const headline = flags.length > 0
    ? `${String(flags.length)} possible ${flags.length === 1 ? "divergence" : "divergences"} flagged`
    : tooShort
      ? `Nothing could be flagged: no part of the log without a gap lasts ${String(result.thresholds.seconds)} seconds`
      : `No cell apart by more than ${String(result.thresholds.percent)}% of the middle reading for ${String(result.thresholds.seconds)} seconds or longer${incomplete ? " in the parts of the log that could be compared" : ""}`;
  return {
    severity: flags.length > 0 ? "alert" : incomplete || tooShort ? "caution" : "note",
    headline,
    summary,
    flags,
    notes: [AGREEMENT_NOTE, NOT_SAVED_NOTE],
  };
}
