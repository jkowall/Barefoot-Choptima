/** Lookups over a checklist definition, and the content validity check of rule 6.7. Pure. */
import type { ChecklistDefinition, ChecklistText, Condition, StepDefinition, StepText } from "../checklists/types";

export interface LocatedStep {
  readonly step: StepDefinition;
  readonly sectionId: string;
  /** Position in the checklist's official order, from 0. */
  readonly index: number;
}

/** Every step in official order, with the section it belongs to. */
export function allSteps(definition: ChecklistDefinition): readonly LocatedStep[] {
  return definition.sections
    .flatMap((section) => section.steps.map((step) => ({ step, sectionId: section.id })))
    .map((located, index) => ({ ...located, index }));
}

export function findStep(definition: ChecklistDefinition, stepId: string): LocatedStep | undefined {
  return allSteps(definition).find((located) => located.step.id === stepId);
}

/**
 * The other steps a step depends on through a condition: its `appliesWhen`, a field's
 * `visibleWhen`, or a text variant (rule 5.10). Sorted and without duplicates.
 */
export function stepDependencies(step: StepDefinition, text: StepText | undefined): readonly string[] {
  const ids = new Set<string>();
  if (step.appliesWhen !== undefined) ids.add(step.appliesWhen.stepId);
  for (const field of step.fields) if (field.visibleWhen !== undefined) ids.add(field.visibleWhen.stepId);
  for (const variant of text?.variants ?? []) ids.add(variant.when.stepId);
  ids.delete(step.id);
  return [...ids].sort();
}

/** Where a condition sits: a step's `appliesWhen`, a field's `visibleWhen`, or a text variant. */
export type ConditionSite =
  | { readonly kind: "appliesWhen"; readonly stepId: string }
  | { readonly kind: "visibleWhen"; readonly stepId: string; readonly fieldId: string }
  | { readonly kind: "variant"; readonly stepId: string; readonly variantIndex: number };

export type DefinitionViolation =
  | { readonly code: "duplicate-section-id"; readonly sectionId: string }
  | { readonly code: "duplicate-step-id"; readonly stepId: string }
  | { readonly code: "duplicate-field-id"; readonly stepId: string; readonly fieldId: string }
  | { readonly code: "condition-unknown-step"; readonly site: ConditionSite; readonly condition: Condition }
  | { readonly code: "condition-unknown-field"; readonly site: ConditionSite; readonly condition: Condition }
  | { readonly code: "condition-not-choice"; readonly site: ConditionSite; readonly condition: Condition }
  | { readonly code: "condition-unknown-option"; readonly site: ConditionSite; readonly condition: Condition }
  /** The condition names a later step, or (for `appliesWhen`) its own step. */
  | { readonly code: "condition-out-of-order"; readonly site: ConditionSite; readonly condition: Condition }
  | { readonly code: "text-unknown-step"; readonly stepId: string }
  /** A pressure field with an expected range: a range has no unit. */
  | { readonly code: "pressure-range"; readonly stepId: string; readonly fieldId: string }
  | { readonly code: "reverify-until-unmarked"; readonly stepId: string }
  /** `reverifyUntil` names no step, or a step that is not later in the checklist. */
  | { readonly code: "reverify-until-not-later"; readonly stepId: string; readonly target: string }
  /** `reverifyRequiresRedo` on a step that is not marked `reverifyOnResume`. */
  | { readonly code: "reverify-redo-unmarked"; readonly stepId: string }
  /** A `redoSequence` with fewer than two steps. */
  | { readonly code: "redo-sequence-too-short" }
  /** A `redoSequence` entry that names no step of the checklist. */
  | { readonly code: "redo-sequence-unknown-step"; readonly stepId: string }
  /** A `redoSequence` entry that is not later in the checklist than the entry before it (a repeat included). */
  | { readonly code: "redo-sequence-out-of-order"; readonly stepId: string }
  /** `redoReopensLaterSteps` on a checklist that declares no `redoSequence`. */
  | { readonly code: "redo-later-without-sequence" }
  | { readonly code: "text-missing-step"; readonly stepId: string }
  | { readonly code: "text-missing-action"; readonly stepId: string }
  | { readonly code: "text-missing-field-label"; readonly stepId: string; readonly fieldId: string }
  | { readonly code: "text-missing-option-label"; readonly stepId: string; readonly fieldId: string; readonly option: string }
  | { readonly code: "text-missing-reverify"; readonly stepId: string }
  | { readonly code: "text-missing-timer-label"; readonly stepId: string }
  /** A step this project added (`origin` "app") that carries an official number. */
  | { readonly code: "added-step-official-number"; readonly stepId: string }
  /** A step this project added whose text has no `originNote`. */
  | { readonly code: "text-missing-origin-note"; readonly stepId: string };

function blank(value: string | undefined): boolean {
  return value === undefined || value.trim() === "";
}

/** Rule 6.7, text layer: every step, field, and option has its words. */
function checkStepText(step: StepDefinition, text: StepText | undefined): readonly DefinitionViolation[] {
  if (text === undefined) return [{ code: "text-missing-step", stepId: step.id }];
  const violations: DefinitionViolation[] = [];
  if (blank(text.action)) violations.push({ code: "text-missing-action", stepId: step.id });
  for (const field of step.fields) {
    const fieldText = text.fields?.[field.id];
    if (blank(fieldText?.label)) violations.push({ code: "text-missing-field-label", stepId: step.id, fieldId: field.id });
    if (field.kind !== "choice") continue;
    for (const option of field.options) {
      if (blank(fieldText?.options?.[option])) violations.push({ code: "text-missing-option-label", stepId: step.id, fieldId: field.id, option });
    }
  }
  if (step.reverifyOnResume && blank(text.reverify)) violations.push({ code: "text-missing-reverify", stepId: step.id });
  if (step.timer !== undefined && blank(text.timerLabel)) violations.push({ code: "text-missing-timer-label", stepId: step.id });
  if (step.origin === "app" && blank(text.originNote)) violations.push({ code: "text-missing-origin-note", stepId: step.id });
  return violations;
}

function duplicates(ids: readonly string[]): readonly string[] {
  return [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))];
}

function checkCondition(
  steps: readonly LocatedStep[],
  owner: LocatedStep,
  site: ConditionSite,
  condition: Condition,
): DefinitionViolation | undefined {
  const target = steps.find((located) => located.step.id === condition.stepId);
  if (target === undefined) return { code: "condition-unknown-step", site, condition };
  const field = target.step.fields.find((candidate) => candidate.id === condition.fieldId);
  if (field === undefined) return { code: "condition-unknown-field", site, condition };
  if (field.kind !== "choice") return { code: "condition-not-choice", site, condition };
  if (!field.options.includes(condition.equals)) return { code: "condition-unknown-option", site, condition };
  const sameStepAllowed = site.kind !== "appliesWhen";
  const inOrder = target.index < owner.index || (sameStepAllowed && target.index === owner.index);
  return inOrder ? undefined : { code: "condition-out-of-order", site, condition };
}

/**
 * Rule 6.7: every violation in a definition and its text. Conditions must name a choice field and
 * one of its options, in the same step (field `visibleWhen` and text variants only) or an earlier
 * step; `appliesWhen` never names its own step. A pressure field has no expected range.
 * `reverifyUntil` sits on a marked step and names a later step. The text gives every step an action,
 * every field and choice option a label, every marked step a `reverify` text, and every timed step a
 * `timerLabel`. A step this project added carries no official number, and its text has an
 * `originNote`. `reverifyRequiresRedo` sits on a marked step. A `redoSequence` names at least two
 * steps of the checklist, each later than the one before, and `redoReopensLaterSteps` comes only with
 * one (rule 8.7). Duplicate ids are listed, and
 * so is text for a step the definition does not have. An empty list means valid.
 */
export function checkDefinition(definition: ChecklistDefinition, text: ChecklistText): readonly DefinitionViolation[] {
  const steps = allSteps(definition);
  const violations: DefinitionViolation[] = [];
  const add = (violation: DefinitionViolation | undefined) => {
    if (violation !== undefined) violations.push(violation);
  };
  for (const sectionId of duplicates(definition.sections.map((section) => section.id))) {
    add({ code: "duplicate-section-id", sectionId });
  }
  for (const stepId of duplicates(steps.map((located) => located.step.id))) add({ code: "duplicate-step-id", stepId });
  for (const owner of steps) {
    const step = owner.step;
    for (const fieldId of duplicates(step.fields.map((field) => field.id))) add({ code: "duplicate-field-id", stepId: step.id, fieldId });
    for (const field of step.fields) {
      if (field.kind === "number" && field.quantity === "pressure" && field.expected !== undefined) {
        add({ code: "pressure-range", stepId: step.id, fieldId: field.id });
      }
    }
    if (step.origin === "app" && step.officialNumber !== null) add({ code: "added-step-official-number", stepId: step.id });
    if (step.reverifyUntil !== undefined) {
      const target = step.reverifyUntil;
      if (!step.reverifyOnResume) add({ code: "reverify-until-unmarked", stepId: step.id });
      const later = steps.find((located) => located.step.id === target);
      if (later === undefined || later.index <= owner.index) add({ code: "reverify-until-not-later", stepId: step.id, target });
    }
    if (step.reverifyRequiresRedo === true && !step.reverifyOnResume) add({ code: "reverify-redo-unmarked", stepId: step.id });
    for (const violation of checkStepText(step, text.steps[step.id])) add(violation);
    if (step.appliesWhen !== undefined) add(checkCondition(steps, owner, { kind: "appliesWhen", stepId: step.id }, step.appliesWhen));
    for (const field of step.fields) {
      if (field.visibleWhen === undefined) continue;
      add(checkCondition(steps, owner, { kind: "visibleWhen", stepId: step.id, fieldId: field.id }, field.visibleWhen));
    }
  }
  if (definition.redoReopensLaterSteps === true && definition.redoSequence === undefined) add({ code: "redo-later-without-sequence" });
  if (definition.redoSequence !== undefined) {
    if (definition.redoSequence.length < 2) add({ code: "redo-sequence-too-short" });
    let previous = -1;
    for (const stepId of definition.redoSequence) {
      const located = steps.find((candidate) => candidate.step.id === stepId);
      if (located === undefined) {
        add({ code: "redo-sequence-unknown-step", stepId });
        continue;
      }
      if (located.index <= previous) add({ code: "redo-sequence-out-of-order", stepId });
      previous = Math.max(previous, located.index);
    }
  }
  for (const [stepId, stepText] of Object.entries(text.steps)) {
    const owner = steps.find((located) => located.step.id === stepId);
    if (owner === undefined) {
      add({ code: "text-unknown-step", stepId });
      continue;
    }
    (stepText.variants ?? []).forEach((variant, variantIndex) => {
      add(checkCondition(steps, owner, { kind: "variant", stepId, variantIndex }, variant.when));
    });
  }
  return violations;
}
