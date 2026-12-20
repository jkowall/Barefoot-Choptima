import { describe, expect, it } from "vitest";
import { ADDED_STEP_MARK } from "../checklists";
import { addedMarkFor, currentContent } from "./content";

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
