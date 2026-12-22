import { describe, expect, it } from "vitest";
import { defaultUnit, unitChoices } from "../rig/config";
import { mappedSteps, parts, partsForStep } from "../rig/parts";
import { cellStill, partsStill, partStill, stepStill, unitStill } from "./stills";

const GENERATIONS = ["gen1", "gen2"] as const;

describe.each(GENERATIONS)("the %s stills", (generation) => {
  it("has a picture of the whole unit in every bag color, one of its parts, and one of a cell", () => {
    const colors = Object.keys(unitChoices.bagColor) as (keyof typeof unitChoices.bagColor)[];
    const sources = colors.map((bagColor) => unitStill(generation, { ...defaultUnit, bagColor }).src);
    expect(new Set(sources).size).toBe(colors.length);
    expect(partsStill(generation).src).toBeTruthy();
    expect(cellStill(generation).src).not.toBe(partStill(generation, "cells").src);
  });

  it("names every part a mapped step covers, as the 3D view does", () => {
    for (const step of mappedSteps) {
      const covered = partsForStep(step);
      expect(stepStill(generation, step).label, step).toBe(covered.map((part) => parts[part]).join(", "));
    }
  });

  it("has a second picture for Sunlight of the parts drawn inside a see-through unit, and of no other", () => {
    for (const part of ["counterlungs", "electronics"] as const) {
      const picture = partStill(generation, part);
      expect(picture.sunlight, part).toBeTruthy();
      expect(picture.sunlight, part).not.toBe(picture.src);
    }
    expect(partStill(generation, "cells").sunlight).toBeUndefined();
  });

  it("shows the whole unit for a step with no part", () => {
    expect(stepStill(generation, "prebreathe")).toEqual(unitStill(generation));
    expect(stepStill(generation, undefined)).toEqual(unitStill(generation));
  });

  it("does not show a part the diver's equipment setup replaces", () => {
    expect(stepStill(generation, "hud-check", { ...defaultUnit, display: "nerd2" }).label).toBe("Whole unit");
    expect(stepStill(generation, "computer-gases", { ...defaultUnit, controller: "nerd2" }).label).toBe("Whole unit");
    expect(stepStill(generation, "oxygen-on", { ...defaultUnit, oxygen: "offboard" }).label).toBe("Whole unit");
    expect(stepStill(generation, "hud-check")).toEqual(partStill(generation, "hud"));
  });
});
