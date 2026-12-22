import { describe, expect, it } from "vitest";
import { CHECKLISTS } from "../checklists";
import { coversBcd, coversTanks, mappedSteps, parts, partsForStep, shortNames, stepPart, tanksForStep } from "./parts";

describe("checklist step map", () => {
  const shipped = new Set(CHECKLISTS.flatMap(list => list.sections.flatMap(section => section.steps.map(step => step.id))));

  it("names only steps from the shipped lists", () => {
    expect(mappedSteps.length).toBeGreaterThan(30);
    expect(mappedSteps.filter(id => !shipped.has(id))).toEqual([]);
  });

  it("leaves only the steps about the whole unit, or about no part of it, without one", () => {
    expect([...shipped].filter(id => !mappedSteps.includes(id)).sort()).toEqual(["dry-before-storage", "preflight-next", "rinse-unit"]);
  });

  it("covers the gauge with the cylinder wherever a step reads the cylinder's pressure", () => {
    for (const id of ["cylinder-contents", "gas-on", "oxygen-on", "leak-down", "oxygen-and-dive-time", "close-valves"]) {
      expect(partsForStep(id), id).toEqual(["oxygen", "regulator"]);
    }
  });

  it("covers the scrubber wherever a step is about what is in the canister", () => {
    for (const id of ["scrubber-record", "load-scrubber", "bore-plug", "scrubber-installed", "scrubber-out"]) expect(stepPart(id), id).toBe("scrubber");
  });

  it("covers both manual add valves with the ADV, centering on the diluent side", () => {
    expect(partsForStep("adv-and-mavs")).toEqual(["diluent", "oxygenMav"]);
    expect(stepPart("adv-and-mavs")).toBe("diluent");
  });

  it("covers the diver's tanks when a step fills, reads, opens or closes them, and their regulators for the bailout", () => {
    for (const id of ["fill-cylinders", "analyze-gas"]) expect(partsForStep(id)).toEqual(["oxygen"]);
    expect(mappedSteps.filter(coversTanks).sort()).toEqual(
      ["analyze-gas", "bailout", "bailout-regulators", "close-valves", "cylinder-contents", "fill-cylinders", "gas-on"]);
    expect(mappedSteps.filter(id => tanksForStep(id) === "all").sort()).toEqual(["bailout", "bailout-regulators"]);
    expect(mappedSteps.filter(coversBcd)).toEqual(["bcd-and-drysuit"]);
  });

  it("maps nothing for an unknown step or an inherited name", () => {
    for (const id of ["no-such-step", "toString", "constructor"]) {
      expect(partsForStep(id)).toEqual([]);
      expect(stepPart(id)).toBeUndefined();
      expect(coversTanks(id)).toBe(false);
      expect(coversBcd(id)).toBe(false);
    }
  });

  it("has a short name for every part, and no two alike", () => {
    expect(Object.keys(shortNames)).toEqual(Object.keys(parts));
    expect(new Set(Object.values(shortNames)).size).toBe(Object.keys(parts).length);
  });
});
