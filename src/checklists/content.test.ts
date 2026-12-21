/**
 * Structure tests: they pin what every shipped checklist records and enforces. A failure here
 * means the content changed. Content changes need a version bump, a manifest entry, and the
 * owner's proofread; they are never fixed by loosening a test.
 */
import { describe, expect, test } from "vitest";
import {
  allFieldsAdded,
  CHECKLIST_KINDS,
  CHECKLISTS,
  checklistId,
  getChecklist,
  getChecklistById,
  getChecklistText,
  getContentRef,
  getTextPack,
  isAddedField,
  TEXT_PACKS,
  UNIT_GENERATIONS,
} from "./index";
import { ASSEMBLY_CHECKLIST_2024, GEN1_MANUAL_REV_D, GEN2_MANUAL } from "./sources";
import type {
  ChecklistDefinition,
  ChecklistKind,
  Condition,
  FieldDefinition,
  SourceDocument,
  StepDefinition,
  UnitGeneration,
} from "./types";

const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const stepsOf = (checklist: ChecklistDefinition): readonly StepDefinition[] =>
  checklist.sections.flatMap((section) => section.steps);

const stepIds = (checklist: ChecklistDefinition): readonly string[] => stepsOf(checklist).map((step) => step.id);

const fieldsOf = (checklist: ChecklistDefinition): readonly { step: StepDefinition; field: FieldDefinition }[] =>
  stepsOf(checklist).flatMap((step) => step.fields.map((field) => ({ step, field })));

const findStep = (checklist: ChecklistDefinition, id: string): StepDefinition => {
  const step = stepsOf(checklist).find((candidate) => candidate.id === id);
  if (step === undefined) throw new Error(`${checklist.id} has no step ${id}`);
  return step;
};

const ALL: readonly (readonly [string, ChecklistDefinition])[] = CHECKLISTS.map((checklist) => [checklist.id, checklist]);

describe("registry", () => {
  test("holds one checklist for every kind and generation", () => {
    expect(CHECKLISTS).toHaveLength(8);
    for (const kind of CHECKLIST_KINDS) {
      for (const generation of UNIT_GENERATIONS) {
        const checklist = getChecklist(kind, generation);
        expect(checklist.id).toBe(checklistId(kind, generation));
        expect(checklist.id).toBe(`${kind}.${generation}`);
        expect(checklist.kind).toBe(kind);
        expect(checklist.generation).toBe(generation);
        expect(getChecklistById(checklist.id)).toBe(checklist);
      }
    }
    expect(new Set(CHECKLISTS.map((checklist) => checklist.id)).size).toBe(8);
  });

  test("returns undefined for content that does not exist", () => {
    expect(getChecklistById("assembly.gen3")).toBeUndefined();
    expect(getChecklistText("assembly.gen3", "original")).toBeUndefined();
    expect(getContentRef("assembly.gen3", "original")).toBeUndefined();
  });

  test("ships the original text pack only, until the official text is authorized", () => {
    expect(Object.keys(TEXT_PACKS)).toEqual(["original"]);
    expect(getTextPack("original")?.id).toBe("original");
    expect(getTextPack("official")).toBeUndefined();
    expect(getChecklistText("assembly.gen1", "official")).toBeUndefined();
    expect(getContentRef("assembly.gen1", "official")).toBeUndefined();
  });

  test.each(ALL)("%s: the content reference carries both versions", (id, checklist) => {
    const text = getChecklistText(id, "original");
    expect(text).toBeDefined();
    expect(getContentRef(id, "original")).toEqual({
      checklistId: id,
      structureVersion: checklist.structureVersion,
      textPackId: "original",
      textVersion: text?.textVersion,
    });
  });

  test("content is frozen", () => {
    const checklist = getChecklist("assembly", "gen1");
    expect(Object.isFrozen(checklist)).toBe(true);
    expect(Object.isFrozen(checklist.sections)).toBe(true);
    expect(Object.isFrozen(checklist.sections[0]?.steps[0])).toBe(true);
    const cellField = findStep(checklist, "cells-in-air").fields[0];
    expect(cellField?.kind === "number" && cellField.expected !== undefined && Object.isFrozen(cellField.expected)).toBe(true);
    const text = getChecklistText("assembly.gen1", "original");
    expect(Object.isFrozen(text)).toBe(true);
    expect(Object.isFrozen(text?.steps["cells-in-air"]?.fields)).toBe(true);
  });
});

describe("sources", () => {
  const expected: Readonly<Record<string, SourceDocument>> = {
    "assembly.gen1": ASSEMBLY_CHECKLIST_2024,
    "assembly.gen2": GEN2_MANUAL,
    "survival.gen1": GEN1_MANUAL_REV_D,
    "survival.gen2": GEN2_MANUAL,
    "preflight.gen1": GEN1_MANUAL_REV_D,
    "preflight.gen2": GEN2_MANUAL,
    "postDive.gen1": GEN1_MANUAL_REV_D,
    "postDive.gen2": GEN2_MANUAL,
  };

  test.each(ALL)("%s tracks the newest manufacturer document that holds its list", (id, checklist) => {
    expect(checklist.source).toEqual(expected[id]);
    expect(checklist.source.title).not.toBe("");
    expect(checklist.source.revision).not.toBe("");
    expect(checklist.source.url).toMatch(/^https:\/\/(www\.)?diverite\.com\/.+\.pdf$/);
  });
});

describe("step counts and numbering", () => {
  const counts: readonly (readonly [ChecklistKind, UnitGeneration, number])[] = [
    ["assembly", "gen1", 30],
    ["assembly", "gen2", 30],
    ["survival", "gen1", 6],
    ["survival", "gen2", 6],
    ["preflight", "gen1", 6],
    ["preflight", "gen2", 6],
    ["postDive", "gen1", 18],
    // The 18 printed items and the power-down step this project added.
    ["postDive", "gen2", 19],
  ];

  test.each(counts)("%s %s has %i steps", (kind, generation, count) => {
    expect(stepsOf(getChecklist(kind, generation))).toHaveLength(count);
  });

  test.each(UNIT_GENERATIONS)("assembly %s keeps the official numbers 1 to 30 in order", (generation) => {
    const numbers = stepsOf(getChecklist("assembly", generation)).map((step) => step.officialNumber);
    expect(numbers).toEqual(Array.from({ length: 30 }, (_, index) => index + 1));
  });

  test("lists the manufacturer does not number carry no official number", () => {
    for (const kind of ["survival", "preflight", "postDive"] as const) {
      for (const generation of UNIT_GENERATIONS) {
        for (const step of stepsOf(getChecklist(kind, generation))) expect(step.officialNumber).toBeNull();
      }
    }
  });

  test.each(UNIT_GENERATIONS)("post dive %s has the manufacturer's two groups: 6 items, then 12", (generation) => {
    const sections = getChecklist("postDive", generation).sections;
    expect(sections.map((section) => section.id)).toEqual(["after-dive", "end-of-day"]);
    expect(sections.map((section) => section.origin)).toEqual(["manufacturer", "manufacturer"]);
    expect(sections.map((section) => section.steps.filter((step) => step.origin !== "app").length)).toEqual([6, 12]);
  });
});

/** AGENTS.md, "Step notes and added steps", and documentation/engine.md rule 6.7. */
describe("added steps", () => {
  const added = CHECKLISTS.flatMap((checklist) =>
    stepsOf(checklist)
      .filter((step) => step.origin === "app")
      .map((step) => `${checklist.id}:${step.id}`),
  );

  test("the only added step is the power-down step on a second generation unit", () => {
    expect(added).toEqual(["postDive.gen2:power-off"]);
  });

  test("no other checklist has an added step", () => {
    for (const checklist of CHECKLISTS) {
      if (checklist.id === "postDive.gen2") continue;
      expect(stepsOf(checklist).filter((step) => step.origin !== undefined)).toEqual([]);
    }
  });

  test("the second generation after-dive section has seven steps: six from the manufacturer, then one added", () => {
    const afterDive = getChecklist("postDive", "gen2").sections[0];
    expect(afterDive?.id).toBe("after-dive");
    expect(afterDive?.origin).toBe("manufacturer");
    expect(afterDive?.steps.map((step) => [step.id, step.origin ?? "manufacturer"])).toEqual([
      ["close-dsv", "manufacturer"],
      ["cylinder-contents", "manufacturer"],
      ["setpoint-low", "manufacturer"],
      ["battery-voltages", "manufacturer"],
      ["oxygen-and-dive-time", "manufacturer"],
      ["close-valves", "manufacturer"],
      ["power-off", "app"],
    ]);
  });

  test("the added step sits where the first generation list has it: last in the group, after the valves", () => {
    for (const generation of UNIT_GENERATIONS) {
      const ids = getChecklist("postDive", generation).sections[0]?.steps.map((step) => step.id) ?? [];
      expect(ids.slice(-2)).toEqual(["close-valves", "power-off"]);
    }
  });

  test.each(ALL)("%s: an added step carries no official number, and its text carries an origin note", (_id, checklist) => {
    const text = getChecklistText(checklist.id, "original");
    for (const step of stepsOf(checklist)) {
      const note = text?.steps[step.id]?.originNote;
      expect({ step: step.id, hasNote: note !== undefined }).toEqual({ step: step.id, hasNote: step.origin === "app" });
      if (step.origin !== "app") continue;
      expect(step.officialNumber).toBeNull();
      expect(note?.trim()).not.toBe("");
    }
  });

  test("the added step is the first generation step with a mark of origin, and nothing else differs", () => {
    const gen1 = findStep(getChecklist("postDive", "gen1"), "power-off");
    const gen2 = findStep(getChecklist("postDive", "gen2"), "power-off");
    expect(gen1.origin).toBeUndefined();
    expect(gen2).toEqual({ ...gen1, origin: "app" });
    expect(gen2).toEqual({ id: "power-off", officialNumber: null, fields: [], reverifyOnResume: true, origin: "app" });
  });

  const official: readonly (readonly [ChecklistKind, number])[] = [
    ["assembly", 30],
    ["survival", 6],
    ["preflight", 6],
    ["postDive", 18],
  ];

  test.each(official)("%s: the count of manufacturer steps equals the official count, %i, in both generations", (kind, count) => {
    for (const generation of UNIT_GENERATIONS) {
      expect(stepsOf(getChecklist(kind, generation)).filter((step) => step.origin !== "app")).toHaveLength(count);
    }
  });
});

describe("ids", () => {
  test.each(ALL)("%s: section ids and step ids are unique and well formed", (_id, checklist) => {
    const sectionIds = checklist.sections.map((section) => section.id);
    expect(new Set(sectionIds).size).toBe(sectionIds.length);
    for (const sectionId of sectionIds) expect(sectionId).toMatch(ID_PATTERN);

    const ids = stepIds(checklist);
    expect(new Set(ids).size).toBe(ids.length);
    for (const stepId of ids) expect(stepId).toMatch(ID_PATTERN);
  });

  test.each(ALL)("%s: field ids are unique within their step and well formed", (_id, checklist) => {
    for (const step of stepsOf(checklist)) {
      const ids = step.fields.map((field) => field.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const fieldId of ids) expect(fieldId).toMatch(ID_PATTERN);
    }
  });

  test.each(ALL)("%s: choice options are unique and well formed", (_id, checklist) => {
    for (const { field } of fieldsOf(checklist)) {
      if (field.kind !== "choice") continue;
      expect(field.options.length).toBeGreaterThanOrEqual(2);
      expect(new Set(field.options).size).toBe(field.options.length);
      for (const option of field.options) expect(option).toMatch(ID_PATTERN);
    }
  });

  test.each(ALL)("%s: the structure version is a positive whole number", (_id, checklist) => {
    expect(Number.isInteger(checklist.structureVersion)).toBe(true);
    expect(checklist.structureVersion).toBeGreaterThanOrEqual(1);
  });
});

describe("sections", () => {
  test.each(ALL)("%s: no section is empty, and every pause point this project added has fewer than 10 steps", (_id, checklist) => {
    for (const section of checklist.sections) {
      expect(section.steps.length).toBeGreaterThan(0);
      if (section.origin === "app") expect(section.steps.length).toBeLessThan(10);
    }
  });

  test.each(UNIT_GENERATIONS)("assembly %s pauses at five points this project added", (generation) => {
    const sections = getChecklist("assembly", generation).sections;
    expect(sections.map((section) => [section.id, section.origin, section.steps.length])).toEqual([
      ["preparation", "app", 6],
      ["scrubber", "app", 6],
      ["calibration", "app", 3],
      ["loop", "app", 8],
      ["tests", "app", 7],
    ]);
  });

  test("survival and preflight are one manufacturer group each", () => {
    for (const kind of ["survival", "preflight"] as const) {
      for (const generation of UNIT_GENERATIONS) {
        const sections = getChecklist(kind, generation).sections;
        expect(sections).toHaveLength(1);
        expect(sections[0]?.origin).toBe("manufacturer");
      }
    }
  });
});

/**
 * documentation/engine.md rule 6.7: every condition names a choice field and one of its options.
 * The field is in a step earlier in the checklist's order, or, for a field's `visibleWhen` and a
 * text variant only, in the same step. `appliesWhen` never refers to its own step. There are no
 * forward references, so there are no cycles; the engine's stale-step rule relies on this.
 */
describe("conditions (engine rule 6.7)", () => {
  type Use = "appliesWhen" | "visibleWhen" | "variant";

  interface Problem {
    readonly where: string;
    readonly problem: string;
  }

  const checkCondition = (
    checklist: ChecklistDefinition,
    owner: StepDefinition,
    condition: Condition,
    use: Use,
    /** For `visibleWhen`: the index of the field that carries the condition. */
    ownerFieldIndex?: number,
  ): readonly Problem[] => {
    const where = `${checklist.id} ${owner.id} ${use}`;
    const order = stepIds(checklist);
    const ownerIndex = order.indexOf(owner.id);
    const targetIndex = order.indexOf(condition.stepId);
    if (targetIndex === -1) return [{ where, problem: `names unknown step ${condition.stepId}` }];

    const problems: Problem[] = [];
    if (targetIndex > ownerIndex) problems.push({ where, problem: "refers to a later step" });
    if (targetIndex === ownerIndex && use === "appliesWhen") problems.push({ where, problem: "refers to its own step" });

    const target = findStep(checklist, condition.stepId);
    const fieldIndex = target.fields.findIndex((field) => field.id === condition.fieldId);
    const field = target.fields[fieldIndex];
    if (field === undefined) return [...problems, { where, problem: `names unknown field ${condition.fieldId}` }];
    if (field.kind !== "choice") return [...problems, { where, problem: `${condition.fieldId} is not a choice field` }];
    if (!field.options.includes(condition.equals)) problems.push({ where, problem: `${condition.equals} is not an option` });
    // A field never depends on itself or on a field after it in the same step.
    if (targetIndex === ownerIndex && ownerFieldIndex !== undefined && fieldIndex >= ownerFieldIndex) {
      problems.push({ where, problem: "refers to itself or to a later field in the same step" });
    }
    return problems;
  };

  const problemsIn = (checklist: ChecklistDefinition): readonly Problem[] => {
    const text = getChecklistText(checklist.id, "original");
    return stepsOf(checklist).flatMap((step) => [
      ...(step.appliesWhen === undefined ? [] : checkCondition(checklist, step, step.appliesWhen, "appliesWhen")),
      ...step.fields.flatMap((field, index) =>
        field.visibleWhen === undefined ? [] : checkCondition(checklist, step, field.visibleWhen, "visibleWhen", index),
      ),
      ...(text?.steps[step.id]?.variants ?? []).flatMap((variant) => checkCondition(checklist, step, variant.when, "variant")),
    ]);
  };

  test.each(ALL)("%s: every condition names an earlier choice field and a real option", (_id, checklist) => {
    expect(problemsIn(checklist)).toEqual([]);
  });

  test("the check itself rejects forward, self, and unknown references", () => {
    const assembly = getChecklist("assembly", "gen1");
    const record = findStep(assembly, "scrubber-record");
    const load = findStep(assembly, "load-scrubber");
    const real: Condition = { stepId: "scrubber-record", fieldId: "kind", equals: "eac" };

    expect(checkCondition(assembly, load, real, "appliesWhen")).toEqual([]);
    expect(checkCondition(assembly, load, real, "variant")).toEqual([]);
    expect(checkCondition(assembly, record, real, "visibleWhen", 1)).toEqual([]);

    const problems = (condition: Condition, owner: StepDefinition, use: Use, index?: number) =>
      checkCondition(assembly, owner, condition, use, index).map((entry) => entry.problem);
    expect(problems(real, findStep(assembly, "inspect-canister"), "variant")).toContain("refers to a later step");
    expect(problems(real, record, "appliesWhen")).toContain("refers to its own step");
    expect(problems(real, record, "visibleWhen", 0)).toContain("refers to itself or to a later field in the same step");
    expect(problems({ ...real, equals: "granules" }, load, "variant")).toContain("granules is not an option");
    expect(problems({ ...real, fieldId: "sorb-type" }, load, "variant")).toContain("sorb-type is not a choice field");
    expect(problems({ ...real, fieldId: "missing" }, load, "variant")).toContain("names unknown field missing");
    expect(problems({ ...real, stepId: "missing" }, load, "variant")).toContain("names unknown step missing");
  });

  test("the scrubber record drives the conditions that exist today", () => {
    for (const generation of UNIT_GENERATIONS) {
      const assembly = getChecklist("assembly", generation);
      const record = findStep(assembly, "scrubber-record");
      expect(record.fields.map((field) => [field.id, field.visibleWhen])).toEqual([
        ["kind", undefined],
        ["sorb-type", { stepId: "scrubber-record", fieldId: "kind", equals: "sorb" }],
        ["condition", undefined],
        ["minutes-used", { stepId: "scrubber-record", fieldId: "condition", equals: "used" }],
      ]);
      const variants = getChecklistText(assembly.id, "original")?.steps["load-scrubber"]?.variants ?? [];
      expect(variants.map((variant) => variant.when)).toEqual([
        { stepId: "scrubber-record", fieldId: "kind", equals: "eac" },
        { stepId: "scrubber-record", fieldId: "kind", equals: "sorb" },
      ]);
      // No step is conditional: every official step applies to every diver.
      for (const step of stepsOf(assembly)) expect(step.appliesWhen).toBeUndefined();
    }
  });
});

describe("cell fields", () => {
  test.each(ALL)("%s: cell roles have bindings, and bindings have cell roles", (_id, checklist) => {
    for (const { field } of fieldsOf(checklist)) {
      const isCellRole = field.role === "cell-mv" || field.role === "cell-slow-response";
      const binding = field.kind === "number" || field.kind === "toggle" ? field.cell : undefined;
      expect(binding !== undefined).toBe(isCellRole);
      if (field.role === "cell-mv") {
        expect(field.kind).toBe("number");
        if (field.kind === "number") expect(field.quantity).toBe("millivolts");
      }
      if (field.role === "cell-slow-response") {
        expect(field.kind).toBe("toggle");
        expect(field.required).toBe(false);
        expect(binding?.gas).toBe("oxygen");
      }
    }
  });

  const cellSteps: readonly (readonly [ChecklistKind, string, "air" | "oxygen"])[] = [
    ["assembly", "cells-in-air", "air"],
    ["assembly", "cells-in-oxygen", "oxygen"],
    ["survival", "voltages-and-cells-air", "air"],
    ["survival", "oxygen-flush-and-calibration", "oxygen"],
  ];

  test.each(cellSteps)("%s %s records cells 1, 2, and 3C, with 3H optional, in %s", (kind, stepId, gas) => {
    for (const generation of UNIT_GENERATIONS) {
      const step = findStep(getChecklist(kind, generation), stepId);
      const cells = step.fields.filter((field) => field.role === "cell-mv");
      expect(cells.map((field) => (field.kind === "number" ? [field.id, field.cell, field.required] : null))).toEqual([
        ["cell-1-mv", { position: "1", gas }, true],
        ["cell-2-mv", { position: "2", gas }, true],
        ["cell-3c-mv", { position: "3C", gas }, true],
        ["cell-3h-mv", { position: "3H", gas }, false],
      ]);
      const marks = step.fields.filter((field) => field.role === "cell-slow-response");
      const expectedMarks =
        gas === "oxygen"
          ? [
              ["cell-1-slow", { position: "1", gas: "oxygen" }],
              ["cell-2-slow", { position: "2", gas: "oxygen" }],
              ["cell-3c-slow", { position: "3C", gas: "oxygen" }],
              ["cell-3h-slow", { position: "3H", gas: "oxygen" }],
            ]
          : [];
      expect(marks.map((field) => (field.kind === "toggle" ? [field.id, field.cell] : null))).toEqual(expectedMarks);
    }
  });

  test("no other step records a cell", () => {
    const allowed = new Set(cellSteps.map(([kind, stepId]) => `${kind}:${stepId}`));
    for (const checklist of CHECKLISTS) {
      for (const { step, field } of fieldsOf(checklist)) {
        if (field.role === "cell-mv" || field.role === "cell-slow-response") {
          expect(allowed.has(`${checklist.kind}:${step.id}`)).toBe(true);
        }
      }
    }
  });
});

describe("expected ranges", () => {
  test.each(ALL)("%s: no pressure field carries an expected range", (_id, checklist) => {
    for (const { field } of fieldsOf(checklist)) {
      if (field.kind === "number" && field.quantity === "pressure") expect(field.expected).toBeUndefined();
    }
  });

  test.each(ALL)("%s: every range has the official values, its condition, and manufacturer origin only on the Assembly list", (_id, checklist) => {
    const isAssembly = checklist.kind === "assembly";
    for (const { field } of fieldsOf(checklist)) {
      if (field.kind !== "number" || field.expected === undefined) continue;
      if (field.role === "cell-mv") {
        const range = field.cell?.gas === "air" ? { min: 10, max: 14 } : { min: 50, max: 62 };
        const condition = "for Analytical Industries cells";
        if (field.cell?.position === "3H") {
          expect({ field: field.id, expected: field.expected }).toEqual({
            field: field.id,
            expected: { ...range, origin: "app", condition },
          });
        } else if (isAssembly) {
          expect({ field: field.id, expected: field.expected }).toEqual({
            field: field.id,
            expected: { ...range, origin: "manufacturer", condition },
          });
        } else {
          expect({ field: field.id, expected: field.expected }).toEqual({
            field: field.id,
            expected: { ...range, origin: "app", appliedFromAssembly: true, condition },
          });
        }
      } else {
        expect(field.role).toBe("battery-external-volts");
        const condition = "while the solenoid fires at Assembly step 5";
        expect(field.expected).toEqual(
          isAssembly
            ? { min: 7.6, origin: "manufacturer", condition }
            : { min: 7.6, origin: "app", appliedFromAssembly: true, condition },
        );
      }
    }
  });

  test("the content holds eight combinations of range, origin, and appliedFromAssembly", () => {
    const pairs = new Set<string>();
    for (const checklist of CHECKLISTS) {
      for (const { field } of fieldsOf(checklist)) {
        if (field.kind !== "number" || field.expected === undefined) continue;
        pairs.add(
          `${String(field.expected.min)}..${String(field.expected.max)} ${field.expected.origin}${field.expected.appliedFromAssembly === true ? " appliedFromAssembly" : ""}`,
        );
      }
    }
    expect([...pairs].sort()).toEqual([
      "10..14 app",
      "10..14 app appliedFromAssembly",
      "10..14 manufacturer",
      "50..62 app",
      "50..62 app appliedFromAssembly",
      "50..62 manufacturer",
      "7.6..undefined app appliedFromAssembly",
      "7.6..undefined manufacturer",
    ]);
  });

  test("every cell reading carries its range, and the internal battery never has one", () => {
    for (const checklist of CHECKLISTS) {
      for (const { field } of fieldsOf(checklist)) {
        if (field.kind !== "number") continue;
        if (field.role === "cell-mv") expect(field.expected).toBeDefined();
        if (field.role === "battery-internal-volts") expect(field.expected).toBeUndefined();
      }
    }
  });

  test("the external battery minimum is carried in assembly and survival, and not in post dive", () => {
    for (const generation of UNIT_GENERATIONS) {
      const external = (kind: ChecklistKind, stepId: string) =>
        findStep(getChecklist(kind, generation), stepId).fields.find((field) => field.role === "battery-external-volts");
      expect(external("assembly", "battery-voltages")).toMatchObject({ required: true, expected: { min: 7.6 } });
      expect(external("survival", "voltages-and-cells-air")).toMatchObject({ required: true, expected: { min: 7.6 } });
      // The official Post Dive list states no minimum, so none is added there.
      const postDive = external("postDive", "battery-voltages");
      expect(postDive).toMatchObject({ required: false });
      expect(postDive?.kind === "number" ? postDive.expected : "not a number").toBeUndefined();
    }
  });
});

describe("field origins: which fields this project added", () => {
  // The audit of every field against the official item it sits on. A field is added when the
  // official item prints no blank for the value. The official Assembly list prints blanks on
  // items 3, 4, 5, 8, 15, and 26. The Survival, Preflight, and Post Dive lists print none.
  const added = (checklist: ChecklistDefinition): readonly string[] =>
    fieldsOf(checklist)
      .filter(({ field }) => isAddedField(field))
      .map(({ step, field }) => `${step.id}/${field.id}`);
  const unmarked = (checklist: ChecklistDefinition): readonly string[] =>
    fieldsOf(checklist)
      .filter(({ field }) => !isAddedField(field))
      .map(({ step, field }) => `${step.id}/${field.id}`);

  test.each(ALL)("%s: a field's origin is \"app\" or absent, never spelled out as the manufacturer's", (_id, checklist) => {
    for (const { field } of fieldsOf(checklist)) expect(field.origin === undefined || field.origin === "app").toBe(true);
  });

  test.each(UNIT_GENERATIONS)("assembly %s: the added fields are cell 3H, the slow marks, and the leak-down pressures", (generation) => {
    const assembly = getChecklist("assembly", generation);
    expect(added(assembly)).toEqual([
      "cells-in-air/cell-3h-mv",
      "cells-in-oxygen/cell-3h-mv",
      "cells-in-oxygen/cell-1-slow",
      "cells-in-oxygen/cell-2-slow",
      "cells-in-oxygen/cell-3c-slow",
      "cells-in-oxygen/cell-3h-slow",
      "leak-down/start-pressure",
      "leak-down/end-pressure",
    ]);
    // Every other field stands for a blank the official list prints.
    expect(unmarked(assembly)).toEqual([
      "analyze-gas/oxygen-o2",
      "analyze-gas/diluent-o2",
      "analyze-gas/diluent-he",
      "analyze-gas/bailout2-o2",
      "analyze-gas/bailout2-he",
      "cells-in-air/cell-1-mv",
      "cells-in-air/cell-2-mv",
      "cells-in-air/cell-3c-mv",
      "battery-voltages/external-volts",
      "battery-voltages/internal-volts",
      "scrubber-record/kind",
      "scrubber-record/sorb-type",
      "scrubber-record/condition",
      "scrubber-record/minutes-used",
      "cells-in-oxygen/cell-1-mv",
      "cells-in-oxygen/cell-2-mv",
      "cells-in-oxygen/cell-3c-mv",
      "oxygen-on/oxygen-pressure",
    ]);
    expect(stepsOf(assembly).filter(allFieldsAdded).map((step) => step.id)).toEqual(["leak-down"]);
  });

  test.each(UNIT_GENERATIONS)("survival %s: every field is added, because the official list prints no blank", (generation) => {
    const survival = getChecklist("survival", generation);
    expect(fieldsOf(survival).length).toBe(14);
    expect(unmarked(survival)).toEqual([]);
    expect(stepsOf(survival).filter(allFieldsAdded).map((step) => step.id)).toEqual([
      "voltages-and-cells-air",
      "oxygen-flush-and-calibration",
    ]);
  });

  test.each(UNIT_GENERATIONS)("post dive %s: every field is added, because the official list prints no blank", (generation) => {
    const postDive = getChecklist("postDive", generation);
    expect(added(postDive)).toEqual([
      "battery-voltages/external-volts",
      "battery-voltages/internal-volts",
      "oxygen-and-dive-time/oxygen-pressure",
      "oxygen-and-dive-time/dive-time",
    ]);
    expect(unmarked(postDive)).toEqual([]);
  });

  test("a step with no field is not a step in which every field is added", () => {
    for (const checklist of CHECKLISTS) {
      for (const step of stepsOf(checklist)) {
        if (step.fields.length === 0) expect(allFieldsAdded(step)).toBe(false);
      }
    }
  });

  test("a range's origin and a field's origin follow the governing checklist", () => {
    for (const checklist of CHECKLISTS) {
      for (const { field } of fieldsOf(checklist)) {
        if (field.kind !== "number" || field.expected === undefined) continue;
        // A range this app applies always sits on a field this app added. On Survival, the official
        // list prints no blanks and no ranges, so both carry origin "app" while appliedFromAssembly
        // records that the Assembly checklist prints the range for cells 1, 2, 3C and external battery.
        if (field.expected.origin === "app") expect(isAddedField(field)).toBe(true);
      }
    }
    const survivalCell = findStep(getChecklist("survival", "gen1"), "voltages-and-cells-air").fields.find((field) => field.id === "cell-1-mv");
    expect(survivalCell).toMatchObject({ origin: "app", expected: { origin: "app", appliedFromAssembly: true } });
  });
});

describe("timers", () => {
  test.each(UNIT_GENERATIONS)("assembly %s carries the three official minimums", (generation) => {
    const timed = stepsOf(getChecklist("assembly", generation))
      .filter((step) => step.timer !== undefined)
      .map((step) => [step.officialNumber, step.id, step.timer?.minimumSeconds]);
    expect(timed).toEqual([
      [24, "negative-test", 30],
      [25, "positive-test", 120],
      [28, "prebreathe", 300],
    ]);
  });

  test("no other list has a timer: their official lists state no times", () => {
    for (const kind of ["survival", "preflight", "postDive"] as const) {
      for (const generation of UNIT_GENERATIONS) {
        for (const step of stepsOf(getChecklist(kind, generation))) expect(step.timer).toBeUndefined();
      }
    }
  });
});

describe("fields", () => {
  const summary = (step: StepDefinition) =>
    step.fields.map((field) => [field.id, field.kind, field.kind === "number" ? field.quantity : null, field.role, field.required]);

  test.each(UNIT_GENERATIONS)("assembly %s records what the official list has blanks for", (generation) => {
    const assembly = getChecklist("assembly", generation);
    expect(summary(findStep(assembly, "analyze-gas"))).toEqual([
      ["oxygen-o2", "number", "percent", "oxygen-o2-percent", true],
      ["diluent-o2", "number", "percent", "diluent-o2-percent", true],
      ["diluent-he", "number", "percent", "diluent-he-percent", false],
      ["bailout2-o2", "number", "percent", "bailout2-o2-percent", false],
      ["bailout2-he", "number", "percent", "bailout2-he-percent", false],
    ]);
    expect(summary(findStep(assembly, "battery-voltages"))).toEqual([
      ["external-volts", "number", "volts", "battery-external-volts", true],
      ["internal-volts", "number", "volts", "battery-internal-volts", true],
    ]);
    expect(summary(findStep(assembly, "scrubber-record"))).toEqual([
      ["kind", "choice", null, "scrubber-kind", true],
      ["sorb-type", "text", null, "scrubber-sorb-type", true],
      ["condition", "choice", null, "scrubber-condition", true],
      ["minutes-used", "number", "minutes", "scrubber-minutes-used", true],
    ]);
    expect(summary(findStep(assembly, "oxygen-on"))).toEqual([
      ["oxygen-pressure", "number", "pressure", "oxygen-cylinder-pressure", true],
    ]);
    // App additions: optional, because the official list has no blank on this step.
    expect(summary(findStep(assembly, "leak-down"))).toEqual([
      ["start-pressure", "number", "pressure", "leakdown-start-pressure", false],
      ["end-pressure", "number", "pressure", "leakdown-end-pressure", false],
    ]);
    const stepsWithFields = stepsOf(assembly)
      .filter((step) => step.fields.length > 0)
      .map((step) => step.officialNumber);
    expect(stepsWithFields).toEqual([3, 4, 5, 8, 15, 26, 27]);
  });

  test.each(UNIT_GENERATIONS)("survival %s records the voltages and the cell readings its items call for", (generation) => {
    const survival = getChecklist("survival", generation);
    expect(summary(findStep(survival, "voltages-and-cells-air")).slice(0, 2)).toEqual([
      ["internal-volts", "number", "volts", "battery-internal-volts", true],
      ["external-volts", "number", "volts", "battery-external-volts", true],
    ]);
    const stepsWithFields = stepsOf(survival)
      .filter((step) => step.fields.length > 0)
      .map((step) => step.id);
    expect(stepsWithFields).toEqual(["voltages-and-cells-air", "oxygen-flush-and-calibration"]);
  });

  test.each(UNIT_GENERATIONS)("preflight %s has no fields at all", (generation) => {
    expect(fieldsOf(getChecklist("preflight", generation))).toEqual([]);
  });

  test.each(UNIT_GENERATIONS)("post dive %s keeps its readings in the after-dive section", (generation) => {
    const postDive = getChecklist("postDive", generation);
    expect(summary(findStep(postDive, "oxygen-and-dive-time"))).toEqual([
      ["oxygen-pressure", "number", "pressure", "oxygen-pressure-remaining", true],
      ["dive-time", "number", "minutes", "dive-time-minutes", true],
    ]);
    expect(summary(findStep(postDive, "battery-voltages"))).toEqual([
      ["external-volts", "number", "volts", "battery-external-volts", false],
      ["internal-volts", "number", "volts", "battery-internal-volts", false],
    ]);
    const [afterDive, endOfDay] = postDive.sections;
    expect(afterDive?.steps.filter((step) => step.fields.length > 0).map((step) => step.id)).toEqual([
      "battery-voltages",
      "oxygen-and-dive-time",
    ]);
    expect(endOfDay?.steps.every((step) => step.fields.length === 0)).toBe(true);
  });

  test.each(ALL)("%s: a role appears once, or once per cell position and gas", (_id, checklist) => {
    const seen = new Set<string>();
    for (const { field } of fieldsOf(checklist)) {
      if (field.role === undefined) continue;
      const binding = field.kind === "number" || field.kind === "toggle" ? field.cell : undefined;
      const key = binding === undefined ? field.role : `${field.role}:${binding.position}:${binding.gas}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
  });

  test.each(ALL)("%s: text fields have a sensible length limit", (_id, checklist) => {
    for (const { field } of fieldsOf(checklist)) {
      if (field.kind !== "text") continue;
      expect(Number.isInteger(field.maxLength)).toBe(true);
      expect(field.maxLength).toBeGreaterThan(0);
      expect(field.maxLength).toBeLessThanOrEqual(200);
    }
  });
});

describe("re-verification marks", () => {
  const marked = (kind: ChecklistKind, generation: UnitGeneration) =>
    stepsOf(getChecklist(kind, generation))
      .filter((step) => step.reverifyOnResume)
      .map((step) => step.id);

  test.each(UNIT_GENERATIONS)("assembly %s", (generation) => {
    expect(marked("assembly", generation)).toEqual([
      "oxygen-flush",
      "calibrate",
      "oxygen-supply",
      "negative-test",
      "positive-test",
    ]);
  });

  test.each(UNIT_GENERATIONS)("assembly %s leaves steps 26 and 27 unmarked: each leaves a valve the next step moves on purpose", (generation) => {
    const assembly = getChecklist("assembly", generation);
    expect(findStep(assembly, "oxygen-on")).toMatchObject({ officialNumber: 26, reverifyOnResume: false });
    expect(findStep(assembly, "leak-down")).toMatchObject({ officialNumber: 27, reverifyOnResume: false });
  });

  test.each(UNIT_GENERATIONS)("assembly %s: the pressure tests are rechecked only while step 26 is pending, and the prebreathe is not rechecked", (generation) => {
    // The official order runs both tests before step 26 opens the oxygen. No manufacturer list
    // repeats them once it is open, or repeats this prebreathe (owner's decision, 20 December 2026).
    const assembly = getChecklist("assembly", generation);
    expect(findStep(assembly, "negative-test")).toMatchObject({ officialNumber: 24, reverifyOnResume: true, reverifyUntil: "oxygen-on" });
    expect(findStep(assembly, "positive-test")).toMatchObject({ officialNumber: 25, reverifyOnResume: true, reverifyUntil: "oxygen-on" });
    expect(findStep(assembly, "oxygen-on").officialNumber).toBe(26);
    const prebreathe = findStep(assembly, "prebreathe");
    expect(prebreathe).toMatchObject({ officialNumber: 28, reverifyOnResume: false });
    expect(prebreathe.reverifyUntil).toBeUndefined();
  });

  test.each(UNIT_GENERATIONS)("survival %s", (generation) => {
    expect(marked("survival", generation)).toEqual([
      "cylinder-contents",
      "valves-and-pressure-checks",
      "oxygen-flush-and-calibration",
    ]);
  });

  test.each(UNIT_GENERATIONS)("preflight %s marks every step", (generation) => {
    expect(marked("preflight", generation)).toEqual(stepIds(getChecklist("preflight", generation)));
  });

  test("post dive marks the after-dive valve and power states only", () => {
    expect(marked("postDive", "gen1")).toEqual(["close-dsv", "close-valves", "power-off"]);
    expect(marked("postDive", "gen2")).toEqual(["close-dsv", "close-valves", "power-off"]);
  });
});

/** documentation/engine.md rule 6.7: where a re-verification mark may end. */
describe("re-verification scope", () => {
  test.each(ALL)("%s: reverifyUntil sits only on a marked step and names a later step of the same checklist", (_id, checklist) => {
    const order = stepIds(checklist);
    for (const step of stepsOf(checklist)) {
      if (step.reverifyUntil === undefined) continue;
      expect({ step: step.id, marked: step.reverifyOnResume }).toEqual({ step: step.id, marked: true });
      const target = order.indexOf(step.reverifyUntil);
      expect({ step: step.id, names: step.reverifyUntil, found: target !== -1 }).toEqual({
        step: step.id,
        names: step.reverifyUntil,
        found: true,
      });
      expect(target).toBeGreaterThan(order.indexOf(step.id));
    }
  });

  test.each(UNIT_GENERATIONS)("assembly %s: the oxygen flush is re-verified only until the oxygen readings are recorded", (generation) => {
    const assembly = getChecklist("assembly", generation);
    expect(findStep(assembly, "oxygen-flush")).toMatchObject({
      officialNumber: 13,
      reverifyOnResume: true,
      reverifyUntil: "cells-in-oxygen",
    });
    expect(findStep(assembly, "cells-in-oxygen").officialNumber).toBe(15);
  });

  test("no other step ends its mark early", () => {
    const scoped = CHECKLISTS.flatMap((checklist) =>
      stepsOf(checklist)
        .filter((step) => step.reverifyUntil !== undefined)
        .map((step) => `${checklist.id}:${step.id}`),
    );
    expect(scoped).toEqual([
      "assembly.gen1:oxygen-flush",
      "assembly.gen1:negative-test",
      "assembly.gen1:positive-test",
      "assembly.gen2:oxygen-flush",
      "assembly.gen2:negative-test",
      "assembly.gen2:positive-test",
    ]);
  });
});

/** documentation/engine.md rules 8.4, 8.5, and 8.7: the calibration steps redone, never confirmed. */
describe("calibration redo rules", () => {
  test.each(UNIT_GENERATIONS)("assembly %s: steps 13, 14, and 15 are one sequence, in official order", (generation) => {
    const assembly = getChecklist("assembly", generation);
    expect(assembly.redoSequence).toEqual(["oxygen-flush", "calibrate", "cells-in-oxygen"]);
    expect((assembly.redoSequence ?? []).map((id) => findStep(assembly, id).officialNumber)).toEqual([13, 14, 15]);
  });

  test("no other checklist declares a redo sequence", () => {
    const declared = CHECKLISTS.filter((checklist) => checklist.redoSequence !== undefined).map((checklist) => checklist.id);
    expect(declared).toEqual(["assembly.gen1", "assembly.gen2"]);
  });

  test.each(UNIT_GENERATIONS)("assembly %s: reopening calibration also reopens the later steps that are done (owner's decision, 20 December 2026)", (generation) => {
    // Step 13 sets the canister up with the calibration caps and step 17 fastens it to the
    // counterlungs, so calibrating again after step 17 takes the assembled unit apart.
    const assembly = getChecklist("assembly", generation);
    expect(assembly.redoReopensLaterSteps).toBe(true);
    expect(findStep(assembly, "mount-canister").officialNumber).toBe(17);
  });

  test("no other checklist reopens later steps with a redo", () => {
    const declared = CHECKLISTS.filter((checklist) => checklist.redoReopensLaterSteps !== undefined).map((checklist) => checklist.id);
    expect(declared).toEqual(["assembly.gen1", "assembly.gen2"]);
  });

  test.each(UNIT_GENERATIONS)("survival %s: the flush and calibration step is redone after a gap, never confirmed", (generation) => {
    expect(findStep(getChecklist("survival", generation), "oxygen-flush-and-calibration")).toMatchObject({
      reverifyOnResume: true,
      reverifyRequiresRedo: true,
    });
  });

  test("no other step is marked as redone: a timed step is redone by its timer alone", () => {
    const marked = CHECKLISTS.flatMap((checklist) =>
      stepsOf(checklist)
        .filter((step) => step.reverifyRequiresRedo !== undefined)
        .map((step) => `${checklist.id}:${step.id}`),
    );
    expect(marked).toEqual(["survival.gen1:oxygen-flush-and-calibration", "survival.gen2:oxygen-flush-and-calibration"]);
  });
});

describe("what the generations share", () => {
  test("assembly, survival, and preflight have the same structure in both generations", () => {
    for (const kind of ["assembly", "survival", "preflight"] as const) {
      expect(getChecklist(kind, "gen2").sections).toEqual(getChecklist(kind, "gen1").sections);
    }
  });

  test("post dive shares the end of the day and differs right after the dive", () => {
    const [afterDive1, endOfDay1] = getChecklist("postDive", "gen1").sections;
    const [afterDive2, endOfDay2] = getChecklist("postDive", "gen2").sections;
    expect(endOfDay2).toEqual(endOfDay1);
    expect(afterDive1?.steps.map((step) => step.id)).toEqual([
      "close-dsv",
      "setpoint-low",
      "battery-voltages",
      "oxygen-and-dive-time",
      "close-valves",
      "power-off",
    ]);
    expect(afterDive2?.steps.map((step) => step.id)).toEqual([
      "close-dsv",
      "cylinder-contents",
      "setpoint-low",
      "battery-voltages",
      "oxygen-and-dive-time",
      "close-valves",
      "power-off",
    ]);
    expect(endOfDay1?.steps.map((step) => step.id)).toEqual([
      "rinse-unit",
      "remove-electronics",
      "scrubber-out",
      "disassemble-loop",
      "wipe-head",
      "flush-loop-parts",
      "soak-loop-parts",
      "sanitize-counterlungs",
      "rinse-loop-parts",
      "hang-to-dry",
      "dry-before-storage",
      "long-term-storage",
    ]);
  });

  test("assembly step order is pinned", () => {
    expect(stepIds(getChecklist("assembly", "gen1"))).toEqual([
      "disinfect-loop",
      "fill-cylinders",
      "analyze-gas",
      "cells-in-air",
      "battery-voltages",
      "hud-check",
      "inspect-canister",
      "scrubber-record",
      "load-scrubber",
      "bore-plug",
      "install-head",
      "install-lid",
      "oxygen-flush",
      "calibrate",
      "cells-in-oxygen",
      "water-trap-tubes",
      "mount-canister",
      "inspect-loop-parts",
      "dsv-stereo-check",
      "connect-loop-hoses",
      "route-cables",
      "oxygen-supply",
      "cover-and-cylinder",
      "negative-test",
      "positive-test",
      "oxygen-on",
      "leak-down",
      "prebreathe",
      "computer-gases",
      "bailout-regulators",
    ]);
  });

  test("survival and preflight step order is pinned", () => {
    expect(stepIds(getChecklist("survival", "gen1"))).toEqual([
      "scrubber-installed",
      "cylinder-contents",
      "valves-and-pressure-checks",
      "voltages-and-cells-air",
      "oxygen-flush-and-calibration",
      "preflight-next",
    ]);
    expect(stepIds(getChecklist("preflight", "gen1"))).toEqual([
      "gas-on",
      "adv-and-mavs",
      "handsets-and-hud",
      "prebreathe",
      "bcd-and-drysuit",
      "bailout",
    ]);
  });
});
