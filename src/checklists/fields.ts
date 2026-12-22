/**
 * Field groups that more than one checklist records: cell millivolts and the two battery
 * voltages, and the slow-response marks of released lists. Building them in one place keeps the bindings, roles, ranges, and
 * marks of origin identical wherever they appear.
 *
 * Two marks of origin are set here, and they answer different questions:
 *
 * - A field's `origin` is "app" when the official item has no blank for the value. The official
 *   Assembly list has blanks for three cell readings in each gas and for both battery voltages.
 *   It has none for cell 3H or for a slow response, and the Survival and Post Dive lists have no
 *   blank at all.
 * - A range's `origin` is "manufacturer" only when the governing checklist prints that range for
 *   that reading (Assembly cells 1, 2, and 3C and Assembly external battery). On Survival, where
 *   the official list prints no ranges, this project applies the Assembly ranges (`origin: "app"`,
 *   `appliedFromAssembly: true`). On cell 3H, which no official list records, `origin` is "app"
 *   without `appliedFromAssembly`.
 */
import type { CellPosition, ExpectedRange, FieldDefinition, NumberField, ReadingGas, StepDefinition, ToggleField } from "./types";

const CELL_RANGE_CONDITION = "for Analytical Industries cells";
const EXTERNAL_BATTERY_CONDITION = "while the solenoid fires at Assembly step 5";

/**
 * Cell output in ambient air, as the official Assembly list prints it, for Analytical Industries
 * cells, beside the three readings it records.
 */
export const CELL_MV_IN_AIR: ExpectedRange = { min: 10, max: 14, origin: "manufacturer", condition: CELL_RANGE_CONDITION };

/**
 * Cell output in oxygen, as the official Assembly list prints it, for Analytical Industries cells,
 * beside the three readings it records.
 */
export const CELL_MV_IN_OXYGEN: ExpectedRange = { min: 50, max: 62, origin: "manufacturer", condition: CELL_RANGE_CONDITION };

/** The external battery minimum the official Assembly list prints. The internal battery has none. */
export const EXTERNAL_BATTERY_VOLTS: ExpectedRange = { min: 7.6, origin: "manufacturer", condition: EXTERNAL_BATTERY_CONDITION };

/**
 * The Assembly ranges applied by this app to the matching Survival readings. The official Survival
 * list prints no numbers; the Assembly list prints these ranges for cells 1, 2, and 3C and for the
 * external battery.
 */
export const SURVIVAL_CELL_MV_IN_AIR: ExpectedRange = { ...CELL_MV_IN_AIR, origin: "app", appliedFromAssembly: true };
export const SURVIVAL_CELL_MV_IN_OXYGEN: ExpectedRange = { ...CELL_MV_IN_OXYGEN, origin: "app", appliedFromAssembly: true };
export const SURVIVAL_EXTERNAL_BATTERY_VOLTS: ExpectedRange = { ...EXTERNAL_BATTERY_VOLTS, origin: "app", appliedFromAssembly: true };

/**
 * The same numbers on cell 3H. The official Assembly list records three readings, the ones the
 * controller shows, and prints its range for those. It prints none for cell 3H, which feeds the
 * HUD only. This project applies the range to that fourth cell, so here the range is the app's:
 * a flag on it must not credit the manufacturer's list with a range for this reading. The numbers
 * are taken from the two ranges above, so they cannot drift apart.
 */
export const CELL_3H_MV_IN_AIR: ExpectedRange = { ...CELL_MV_IN_AIR, origin: "app" };
export const CELL_3H_MV_IN_OXYGEN: ExpectedRange = { ...CELL_MV_IN_OXYGEN, origin: "app" };

/**
 * The controller shows cells 1, 2, and 3C, and the official list records three readings, so those
 * three are required. Cell 3H feeds the HUD only; it is optional, for a HUD-side display that
 * shows millivolts, and the official list has no blank for it.
 */
const CELL_POSITIONS: readonly {
  readonly position: CellPosition;
  readonly slug: string;
  readonly required: boolean;
  /** Whether the official Assembly list records a reading for this cell. */
  readonly recorded: boolean;
}[] = [
  { position: "1", slug: "cell-1", required: true, recorded: true },
  { position: "2", slug: "cell-2", required: true, recorded: true },
  { position: "3C", slug: "cell-3c", required: true, recorded: true },
  { position: "3H", slug: "cell-3h", required: false, recorded: false },
];

/** Marks a field as added by this project. A field of the manufacturer's carries no mark. */
const ADDED = { origin: "app" } as const;

/**
 * One millivolt field per cell position, bound to the gas the reading is taken in.
 *
 * `officialBlanks` says whether the official item has blanks for the readings it names. The
 * Assembly items do, for cells 1, 2, and 3C. The Survival items name the readings and have no
 * blank, so every field there is added. Cell 3H is added on every list, and its range is the
 * app's.
 */
export function cellMillivoltFields(gas: ReadingGas, officialBlanks = true): readonly NumberField[] {
  const printed =
    gas === "air"
      ? officialBlanks
        ? CELL_MV_IN_AIR
        : SURVIVAL_CELL_MV_IN_AIR
      : officialBlanks
        ? CELL_MV_IN_OXYGEN
        : SURVIVAL_CELL_MV_IN_OXYGEN;
  const applied = gas === "air" ? CELL_3H_MV_IN_AIR : CELL_3H_MV_IN_OXYGEN;
  return CELL_POSITIONS.map(({ position, slug, required, recorded }) => ({
    id: `${slug}-mv`,
    kind: "number",
    quantity: "millivolts",
    role: "cell-mv",
    required,
    expected: recorded ? printed : applied,
    cell: { position, gas },
    ...(recorded && officialBlanks ? {} : ADDED),
  }));
}

/**
 * One optional mark per cell position: the cell was slow to respond during the oxygen flush.
 * Added on every list: no official item has a blank for it. No current list has these marks: the
 * owner removed them on 22 December 2026. The released versions that had them still do
 * (`released.ts`), so a run made with one opens as it was run.
 */
export function cellSlowResponseFields(): readonly ToggleField[] {
  return CELL_POSITIONS.map(({ position, slug }) => ({
    id: `${slug}-slow`,
    kind: "toggle",
    role: "cell-slow-response",
    required: false,
    cell: { position, gas: "oxygen" },
    ...ADDED,
  }));
}

/** `added`: the official item has no blank for the voltage, as on Survival and Post Dive. */
export function externalBatteryField(required: boolean, expected?: ExpectedRange, added = false): NumberField {
  return {
    id: "external-volts",
    kind: "number",
    quantity: "volts",
    role: "battery-external-volts",
    required,
    ...(expected === undefined ? {} : { expected }),
    ...(added ? ADDED : {}),
  };
}

/**
 * No range: the official list says the internal minimum depends on the battery type.
 * `added`: the official item has no blank for the voltage, as on Survival and Post Dive.
 */
export function internalBatteryField(required: boolean, added = false): NumberField {
  return {
    id: "internal-volts",
    kind: "number",
    quantity: "volts",
    role: "battery-internal-volts",
    required,
    ...(added ? ADDED : {}),
  };
}

/** True for a field this project added: the official item has no blank for the value. */
export function isAddedField(field: FieldDefinition): boolean {
  return field.origin === "app";
}

/**
 * True when the step has fields and this project added every one of them. A screen then shows
 * `ALL_FIELDS_ADDED_NOTE` once for the step, in place of `ADDED_FIELD_MARK` on each field.
 */
export function allFieldsAdded(step: StepDefinition): boolean {
  return step.fields.length > 0 && step.fields.every(isAddedField);
}

/** A step that records nothing and has no timer. */
export function plainStep(id: string, officialNumber: number | null, reverifyOnResume = false): StepDefinition {
  return { id, officialNumber, fields: [], reverifyOnResume };
}
