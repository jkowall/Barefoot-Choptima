/**
 * Status dashboard wording: the standing notes and captions shown beside the charts and counts.
 *
 * Pure constants and functions. The dashboard reports what was recorded and never judges it, so
 * nothing here calls a reading, a cell, a battery, or a build good, and nothing here projects a
 * value forward. Screens show these strings as they are and add no interpretation of their own.
 *
 * Every line is a `Notice`: text with the severity it is shown in. A screen never picks a
 * treatment itself. Every line here is a note except `SCRUBBER_TIME_NOTE`, which is a caution for
 * the reason given beside it. The cell wording in ../cells/messages.ts follows the same rules, and
 * the ratio chart takes its band caption and its standing note from there.
 *
 * Changing any wording or severity here is a content change: it needs the owner's proofread
 * before release.
 *
 * Every string and severity here is pinned by hash in src/engine/alertWording.ts, templates
 * included. The pin is append-only: a change raises `ALERT_WORDING_VERSION` and appends an entry
 * there in the same change.
 */
import { describeRatioBand, formatPercent, SURFACE_CHECK_NOTE } from "../cells/messages";
import type { MessageSeverity, Notice } from "../cells/messages";
import type { LinearityThresholds } from "../cells/types";

export type { MessageSeverity, Notice };

// Cell charts

/** Beside the chart of air readings: what moves the reading between builds besides the cell. */
export const AIR_READING_NOTE: Notice = {
  severity: "note",
  text: "An air reading moves with more than the cell. Air pressure changes with altitude and weather. Humidity, temperature, moisture on the cell face, and oxygen left in the head from a flush also move it. A change between builds can come from any of these or from the cell.",
};

/** Beside the chart of oxygen readings: what moves the reading between builds besides the cell. */
export const OXYGEN_READING_NOTE: Notice = {
  severity: "note",
  text: "An oxygen reading moves with more than the cell. It depends on how complete the flush was, the oxygen content of the gas, and pressure built up in the head. Altitude, weather, and temperature also move it. A change between builds can come from any of these or from the cell.",
};

/** Beside the ratio chart: what the ratio removes and what still moves it. */
export const RATIO_NOTE: Notice = {
  severity: "note",
  text: "The ratio divides a cell's oxygen reading by its air reading from the same build, so air pressure cancels. The flush, the oxygen content, humidity, and temperature still move it.",
};

/** Beside every cell chart: a line that does not move says nothing about the cell's next dive. */
export const STEADY_LINE_NOTE: Notice = {
  severity: "note",
  text: "A steady line is not a verdict on a cell. Cells also fail without warning. A cell's expiry date stands whatever its line shows.",
};

/** On a series built from readings recorded with no registered cell. */
export const POSITION_SERIES_NOTE: Notice = {
  severity: "note",
  text: "No cell is registered at this position. The line follows the position, so it can cover more than one cell.",
};

/** On a point that comes from an abandoned run. The value is a real observation and stays on the chart. */
export const ABANDONED_RUN_POINT_NOTE: Notice = {
  severity: "note",
  text: "From a run that was abandoned. The value is shown as it was typed.",
};

/**
 * The caption for a point whose run analyzed its oxygen below 100%. Such a point sits lower on the
 * oxygen chart and on the ratio chart for that reason alone. Undefined when the fraction is not
 * below 1, or is not a usable fraction.
 */
export function describeLowerOxygenPoint(oxygenFraction: number): Notice | undefined {
  if (!(oxygenFraction > 0 && oxygenFraction < 1)) return undefined;
  return {
    severity: "note",
    text: `This run analyzed its oxygen at ${formatPercent(oxygenFraction)}. That alone puts its oxygen reading and its ratio about ${formatPercent(1 - oxygenFraction)} below a run on 100% oxygen.`,
  };
}

/** The standing notes under the chart of air readings, in display order. */
export function airChartNotes(): readonly Notice[] {
  return [AIR_READING_NOTE, STEADY_LINE_NOTE];
}

/** The standing notes under the chart of oxygen readings, in display order. */
export function oxygenChartNotes(): readonly Notice[] {
  return [OXYGEN_READING_NOTE, STEADY_LINE_NOTE];
}

/**
 * The standing notes under the ratio chart, in display order: the band caption for the oxygen
 * fraction the band is drawn for, what moves a ratio, the steady-line note, and last the note on
 * what a surface check cannot show.
 */
export function ratioChartNotes(oxygenFraction: number, thresholds: LinearityThresholds): readonly Notice[] {
  return [describeRatioBand(oxygenFraction, thresholds), RATIO_NOTE, STEADY_LINE_NOTE, SURFACE_CHECK_NOTE];
}

// Electronics

/**
 * The caption for the minimum line on the external battery chart. The minimum is the one the
 * Assembly step carries in the checklist content, passed in so the number is never typed twice.
 */
export function describeExternalBatteryMinimum(minimumVolts: number): Notice {
  return {
    severity: "note",
    text: `Line: ${minimumVolts.toString()} V, the external battery minimum in the Assembly list. That minimum is for a reading taken while the solenoid fires. A reading taken with the solenoid at rest can sit above the line on a battery that falls below it under load.`,
  };
}

/** Beside the internal battery chart, which has no minimum line. */
export const INTERNAL_BATTERY_NOTE: Notice = {
  severity: "note",
  text: "No line for the internal battery. Its minimum depends on the battery type.",
};

// Gas

/** Beside the pressure and gas mix charts. */
export const GAS_VALUES_NOTE: Notice = {
  severity: "note",
  text: "Values are shown as typed. Pressures typed in different units are converted only to place the points on one axis. The table shows each value as typed.",
};

// Scrubber

/** Beside the scrubber facts. */
export const SCRUBBER_NOTE: Notice = {
  severity: "note",
  text: "This shows what was recorded: the scrubber and the minutes entered at the latest build, and the dive time recorded since. The app tracks no scrubber limit and shows no time remaining.",
};

/**
 * Beside the dive time recorded since the latest build. A caution, the only one in this module:
 * the total can only undercount the time on the scrubber, and an undercount is the unsafe
 * direction.
 */
export const SCRUBBER_TIME_NOTE: Notice = {
  severity: "caution",
  text: "The dive time counts only what was recorded in Post Dive. Any other time on the loop is not in it.",
};

// Activity

/** Beside the counts of skipped steps, timers finished early, and out-of-range values. */
export const ACTIVITY_COUNTS_NOTE: Notice = {
  severity: "note",
  text: "These are counts of what was recorded: steps skipped, timers finished early, and values outside their expected range. They are not a score. A count of zero is not a verdict on a build or on the unit.",
};
