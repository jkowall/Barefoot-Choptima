import { describe, expect, it } from "vitest";
import type { ChecklistDefinition, ChecklistText, StepDefinition, StepText } from "../checklists/types";
import { allSteps, checkDefinition } from "./content";
import { checklistText, definition } from "./testing/fixtures";

function withSteps(steps: readonly StepDefinition[], extraSections: ChecklistDefinition["sections"] = []): ChecklistDefinition {
  return { ...definition, sections: [{ id: "s1", origin: "app", steps }, ...extraSections] };
}

/** Complete text for every step of a definition, so a test sees only the violations it sets up. */
function fullText(def: ChecklistDefinition, overrides: Readonly<Record<string, StepText>> = {}): ChecklistText {
  const steps: Record<string, StepText> = {};
  for (const { step } of allSteps(def)) {
    const fields: Record<string, { label: string; options?: Record<string, string> }> = {};
    for (const field of step.fields) {
      fields[field.id] = field.kind === "choice" ? { label: field.id, options: Object.fromEntries(field.options.map((o) => [o, o])) } : { label: field.id };
    }
    steps[step.id] = {
      action: `Do ${step.id}.`,
      fields,
      ...(step.reverifyOnResume ? { reverify: "Still so." } : {}),
      ...(step.timer === undefined ? {} : { timerLabel: "Timer" }),
      ...(step.origin === "app" ? { originNote: "Added by this project." } : {}),
    };
  }
  return { ...checklistText, steps: { ...steps, ...overrides } };
}

const choiceStep: StepDefinition = {
  id: "a",
  officialNumber: 1,
  reverifyOnResume: false,
  fields: [
    { id: "pick", kind: "choice", required: true, options: ["x", "y"] },
    { id: "n", kind: "number", quantity: "volts", required: false },
  ],
};

describe("checkDefinition", () => {
  it("6.7 the synthetic fixture is valid", () => {
    expect(checkDefinition(definition, checklistText)).toEqual([]);
  });

  it("6.7 a condition must name an existing step, a choice field, and one of its options", () => {
    const later: StepDefinition = {
      id: "b",
      officialNumber: 2,
      reverifyOnResume: false,
      fields: [
        { id: "f1", kind: "toggle", required: false, visibleWhen: { stepId: "ghost", fieldId: "pick", equals: "x" } },
        { id: "f2", kind: "toggle", required: false, visibleWhen: { stepId: "a", fieldId: "ghost", equals: "x" } },
        { id: "f3", kind: "toggle", required: false, visibleWhen: { stepId: "a", fieldId: "n", equals: "x" } },
        { id: "f4", kind: "toggle", required: false, visibleWhen: { stepId: "a", fieldId: "pick", equals: "z" } },
      ],
    };
    const def = withSteps([choiceStep, later]);
    expect(checkDefinition(def, fullText(def)).map((v) => v.code)).toEqual([
      "condition-unknown-step",
      "condition-unknown-field",
      "condition-not-choice",
      "condition-unknown-option",
    ]);
  });

  it("6.7 visibleWhen and variants may name the same or an earlier step; appliesWhen only an earlier one", () => {
    const sameStepVisible: StepDefinition = {
      ...choiceStep,
      fields: [...choiceStep.fields, { id: "dep", kind: "toggle", required: false, visibleWhen: { stepId: "a", fieldId: "pick", equals: "x" } }],
    };
    const later: StepDefinition = { id: "b", officialNumber: 2, reverifyOnResume: false, fields: [], appliesWhen: { stepId: "a", fieldId: "pick", equals: "y" } };
    const ok = withSteps([sameStepVisible, later]);
    const variantText = fullText(ok, { a: { ...fullText(ok).steps["a"], action: "A", variants: [{ when: { stepId: "a", fieldId: "pick", equals: "x" }, action: "A2" }] } });
    expect(checkDefinition(ok, variantText)).toEqual([]);

    const selfApplies = withSteps([{ ...choiceStep, appliesWhen: { stepId: "a", fieldId: "pick", equals: "x" } }]);
    expect(checkDefinition(selfApplies, fullText(selfApplies))).toEqual([
      { code: "condition-out-of-order", site: { kind: "appliesWhen", stepId: "a" }, condition: { stepId: "a", fieldId: "pick", equals: "x" } },
    ]);

    const forward: StepDefinition = { id: "first", officialNumber: 0, reverifyOnResume: false, fields: [], appliesWhen: { stepId: "a", fieldId: "pick", equals: "x" } };
    const forwardDef = withSteps([forward, choiceStep]);
    const forwardText = fullText(forwardDef, { first: { action: "F", variants: [{ when: { stepId: "a", fieldId: "pick", equals: "y" }, action: "G" }] } });
    expect(checkDefinition(forwardDef, forwardText).map((v) => [v.code, "site" in v ? v.site.kind : ""])).toEqual([
      ["condition-out-of-order", "appliesWhen"],
      ["condition-out-of-order", "variant"],
    ]);
  });

  it("6.7 reports duplicate section, step, and field ids, and text for an unknown step", () => {
    const dupFields: StepDefinition = { ...choiceStep, fields: [...choiceStep.fields, { id: "n", kind: "toggle", required: false }] };
    const def = withSteps([dupFields, { ...choiceStep }], [{ id: "s1", origin: "app", steps: [] }]);
    const text = fullText(def, { ghost: { action: "Boo" } });
    expect(checkDefinition(def, text)).toEqual([
      { code: "duplicate-section-id", sectionId: "s1" },
      { code: "duplicate-step-id", stepId: "a" },
      { code: "duplicate-field-id", stepId: "a", fieldId: "n" },
      { code: "text-unknown-step", stepId: "ghost" },
    ]);
  });

  it("6.7 a step this project added carries no official number, and its text has an originNote", () => {
    const def = withSteps([
      { id: "added", officialNumber: null, origin: "app", reverifyOnResume: false, fields: [] },
      { id: "numbered", officialNumber: 7, origin: "app", reverifyOnResume: false, fields: [] },
      { id: "official", officialNumber: 8, origin: "manufacturer", reverifyOnResume: false, fields: [] },
      { id: "plain", officialNumber: null, reverifyOnResume: false, fields: [] },
    ]);
    expect(checkDefinition(def, fullText(def))).toEqual([{ code: "added-step-official-number", stepId: "numbered" }]);
    const noNote = fullText(def, { added: { action: "Do it." }, numbered: { action: "Do it.", originNote: "  " } });
    expect(checkDefinition(def, noNote)).toEqual([
      { code: "text-missing-origin-note", stepId: "added" },
      { code: "added-step-official-number", stepId: "numbered" },
      { code: "text-missing-origin-note", stepId: "numbered" },
    ]);
  });

  it("6.7 reports an expected range on a pressure field", () => {
    const def = withSteps([
      { id: "p", officialNumber: 1, reverifyOnResume: false, fields: [{ id: "o2", kind: "number", quantity: "pressure", required: true, expected: { min: 1, origin: "app" } }] },
    ]);
    expect(checkDefinition(def, fullText(def))).toEqual([{ code: "pressure-range", stepId: "p", fieldId: "o2" }]);
  });

  it("6.7 reverifyUntil sits only on a marked step and names a later step of the same checklist", () => {
    const steps: StepDefinition[] = [
      { id: "a", officialNumber: 1, reverifyOnResume: true, reverifyUntil: "c", fields: [] },
      { id: "b", officialNumber: 2, reverifyOnResume: false, reverifyUntil: "c", fields: [] },
      { id: "c", officialNumber: 3, reverifyOnResume: true, reverifyUntil: "a", fields: [] },
      { id: "d", officialNumber: 4, reverifyOnResume: true, reverifyUntil: "elsewhere", fields: [] },
      { id: "e", officialNumber: 5, reverifyOnResume: true, reverifyUntil: "e", fields: [] },
    ];
    const def = withSteps(steps);
    expect(checkDefinition(def, fullText(def))).toEqual([
      { code: "reverify-until-unmarked", stepId: "b" },
      { code: "reverify-until-not-later", stepId: "c", target: "a" },
      { code: "reverify-until-not-later", stepId: "d", target: "elsewhere" },
      { code: "reverify-until-not-later", stepId: "e", target: "e" },
    ]);
  });

  it("6.7 and 8.7 reverifyRequiresRedo sits on a marked step; a redoSequence names two or more steps, each later than the one before; redoReopensLaterSteps needs one", () => {
    const steps: StepDefinition[] = [
      { id: "a", officialNumber: 1, reverifyOnResume: true, reverifyRequiresRedo: true, fields: [] },
      { id: "b", officialNumber: 2, reverifyOnResume: false, reverifyRequiresRedo: true, fields: [] },
      { id: "c", officialNumber: 3, reverifyOnResume: false, fields: [] },
    ];
    const valid = { ...withSteps(steps), redoSequence: ["a", "b", "c"] };
    expect(checkDefinition(valid, fullText(valid))).toEqual([{ code: "reverify-redo-unmarked", stepId: "b" }]);
    const bad = { ...withSteps(steps), redoSequence: ["b", "a", "elsewhere", "c", "c"] };
    expect(checkDefinition(bad, fullText(bad))).toEqual([
      { code: "reverify-redo-unmarked", stepId: "b" },
      { code: "redo-sequence-out-of-order", stepId: "a" },
      { code: "redo-sequence-unknown-step", stepId: "elsewhere" },
      { code: "redo-sequence-out-of-order", stepId: "c" },
    ]);
    const short = { ...withSteps(steps), redoSequence: ["a"] };
    expect(checkDefinition(short, fullText(short))).toEqual([{ code: "reverify-redo-unmarked", stepId: "b" }, { code: "redo-sequence-too-short" }]);
    // `redoReopensLaterSteps` comes only with a sequence.
    const later = { ...withSteps(steps), redoSequence: ["a", "b"], redoReopensLaterSteps: true };
    expect(checkDefinition(later, fullText(later))).toEqual([{ code: "reverify-redo-unmarked", stepId: "b" }]);
    const alone = { ...withSteps(steps), redoReopensLaterSteps: true };
    expect(checkDefinition(alone, fullText(alone))).toEqual([{ code: "reverify-redo-unmarked", stepId: "b" }, { code: "redo-later-without-sequence" }]);
  });

  it("6.7 the text gives every step an action, every field and option a label, a reverify text, and a timer label", () => {
    const steps: StepDefinition[] = [
      { ...choiceStep, reverifyOnResume: true },
      { id: "t", officialNumber: 2, reverifyOnResume: false, timer: { minimumSeconds: 60 }, fields: [] },
      { id: "none", officialNumber: 3, reverifyOnResume: false, fields: [] },
    ];
    const def = withSteps(steps);
    const text: ChecklistText = {
      ...checklistText,
      steps: {
        a: { action: "  ", fields: { pick: { label: "Pick", options: { x: "X", y: " " } } } },
        t: { action: "Wait." },
      },
    };
    expect(checkDefinition(def, text)).toEqual([
      { code: "text-missing-action", stepId: "a" },
      { code: "text-missing-option-label", stepId: "a", fieldId: "pick", option: "y" },
      { code: "text-missing-field-label", stepId: "a", fieldId: "n" },
      { code: "text-missing-reverify", stepId: "a" },
      { code: "text-missing-timer-label", stepId: "t" },
      { code: "text-missing-step", stepId: "none" },
    ]);
  });
});
