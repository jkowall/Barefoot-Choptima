/**
 * Values, conditions, visibility, and applicability (documentation/engine.md, section 6). Pure.
 */
import type { ChecklistDefinition, Condition, FieldDefinition, StepDefinition } from "../checklists/types";
import type { NumberUnit, RecordedValue, RunState } from "./types";
import type { Result } from "./result";
import { findStep } from "./content";

/** A value as the diver entered it for one field, before it is recorded. */
export type FieldInput =
  | { readonly kind: "number"; readonly raw: string; readonly unit: NumberUnit }
  | { readonly kind: "choice"; readonly option: string }
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "toggle"; readonly on: boolean };

/** The step being completed and the values in the command's input (rule 6.5). */
export interface CurrentInput {
  readonly stepId: string;
  readonly values: Readonly<Record<string, FieldInput>>;
}

const DECIMAL_PATTERN = /^-?(?:[0-9]+(?:[.,][0-9]*)?|[.,][0-9]+)$/;

/**
 * Rule 6.2: an optional leading `-`, ASCII digits, and at most one decimal separator (`.` or `,`),
 * with at least one digit. No exponents, thousands separators, units, or spaces anywhere: callers
 * trim surrounding whitespace first (rule 6.1). A string too long to give a finite number is
 * rejected, because it cannot be compared with a range.
 */
export function parseDecimal(raw: string): Result<number, { readonly code: "invalid-number" }> {
  if (!DECIMAL_PATTERN.test(raw)) return { ok: false, error: { code: "invalid-number" } };
  const value = Number(raw.replace(",", "."));
  if (!Number.isFinite(value)) return { ok: false, error: { code: "invalid-number" } };
  return { ok: true, value };
}

function heldOption(value: RecordedValue | FieldInput | undefined): string | undefined {
  return value !== undefined && value.kind === "choice" ? value.option : undefined;
}

/**
 * Rule 6.5: true when the named choice field currently holds the named option. A field in the step
 * being completed reads the command's input; any other step reads its standing completion, and a
 * step that is not completed holds no value.
 */
export function conditionHolds(condition: Condition, state: RunState, current?: CurrentInput): boolean {
  if (current !== undefined && condition.stepId === current.stepId) {
    return heldOption(current.values[condition.fieldId]) === condition.equals;
  }
  const step = state.steps[condition.stepId];
  if (step === undefined || step.status !== "completed") return false;
  return heldOption(step.values[condition.fieldId]) === condition.equals;
}

/** Rule 6.6: a field is visible when it has no `visibleWhen` or its condition holds. */
export function fieldVisible(field: FieldDefinition, state: RunState, current?: CurrentInput): boolean {
  return field.visibleWhen === undefined || conditionHolds(field.visibleWhen, state, current);
}

/** Rule 6.6: whether the run's section scope covers a section. No scope covers every section. */
export function sectionInScope(state: RunState, sectionId: string): boolean {
  return state.sectionIds === undefined || state.sectionIds.includes(sectionId);
}

/**
 * Rule 6.6: a step applies when its section is in the run's scope and it has no `appliesWhen` or
 * its condition holds. A step that is not in the definition does not apply.
 */
export function stepApplies(
  definition: ChecklistDefinition,
  step: StepDefinition,
  state: RunState,
  current?: CurrentInput,
): boolean {
  const located = findStep(definition, step.id);
  if (located === undefined || !sectionInScope(state, located.sectionId)) return false;
  return step.appliesWhen === undefined || conditionHolds(step.appliesWhen, state, current);
}
