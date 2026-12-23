import { describe, expect, it } from "vitest";
import { ADDED_STEP_MARK } from "../checklists";
import type { RunState } from "../engine";
import { addedMarkFor, currentContent, runPressureUnit } from "./content";

describe("addedMarkFor", () => {
  it("marks the second generation power-down step, with where it comes from", () => {
    const content = currentContent("postDive", "gen2");
    const note = content.text.steps["power-off"]?.originNote;
    expect(note).toMatch(/^The printed Gen 2 list has no such item/);
    expect(addedMarkFor(content, "power-off")).toEqual({ label: ADDED_STEP_MARK, note });
  });

  it("leaves the same step unmarked on a first generation unit, whose printed list has it", () => {
    expect(addedMarkFor(currentContent("postDive", "gen1"), "power-off")).toBeUndefined();
  });

  it("leaves a manufacturer step and an id the content lacks unmarked", () => {
    const content = currentContent("postDive", "gen2");
    expect(addedMarkFor(content, "close-valves")).toBeUndefined();
    expect(addedMarkFor(content, "no-such-step")).toBeUndefined();
  });
});

describe("runPressureUnit", () => {
  const pressure = (raw: string, unit: "bar" | "psi") => ({ kind: "number", raw, unit }) as const;
  const run = (steps: Record<string, unknown>) => ({ steps }) as unknown as RunState;

  it("is the unit of the run's first recorded pressure, whatever is set now", () => {
    const state = run({
      later: { completedAt: "2026-12-23T10:05:00.000Z", values: { o2: pressure("140", "bar") } },
      first: { completedAt: "2026-12-23T10:00:00.000Z", values: { mv: { kind: "number", raw: "10", unit: "mV" }, o2: pressure("2000", "psi") } },
      pending: { values: {} },
    });
    expect(runPressureUnit(state, {}, "bar")).toBe("psi");
  });

  it("is the unit of what is typed in the step before any is recorded, and else the setting", () => {
    expect(runPressureUnit(run({}), { o2: pressure("2000", "psi") }, "bar")).toBe("psi");
    expect(runPressureUnit(run({}), { o2: pressure("", "psi") }, "bar")).toBe("bar");
  });
});
