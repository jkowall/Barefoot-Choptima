/**
 * Field groups that more than one checklist records: cell millivolts, the slow-response marks, and
 * the two battery voltages. Building them in one place keeps the bindings, roles, and manufacturer
 * ranges identical wherever they appear.
 */
import type { CellPosition, ExpectedRange, NumberField, ReadingGas, StepDefinition, ToggleField } from "./types";

/** Cell output in ambient air, as the official Assembly list states it for Analytical Industries cells. */
export const CELL_MV_IN_AIR: ExpectedRange = { min: 10, max: 14, origin: "manufacturer" };

/** Cell output in oxygen, as the official Assembly list states it for Analytical Industries cells. */
export const CELL_MV_IN_OXYGEN: ExpectedRange = { min: 50, max: 62, origin: "manufacturer" };

/** The external battery minimum the official Assembly list states. The internal battery has none. */
export const EXTERNAL_BATTERY_VOLTS: ExpectedRange = { min: 7.6, origin: "manufacturer" };

/**
 * The controller shows cells 1, 2, and 3C, and the official list records three readings, so those
 * three are required. Cell 3H feeds the HUD only; it is optional, for a HUD-side display that
 * shows millivolts.
 */
const CELL_POSITIONS: readonly { readonly position: CellPosition; readonly slug: string; readonly required: boolean }[] = [
  { position: "1", slug: "cell-1", required: true },
  { position: "2", slug: "cell-2", required: true },
  { position: "3C", slug: "cell-3c", required: true },
  { position: "3H", slug: "cell-3h", required: false },
];

/** One millivolt field per cell position, bound to the gas the reading is taken in. */
export function cellMillivoltFields(gas: ReadingGas): readonly NumberField[] {
  const expected = gas === "air" ? CELL_MV_IN_AIR : CELL_MV_IN_OXYGEN;
  return CELL_POSITIONS.map(({ position, slug, required }) => ({
    id: `${slug}-mv`,
    kind: "number",
    quantity: "millivolts",
    role: "cell-mv",
    required,
    expected,
    cell: { position, gas },
  }));
}

/** One optional mark per cell position: the cell was slow to respond during the oxygen flush. */
export function cellSlowResponseFields(): readonly ToggleField[] {
  return CELL_POSITIONS.map(({ position, slug }) => ({
    id: `${slug}-slow`,
    kind: "toggle",
    role: "cell-slow-response",
    required: false,
    cell: { position, gas: "oxygen" },
  }));
}

export function externalBatteryField(required: boolean, expected?: ExpectedRange): NumberField {
  return {
    id: "external-volts",
    kind: "number",
    quantity: "volts",
    role: "battery-external-volts",
    required,
    ...(expected === undefined ? {} : { expected }),
  };
}

/** No range: the official list says the internal minimum depends on the battery type. */
export function internalBatteryField(required: boolean): NumberField {
  return { id: "internal-volts", kind: "number", quantity: "volts", role: "battery-internal-volts", required };
}

/** A step that records nothing and has no timer. */
export function plainStep(id: string, officialNumber: number | null, reverifyOnResume = false): StepDefinition {
  return { id, officialNumber, fields: [], reverifyOnResume };
}
