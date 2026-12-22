/**
 * Range flag wording: the words a diver reads when a typed value is outside the expected range
 * of its field.
 *
 * Pure functions over the engine's `RangeFlag` (./views) and the content's `ExpectedRange`.
 * Screens show these strings as they are and add no interpretation of their own.
 *
 * Rules every string here follows:
 * - It states the fact (below or above), the range, where the range comes from, and that the
 *   value is recorded as typed. A range never blocks a step and never alters a value.
 * - Where the range comes from is the content's own statement (`ExpectedRange.origin`): the
 *   manufacturer's Assembly checklist prints it for this reading, or this app applies it.
 * - It does not say what the value means for the unit, calls nothing failed, and gives no
 *   instruction. What a reading calls for stays with the manufacturer's manual.
 * - The numbers are the content's own. They are joined with the unit and are never rounded,
 *   padded, or converted. The typed value is not repeated: the screen shows it beside the line.
 * - The severity is always "alert". A value outside its range is one of the states AGENTS.md
 *   keeps red for. A screen shows the line in the treatment the severity names and never picks
 *   one itself.
 *
 * Changing any wording or severity here is a content change: it needs the owner's proofread
 * before release. The strings are listed in documentation/checklist-content.md, section 7.1.
 *
 * Every string and severity here is pinned by hash in src/engine/alertWording.ts, templates
 * included. The pin is append-only: a change raises `ALERT_WORDING_VERSION` and appends an entry
 * there in the same change. A run does not record that version. A past run's range flags are
 * worked out again from its recorded values and are shown in the current words.
 */
import type { ExpectedRange } from "../checklists/types";
import type { MessageSeverity } from "./cells/messages";
import type { NumberUnit } from "./types";
import type { RangeFlag } from "./views";

/** The words for one value outside its expected range. Both lines are shown under `severity`. */
export interface RangeFlagMessage {
  /** Always "alert". */
  readonly severity: MessageSeverity;
  /** The full line: beside the field, and wherever a recorded value is listed with its flag. */
  readonly full: string;
  /**
   * The short line, for a row in a list of steps. The screen puts the field's label before it.
   * It has no colon and no closing period, so it reads after a label and a colon, and keeps the
   * range's condition and where it comes from beside the numbers.
   */
  readonly short: string;
}

/**
 * Where a range comes from, in the words that follow the range in the full line.
 *
 * - `origin: "manufacturer"` means the governing checklist itself prints this range for this
 *   reading (the Assembly checklist: cells 1, 2, and 3C in air and oxygen, and external battery).
 * - `origin: "app"` with `appliedFromAssembly: true` means the governing checklist (Survival)
 *   prints no range, and this app applies the range printed on the manufacturer's Assembly
 *   checklist for that reading.
 * - `origin: "app"` without `appliedFromAssembly` means no official checklist prints a range for
 *   this reading (cell 3H), and this app applies it.
 */
function originPhrase(range: ExpectedRange): string {
  if (range.origin === "manufacturer") return "from the manufacturer's Assembly checklist";
  if (range.appliedFromAssembly === true) {
    return "from the manufacturer's Assembly checklist and applied to this Quick check reading by this app";
  }
  return "applied to this reading by this app, not by the manufacturer";
}

function shortOriginPhrase(range: ExpectedRange): string {
  if (range.origin === "manufacturer") return "manufacturer's Assembly checklist";
  if (range.appliedFromAssembly === true) return "manufacturer's Assembly checklist, applied to the Quick check by this app";
  return "applied by this app, not the manufacturer";
}

/** A range never alters or blocks a typed value, during entry or once stored. */
const RECORDED_AS_TYPED = "Typed values are kept as written, without rounding or conversion.";

/**
 * The range alone: "10 to 14 mV", "at least 7.6 V", or "at most 62 mV". The numbers are written
 * as the content holds them, with one space before the unit.
 *
 * A range with no bound gives an empty string, because there is no range to state. No content
 * has one, and a test holds that.
 */
export function describeRange(range: ExpectedRange, unit: NumberUnit): string {
  const { min, max } = range;
  if (min !== undefined && max !== undefined) return `${String(min)} to ${String(max)} ${unit}`;
  if (min !== undefined) return `at least ${String(min)} ${unit}`;
  if (max !== undefined) return `at most ${String(max)} ${unit}`;
  return "";
}

/**
 * The words for a range flag. `unit` is the unit the value was recorded in.
 *
 * The engine raises a flag only against a bound, so a flag's range always has one. If a range
 * with no bound ever reached this function, the lines would state the fact alone, without a
 * range or an origin.
 */
export function describeRangeFlag(flag: RangeFlag, unit: NumberUnit): RangeFlagMessage {
  const fact = `${flag.direction === "below" ? "Below" : "Above"} the expected range`;
  const range = describeRange(flag.range, unit);
  if (range === "") return { severity: "alert", full: `${fact}. ${RECORDED_AS_TYPED}`, short: fact };
  const condition = flag.range.condition === undefined ? "" : ` (${flag.range.condition})`;
  const shortParts = [range, ...(flag.range.condition === undefined ? [] : [flag.range.condition]), shortOriginPhrase(flag.range)];
  return {
    severity: "alert",
    full: `${fact}: ${range}${condition}, ${originPhrase(flag.range)}. ${RECORDED_AS_TYPED}`,
    short: `${fact} (${shortParts.join("; ")})`,
  };
}
