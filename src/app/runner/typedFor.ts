/**
 * What the diver typed for a step, and for which cell each reading was typed. A reading describes
 * the cell that was in its position then, so it never stands for another one put there since: it is
 * typed again. Pure.
 */
import type { CellPosition, StepDefinition } from "../../checklists/types";
import type { FieldInput, PressureUnit } from "../../engine";
import type { StepDraft } from "../../storage";

/** What is typed and not recorded yet: the values by field and, for a cell's reading, the cell's id, empty when none was in service. */
export interface Typed {
  readonly values: Readonly<Record<string, FieldInput>>;
  readonly cells?: Readonly<Record<string, string>>;
}

/** What a stored draft holds of it. */
export function typedIn({ values, cells }: StepDraft): Typed {
  return { values, ...(cells === undefined ? {} : { cells }) };
}

type Installed = Readonly<Partial<Record<CellPosition, string>>>;

function positionOf(step: StepDefinition | undefined, fieldId: string): CellPosition | undefined {
  const field = step?.fields.find((candidate) => candidate.id === fieldId);
  return field !== undefined && "cell" in field ? field.cell?.position : undefined;
}

export interface StandingTyped extends Typed {
  /** The positions whose cell is another one than when its reading was typed. Their readings are not in `values`. */
  readonly replaced: readonly CellPosition[];
  /** The positions with a reading kept from before the cells were: which cell it is of is not known. Not in `values` either. */
  readonly unknown: readonly CellPosition[];
}

/** Whether anything is typed in it: an emptied field is no reading of a cell. */
function saysSomething(value: FieldInput): boolean {
  return value.kind !== "number" || value.raw.trim() !== "";
}

/** What of it still stands, with these cells in service. */
export function standingTyped(step: StepDefinition | undefined, typed: Typed | undefined, installed: Installed): StandingTyped {
  const values: Record<string, FieldInput> = {};
  const cells: Record<string, string> = {};
  const [replaced, unknown] = [new Set<CellPosition>(), new Set<CellPosition>()];
  for (const [fieldId, value] of Object.entries(typed?.values ?? {})) {
    const position = positionOf(step, fieldId);
    const cellId = typed?.cells?.[fieldId];
    if (position !== undefined && cellId !== (installed[position] ?? "") && saysSomething(value)) {
      (cellId === undefined ? unknown : replaced).add(position);
      continue;
    }
    values[fieldId] = value;
    if (cellId !== undefined) cells[fieldId] = cellId;
  }
  return { values, cells, replaced: [...replaced].sort(), unknown: [...unknown].sort() };
}

/** The same with one more value typed, now. */
export function withInput(step: StepDefinition | undefined, typed: Typed | undefined, installed: Installed, fieldId: string, value: FieldInput): Typed {
  const { values, cells = {} } = standingTyped(step, typed, installed);
  const position = positionOf(step, fieldId);
  const typedCells = position === undefined ? cells : { ...cells, [fieldId]: installed[position] ?? "" };
  return { values: { ...values, [fieldId]: value }, ...(Object.keys(typedCells).length === 0 ? {} : { cells: typedCells }) };
}

/**
 * What of the values typed in a step is in the run's pressure unit. A pressure typed before the run's
 * first one arrived from another device can be in the other: it is never converted, so it is typed
 * again. `other` is its unit then.
 */
export function inRunUnit(values: Typed["values"], unit: PressureUnit): { readonly values: Typed["values"]; readonly other?: PressureUnit } {
  const other = unit === "bar" ? "psi" : "bar";
  const kept = Object.entries(values).filter(([, value]) => !(value.kind === "number" && value.unit === other && saysSomething(value)));
  return kept.length === Object.keys(values).length ? { values } : { values: Object.fromEntries(kept), other };
}
