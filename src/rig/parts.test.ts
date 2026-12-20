import { describe, expect, it } from "vitest";
import { CHECKLISTS } from "../checklists";
import { coversTanks, mappedSteps, partsForStep, stepPart } from "./parts";

describe("checklist step map", () => {
  const shipped = new Set(CHECKLISTS.flatMap(list => list.sections.flatMap(section => section.steps.map(step => step.id))));

  it("names only steps from the shipped lists", () => {
    expect(mappedSteps.length).toBeGreaterThan(30);
    expect(mappedSteps.filter(id => !shipped.has(id))).toEqual([]);
  });

  it("covers both manual add valves with the ADV, centering on the diluent side", () => {
    expect(partsForStep("adv-and-mavs")).toEqual(["diluent", "oxygenMav"]);
    expect(stepPart("adv-and-mavs")).toBe("diluent");
  });

  it("covers the oxygen cylinder and the diver's tanks when filling and analyzing them, and only then", () => {
    for (const id of ["fill-cylinders", "analyze-gas"]) expect(partsForStep(id)).toEqual(["oxygen"]);
    expect(mappedSteps.filter(coversTanks).sort()).toEqual(["analyze-gas", "fill-cylinders"]);
  });

  it("maps nothing for an unknown step or an inherited name", () => {
    for (const id of ["no-such-step", "toString", "constructor"]) {
      expect(partsForStep(id)).toEqual([]);
      expect(stepPart(id)).toBeUndefined();
      expect(coversTanks(id)).toBe(false);
    }
  });
});
