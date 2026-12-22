/**
 * Cell trend wording (documentation/cells.md section 12). Every trend message is a note: a trend
 * describes what was typed and never judges a cell, so it has no caution or alert treatment and no
 * green. The one caution is a surface pressure the trend cannot use, a check that could not run.
 * It never says a cell is good, failing, or fit to dive, and it never projects a date.
 *
 * Every string here is pinned by hash in src/engine/alertWording.ts. Changing any wording here
 * needs the owner's proofread before release.
 */
import { formatCalendarDate, type Notice } from "./messages";
import { DRIFT_MIN_READINGS, DRIFT_MIN_SPAN_DAYS, DRIFT_PER_DAYS } from "./drift";
import type { DriftEstimate } from "./drift";

export interface DriftMessage {
  readonly severity: "note";
  readonly headline: string;
  readonly detail: string;
  /** How the readings were treated: normalized, or as typed and why. */
  readonly basis: string;
}

/** The limits of every trend, shown wherever a trend is. */
export const DRIFT_LIMITS: Notice = {
  severity: "note",
  text: "A trend is an estimate from the readings typed into this app. It does not measure the cell's condition and does not say when a cell will fail. Surface readings cannot rule out a current-limited cell.",
};

/** What normalizing does, shown beside the surface pressure field. */
export const SURFACE_PRESSURE_NOTE: Notice = {
  severity: "note",
  text: "Optional. The surface pressure in millibar, as your controller shows it. Cell trends use it to scale readings to 1013 mbar, so weather and altitude do not show as a trend.",
};

/** A surface pressure that does not parse or sits outside 500 to 1100 mbar. */
export const SURFACE_PRESSURE_UNUSABLE: Notice = {
  severity: "caution",
  text: "Not used for trends: enter a number of millibar from 500 to 1100.",
};

/** A pressure alone cannot normalize an old record with an invalid oxygen analysis. */
export const TREND_INVALID_OXYGEN = "Invalid oxygen analysis. This reading cannot be normalized.";

/** A change in millivolts to one decimal place, without a sign. */
export function formatMillivolts(value: number): string {
  return `${(Math.round(Math.abs(value) * 10) / 10).toFixed(1)} mV`;
}

/** A span in whole days. `floor` keeps a span just short of the minimum from reading as the minimum. */
function days(value: number, floor = false): string {
  const whole = floor ? Math.floor(value) : Math.round(value);
  return whole === 1 ? "1 day" : `${whole.toString()} days`;
}

function readings(count: number): string {
  return count === 1 ? "1 oxygen reading" : `${count.toString()} oxygen readings`;
}

/** The trend of one cell's oxygen readings, in words. */
export function describeDrift(estimate: DriftEstimate): DriftMessage {
  const total = estimate.points.length;
  if (estimate.kind === "not-enough") {
    return {
      severity: "note",
      headline: "No trend yet",
      detail: `A trend needs at least ${DRIFT_MIN_READINGS.toString()} oxygen readings over at least ${DRIFT_MIN_SPAN_DAYS.toString()} days. This cell has ${readings(total)}${total > 1 ? ` over ${days(estimate.spanDays, true)}` : ""}.`,
      basis: "",
    };
  }
  const rounded = Math.round(Math.abs(estimate.changePerPeriod) * 10) / 10;
  const per = `per ${DRIFT_PER_DAYS.toString()} days`;
  const headline =
    rounded === 0
      ? `Oxygen reading: changing by less than 0.1 mV ${per}`
      : `Oxygen reading: ${estimate.changePerPeriod < 0 ? "falling" : "rising"} about ${formatMillivolts(estimate.changePerPeriod)} ${per}`;
  const detail = `A straight-line fit through ${readings(total)} from ${formatCalendarDate(estimate.from.slice(0, 10))} to ${formatCalendarDate(estimate.to.slice(0, 10))} (${days(estimate.spanDays)}, dates in UTC).`;
  const assumed =
    estimate.fractionAssumed === 0
      ? ""
      : ` ${estimate.fractionAssumed.toString()} of ${total.toString()} runs recorded no oxygen analysis, so 100% oxygen was assumed for them; a different oxygen strength can show as a trend.`;
  const basis =
    estimate.basis === "normalized"
      ? `Each reading is scaled to 1013 mbar and to 100% oxygen, with the surface pressure recorded with its run and the oxygen fraction that run's check used.${assumed}`
      : estimate.withPressure === 0
        ? "Readings as typed. No run with these readings has both a usable surface pressure and oxygen fraction. Changes in weather or altitude can affect this trend."
        : `Readings as typed. ${estimate.withPressure.toString()} of ${total.toString()} runs have both a usable surface pressure and oxygen fraction. Normalization requires both for every reading.`;
  return { severity: "note", headline, detail, basis };
}
