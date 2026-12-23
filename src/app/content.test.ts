import { describe, expect, it } from "vitest";
import { ADDED_STEP_MARK } from "../checklists";
import type { RunEvent } from "../engine";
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
  const completed = (values: Record<string, unknown>) => ({ type: "step.completed", values }) as unknown as RunEvent;
  const reopened = { type: "step.reopened" } as unknown as RunEvent;

  it("is the unit of the run's first recorded pressure, whatever is set now", () => {
    const events = [completed({ mv: { kind: "number", raw: "10", unit: "mV" }, o2: pressure("2000", "psi") }), completed({ o2: pressure("140", "bar") })];
    expect(runPressureUnit(events, [{ o2: pressure("140", "bar") }], "bar")).toBe("psi");
  });

  it("stays when the only step with a pressure is reopened", () => {
    expect(runPressureUnit([completed({ o2: pressure("2000", "psi") }), reopened], [{}], "bar")).toBe("psi");
  });

  it("is the unit of what is typed in any step before one is recorded, and else the setting", () => {
    expect(runPressureUnit([], [{}, { o2: pressure("2000", "psi") }], "bar")).toBe("psi");
    expect(runPressureUnit([], [{ o2: pressure("", "psi") }], "bar")).toBe("bar");
  });
});
