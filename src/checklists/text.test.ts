/**
 * Text tests: every structural item has wording, no wording is orphaned, and the wording follows
 * the safety and content rules in AGENTS.md. A failure here means wording changed or drifted.
 */
import { describe, expect, test } from "vitest";
import { CHECKLISTS, getChecklist, getChecklistText, UNIT_GENERATIONS } from "./index";
import type { ChecklistDefinition, ChecklistKind, ChecklistText, StepDefinition, StepText } from "./types";

const stepsOf = (checklist: ChecklistDefinition): readonly StepDefinition[] =>
  checklist.sections.flatMap((section) => section.steps);

const textOf = (checklist: ChecklistDefinition): ChecklistText => {
  const text = getChecklistText(checklist.id, "original");
  if (text === undefined) throw new Error(`${checklist.id} has no original text`);
  return text;
};

const stepText = (kind: ChecklistKind, generation: "gen1" | "gen2", stepId: string): StepText => {
  const text = textOf(getChecklist(kind, generation)).steps[stepId];
  if (text === undefined) throw new Error(`${kind}.${generation} has no text for ${stepId}`);
  return text;
};

/** Every string a diver can see for one step: action, detail, variants, labels, options, hints. */
const stepStrings = (text: StepText): readonly string[] => [
  text.action,
  ...(text.detail === undefined ? [] : [text.detail]),
  ...(text.variants ?? []).flatMap((variant) => [variant.action, ...(variant.detail === undefined ? [] : [variant.detail])]),
  ...Object.values(text.fields ?? {}).flatMap((field) => [
    field.label,
    ...(field.hint === undefined ? [] : [field.hint]),
    ...Object.values(field.options ?? {}),
  ]),
];

/** Every string a diver can see for one checklist. */
const allStrings = (text: ChecklistText): readonly string[] => [
  text.title,
  text.purpose,
  ...text.reminders,
  ...Object.values(text.sections).map((section) => section.title),
  ...Object.values(text.steps).flatMap(stepStrings),
];

const ALL: readonly (readonly [string, ChecklistDefinition])[] = CHECKLISTS.map((checklist) => [checklist.id, checklist]);

describe("coverage", () => {
  test.each(ALL)("%s: the text belongs to this checklist and has a version, a title, and a purpose", (id, checklist) => {
    const text = textOf(checklist);
    expect(text.checklistId).toBe(id);
    expect(Number.isInteger(text.textVersion)).toBe(true);
    expect(text.textVersion).toBeGreaterThanOrEqual(1);
    expect(text.title.trim()).not.toBe("");
    expect(text.purpose.trim()).not.toBe("");
  });

  test.each(ALL)("%s: every section has a title and no section text is orphaned", (_id, checklist) => {
    const text = textOf(checklist);
    expect(Object.keys(text.sections).sort()).toEqual(checklist.sections.map((section) => section.id).sort());
    for (const section of Object.values(text.sections)) expect(section.title.trim()).not.toBe("");
  });

  test.each(ALL)("%s: every step has text and no step text is orphaned", (_id, checklist) => {
    const text = textOf(checklist);
    expect(Object.keys(text.steps).sort()).toEqual(
      stepsOf(checklist)
        .map((step) => step.id)
        .sort(),
    );
  });

  test.each(ALL)("%s: every field and option has a label and no field text is orphaned", (_id, checklist) => {
    const text = textOf(checklist);
    for (const step of stepsOf(checklist)) {
      const fields = text.steps[step.id]?.fields ?? {};
      expect(Object.keys(fields).sort()).toEqual(step.fields.map((field) => field.id).sort());
      for (const field of step.fields) {
        const fieldText = fields[field.id];
        expect(fieldText?.label.trim()).not.toBe("");
        if (field.kind === "choice") {
          expect(Object.keys(fieldText?.options ?? {}).sort()).toEqual([...field.options].sort());
          for (const label of Object.values(fieldText?.options ?? {})) expect(label.trim()).not.toBe("");
        } else {
          expect(fieldText?.options).toBeUndefined();
        }
      }
    }
  });
});

describe("wording rules", () => {
  test.each(ALL)("%s: no dashes, no exclamation marks, no stray spaces", (_id, checklist) => {
    for (const value of allStrings(textOf(checklist))) {
      expect(value).not.toMatch(/[\u2012\u2013\u2014\u2015]/);
      expect(value).not.toContain("!");
      expect(value).not.toMatch(/\s{2,}/);
      expect(value).toBe(value.trim());
    }
  });

  test.each(ALL)("%s: every action is one short sentence that ends with a period", (_id, checklist) => {
    for (const text of Object.values(textOf(checklist).steps)) {
      for (const action of [text.action, ...(text.variants ?? []).map((variant) => variant.action)]) {
        expect(action.length).toBeLessThanOrEqual(90);
        expect(action.endsWith(".")).toBe(true);
        // One sentence: the only period is the last character.
        expect(action.slice(0, -1).replace(/\d\.\d/g, "")).not.toContain(".");
      }
    }
  });

  test.each(ALL)("%s: details, reminders, and hints are complete sentences", (_id, checklist) => {
    const text = textOf(checklist);
    const sentences = [
      text.purpose,
      ...text.reminders,
      ...Object.values(text.steps).flatMap((step) => [
        ...(step.detail === undefined ? [] : [step.detail]),
        ...(step.variants ?? []).flatMap((variant) => (variant.detail === undefined ? [] : [variant.detail])),
        ...Object.values(step.fields ?? {}).flatMap((field) => (field.hint === undefined ? [] : [field.hint])),
      ]),
    ];
    for (const sentence of sentences) expect(sentence.endsWith(".")).toBe(true);
  });

  test.each(ALL)("%s: no verdict, no reassurance, no hedging", (_id, checklist) => {
    const banned =
      /\b(safe|safely|good|passed|pass|passes|ok|okay|fine|healthy|ready to dive|should|might|maybe|perhaps|probably|simply|just|easy|easily|please)\b/i;
    for (const value of allStrings(textOf(checklist))) expect(value).not.toMatch(banned);
  });

  test("a prebreathe is an oxygen-control check and is never tied to CO2 or the scrubber", () => {
    for (const checklist of CHECKLISTS) {
      for (const [stepId, text] of Object.entries(textOf(checklist).steps)) {
        const words = stepStrings(text).join(" ");
        if (!/prebreathe/i.test(words)) continue;
        expect(stepId).toBe("prebreathe");
        expect(words).toContain("This is an oxygen-control check.");
        expect(words).not.toMatch(/CO2|carbon dioxide|scrubber|sorb|absorbent|hypercapnia/i);
      }
    }
    expect(stepText("assembly", "gen1", "prebreathe").detail).toContain("oxygen-control check");
    expect(stepText("preflight", "gen2", "prebreathe").detail).toContain("oxygen-control check");
  });

  test.each(ALL)("%s: a hint states a range exactly when the field has one", (_id, checklist) => {
    const text = textOf(checklist);
    for (const step of stepsOf(checklist)) {
      for (const field of step.fields) {
        const hint = text.steps[step.id]?.fields?.[field.id]?.hint ?? "";
        const expected = field.kind === "number" ? field.expected : undefined;
        if (expected === undefined) {
          expect(hint).not.toMatch(/\d/);
          continue;
        }
        if (expected.min !== undefined && expected.max !== undefined) {
          expect(hint).toContain(`${expected.min} to ${expected.max} mV`);
        } else {
          expect(hint).toContain(`Minimum ${expected.min} V`);
        }
      }
    }
  });
});

describe("official values in the wording", () => {
  test.each(UNIT_GENERATIONS)("assembly %s states every value the official list states", (generation) => {
    const detail = (stepId: string) => stepText("assembly", generation, stepId).detail ?? "";
    const action = (stepId: string) => stepText("assembly", generation, stepId).action;
    expect(detail("cells-in-air")).toContain("10 to 14 mV");
    expect(detail("cells-in-air")).toContain("Analytical Industries");
    expect(detail("battery-voltages")).toContain("7.6 V");
    expect(detail("battery-voltages")).toContain("0.19");
    expect(detail("battery-voltages")).toContain("depends on the battery type");
    expect(detail("cells-in-oxygen")).toContain("50 to 62 mV");
    expect(detail("cells-in-oxygen")).toContain("Analytical Industries");
    expect(detail("negative-test")).toContain("at least 30 seconds");
    expect(detail("positive-test")).toContain("at least 2 minutes");
    expect(action("prebreathe")).toContain("5 minutes");
    expect(detail("prebreathe")).toContain("setpoint 0.5");
  });

  test.each(UNIT_GENERATIONS)("assembly %s uses no number the official list does not state", (generation) => {
    const text = textOf(getChecklist("assembly", generation));
    const numbers = new Set<string>();
    for (const [stepId, step] of Object.entries(text.steps)) {
      // Field labels name cell positions and gases ("Cell 1", "Bailout 2", "O2"), not values.
      const words = [step.action, step.detail ?? "", ...(step.variants ?? []).flatMap((v) => [v.action, v.detail ?? ""])];
      for (const word of words) {
        for (const match of word.replace(/PPO2|PO2|O2/g, "").match(/\d+(\.\d+)?/g) ?? []) numbers.add(`${stepId}:${match}`);
      }
    }
    expect([...numbers].sort()).toEqual(
      [
        "cells-in-air:10",
        "cells-in-air:14",
        "battery-voltages:7.6",
        "battery-voltages:0.19",
        "cells-in-oxygen:50",
        "cells-in-oxygen:62",
        "negative-test:30",
        "positive-test:2",
        "prebreathe:5",
        "prebreathe:0.5",
      ].sort(),
    );
  });

  test("survival and preflight state no values, as their official lists state none", () => {
    for (const kind of ["survival", "preflight"] as const) {
      for (const generation of UNIT_GENERATIONS) {
        for (const step of Object.values(textOf(getChecklist(kind, generation)).steps)) {
          const words = [step.action, step.detail ?? ""].join(" ").replace(/PPO2|PO2|O2/g, "");
          expect(words).not.toMatch(/\d/);
        }
      }
    }
  });

  test.each(UNIT_GENERATIONS)("post dive %s states the one official value", (generation) => {
    expect(stepText("postDive", generation, "setpoint-low").action).toContain("0.19");
    const numbers = Object.values(textOf(getChecklist("postDive", generation)).steps).flatMap(
      (step) => [step.action, step.detail ?? ""].join(" ").replace(/PPO2|PO2|O2/g, "").match(/\d+(\.\d+)?/g) ?? [],
    );
    expect(numbers).toEqual(["0.19"]);
  });
});

describe("what differs between the generations", () => {
  test("assembly wording differs in step 21 only", () => {
    const gen1 = textOf(getChecklist("assembly", "gen1"));
    const gen2 = textOf(getChecklist("assembly", "gen2"));
    const differing = Object.keys(gen1.steps).filter(
      (stepId) => JSON.stringify(gen1.steps[stepId]) !== JSON.stringify(gen2.steps[stepId]),
    );
    expect(differing).toEqual(["route-cables"]);
    expect(gen1.steps["route-cables"]?.detail).toContain("counterlung pockets.");
    expect(gen2.steps["route-cables"]?.detail).toContain("counterlung pocket.");
    expect({ ...gen2, checklistId: "", steps: {} }).toEqual({ ...gen1, checklistId: "", steps: {} });
  });

  test("survival wording is the same in both generations", () => {
    const gen1 = textOf(getChecklist("survival", "gen1"));
    const gen2 = textOf(getChecklist("survival", "gen2"));
    expect({ ...gen2, checklistId: "" }).toEqual({ ...gen1, checklistId: "" });
  });

  test("preflight wording differs in the standing reminders only", () => {
    const gen1 = textOf(getChecklist("preflight", "gen1"));
    const gen2 = textOf(getChecklist("preflight", "gen2"));
    expect({ ...gen2, checklistId: "", reminders: [] }).toEqual({ ...gen1, checklistId: "", reminders: [] });
    expect(gen1.reminders).toEqual(["Do a bubble check on every dive.", "Know your PO2 at all times."]);
    expect(gen2.reminders).toEqual([]);
  });

  test("post dive wording matches wherever both generations have the step", () => {
    const gen1 = textOf(getChecklist("postDive", "gen1"));
    const gen2 = textOf(getChecklist("postDive", "gen2"));
    for (const stepId of Object.keys(gen1.steps)) {
      if (stepId === "power-off") continue;
      expect(gen2.steps[stepId]).toEqual(gen1.steps[stepId]);
    }
    expect(gen2.steps["power-off"]).toBeUndefined();
    expect(gen1.steps["cylinder-contents"]).toBeUndefined();
    expect(gen2.steps["cylinder-contents"]?.action).toBe(
      textOf(getChecklist("survival", "gen2")).steps["cylinder-contents"]?.action,
    );
  });

  test("assembly reminds the diver to run preflight, in both generations", () => {
    for (const generation of UNIT_GENERATIONS) {
      expect(textOf(getChecklist("assembly", generation)).reminders).toEqual([
        "Run Preflight before every dive, without exception.",
      ]);
    }
  });

  test("the scrubber step reads differently for an EAC and for sorb", () => {
    const text = stepText("assembly", "gen1", "load-scrubber");
    expect(text.action).toBe("Load the scrubber canister.");
    expect(text.detail).toContain("Sorb:");
    expect(text.detail).toContain("EAC:");
    expect(text.variants?.map((variant) => [variant.when.equals, variant.action])).toEqual([
      ["eac", "Check the EAC, mark its direction, and install it."],
      ["sorb", "Pack the canister with sorb."],
    ]);
  });
});
