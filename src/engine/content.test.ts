import { describe, expect, it } from "vitest";
import type { ChecklistDefinition, ChecklistText, StepDefinition } from "../checklists/types";
import { checkDefinition } from "./content";
import { checklistText, definition } from "./testing/fixtures";

function withSteps(steps: readonly StepDefinition[], extraSections: ChecklistDefinition["sections"] = []): ChecklistDefinition {
  return { ...definition, sections: [{ id: "s1", origin: "app", steps }, ...extraSections] };
}

const emptyText: ChecklistText = { ...checklistText, steps: {} };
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
    expect(checkDefinition(withSteps([choiceStep, later]), emptyText).map((v) => v.code)).toEqual([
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
    const text: ChecklistText = {
      ...emptyText,
      steps: { a: { action: "A", variants: [{ when: { stepId: "a", fieldId: "pick", equals: "x" }, action: "A2" }] } },
    };
    expect(checkDefinition(withSteps([sameStepVisible, later]), text)).toEqual([]);

    const selfApplies: StepDefinition = { ...choiceStep, appliesWhen: { stepId: "a", fieldId: "pick", equals: "x" } };
    expect(checkDefinition(withSteps([selfApplies]), emptyText)).toEqual([
      { code: "condition-out-of-order", site: { kind: "appliesWhen", stepId: "a" }, condition: { stepId: "a", fieldId: "pick", equals: "x" } },
    ]);

    const forward: StepDefinition = { id: "first", officialNumber: 0, reverifyOnResume: false, fields: [], appliesWhen: { stepId: "a", fieldId: "pick", equals: "x" } };
    const forwardText: ChecklistText = { ...emptyText, steps: { first: { action: "F", variants: [{ when: { stepId: "a", fieldId: "pick", equals: "y" }, action: "G" }] } } };
    expect(checkDefinition(withSteps([forward, choiceStep]), forwardText).map((v) => [v.code, "site" in v ? v.site.kind : ""])).toEqual([
      ["condition-out-of-order", "appliesWhen"],
      ["condition-out-of-order", "variant"],
    ]);
  });

  it("6.7 reports duplicate section, step, and field ids, and text for an unknown step", () => {
    const dupFields: StepDefinition = { ...choiceStep, fields: [...choiceStep.fields, { id: "n", kind: "toggle", required: false }] };
    const def = withSteps([dupFields, { ...choiceStep }], [{ id: "s1", origin: "app", steps: [] }]);
    const text: ChecklistText = { ...emptyText, steps: { ghost: { action: "Boo" } } };
    expect(checkDefinition(def, text)).toEqual([
      { code: "duplicate-section-id", sectionId: "s1" },
      { code: "duplicate-step-id", stepId: "a" },
      { code: "duplicate-field-id", stepId: "a", fieldId: "n" },
      { code: "text-unknown-step", stepId: "ghost" },
    ]);
  });
});
