/**
 * Cell wording: the words a diver reads about cell expiry and the surface linearity check.
 *
 * Pure functions over the results in ./types. The math is specified in documentation/cells.md.
 * Screens show these strings as they are and add no interpretation of their own.
 *
 * Rules every string here follows (AGENTS.md, "Verdicts and claims"):
 * - A flag says "possible", lists possible causes in the order to check them, shows the threshold
 *   that produced it, and repeats that a suspect cell is replaced before diving.
 * - The causes of a flag are candidates, never findings. Each one is a noun phrase, so a line
 *   read alone does not state a condition of the diver's cell as fact, and the message carries
 *   the title they are shown under (`causesTitle`), so no screen writes that title and none
 *   shows the causes without it.
 * - A result with no flag states the nominal sea-level figure from the oxygen fraction used:
 *   "No flag up to 1.0 bar" on 100% analyzed oxygen, "No flag up to 1.0 bar (100% oxygen
 *   assumed)" when 100% oxygen was assumed, and a lower figure rounded down to a tenth of a bar
 *   when the oxygen used was weaker (`checkReachBar`). An invalid analysis has no bar figure.
 *   Nothing here calls a cell or a result good, passed, or OK, or says a cell is fit to dive.
 * - A line about something the diver recorded relays it as the diver's, and a rule of the
 *   manufacturer's as the manufacturer's, in the scope the manual states it. It adds no verdict.
 * - The standing note says what a surface check cannot show.
 * - Every message carries a severity. A screen shows a message in the treatment its severity
 *   names and never picks one itself. No severity means good, confirmed, or passed, so no cell
 *   message can be shown green. The mapping and its reasons are in documentation/cells.md, section 7.
 *
 * Changing any wording or severity here is a content change: it needs the owner's proofread
 * before release.
 *
 * Every string and severity here is pinned by hash in src/engine/alertWording.ts, templates
 * included. The pin is append-only: a change raises `ALERT_WORDING_VERSION` and appends an entry
 * there in the same change. A run does not record that version. A past run's flags are worked
 * out again from its recorded values and thresholds and are shown in the current words.
 */
import type { CellPosition } from "../../checklists/types";
import { flagsForPosition } from "./linearity";
import type {
  CalendarDate,
  CellExpiry,
  CellStatus,
  ExpiryClock,
  ExpiryLevel,
  LinearityFlag,
  LinearityResult,
  LinearityThresholds,
  YearMonth,
} from "./types";

/**
 * How a message is shown: "alert" is the red treatment for a failed or out-of-range state,
 * "caution" the violet one, "note" the neutral one. There is no value for good, confirmed, or
 * passed, and none may be added.
 */
export type MessageSeverity = "alert" | "caution" | "note";

/** Every severity, strongest first. */
export const MESSAGE_SEVERITIES: readonly MessageSeverity[] = ["alert", "caution", "note"];

/** One line a screen shows as its own message, with the treatment it is shown in. */
export interface Notice {
  readonly severity: MessageSeverity;
  readonly text: string;
}

/** One message about a cell or a set of cells. Every linearity flag is an alert. */
export interface CellMessage {
  readonly severity: MessageSeverity;
  /** One short line. A flag's headline starts with "Possible". */
  readonly headline: string;
  /** What was measured, with the threshold it was compared with. */
  readonly detail: string;
  /**
   * The title the causes are shown under. A screen shows it above `causes` wherever it shows
   * them and writes no title of its own: without it the lines are qualified by nothing but the
   * headline's "Possible".
   */
  readonly causesTitle: string;
  /** Possible causes, in the order to check them. Candidates, each a noun phrase. Never shown without `causesTitle`. */
  readonly causes: readonly string[];
  /** What the diver does next. A flag's action ends with the replacement rule. */
  readonly action: string;
}

/** The words for a cell's expiry. The lines in it are shown together, under its severity. */
export interface ExpiryMessage {
  readonly severity: MessageSeverity;
  readonly headline: string;
  /**
   * What the headline does not say: the date, when the headline names a level and not the date,
   * and that the date is an estimate. Empty when no date is known, and when the headline is the
   * date itself and the date is not an estimate. A screen shows no line for an empty string.
   */
  readonly detail: string;
  /** Which clock set the date. Empty when no date is known. */
  readonly basis: string;
  /** One line per date the diver has not entered. */
  readonly missing: readonly string[];
  /** What the diver does next. Empty when there is nothing to do, and always empty for a retired cell. */
  readonly action: string;
}

/** The whole result of one surface linearity check, in words. */
export interface LinearityReport {
  /**
   * The severity of the headline and the summary under it: an alert with any flag, a caution when
   * a recorded reading could not be measured, and a note otherwise.
   */
  readonly severity: MessageSeverity;
  readonly headline: string;
  /** What was measured and how: one line each. */
  readonly summary: readonly string[];
  /** One message per flag, in the order of `result.flags`. */
  readonly flags: readonly CellMessage[];
  /** Standing notes, each with its own severity. The last one is always `SURFACE_CHECK_NOTE`. */
  readonly notes: readonly Notice[];
}

/** The rule every flag repeats. Not exported: on its own a screen shows `REPLACEMENT_RULE_NOTE`. */
const REPLACE_SUSPECT_CELL = "Replace a suspect cell before diving.";

/**
 * The replacement rule shown on its own, with no flagged, slow, or suspect cell beside it. A
 * caution: it is an instruction about life-support parts, and no failed state is attached to it.
 */
export const REPLACEMENT_RULE_NOTE: Notice = { severity: "caution", text: REPLACE_SUSPECT_CELL };

/**
 * The check for one cell in one run, on the cell's page, when the run recorded a reading of the
 * cell that could not be measured: no air reading and oxygen reading, both above zero and from the
 * same cell, to divide. It reads "Not checked", never "No flag", in the caution of a recorded
 * reading that went unchecked (documentation/cells.md, the severity table).
 */
export const POSITION_NOT_CHECKED: Notice = { severity: "caution", text: "Not checked" };

/** The standing note shown with every linearity result and beside every cell chart. */
export const SURFACE_CHECK_NOTE: Notice = {
  severity: "note",
  text: "Surface readings cannot rule out a current-limited cell. The bar figure in a result with no flag is a nominal sea-level figure from the oxygen fraction used (1.0 bar only at 100%, with 100% assumed only when no analysis is recorded). The actual oxygen pressure at the cells depends on air pressure and gas purity and is lower at altitude or with an incomplete flush. A cell can stay proportional at surface oxygen pressure and still limit at a higher PO2.",
};

/**
 * The title every flag's causes are shown under. It says what the lines are: candidate causes in a
 * suggested diagnostic order, not empirical rankings or findings. Each flag message carries it as
 * `causesTitle`.
 */
export const CAUSES_TITLE = "Possible causes, in order to check";

/**
 * Shown when a cell is marked slow to respond at the oxygen reading step.
 *
 * The mark is the diver's own observation and the rule is the manual's, so the text relays those
 * two and gives no verdict of its own. It does not call the cell suspect, and it does not add
 * "before diving": the manual's sentence about a slow cell says the cell is replaced, in the
 * scope stated here (slow to respond to PPO2 changes, compared with the other cells), and its
 * "before diving" belongs to another sentence, about a cell suspected of current limiting.
 *
 * Still an alert. The diver has recorded a cell out of line with the others, and the
 * manufacturer's rule for that state is replacement, as for an expired cell. A caution would
 * show it in the treatment of a close expiry.
 */
export const SLOW_RESPONSE_NOTE: Notice = {
  severity: "alert",
  text: "You marked a cell slow to respond. The manufacturer's manual says to replace a cell that responds to PPO2 changes more slowly than the other cells.",
};

/** Shown on a cell the diver has marked suspect, above the reason the diver gave. */
export const SUSPECT_CELL_NOTE: Notice = {
  severity: "alert",
  text: `This cell is marked suspect. ${REPLACE_SUSPECT_CELL}`,
};

/** Shown beside the two thresholds in Settings: the default and where it comes from. */
export const THRESHOLD_NOTES: Readonly<Record<keyof LinearityThresholds, Notice>> = {
  betweenCells: {
    severity: "note",
    text: "Default 3%. The sensor maker's factory linearity test uses a 3% band. This check is not that test. It compares your measured cells with each other (against their median for three or more cells, or directly for two).",
  },
  absolute: {
    severity: "note",
    text: "Default 5%. This project's estimate, not a published figure. Assuming dry gas at the cells during the oxygen reading, 25 °C (77 °F) air at standard sea-level pressure raises the ratio by about 1.6% at 50% relative humidity and about 3.2% in saturated air (100% relative humidity).",
  },
};

const POSITION_ORDER: readonly CellPosition[] = ["1", "2", "3C", "3H"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
/** Oxygen fraction of dry air, the same constant the math uses. */
const OXYGEN_IN_AIR = 0.2095;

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

/**
 * A non-negative finite number as an exact decimal: its shortest digits, the ones that read back
 * as the same number, over a power of ten. 0.0145 is 145 over 10^4. Display rounding works on
 * these digits, never on a product such as `fraction * 100`, so a binary representation error
 * never carries a value across a boundary the comparisons see (documentation/cells.md, 3.7).
 */
function exactDecimal(value: number): { readonly units: bigint; readonly scale: number } {
  // With no argument, toExponential gives the shortest digits that read back as the same number.
  const [mantissa = "0", exponent = "0"] = value.toExponential().split("e");
  const [lead = "0", rest = ""] = mantissa.split(".");
  const power = Number(exponent) - rest.length;
  const digits = BigInt(`${lead}${rest}`);
  return power >= 0 ? { units: digits * 10n ** BigInt(power), scale: 0 } : { units: digits, scale: -power };
}

/** An exact decimal times 10 to the `shift`, rounded down or up to `places` decimals, with exactly that many. */
function roundedText(value: { readonly units: bigint; readonly scale: number }, shift: number, places: number, direction: "down" | "up"): string {
  const drop = value.scale - shift - places;
  let scaled = value.units * 10n ** BigInt(Math.max(-drop, 0));
  if (drop > 0) {
    const divisor = 10n ** BigInt(drop);
    scaled = value.units / divisor + (direction === "up" && value.units % divisor !== 0n ? 1n : 0n);
  }
  const text = scaled.toString().padStart(places + 1, "0");
  return places === 0 ? text : `${text.slice(0, -places)}.${text.slice(-places)}`;
}

/** Rounded percentage text with its trailing zeros and any bare decimal point removed: "98.50" is "98.5%". */
function trimmedPercent(text: string): string {
  return `${text.includes(".") ? text.replace(/\.?0+$/, "") : text}%`;
}

/**
 * A fraction as a percentage with at most two decimals and no padding, rounded down from its
 * written digits: 0.03 is "3%", 0.985 is "98.5%", and 0.99999 is "99.99%", never "100%", so an
 * oxygen fraction below 95% or 100% never displays at the boundary its notes compare with.
 */
export function formatPercent(fraction: number): string {
  if (!Number.isFinite(fraction)) return `${String(fraction * 100)}%`;
  if (fraction < 0) return `-${formatPercent(-fraction)}`;
  return trimmedPercent(roundedText(exactDecimal(fraction), 2, 2, "down"));
}

/**
 * How far a fraction of at most 1 falls short of 100%, worked out exactly from its written digits
 * and rounded up to at most two decimals: 0.9 is "10%" (where `1 - 0.9` is 0.09999999999999998),
 * 0.985 is "1.5%", and 0.99999 is "0.01%", never "0%".
 */
export function formatPercentBelowFull(fraction: number): string {
  if (!(fraction >= 0 && fraction <= 1)) return `${String((1 - fraction) * 100)}%`;
  const { units, scale } = exactDecimal(fraction);
  return trimmedPercent(roundedText({ units: 10n ** BigInt(scale) - units, scale }, 2, 2, "up"));
}

/**
 * A flagged deviation as a percentage with one decimal, rounded up from its written digits, so a
 * flagged deviation never displays as equal to or below its threshold: 0.0301 is "3.1%", and so is
 * the smallest deviation above 3% that the comparison flags.
 */
export function formatDeviation(fraction: number): string {
  if (!Number.isFinite(fraction)) return `${String(fraction * 100)}%`;
  if (fraction < 0) return `-${formatDeviation(-fraction)}`;
  return `${roundedText(exactDecimal(fraction), 2, 1, "up")}%`;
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

/** The action line for a cell in service and for a spare. A retired cell has none: see `describeExpiry`. */
const EXPIRY_ACTIONS: Readonly<Record<Exclude<ExpiryLevel, "unknown">, string>> = {
  expired: "Replace this cell before diving.",
  "within-7-days": "Get the replacement cell now.",
  "within-30-days": "Order a replacement cell.",
  "within-60-days": "Plan the replacement.",
  none: "",
};

const CLOCK_BASIS: Readonly<Record<ExpiryClock, string>> = {
  "unpackaged-12-months": "Basis: 12 months from the day the cell left its packaging.",
  "label-do-not-use-after":
    "Basis: the do-not-use-after date on the cell label (a month-only label is due on the first day of that month).",
  "manufacture-16-months":
    "Basis: 16 months from the manufacture month, counted from the first day of that month. This is an estimate. The label date was not entered.",
};

const MISSING_DATES: Readonly<Record<CellExpiry["missing"][number], string>> = {
  unpackagedOn: "Not entered: the day the cell left its packaging. The 12 months of use count from that day.",
  doNotUseAfter: "Not entered: the do-not-use-after date on the cell label.",
  manufactureMonth: "Not entered: the manufacture month.",
};

/**
 * An expired cell is an alert, a close date a caution, and a date further out a note. This is the
 * mapping for a cell in service and for a spare. A retired cell is a note at every level: see
 * `describeExpiry`.
 */
const EXPIRY_SEVERITIES: Readonly<Record<Exclude<ExpiryLevel, "unknown">, MessageSeverity>> = {
  expired: "alert",
  "within-7-days": "caution",
  "within-30-days": "caution",
  "within-60-days": "caution",
  none: "note",
};

/**
 * A cell's expiry in words. With no date, the result is "Expiry unknown" whatever level is passed,
 * so a cell with no date is never shown as having time left.
 *
 * `status` changes the severity and the action line, and nothing else:
 * - A retired cell is a note at every level and has no action line. It is out of the unit for
 *   good, so its date is information and there is nothing to replace, order, plan, or enter. The
 *   headline, the date, the basis, and the missing-date lines are the same as for any other cell.
 * - A spare with a date reads as a cell in service does, because a spare can be installed. An
 *   expired spare is an alert, with its action line.
 * - An unknown expiry is a caution for a cell in service and a note for a spare.
 * It defaults to in service, the stronger signal.
 *
 * More than 60 days out (level "none") the headline is the date itself, "Expires Mar 10, 2026",
 * so the detail does not state the date a second time: it is empty, or the estimate sentence alone
 * when the date is an estimate. At every closer level the headline names the level and the detail
 * carries the date.
 */
export function describeExpiry(
  expiry: CellExpiry,
  level: ExpiryLevel,
  status: CellStatus = "in-service",
  labelDate?: string,
): ExpiryMessage {
  const missing = expiry.missing.map((name) => MISSING_DATES[name]);
  const retired = status === "retired";
  if (expiry.expiresOn === undefined || level === "unknown") {
    return {
      severity: status === "in-service" ? "caution" : "note",
      headline: "Expiry unknown",
      detail: "",
      basis: "",
      missing,
      action: retired ? "" : "Enter the dates from the cell label and the day you opened the package.",
    };
  }
  const date = formatCalendarDate(expiry.expiresOn);
  const estimate = expiry.estimated ? "This date is an estimate." : "";
  const dated = `${level === "expired" ? "Expired" : "Expires"} on ${date}.`;
  const trimmedLabel = labelDate?.trim();
  const basis =
    expiry.clock === undefined
      ? ""
      : expiry.clock === "label-do-not-use-after" && trimmedLabel !== undefined && trimmedLabel !== ""
        ? `Basis: the do-not-use-after date on the cell label (label as typed: ${trimmedLabel}; a month-only label is due on the first day of that month).`
        : CLOCK_BASIS[expiry.clock];
  return {
    severity: retired ? "note" : EXPIRY_SEVERITIES[level],
    headline: level === "none" ? `Expires ${date}` : EXPIRY_HEADLINES[level],
    detail: level === "none" ? estimate : [dated, estimate].filter((line) => line !== "").join(" "),
    basis,
    missing,
    action: retired ? "" : EXPIRY_ACTIONS[level],
  };
}

/** Offered when a typed serial carries a date code. The diver confirms it against the label. */
export function describeDateCodeSuggestion(month: YearMonth): Notice {
  return {
    severity: "note",
    text: `The serial suggests a manufacture month of ${formatYearMonth(month)}. Confirm it against the cell label. The label is the authority.`,
  };
}

// Linearity

type Direction = "low" | "high" | undefined;

/**
 * A flag's words. `describeLinearityFlag` adds the severity and the title of the causes in one
 * place, so no kind can differ and no kind can leave the title out.
 */
type FlagWords = Omit<CellMessage, "severity" | "causesTitle">;

function oxygenPercent(result: LinearityResult): string {
  return result.oxygenFraction.value === undefined ? "unknown" : formatPercent(result.oxygenFraction.value);
}

/** The positions a flag concerns, in display order. */
function flagPositions(flag: LinearityFlag): CellPosition[] {
  return inPositionOrder(flag.positions);
}

function oxygenBelowCause(result: LinearityResult): string {
  if (result.oxygenFraction.origin === "default") return "Oxygen content below the 100% assumed by the check.";
  return result.oxygenFraction.value === 1
    ? "Oxygen content below the 100% used by the check (from the run's analysis)."
    : `Oxygen content below the ${oxygenPercent(result)} used by the check from the run's analysis.`;
}

/** Only an analyzed value under 100% can be too low. */
function oxygenAboveCause(result: LinearityResult): string[] {
  return result.oxygenFraction.origin === "analyzed" && result.oxygenFraction.value < 1
    ? [`Oxygen content above the ${oxygenPercent(result)} used by the check from the run's analysis.`]
    : [];
}

function expectedOxygenPhrase(result: LinearityResult): string {
  return result.oxygenFraction.origin === "analyzed"
    ? `the ${oxygenPercent(result)} oxygen fraction used for the check`
    : "the assumed 100% oxygen fraction";
}

/*
 * The causes. Each is a noun phrase that names a candidate, never a sentence that states a
 * condition of the diver's cell. A second sentence, where there is one, is a general statement
 * about cells or gas and not about this run.
 */
const CELL_LIMITED = "A limit on the cell's output in oxygen, from age or current limiting.";
const ONE_CELL_LIMITED = "A limit on one cell's output in oxygen, from age or current limiting.";
const EVERY_CELL_LIMITED = "A limit on every measured cell's output in oxygen. Cells of the same age can fail together.";
const OTHERS_LIMITED =
  "A limit on the other measured cells' output in oxygen. When most measured cells fall by a similar amount together, an unaffected cell can stand out above the median.";
const READING_NOT_SETTLED = "A reading recorded before it had settled.";
const SET_NOT_SETTLED = "Readings recorded before they had settled, or a change of temperature between them.";
const MOISTURE_ON_CELL = "Moisture on the cell face.";
const MOISTURE_ON_A_CELL = "Moisture on a cell face.";
const MOISTURE_IN_AIR_READING = "Moisture on the cell face during the air reading.";
const MOISTURE_IN_AIR_READINGS = "Moisture on the cell faces during the air readings.";
const HUMID_AIR_READING =
  "Humid air during the air reading. Water vapor lowers a reading in air compared with drier gas during the oxygen reading (cylinder oxygen is dry, though residual moisture can remain in the canister or loop).";
const HUMID_AIR_READINGS =
  "Humid air during the air readings. Water vapor lowers readings in air compared with drier gas during the oxygen readings (cylinder oxygen is dry, though residual moisture can remain in the canister or loop).";
const TYPING_ERROR_THIS_CELL = "A typing error in one of this cell's readings.";
const TYPING_ERROR = "A typing error in one of the readings.";
const LOW_IN_AIR = "A low reading from this cell in air, from moisture on the cell face or a reading that had not settled.";
const FLUSH_INCOMPLETE = "An incomplete oxygen flush.";
const HEAD_PRESSURE = "A build-up of pressure in the head during the oxygen flush.";

/** Device-specific verification instruction for the readings involved in a flag. */
function checkTypedFor(positions: readonly CellPosition[], result: LinearityResult): string {
  const relevant = positions.length > 0 ? positions : inPositionOrder(result.ratios.map((ratio) => ratio.position));
  const hasHud = relevant.includes("3H");
  const hasController = relevant.some((position) => position !== "3H");
  if (hasHud && hasController) {
    return "Check the typed readings against the controller handset (cells 1, 2, and 3C) and the HUD-side display used for cell 3H.";
  }
  if (hasHud) return "Check the typed readings against the HUD-side display used for cell 3H.";
  return "Check the typed readings against the controller handset.";
}

/**
 * Conditional calibration note: Assembly performs calibration on this flush, whereas Survival
 * confirms an earlier calibration whose inputs this run did not record. Never prescribes a
 * corrective procedure.
 */
const CALIBRATION_NOTE =
  "If calibration was done on this flush or with this gas, that calibration can be affected as well; if calibration was only confirmed from an earlier run, its inputs are not recorded here.";

function directionWords(direction: Direction): { ratio: string; side: string } {
  if (direction === "low") return { ratio: "lower than", side: "below" };
  if (direction === "high") return { ratio: "higher than", side: "above" };
  return { ratio: "different from", side: "away from" };
}

function outlierMessage(flag: LinearityFlag, cell: string, positions: readonly CellPosition[], result: LinearityResult): FlagWords {
  const { ratio, side } = directionWords(flag.direction);
  const high = flag.direction === "high";
  const checkTyped = checkTypedFor(positions, result);
  const subject = positions.length > 1 ? "have oxygen-to-air ratios" : "has an oxygen-to-air ratio";
  return {
    headline: `Possible cell problem: ${cell}`,
    detail: `${cell} ${subject} ${ratio} the median of the measured cells (${formatDeviation(flag.deviation)} ${side} the median). Threshold: ${formatPercent(flag.threshold)}.`,
    causes: high
      ? [LOW_IN_AIR, OTHERS_LIMITED, TYPING_ERROR_THIS_CELL]
      : [CELL_LIMITED, READING_NOT_SETTLED, MOISTURE_ON_CELL, TYPING_ERROR_THIS_CELL],
    action: high
      ? `${checkTyped} Assess the discrepancy using your training and the manufacturer's manual, including the other measured cells. ${REPLACE_SUSPECT_CELL}`
      : `${checkTyped} Assess the discrepancy using your training and the manufacturer's manual. ${REPLACE_SUSPECT_CELL}`,
  };
}

function disagreeMessage(flag: LinearityFlag, positions: readonly CellPosition[], result: LinearityResult): FlagWords {
  const labels = positions.map(cellLabel);
  const pair = labels.length === 2 ? labels : ["The two cells"];
  const checkTyped = checkTypedFor(positions, result);
  return {
    headline: `Possible cell problem: ${labels.length === 2 ? joinWith(labels, "or") : "one of two cells"}`,
    detail: `${joinWith(pair, "and")} differ by ${formatDeviation(flag.deviation)} in their oxygen-to-air ratios. Threshold: ${formatPercent(flag.threshold)}. Two cells cannot show which one is off.`,
    causes: [ONE_CELL_LIMITED, READING_NOT_SETTLED, MOISTURE_ON_A_CELL, TYPING_ERROR],
    action: `${checkTyped} Two cells cannot identify which cell is off; treat both measured cells as suspect and assess the discrepancy using your training and the manufacturer's manual. ${REPLACE_SUSPECT_CELL}`,
  };
}

function offExpectedMessage(flag: LinearityFlag, cell: string, positions: readonly CellPosition[], result: LinearityResult): FlagWords {
  const { ratio, side } = directionWords(flag.direction);
  const high = flag.direction === "high";
  const checkTyped = checkTypedFor(positions, result);
  const subject = positions.length > 1 ? "have oxygen-to-air ratios" : "has an oxygen-to-air ratio";
  const detail = `${cell} ${subject} ${ratio} the expected ratio for ${expectedOxygenPhrase(result)} (${formatDeviation(flag.deviation)} ${side} the expected ratio). Threshold: ${formatPercent(flag.threshold)}.`;
  if (result.ratios.length === 1) {
    // With one cell there is nothing to compare it with, so the check cannot tell the cell apart from the flush or the gas.
    const reviewAnalysis =
      !high || (result.oxygenFraction.origin === "analyzed" && result.oxygenFraction.value < 1)
        ? " Review the oxygen analysis."
        : "";
    return {
      headline: `Possible cell, flush, or gas problem: ${cell}`,
      detail: `${detail} No other cell was measured, so the cell cannot be told apart from the flush or the gas.`,
      causes: high
        ? [HUMID_AIR_READING, ...oxygenAboveCause(result), MOISTURE_IN_AIR_READING, HEAD_PRESSURE, READING_NOT_SETTLED, TYPING_ERROR]
        : [FLUSH_INCOMPLETE, oxygenBelowCause(result), CELL_LIMITED, READING_NOT_SETTLED, TYPING_ERROR],
      action: `${checkTyped}${reviewAnalysis} ${CALIBRATION_NOTE} Assess the reading, flush, and gas using your training and the manufacturer's manual. ${REPLACE_SUSPECT_CELL}`,
    };
  }
  return {
    headline: `Possible cell problem: ${cell}`,
    detail,
    causes: high
      ? [LOW_IN_AIR, TYPING_ERROR_THIS_CELL]
      : [CELL_LIMITED, READING_NOT_SETTLED, MOISTURE_ON_CELL, TYPING_ERROR_THIS_CELL],
    action: `${checkTyped} Assess the discrepancy using your training and the manufacturer's manual. ${REPLACE_SUSPECT_CELL}`,
  };
}

function wholeSetMessage(flag: LinearityFlag, result: LinearityResult): FlagWords {
  const { ratio, side } = directionWords(flag.direction);
  const high = flag.direction === "high";
  const checkTyped = checkTypedFor([], result);
  const detail = `Every measured cell has an oxygen-to-air ratio ${ratio} the expected ratio for ${expectedOxygenPhrase(result)}. The median oxygen-to-air ratio is ${formatDeviation(flag.deviation)} ${side} the expected ratio. Threshold: ${formatPercent(flag.threshold)}.`;
  const reviewAnalysis =
    !high || (result.oxygenFraction.origin === "analyzed" && result.oxygenFraction.value < 1)
      ? " Review the oxygen analysis."
      : "";
  if (high) {
    return {
      headline: "Possible humidity, flush, or cell problem: all measured cells above expected",
      detail,
      causes: [HUMID_AIR_READINGS, ...oxygenAboveCause(result), MOISTURE_IN_AIR_READINGS, HEAD_PRESSURE, SET_NOT_SETTLED],
      action: `${checkTyped}${reviewAnalysis} ${CALIBRATION_NOTE} Assess the measured cells, flush, and gas using your training and the manufacturer's manual. ${REPLACE_SUSPECT_CELL}`,
    };
  }
  return {
    headline: "Possible flush, gas, or cell problem: all measured cells below expected",
    detail,
    causes: [FLUSH_INCOMPLETE, oxygenBelowCause(result), SET_NOT_SETTLED, EVERY_CELL_LIMITED],
    action: `${checkTyped}${reviewAnalysis} ${CALIBRATION_NOTE} Assess the measured cells, flush, and gas using your training and the manufacturer's manual. ${REPLACE_SUSPECT_CELL}`,
  };
}

function flagWords(flag: LinearityFlag, result: LinearityResult): FlagWords {
  const positions = flagPositions(flag);
  const cell = positions.length === 0 ? "A cell" : joinWith(positions.map(cellLabel), "and");
  switch (flag.kind) {
    case "ratio-outlier":
      return outlierMessage(flag, cell, positions, result);
    case "cells-disagree":
      return disagreeMessage(flag, positions, result);
    case "ratio-off-expected":
      return offExpectedMessage(flag, cell, positions, result);
    case "all-cells-off-expected":
      return wholeSetMessage(flag, result);
  }
}

/**
 * One flag in words. The result supplies what the flag alone does not carry: how many cells were
 * measured and the oxygen fraction the check used. Cells are named by position, so the wording is
 * the same whether or not the diver has registered cells.
 *
 * Every flag is an alert, whatever its kind. A ratio beyond its threshold is an out-of-range
 * state, and the action is the strongest the app gives. "Possible" qualifies the cause, not the
 * urgency.
 */
export function describeLinearityFlag(flag: LinearityFlag, result: LinearityResult): CellMessage {
  return { severity: "alert", causesTitle: CAUSES_TITLE, ...flagWords(flag, result) };
}

/**
 * Nominal sea-level PO2 figure from the oxygen fraction used, in bar, as text. Rounded down to a
 * tenth of a bar so the stated figure never rounds up past the nominal oxygen fraction. Only 100%
 * oxygen reads "1.0".
 */
export function checkReachBar(oxygenFraction: number): string {
  // A fraction that is not a number reads as 0, so the figure never overstates.
  const clamped = oxygenFraction > 0 ? Math.min(oxygenFraction, 1) : 0;
  return roundedText(exactDecimal(clamped), 0, 1, "down");
}

function scopeLine(measured: number): string {
  if (measured >= 3) return "Each measured cell was compared with the median of the measured cells and with the expected ratio.";
  if (measured === 2) {
    return "Two cells were measured. They were compared with each other and with the expected ratio. Two cells cannot show which one is off.";
  }
  return "One cell was measured. It was compared with the expected ratio only.";
}

/**
 * The coarse-readings note (documentation/cells.md, section 3.7). Rounding moves one cell's ratio
 * by up to the resolution, so it moves the gap between two cells by up to twice that. The note
 * appears when rounding alone could raise a flag: twice the resolution is above the between-cell
 * threshold, or the resolution is above the absolute one.
 */
function resolutionNote(resolution: number | undefined, thresholds: LinearityThresholds): Notice[] {
  if (resolution === undefined) return [];
  if (!(2 * resolution > thresholds.betweenCells || resolution > thresholds.absolute)) return [];
  const size = Number.isFinite(resolution)
    ? `by up to ${formatDeviation(resolution)}, and the gap between two cells by twice that`
    : "by any amount";
  return [
    {
      severity: "caution",
      text: `The readings as typed are coarse. Rounding alone can move a cell's ratio ${size}. At these thresholds that can raise a flag or hide one. Type the decimal when the display shows one. Where the controller's millivolt screen shows decimals and its calibration screen shows whole millivolts, read the millivolt screen; cell 3H is read on the HUD side when a millivolt display is fitted.`,
    },
  ];
}

export const INVALID_OXYGEN_NOTE: Notice = {
  severity: "caution",
  text: "The recorded oxygen cylinder analysis is invalid. The check needs a percentage above 0% and at most 100% to compare cells with an expected ratio.",
};

/** The result of one surface linearity check, in words. */
export function describeLinearityResult(result: LinearityResult): LinearityReport {
  const measured = inPositionOrder(result.ratios.map((ratio) => ratio.position));
  const notMeasured = inPositionOrder(result.notMeasured).filter((position) => !measured.includes(position));
  const notMeasuredLine =
    notMeasured.length === 0
      ? []
      : [
          `Not measured: ${joinWith(notMeasured.map(cellLabel), "and")}. A cell needs an air reading and an oxygen reading, both above zero and both from the same cell.`,
        ];

  // A reading the run recorded went unchecked: the headline then speaks for part of the set at most.
  const unflagged: MessageSeverity = notMeasured.length === 0 ? "note" : "caution";

  if (measured.length === 0) {
    return {
      severity: result.oxygenFraction.origin === "invalid" ? "caution" : unflagged,
      headline: "Not checked",
      summary: ["No cell position has a usable, comparable air and oxygen reading pair in this run.", ...notMeasuredLine],
      flags: [],
      notes: result.oxygenFraction.origin === "invalid" ? [INVALID_OXYGEN_NOTE, SURFACE_CHECK_NOTE] : [SURFACE_CHECK_NOTE],
    };
  }

  const flags = result.flags.map((flag) => describeLinearityFlag(flag, result));
  if (result.oxygenFraction.origin === "invalid") {
    return {
      severity: flags.length > 0 ? "alert" : "caution",
      headline: flags.length > 0 ? "Possible cell problem in the comparison between cells"
        : measured.length < 2 ? "Not checked" : "Only the comparison between cells ran",
      summary: [
        ...notMeasuredLine,
        ...(measured.length < 2 ? ["One cell was measured. There was no other cell to compare it with."] : [
          `Cells compared: ${joinWith(measured.map(cellLabel), "and")}. Threshold: ${formatPercent(result.thresholds.betweenCells)} between cells.`,
        ]),
      ],
      flags,
      notes: [INVALID_OXYGEN_NOTE, ...resolutionNote(result.resolution, result.thresholds), SURFACE_CHECK_NOTE],
    };
  }
  const reach = checkReachBar(result.oxygenFraction.value);
  const assumed = result.oxygenFraction.origin === "default" ? " (100% oxygen assumed)" : "";
  const headline =
    flags.length === 0
      ? `No flag up to ${reach} bar${assumed}`
      : `${flags.length.toString()} possible ${flags.length === 1 ? "problem" : "problems"} flagged`;

  const oxygenLine =
    result.oxygenFraction.origin === "analyzed"
      ? `Oxygen fraction used for the check: ${oxygenPercent(result)}, from the run's analysis.`
      : "No oxygen analysis was recorded in this run. The check assumed 100% oxygen.";
  const thresholdLine = `Thresholds: ${formatPercent(result.thresholds.betweenCells)} between cells, ${formatPercent(result.thresholds.absolute)} against the expected ratio.`;
  // A caution below 95% oxygen (markedly lower oxygen fraction); an informative note between 95% and under 100% explaining the downward rounding.
  const reachNote: Notice[] =
    result.oxygenFraction.value < 0.95
      ? [
          {
            severity: "caution",
            text: `The check used ${oxygenPercent(result)} oxygen (below 95%), so its nominal sea-level figure is shown rounded down to ${reach} bar. The actual oxygen pressure at the cells depends on the air pressure and is lower at altitude.`,
          },
        ]
      : result.oxygenFraction.value < 1
        ? [
            {
              severity: "note",
              text: `The check used ${oxygenPercent(result)} oxygen, so its nominal sea-level figure is shown rounded down to ${reach} bar. The actual oxygen pressure at the cells depends on the air pressure and is lower at altitude.`,
            },
          ]
        : [];
  return {
    severity: flags.length === 0 ? unflagged : "alert",
    headline,
    summary: [
      `Cells measured: ${joinWith(measured.map(cellLabel), "and")}.`,
      ...notMeasuredLine,
      oxygenLine,
      scopeLine(measured.length),
      thresholdLine,
    ],
    flags,
    notes: [...reachNote, ...resolutionNote(result.resolution, result.thresholds), SURFACE_CHECK_NOTE],
  };
}

/**
 * One cell position's check on that cell's own page (documentation/cells.md, section 7). A line
 * about one cell is never read as another cell's result or as the whole run's.
 */
export type CellCheckLine =
  /** The check did not measure this position: `POSITION_NOT_CHECKED`. */
  | { readonly kind: "not-checked"; readonly notice: Notice }
  /**
   * Each flag that concerns this position (`flagsForPosition`: a flag that names it, or a flag
   * about the whole set), in full and in the run's order: two flags with the same headline stay
   * two, each with its threshold, possible causes, and action.
   */
  | { readonly kind: "flags"; readonly flags: readonly CellMessage[] }
  /**
   * A measured position no flag concerns: the check's reach for that cell, naming it ("No flag for
   * Cell 3H up to 1.0 bar"), as a note. A flag on another cell stays on the run's own report.
   */
  | { readonly kind: "no-flag"; readonly notice: Notice };

export function describeCellCheck(result: LinearityResult, position: CellPosition): CellCheckLine {
  if (!result.ratios.some((ratio) => ratio.position === position)) return { kind: "not-checked", notice: POSITION_NOT_CHECKED };
  const flags = flagsForPosition(result, position).map((flag) => describeLinearityFlag(flag, result));
  if (flags.length > 0) return { kind: "flags", flags };
  if (result.oxygenFraction.origin === "invalid") return { kind: "not-checked", notice: INVALID_OXYGEN_NOTE };
  const assumed = result.oxygenFraction.origin === "default" ? " (100% oxygen assumed)" : "";
  return {
    kind: "no-flag",
    notice: { severity: "note", text: `No flag for ${cellLabel(position)} up to ${checkReachBar(result.oxygenFraction.value)} bar${assumed}` },
  };
}

/**
 * The caption for the reference band on a ratio chart: the expected ratio for an oxygen fraction,
 * and the absolute threshold around it.
 */
export function describeRatioBand(oxygenFraction: number, thresholds: LinearityThresholds): Notice {
  const expected = (oxygenFraction / OXYGEN_IN_AIR).toFixed(2);
  const percent = formatPercent(oxygenFraction);
  return {
    severity: "note",
    text: `The reference line and band are drawn for ${percent} oxygen: expected ratio ${expected}, plus or minus ${formatPercent(thresholds.absolute)}. A run on weaker oxygen is expected lower (its own caption shows how much lower its expected ratio sits), and whether it leaves the band depends on how much weaker the oxygen was. An invalid oxygen analysis leaves the expected ratio unavailable. A point inside the band is not a verdict on the cell.`,
  };
}
