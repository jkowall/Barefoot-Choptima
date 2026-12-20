/**
 * Wording shared by more than one list: the field wording for cells and battery voltages, the
 * re-verification wording for a loop test, and the words for the mark on an added step. Original
 * wording; the ranges are the values the official Assembly list states.
 */
import type { FieldText, ReadingGas } from "../types";

/**
 * The words for the mark on a step this project added: a step whose `origin` is "app", which the
 * official list for that generation does not have. A screen shows these words wherever it shows
 * such a step, followed by the step's `originNote`, which says where the step comes from. They are
 * the same in every text pack, because the mark is this app's statement, never the manufacturer's.
 */
export const ADDED_STEP_MARK = "Added by this app";

const RANGE_BY_GAS: Readonly<Record<ReadingGas, string>> = {
  air: "10 to 14 mV for Analytical Industries cells.",
  oxygen: "50 to 62 mV for Analytical Industries cells.",
};

/**
 * An app addition. The cell check divides one reading by the other, and a reading typed in whole
 * millivolts is too coarse for it (documentation/cells.md, section 3.7).
 */
const TYPE_THE_DECIMAL = "Type the decimal when the display shows one.";

/**
 * Re-verification wording for a loop test. A loop that held cannot be confirmed by looking, so the
 * diver confirms only when nothing has disturbed the unit, and otherwise runs the test again.
 */
export function loopTestReverify(since: string, runAgain: string): string {
  return `Looking at the unit cannot show that the loop still holds. Confirm only if the unit has not been moved, opened, or left unattended since ${since}. Otherwise reopen this step and ${runAgain}.`;
}

export function cellMillivoltText(gas: ReadingGas): Readonly<Record<string, FieldText>> {
  const range = `${RANGE_BY_GAS[gas]} ${TYPE_THE_DECIMAL}`;
  return {
    "cell-1-mv": { label: "Cell 1", hint: range },
    "cell-2-mv": { label: "Cell 2", hint: range },
    "cell-3c-mv": { label: "Cell 3C (controller)", hint: range },
    "cell-3h-mv": { label: "Cell 3H (HUD)", hint: `Optional. For a HUD-side display that shows millivolts. ${range}` },
  };
}

export const CELL_SLOW_RESPONSE_TEXT: Readonly<Record<string, FieldText>> = {
  "cell-1-slow": { label: "Cell 1 slow to respond" },
  "cell-2-slow": { label: "Cell 2 slow to respond" },
  "cell-3c-slow": { label: "Cell 3C slow to respond" },
  "cell-3h-slow": { label: "Cell 3H slow to respond" },
};

export const EXTERNAL_BATTERY_TEXT: FieldText = { label: "External battery", hint: "Minimum 7.6 V." };

export const INTERNAL_BATTERY_TEXT: FieldText = { label: "Internal battery", hint: "Minimum depends on the battery type." };
