import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import type { RunState } from "./types";
import { conditionHolds, fieldVisible, parseDecimal, stepApplies } from "./values";
import { definition } from "./testing/fixtures";

const kindIsRadial = { stepId: "scrubber", fieldId: "kind", equals: "radial" } as const;

function stateWith(steps: RunState["steps"], sectionIds?: readonly string[]): RunState {
  return {
    runId: "r",
    content: { checklistId: "assembly.gen2", structureVersion: 1, textPackId: "original", textVersion: 3 },
    kind: "assembly",
    generation: "gen2",
    ...(sectionIds === undefined ? {} : { sectionIds }),
    startedAt: "2026-12-19T12:00:00.000Z",
    status: "active",
    steps,
    acknowledgements: [],
    notes: [],
    lastEventAt: "2026-12-19T12:00:00.000Z",
    lastHlc: "0000000000001-0000-test",
    lastWorkAt: "2026-12-19T12:00:00.000Z",
    lastWorkHlc: "0000000000001-0000-test",
    heads: [],
    missing: [],
    anomalies: [],
  };
}

const scrubberCompleted = (kind: string): RunState["steps"] => ({
  scrubber: { status: "completed", values: { kind: { kind: "choice", option: kind } }, completions: 1, completedHlc: "x" },
});

function step(id: string) {
  const found = definition.sections.flatMap((s) => s.steps).find((candidate) => candidate.id === id);
  if (found === undefined) throw new Error(id);
  return found;
}

describe("parseDecimal", () => {
  it("6.2 accepts an optional leading -, digits, and at most one . or , with at least one digit", () => {
    const accepted: [string, number][] = [
      ["0", 0],
      ["11.50", 11.5],
      ["11,50", 11.5],
      ["-3", -3],
      ["-0.5", -0.5],
      [".5", 0.5],
      [",5", 0.5],
      ["5.", 5],
      ["-,5", -0.5],
      ["007", 7],
    ];
    for (const [raw, value] of accepted) expect(parseDecimal(raw)).toEqual({ ok: true, value });
  });

  it("6.2 rejects exponents, thousands separators, units, inner and surrounding spaces, and empty input", () => {
    const rejected = ["", "-", ".", ",", "1e3", "1E3", "1,000.5", "1.000,5", "1.2.3", "10 mV", "10mV", "1 0", " 10", "10 ", "+5", "--5", "5-", "0x10", "Infinity", "NaN", "١٢"];
    for (const raw of rejected) expect(parseDecimal(raw)).toEqual({ ok: false, error: { code: "invalid-number" } });
  });

  it("6.2 any string of the accepted shape parses to the same number as its dot form", () => {
    fc.assert(
      fc.property(fc.stringMatching(/^-?[0-9]{1,6}([.,][0-9]{0,6})?$/), (raw) => {
        const result = parseDecimal(raw);
        expect(result).toEqual({ ok: true, value: Number(raw.replace(",", ".")) });
      }),
    );
  });

  it("6.2 any string containing a character outside digits, -, . and , fails", () => {
    fc.assert(
      fc.property(fc.string(), fc.string({ minLength: 1 }).filter((t) => /[^0-9.,-]/.test(t)), fc.string(), (a, bad, b) => {
        expect(parseDecimal(a + bad + b).ok).toBe(false);
      }),
    );
  });
});

describe("conditions, visibility, applicability", () => {
  it("6.5 a condition on another step reads its standing completion", () => {
    expect(conditionHolds(kindIsRadial, stateWith(scrubberCompleted("radial")))).toBe(true);
    expect(conditionHolds(kindIsRadial, stateWith(scrubberCompleted("axial")))).toBe(false);
  });

  it("6.5 a step that is not completed holds no value, so the condition does not hold", () => {
    expect(conditionHolds(kindIsRadial, stateWith({}))).toBe(false);
    const reopened: RunState["steps"] = { scrubber: { status: "pending", values: {}, completions: 1 } };
    expect(conditionHolds(kindIsRadial, stateWith(reopened))).toBe(false);
    const skipped: RunState["steps"] = { scrubber: { status: "skipped", values: {}, skippedReason: "x", completions: 0 } };
    expect(conditionHolds(kindIsRadial, stateWith(skipped))).toBe(false);
  });

  it("6.5 a condition on the step being completed reads the command's input, not the state", () => {
    const current = { stepId: "scrubber", values: { kind: { kind: "choice", option: "radial" } } } as const;
    expect(conditionHolds(kindIsRadial, stateWith(scrubberCompleted("axial")), current)).toBe(true);
    const empty = { stepId: "scrubber", values: {} };
    expect(conditionHolds(kindIsRadial, stateWith(scrubberCompleted("radial")), empty)).toBe(false);
  });

  it("6.6 a field is visible when it has no visibleWhen or its condition holds", () => {
    const [kind, , minutes] = step("scrubber").fields;
    if (kind === undefined || minutes === undefined) throw new Error("fixture");
    expect(fieldVisible(kind, stateWith({}))).toBe(true);
    expect(fieldVisible(minutes, stateWith({}))).toBe(false);
    expect(fieldVisible(minutes, stateWith(scrubberCompleted("radial")))).toBe(true);
  });

  it("6.6 a step applies when it has no appliesWhen or its condition holds", () => {
    expect(stepApplies(definition, step("pressure"), stateWith({}))).toBe(true);
    expect(stepApplies(definition, step("packing"), stateWith({}))).toBe(false);
    expect(stepApplies(definition, step("packing"), stateWith(scrubberCompleted("radial")))).toBe(true);
  });

  it("6.6 a step applies only when its section is in the run's scope; no scope covers every section", () => {
    expect(stepApplies(definition, step("battery"), stateWith({}, ["prep"]))).toBe(false);
    expect(stepApplies(definition, step("pressure"), stateWith({}, ["prep"]))).toBe(true);
    expect(stepApplies(definition, step("battery"), stateWith({}))).toBe(true);
    expect(stepApplies(definition, step("packing"), stateWith(scrubberCompleted("radial"), ["prep"]))).toBe(false);
  });

  it("6.6 a step that is not in the definition does not apply", () => {
    expect(stepApplies(definition, { id: "ghost", officialNumber: 1, fields: [], reverifyOnResume: false }, stateWith({}))).toBe(false);
  });
});
