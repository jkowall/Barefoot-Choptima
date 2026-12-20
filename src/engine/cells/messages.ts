/**
 * Cell wording: the words a diver reads about cell expiry and the surface linearity check.
 *
 * Pure functions over the results in ./types. The math is specified in documentation/cells.md.
 * Screens show these strings as they are and add no interpretation of their own.
 *
 * Rules every string here follows (AGENTS.md, "Verdicts and claims"):
 * - A flag says "possible", lists likely causes with the most likely first, shows the threshold
 *   that produced it, and repeats that a suspect cell is replaced before diving.
 * - A result with no flag reads "No flag up to 1.0 bar". Nothing here calls a cell or a result
 *   good, passed, or OK, and nothing here says a cell is fit to dive.
 * - The standing note says what a surface check cannot show.
 *
 * Changing any wording here is a content change: it needs the owner's proofread before release.
 */
import type { CellPosition } from "../../checklists/types";
import type {
  CalendarDate,
  CellExpiry,
  ExpiryClock,
  ExpiryLevel,
  LinearityFlag,
  LinearityResult,
  LinearityThresholds,
  YearMonth,
} from "./types";

/** One message about a cell or a set of cells. */
export interface CellMessage {
  /** One short line. A flag's headline starts with "Possible". */
  readonly headline: string;
  /** What was measured, with the threshold it was compared with. */
  readonly detail: string;
  /** Likely causes, most likely first. */
  readonly causes: readonly string[];
  /** What the diver does next. A flag's action ends with the replacement rule. */
  readonly action: string;
}

/** The words for a cell's expiry. */
export interface ExpiryMessage {
  readonly headline: string;
  /** The date. Empty when no date is known. */
  readonly detail: string;
  /** Which clock set the date. Empty when no date is known. */
  readonly basis: string;
  /** One line per date the diver has not entered. */
  readonly missing: readonly string[];
  /** What the diver does next. Empty when there is nothing to do. */
  readonly action: string;
}

/** What the linearity math knows beyond `LinearityResult`. See "Contract requests" in documentation/cells.md. */
export interface LinearityReportOptions {
  /** The thresholds the check ran with. Shown on a result with no flag, where no flag carries them. */
  readonly thresholds?: LinearityThresholds;
  /** Positions with a reading field in the run that could not be measured. */
  readonly notMeasured?: readonly CellPosition[];
  /** The worst ratio resolution of the readings as typed, as a fraction (documentation/cells.md, section 3.7). */
  readonly resolution?: number;
}

/** The whole result of one surface linearity check, in words. */
export interface LinearityReport {
  readonly headline: string;
  /** What was measured and how: one line each. */
  readonly summary: readonly string[];
  /** One message per flag, in the order of `result.flags`. */
  readonly flags: readonly CellMessage[];
  /** Standing notes. The last one is always `SURFACE_CHECK_NOTE`. */
  readonly notes: readonly string[];
}

/** The rule every flag repeats. */
export const REPLACE_SUSPECT_CELL = "Replace a suspect cell before diving.";

/** The standing note shown with every linearity result and beside every cell chart. */
export const SURFACE_CHECK_NOTE =
  "Surface readings cannot rule out a current-limited cell. This check reaches about 1.0 bar at sea level, and less at altitude. A cell can read correctly up to there and still limit at a higher PO2.";

/** Shown when a cell is marked slow to respond at the oxygen reading step. */
export const SLOW_RESPONSE_NOTE = `A cell that is slow to respond is suspect. ${REPLACE_SUSPECT_CELL}`;

/** Shown beside the two thresholds in Settings: the default and where it comes from. */
export const THRESHOLD_NOTES: Readonly<Record<keyof LinearityThresholds, string>> = {
  betweenCells:
    "Default 3%. The sensor maker's factory linearity test uses a 3% band. This check is not that test. It compares your cells with each other.",
  absolute:
    "Default 5%. This project's estimate, not a published figure. Humid air alone raises the ratio by about 3% at 25 °C (77 °F).",
};

const POSITION_ORDER: readonly CellPosition[] = ["1", "2", "3C", "3H"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
/** Oxygen fraction of dry air, the same constant the math uses. */
const OXYGEN_IN_AIR = 0.2095;
/** The default between-cell threshold, used for the resolution note when no threshold is given. */
const DEFAULT_BETWEEN_CELLS = 0.03;

/** "Cell 3C". */
export function cellLabel(position: CellPosition): string {
  return `Cell ${position}`;
}

function joinWith(items: readonly string[], conjunction: "and" | "or"): string {
  if (items.length <= 1) return items[0] ?? "";
  if (items.length === 2) return `${items[0] ?? ""} ${conjunction} ${items[1] ?? ""}`;
  return `${items.slice(0, -1).join(", ")}, ${conjunction} ${items.at(-1) ?? ""}`;
}

function inPositionOrder(positions: readonly CellPosition[]): CellPosition[] {
  return POSITION_ORDER.filter((position) => positions.includes(position));
}

/** A fraction as a percentage with at most two decimals and no padding: 0.03 is "3%", 0.985 is "98.5%". */
export function formatPercent(fraction: number): string {
  return `${Number((fraction * 100).toFixed(2)).toString()}%`;
}

/**
 * A flagged deviation as a percentage with one decimal, rounded up, so a flagged deviation never
 * displays as equal to or below its threshold: 0.0301 is "3.1%".
 */
export function formatDeviation(fraction: number): string {
  return `${(Math.ceil(fraction * 1000 - 1e-6) / 10).toFixed(1)}%`;
}

function parseCalendarDate(date: string): { year: number; month: number; day: number } | undefined {
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(date);
  if (match === null) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return undefined;
  return { year, month, day };
}

/** "Mar 10, 2026". A string that is not a calendar date is returned as it is. */
export function formatCalendarDate(date: CalendarDate): string {
  const parsed = parseCalendarDate(date);
  if (parsed === undefined) return date;
  return `${MONTHS[parsed.month - 1] ?? ""} ${parsed.day.toString()}, ${parsed.year.toString()}`;
}

/** "Mar 2026". A string that is not a calendar month is returned as it is. */
export function formatYearMonth(month: YearMonth): string {
  const match = /^([0-9]{4})-([0-9]{2})$/.exec(month);
  if (match === null) return month;
  const index = Number(match[2]);
  if (index < 1 || index > 12) return month;
  return `${MONTHS[index - 1] ?? ""} ${match[1] ?? ""}`;
}

// Expiry

const EXPIRY_HEADLINES: Readonly<Record<Exclude<ExpiryLevel, "none" | "unknown">, string>> = {
  expired: "Expired",
  "within-7-days": "Expires within 7 days",
  "within-30-days": "Expires within 30 days",
  "within-60-days": "Expires within 60 days",
};

const EXPIRY_ACTIONS: Readonly<Record<Exclude<ExpiryLevel, "unknown">, string>> = {
  expired: "Replace this cell before diving.",
  "within-7-days": "Get the replacement cell now.",
  "within-30-days": "Order a replacement cell.",
  "within-60-days": "Plan the replacement.",
  none: "",
};

const CLOCK_BASIS: Readonly<Record<ExpiryClock, string>> = {
  "unpackaged-12-months": "Basis: 12 months from the day the cell left its packaging.",
  "label-do-not-use-after": "Basis: the do-not-use-after date on the cell label.",
  "manufacture-16-months":
    "Basis: 16 months from the manufacture month, counted from the first day of that month. This is an estimate. The label date was not entered.",
};

const MISSING_DATES: Readonly<Record<CellExpiry["missing"][number], string>> = {
  unpackagedOn: "Not entered: the day the cell left its packaging. The 12 months of use count from that day.",
  doNotUseAfter: "Not entered: the do-not-use-after date on the cell label.",
  manufactureMonth: "Not entered: the manufacture month.",
};

/** Which clock set the expiry date, in words. */
export function describeExpiryClock(clock: ExpiryClock): string {
  return CLOCK_BASIS[clock];
}

/** One line per date the diver has not entered, in the order given. */
export function describeMissingDates(missing: CellExpiry["missing"]): readonly string[] {
  return missing.map((name) => MISSING_DATES[name]);
}

/**
 * A cell's expiry in words. With no date, the result is "Expiry unknown" whatever level is passed,
 * so a cell with no date is never shown as having time left.
 */
export function describeExpiry(expiry: CellExpiry, level: ExpiryLevel): ExpiryMessage {
  const missing = describeMissingDates(expiry.missing);
  if (expiry.expiresOn === undefined || level === "unknown") {
    return {
      headline: "Expiry unknown",
      detail: "",
      basis: "",
      missing,
      action: "Enter the dates from the cell label and the day you opened the package.",
    };
  }
  const date = formatCalendarDate(expiry.expiresOn);
  const estimate = expiry.estimated ? " This date is an estimate." : "";
  return {
    headline: level === "none" ? `Expires ${date}` : EXPIRY_HEADLINES[level],
    detail: `${level === "expired" ? "Expired" : "Expires"} on ${date}.${estimate}`,
    basis: expiry.clock === undefined ? "" : describeExpiryClock(expiry.clock),
    missing,
    action: EXPIRY_ACTIONS[level],
  };
}

/** Offered when a typed serial carries a date code. The diver confirms it against the label. */
export function describeDateCodeSuggestion(month: YearMonth): string {
  return `The serial suggests a manufacture month of ${formatYearMonth(month)}. Confirm it against the cell label. The label is the authority.`;
}

// Linearity

type Direction = "low" | "high" | undefined;

function oxygenPercent(result: LinearityResult): string {
  return formatPercent(result.oxygenFraction.value);
}

/** The positions a flag concerns, found through the ratios, in display order. */
function flagPositions(flag: LinearityFlag, result: LinearityResult): CellPosition[] {
  const positions = result.ratios.filter((ratio) => flag.cellIds.includes(ratio.cellId)).map((ratio) => ratio.position);
  return inPositionOrder(positions);
}

function oxygenBelowCause(result: LinearityResult): string {
  return result.oxygenFraction.origin === "analyzed"
    ? `The oxygen content is below the ${oxygenPercent(result)} recorded.`
    : "The oxygen content is below the 100% the check assumed.";
}

/** Only an analyzed value under 100% can be too low. */
function oxygenAboveCause(result: LinearityResult): string[] {
  return result.oxygenFraction.origin === "analyzed" && result.oxygenFraction.value < 1
    ? [`The oxygen content is above the ${oxygenPercent(result)} recorded.`]
    : [];
}

const CELL_LIMITED = "The cell's output is limited in oxygen, from age or current limiting.";
const READING_NOT_SETTLED = "A reading had not settled when you recorded it.";
const MOISTURE_ON_CELL = "Moisture on the cell face.";
const TYPING_ERROR_THIS_CELL = "A typing error in one of this cell's readings.";
const TYPING_ERROR = "A typing error in one of the readings.";
const LOW_IN_AIR = "This cell read low in air, from moisture on the cell face or a reading that had not settled.";
const OTHERS_LIMITED = "The other cells are limited in oxygen. Cells that fail together make the remaining cell stand out.";
const FLUSH_INCOMPLETE = "The oxygen flush was incomplete.";
const HEAD_PRESSURE = "Pressure built up in the head during the oxygen flush.";
const SET_NOT_SETTLED = "The readings had not settled, or the temperature changed between them.";

const CHECK_TYPED = "Check the typed readings against the handset.";
const READ_AGAIN = "Take both readings again.";

function directionWords(direction: Direction): { rose: string; side: string } {
  if (direction === "low") return { rose: "rose less", side: "below" };
  if (direction === "high") return { rose: "rose more", side: "above" };
  return { rose: "rose by a different amount", side: "away from" };
}

function outlierMessage(flag: LinearityFlag, cell: string): CellMessage {
  const { rose, side } = directionWords(flag.direction);
  const high = flag.direction === "high";
  return {
    headline: `Possible cell problem: ${cell}`,
    detail: `${cell} ${rose} from air to oxygen than the other cells. Its oxygen-to-air ratio is ${formatDeviation(flag.deviation)} ${side} the median. Threshold: ${formatPercent(flag.threshold)}.`,
    causes: high
      ? [LOW_IN_AIR, OTHERS_LIMITED, TYPING_ERROR_THIS_CELL]
      : [CELL_LIMITED, READING_NOT_SETTLED, MOISTURE_ON_CELL, TYPING_ERROR_THIS_CELL],
    action: high
      ? `${CHECK_TYPED} ${READ_AGAIN} If the result repeats, suspect the other cells too. ${REPLACE_SUSPECT_CELL}`
      : `${CHECK_TYPED} ${READ_AGAIN} ${REPLACE_SUSPECT_CELL}`,
  };
}

function disagreeMessage(flag: LinearityFlag, positions: readonly CellPosition[]): CellMessage {
  const labels = positions.map(cellLabel);
  const pair = labels.length === 2 ? labels : ["The two cells"];
  return {
    headline: `Possible cell problem: ${labels.length === 2 ? joinWith(labels, "or") : "one of two cells"}`,
    detail: `${joinWith(pair, "and")} differ by ${formatDeviation(flag.deviation)} in their oxygen-to-air ratios. Threshold: ${formatPercent(flag.threshold)}. Two cells cannot show which one is off.`,
    causes: [
      "One cell's output is limited in oxygen, from age or current limiting.",
      READING_NOT_SETTLED,
      "Moisture on a cell face.",
      TYPING_ERROR,
    ],
    action: `${CHECK_TYPED} ${READ_AGAIN} Treat both cells as suspect until a repeat settles it. ${REPLACE_SUSPECT_CELL}`,
  };
}

function offExpectedMessage(flag: LinearityFlag, cell: string, result: LinearityResult): CellMessage {
  const { rose, side } = directionWords(flag.direction);
  const high = flag.direction === "high";
  const detail = `${cell} ${rose} from air to oxygen than ${oxygenPercent(result)} oxygen predicts. Its oxygen-to-air ratio is ${formatDeviation(flag.deviation)} ${side} the expected ratio. Threshold: ${formatPercent(flag.threshold)}.`;
  if (result.ratios.length === 1) {
    // With one cell there is nothing to compare it with, so the flush and the gas are as likely as the cell.
    return {
      headline: `Possible cell, flush, or gas problem: ${cell}`,
      detail: `${detail} No other cell was measured, so the cell cannot be told apart from the flush or the gas.`,
      causes: high
        ? [
            "Humid air lowered the air reading. Cylinder oxygen is dry.",
            ...oxygenAboveCause(result),
            "Moisture on the cell face during the air reading.",
            HEAD_PRESSURE,
            READING_NOT_SETTLED,
            TYPING_ERROR,
          ]
        : [FLUSH_INCOMPLETE, oxygenBelowCause(result), CELL_LIMITED, READING_NOT_SETTLED, TYPING_ERROR],
      action: high
        ? `${CHECK_TYPED} Take the air reading again with a dry cell in open air. Flush with oxygen again with the gas free to vent. ${REPLACE_SUSPECT_CELL}`
        : `${CHECK_TYPED} Flush with oxygen again until the reading stops moving. Check the oxygen analysis. ${REPLACE_SUSPECT_CELL}`,
    };
  }
  return {
    headline: `Possible cell problem: ${cell}`,
    detail,
    causes: high
      ? [LOW_IN_AIR, TYPING_ERROR_THIS_CELL]
      : [CELL_LIMITED, READING_NOT_SETTLED, MOISTURE_ON_CELL, TYPING_ERROR_THIS_CELL],
    action: `${CHECK_TYPED} ${READ_AGAIN} ${REPLACE_SUSPECT_CELL}`,
  };
}

function wholeSetMessage(flag: LinearityFlag, result: LinearityResult): CellMessage {
  const { rose, side } = directionWords(flag.direction);
  const detail = `Every measured cell ${rose} from air to oxygen than ${oxygenPercent(result)} oxygen predicts. The median oxygen-to-air ratio is ${formatDeviation(flag.deviation)} ${side} the expected ratio. Threshold: ${formatPercent(flag.threshold)}.`;
  if (flag.direction === "high") {
    return {
      headline: "Possible humidity, flush, or cell problem: all cells above expected",
      detail,
      causes: [
        "Humid air lowered the air readings. Cylinder oxygen is dry.",
        ...oxygenAboveCause(result),
        "Moisture on the cell faces during the air readings.",
        HEAD_PRESSURE,
        SET_NOT_SETTLED,
      ],
      action: `Take the air readings again with dry cells in open air. Flush with oxygen again with the gas free to vent. If the result repeats, treat every cell as suspect. ${REPLACE_SUSPECT_CELL}`,
    };
  }
  return {
    headline: "Possible flush, gas, or cell problem: all cells below expected",
    detail,
    causes: [
      FLUSH_INCOMPLETE,
      oxygenBelowCause(result),
      SET_NOT_SETTLED,
      "Every cell's output is limited in oxygen. Cells of the same age can fail together.",
    ],
    action: `Flush with oxygen again until the readings stop moving. Check the oxygen analysis. Record the readings again. If the result repeats, treat every cell as suspect. ${REPLACE_SUSPECT_CELL}`,
  };
}

/**
 * One flag in words. The result supplies what the flag alone does not carry: which position each
 * cell sits in, how many cells were measured, and the oxygen fraction the check used.
 */
export function describeLinearityFlag(flag: LinearityFlag, result: LinearityResult): CellMessage {
  const positions = flagPositions(flag, result);
  const cell = positions.length === 0 ? "A cell" : joinWith(positions.map(cellLabel), "and");
  switch (flag.kind) {
    case "ratio-outlier":
      return outlierMessage(flag, cell);
    case "cells-disagree":
      return disagreeMessage(flag, positions);
    case "ratio-off-expected":
      return offExpectedMessage(flag, cell, result);
    case "all-cells-off-expected":
      return wholeSetMessage(flag, result);
  }
}

/**
 * How far up the check reaches, in bar of PO2 at sea level, as text. 95% oxygen and above reads
 * "1.0". Below that the figure is rounded down, so the reach is never overstated.
 */
export function checkReachBar(oxygenFraction: number): string {
  if (oxygenFraction >= 0.95) return "1.0";
  return (Math.floor(oxygenFraction * 10 + 1e-9) / 10).toFixed(1);
}

function scopeLine(measured: number): string {
  if (measured >= 3) return "Each cell was compared with the other cells and with the expected ratio.";
  if (measured === 2) {
    return "Two cells were measured. They were compared with each other and with the expected ratio. Two cells cannot show which one is off.";
  }
  return "One cell was measured. It was compared with the expected ratio only.";
}

function resolutionNote(resolution: number | undefined, betweenCells: number): string[] {
  if (resolution === undefined || !(resolution > betweenCells)) return [];
  const size = Number.isFinite(resolution) ? `by up to ${formatDeviation(resolution)}` : "by any amount";
  return [
    `The readings as typed are coarse. Rounding alone can move a ratio ${size}, which is more than the ${formatPercent(betweenCells)} threshold. It can raise a flag or hide one. Record tenths of a millivolt if the handset shows them.`,
  ];
}

/** The result of one surface linearity check, in words. */
export function describeLinearityResult(result: LinearityResult, options: LinearityReportOptions = {}): LinearityReport {
  const measured = inPositionOrder(result.ratios.map((ratio) => ratio.position));
  const notMeasured = inPositionOrder(options.notMeasured ?? []).filter((position) => !measured.includes(position));
  const notMeasuredLine =
    notMeasured.length === 0
      ? []
      : [
          `Not measured: ${joinWith(notMeasured.map(cellLabel), "and")}. A cell needs an air reading and an oxygen reading, both above zero.`,
        ];

  if (measured.length === 0) {
    return {
      headline: "Not checked",
      summary: ["No cell has both an air reading and an oxygen reading in this run.", ...notMeasuredLine],
      flags: [],
      notes: [SURFACE_CHECK_NOTE],
    };
  }

  const flags = result.flags.map((flag) => describeLinearityFlag(flag, result));
  const reach = checkReachBar(result.oxygenFraction.value);
  const headline =
    flags.length === 0
      ? `No flag up to ${reach} bar`
      : `${flags.length.toString()} possible ${flags.length === 1 ? "problem" : "problems"} flagged`;

  const oxygenLine =
    result.oxygenFraction.origin === "analyzed"
      ? `Oxygen used for the check: ${oxygenPercent(result)}, as analyzed in this run.`
      : "No oxygen analysis was recorded in this run. The check assumed 100% oxygen.";
  const thresholdLine =
    options.thresholds === undefined
      ? []
      : [
          `Thresholds: ${formatPercent(options.thresholds.betweenCells)} between cells, ${formatPercent(options.thresholds.absolute)} against the expected ratio.`,
        ];
  const reachNote =
    result.oxygenFraction.value < 0.95
      ? [`The oxygen was ${oxygenPercent(result)}, so this check reaches about ${reach} bar at sea level.`]
      : [];
  const betweenCells =
    options.thresholds?.betweenCells ??
    result.flags.find((flag) => flag.kind === "ratio-outlier" || flag.kind === "cells-disagree")?.threshold ??
    DEFAULT_BETWEEN_CELLS;

  return {
    headline,
    summary: [
      `Cells measured: ${joinWith(measured.map(cellLabel), "and")}.`,
      ...notMeasuredLine,
      oxygenLine,
      scopeLine(measured.length),
      ...thresholdLine,
    ],
    flags,
    notes: [...reachNote, ...resolutionNote(options.resolution, betweenCells), SURFACE_CHECK_NOTE],
  };
}

/**
 * The caption for the band on a ratio chart: the expected ratio for an oxygen fraction, and the
 * absolute threshold around it.
 */
export function describeRatioBand(oxygenFraction: number, thresholds: LinearityThresholds): string {
  const expected = (oxygenFraction / OXYGEN_IN_AIR).toFixed(2);
  return `Band: the expected oxygen-to-air ratio for ${formatPercent(oxygenFraction)} oxygen (${expected}), plus or minus ${formatPercent(thresholds.absolute)}. A point outside the band is a possible problem. A point inside it is not a verdict on the cell.`;
}
