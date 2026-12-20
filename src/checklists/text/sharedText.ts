/**
 * Wording shared by more than one list: the field wording for cells and battery voltages, and the
 * words for the marks on an added step and an added field. Original wording; the ranges are the
 * values the official Assembly list states.
 *
 * The four mark strings (`ADDED_STEP_MARK`, `ADDED_FIELD_MARK`, `ADDED_FIELD_NOTE`,
 * `ALL_FIELDS_ADDED_NOTE`) are alert wording, pinned by hash in src/engine/alertWording.ts. A
 * change to one raises `ALERT_WORDING_VERSION` and appends an entry there in the same change.
 */
import type { FieldText, ReadingGas } from "../types";

/**
 * The words for the mark on a step this project added: a step whose `origin` is "app", which the
 * official list for that generation does not have. A screen shows these words wherever it shows
 * such a step, followed by the step's `originNote`, which says where the step comes from. They are
 * the same in every text pack, because the mark is this app's statement, never the manufacturer's.
 */
export const ADDED_STEP_MARK = "Added by this app";

/**
 * The words for the mark on a field this project added: a field whose `origin` is "app", because
 * the official item has no blank for the value. They are the words of the step mark, so a diver
 * learns one phrase. A screen shows them on the field wherever it shows the field, unless every
 * field of the step is added and it shows `ALL_FIELDS_ADDED_NOTE` for the step. Like the step
 * mark, they are the same in every text pack.
 */
export const ADDED_FIELD_MARK = ADDED_STEP_MARK;

/** What the mark on a field means, for a screen that explains it beside the mark or on request. */
export const ADDED_FIELD_NOTE = "The manufacturer's checklist has no blank for this value.";

/**
 * One sentence for a step in which every field is added, shown once for the step in place of a
 * mark on each field. The step itself is the manufacturer's: only its fields are added.
 */
export const ALL_FIELDS_ADDED_NOTE =
  "Every field in this step is added by this app: the manufacturer's checklist has no blank for these values.";

const RANGE_BY_GAS: Readonly<Record<ReadingGas, string>> = {
  air: "10 to 14 mV for Analytical Industries cells.",
  oxygen: "50 to 62 mV for Analytical Industries cells.",
};

/**
 * An app addition. The cell check divides one reading by the other, and a reading typed in whole
 * millivolts is too coarse for it (documentation/cells.md, section 3.7).
 */
const TYPE_THE_DECIMAL = "Type the decimal when the display shows one.";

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
