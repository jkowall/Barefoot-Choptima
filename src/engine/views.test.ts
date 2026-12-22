import { describe, expect, it } from "vitest";
import type { StepDefinition, StepText } from "../checklists/types";
import type { RunState } from "./types";
import {
  idleGapSeconds,
  nextStep,
  orderedSteps,
  outstandingSteps,
  progress,
  rangeFlags,
  runOutcome,
  staleSteps,
  stepWording,
  timerStatus,
  valuesForCompletion,
} from "./views";
import { checklistText, definition, instantAt } from "./testing/fixtures";

function stateWith(steps: RunState["steps"], extra: Partial<RunState> = {}): RunState {
  return {
    runId: "r",
    content: { checklistId: "assembly.gen2", structureVersion: 1, textPackId: "original", textVersion: 3 },
    kind: "assembly",
    generation: "gen2",
    startedAt: instantAt(0),
    status: "active",
    steps,
    acknowledgements: [],
    notes: [],
    lastEventAt: instantAt(10),
    lastHlc: "0000000000001-0000-test",
    lastWorkAt: instantAt(10),
    lastWorkHlc: "0000000000001-0000-test",
    heads: [],
    missing: [],
    anomalies: [],
    ...extra,
  };
}

function step(id: string): StepDefinition {
  const found = definition.sections.flatMap((s) => s.steps).find((candidate) => candidate.id === id);
  if (found === undefined) throw new Error(id);
  return found;
}

const radial: RunState["steps"] = {
  scrubber: {
    status: "completed",
    values: { kind: { kind: "choice", option: "radial" }, sorb: { kind: "choice", option: "cartridge" } },
    completions: 1,
    completedHlc: "1",
    changedHlc: "1",
  },
};

describe("step lists", () => {
  it("6.6 ordered steps leave out steps that do not apply, in official order with status", () => {
    expect(orderedSteps(definition, stateWith({})).map((v) => v.stepId)).toEqual(["cells", "pressure", "scrubber", "prebreathe", "battery", "loop"]);
    const views = orderedSteps(definition, stateWith(radial));
    expect(views.map((v) => v.stepId)).toEqual(["cells", "pressure", "scrubber", "packing", "prebreathe", "battery", "loop"]);
    expect(views[2]).toEqual({ stepId: "scrubber", sectionId: "prep", officialNumber: 3, status: "completed" });
  });

  it("6.6 ordered steps, next step, progress, outstanding, and stale leave out steps outside the scope", () => {
    const scoped = stateWith(radial, { sectionIds: ["checks"] });
    expect(orderedSteps(definition, scoped).map((v) => v.stepId)).toEqual(["packing", "prebreathe", "battery", "loop"]);
    expect(nextStep(definition, scoped)?.stepId).toBe("packing");
    expect(progress(definition, scoped)).toEqual({ applicable: 4, completed: 0, skipped: 0, pending: 4 });
    expect(outstandingSteps(definition, scoped)).toEqual(["packing", "prebreathe", "battery", "loop"]);
    const loopDone: RunState["steps"] = {
      ...radial,
      loop: { status: "completed", values: {}, completions: 1, completedHlc: "0", changedHlc: "0" },
      cells: { status: "completed", values: {}, completions: 1, completedHlc: "0", changedHlc: "0" },
    };
    expect(staleSteps(definition, checklistText, stateWith(loopDone))).toEqual(["loop"]);
    expect(staleSteps(definition, checklistText, stateWith(loopDone, { sectionIds: ["prep"] }))).toEqual([]);
  });

  it("5.8 progress counts completed, skipped, and pending among steps that apply", () => {
    const steps: RunState["steps"] = {
      ...radial,
      cells: { status: "skipped", values: {}, skippedReason: "x", completions: 0 },
    };
    expect(progress(definition, stateWith(steps))).toEqual({ applicable: 7, completed: 1, skipped: 1, pending: 5 });
    expect(nextStep(definition, stateWith(steps))?.stepId).toBe("pressure");
  });

  it("5.12 runOutcome reports active and abandoned runs plainly", () => {
    expect(runOutcome(definition, checklistText, stateWith({}))).toEqual({ kind: "active" });
    expect(runOutcome(definition, checklistText, stateWith({}, { status: "abandoned" }))).toEqual({ kind: "abandoned" });
    expect(runOutcome(definition, checklistText, stateWith({}, { status: "completed" }))).toMatchObject({ kind: "completed-with-open-steps" });
  });
});

describe("wording", () => {
  const text: StepText = {
    action: "Default action.",
    detail: "Default detail.",
    variants: [
      { when: { stepId: "scrubber", fieldId: "kind", equals: "axial" }, action: "Axial action.", detail: "Axial detail." },
      { when: { stepId: "scrubber", fieldId: "sorb", equals: "cartridge" }, action: "Cartridge action." },
      { when: { stepId: "scrubber", fieldId: "kind", equals: "radial" }, action: "Radial action." },
    ],
  };

  it("6.5 with no condition holding, the default wording applies", () => {
    expect(stepWording(text, stateWith({}))).toEqual({ action: "Default action.", detail: "Default detail." });
  });

  it("6.5 the first variant whose condition holds replaces action and detail", () => {
    expect(stepWording(text, stateWith(radial))).toEqual({ action: "Cartridge action." });
    const current = { stepId: "scrubber", values: { kind: { kind: "choice", option: "axial" } } } as const;
    expect(stepWording(text, stateWith(radial), current)).toEqual({ action: "Axial action.", detail: "Axial detail." });
  });
});

describe("values a completion would record", () => {
  it("5.5 previews the recorded values without issuing a command", () => {
    const preview = valuesForCompletion(definition, stateWith({}), {
      stepId: "scrubber",
      values: { kind: { kind: "choice", option: "radial" }, sorb: { kind: "choice", option: "granular" }, minutes: { kind: "number", raw: " 45 ", unit: "min" } },
      cellsByPosition: {},
    });
    expect(preview).toEqual({
      ok: true,
      value: { kind: { kind: "choice", option: "radial" }, sorb: { kind: "choice", option: "granular" }, minutes: { kind: "number", raw: "45", unit: "min" } },
    });
  });
});

describe("range flags", () => {
  it("5.9 and 6.3 flags values outside the range with inclusive bounds, showing the stored string", () => {
    const cells = step("cells");
    const mv = (raw: string) => ({ kind: "number", raw, unit: "mV" }) as const;
    expect(rangeFlags(cells, { c1: mv("9"), c2: mv("13,0") })).toEqual([]);
    expect(rangeFlags(cells, { c1: mv("8,99"), c2: mv("13.01") })).toEqual([
      { fieldId: "c1", raw: "8,99", direction: "below", range: { min: 9, max: 13, origin: "manufacturer" } },
      { fieldId: "c2", raw: "13.01", direction: "above", range: { min: 9, max: 13, origin: "manufacturer" } },
    ]);
    expect(rangeFlags(step("battery"), { volts: { kind: "number", raw: "1.4", unit: "V" } })).toMatchObject([{ direction: "below" }]);
  });

  it("5.9 skips missing and unparseable values, and pressure, which has no fixed unit", () => {
    const pressure: StepDefinition = {
      id: "p",
      officialNumber: 1,
      reverifyOnResume: false,
      fields: [{ id: "o2", kind: "number", quantity: "pressure", required: true, expected: { max: 1, origin: "app" } }],
    };
    expect(rangeFlags(pressure, { o2: { kind: "number", raw: "200", unit: "bar" } })).toEqual([]);
    expect(rangeFlags(step("cells"), { c1: { kind: "number", raw: "abc", unit: "mV" } })).toEqual([]);
  });
});

describe("timer status", () => {
  const prebreathe = step("prebreathe");

  it("7.1 elapsed time is now minus the start; nothing is stored as ticking", () => {
    expect(timerStatus(step("pressure"), undefined, instantAt(0))).toEqual({ kind: "none" });
    expect(timerStatus(prebreathe, undefined, instantAt(0))).toEqual({ kind: "not-started", minimumSeconds: 180 });
    const running = { status: "pending", values: {}, completions: 0, timerStartedAt: instantAt(100) } as const;
    expect(timerStatus(prebreathe, running, instantAt(279.5))).toEqual({
      kind: "running",
      startedAt: instantAt(100),
      minimumSeconds: 180,
      elapsedMs: 179_500,
      remainingSeconds: 1,
      minimumMet: false,
    });
    expect(timerStatus(prebreathe, running, instantAt(280))).toMatchObject({ remainingSeconds: 0, minimumMet: true });
  });

  it("7.3 a completed timed step shows its record", () => {
    const record = { startedAt: instantAt(0), endedAt: instantAt(10), minimumSeconds: 180, override: { reason: "why" } };
    expect(timerStatus(prebreathe, { status: "completed", values: {}, completions: 1, timer: record }, instantAt(50))).toEqual({ kind: "recorded", record });
  });

  it("7.4 an elapsed time below zero counts as zero", () => {
    const running = { status: "pending", values: {}, completions: 0, timerStartedAt: instantAt(100) } as const;
    expect(timerStatus(prebreathe, running, instantAt(40))).toMatchObject({ kind: "running", elapsedMs: 0, remainingSeconds: 180, minimumMet: false });
  });

  it("7.1 an unreadable start gives an unreadable status rather than a guess", () => {
    const broken = { status: "pending", values: {}, completions: 0, timerStartedAt: "2026-02-30T00:00:00Z" } as const;
    expect(timerStatus(prebreathe, broken, instantAt(0))).toEqual({ kind: "unreadable", startedAt: "2026-02-30T00:00:00Z", minimumSeconds: 180 });
  });
});

describe("idle gap", () => {
  it("8.1 idleGapSeconds is now minus lastEventAt for an active run, never negative", () => {
    expect(idleGapSeconds(stateWith({}), instantAt(70.9))).toBe(60);
    expect(idleGapSeconds(stateWith({}), instantAt(5))).toBe(0);
    expect(idleGapSeconds(stateWith({}, { status: "completed" }), instantAt(70))).toBeUndefined();
    expect(idleGapSeconds(stateWith({}), "not an instant")).toBeUndefined();
  });
});
