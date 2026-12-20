/**
 * Field wording shared by the lists that record cells and battery voltages. Original wording; the
 * ranges are the values the official Assembly list states.
 */
import type { FieldText, ReadingGas } from "../types";

const RANGE_BY_GAS: Readonly<Record<ReadingGas, string>> = {
  air: "10 to 14 mV for Analytical Industries cells.",
  oxygen: "50 to 62 mV for Analytical Industries cells.",
};

export function cellMillivoltText(gas: ReadingGas): Readonly<Record<string, FieldText>> {
  const range = RANGE_BY_GAS[gas];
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
