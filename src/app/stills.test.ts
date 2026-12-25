import { describe, expect, it } from "vitest";
import { defaultUnit, unitChoices } from "../rig/config";
import { mappedSteps, partsForStep, shortNames } from "../rig/parts";
import { cellStill, partsStill, partStill, stepStill, unitStill, workLabel } from "./stills";

const GENERATIONS = ["gen1", "gen2"] as const;

describe.each(GENERATIONS)("the %s stills", (generation) => {
  it("has a picture of the whole unit in every bag color, one of its parts, and one of a cell", () => {
    const colors = Object.keys(unitChoices.bagColor) as (keyof typeof unitChoices.bagColor)[];
    const sources = colors.map((bagColor) => unitStill(generation, { ...defaultUnit, bagColor }).src);
    expect(new Set(sources).size).toBe(colors.length);
    expect(partsStill(generation).src).toBeTruthy();
    expect(cellStill(generation).src).not.toBe(partStill(generation, "cells").src);
  });

  it("names every part in the picture, and never shows the whole unit for a step about a part", () => {
    const whole = unitStill(generation);
    for (const step of mappedSteps) {
      const covered = partsForStep(step);
      const picture = stepStill(generation, step);
      if (covered.length === 0) expect(picture, step).toEqual(whole);
      else {
        expect(picture.src, step).not.toBe(whole.src);
        // The cells and the batteries are in no picture together.
        const pictured = step === "voltages-and-cells-air" ? covered.slice(0, 1) : covered;
        expect(picture.label, step).toBe(pictured.map((part) => shortNames[part]).join(", "));
      }
    }
  });

  it("shows the parts of one step in one picture", () => {
    const gauge = stepStill(generation, "cylinder-contents");
    expect([gauge.label, stepStill(generation, "oxygen-on").src]).toEqual(["Oxygen cylinder, Gauge", gauge.src]);
    expect(gauge.src).not.toBe(partStill(generation, "oxygen").src);
    expect(gauge.src).not.toBe(partStill(generation, "regulator").src);
    const loop = stepStill(generation, "negative-test");
    expect([loop.label, stepStill(generation, "positive-test")]).toEqual(["DSV, Hoses", loop]);
    expect(new Set(["cylinder-contents", "handsets-and-hud", "negative-test", "adv-and-mavs", "oxygen-flush", "inspect-canister", "inspect-loop-parts"].map((step) => stepStill(generation, step).src)).size).toBe(7);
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
    expect(stepStill(generation, "rinse-unit")).toEqual(unitStill(generation));
    expect(stepStill(generation, undefined)).toEqual(unitStill(generation));
  });

  it("shows the canister work off the unit, and keeps an EAC and sorb apart", () => {
    for (const step of ["load-scrubber", "bore-plug", "scrubber-record", "scrubber-installed", "scrubber-out"]) {
      const eac = stepStill(generation, step, defaultUnit, "cartridge");
      const sorb = stepStill(generation, step, defaultUnit, "granular");
      expect(eac.src, step).not.toBe(sorb.src);
      expect([workLabel(step, "cartridge"), workLabel(step, "granular")], step).toEqual([eac.label, sorb.label]);
    }
    for (const step of ["load-scrubber", "bore-plug"]) {
      expect(workLabel(step, "cartridge"), step).toMatch(/EAC/);
      expect(workLabel(step, "granular"), step).toMatch(/sorb/);
    }
    for (const media of ["cartridge", "granular"] as const) {
      expect(stepStill(generation, "install-head", defaultUnit, media).label).toBe(shortNames.head);
      expect(stepStill(generation, "install-lid", defaultUnit, media).label).toBe(shortNames.lid);
      // Nothing is in the canister yet when it is inspected.
      expect(stepStill(generation, "inspect-canister", defaultUnit, media)).toEqual(stepStill(generation, "inspect-canister"));
    }
    for (const step of [undefined, "inspect-canister", "cylinder-contents", "toString"]) expect(workLabel(step, "cartridge")).toBeUndefined();
  });

  it("does not say how a scrubber goes in without knowing which one it is", () => {
    for (const step of ["load-scrubber", "bore-plug"]) {
      expect(stepStill(generation, step), step).toEqual(partStill(generation, "scrubber"));
    }
  });

  it("does not show a part the diver's equipment setup replaces", () => {
    expect(stepStill(generation, "hud-check", { ...defaultUnit, display: "nerd2" }).label).toBe("Whole unit");
    expect(stepStill(generation, "computer-gases", { ...defaultUnit, controller: "nerd2" }).label).toBe("Whole unit");
    for (const step of ["analyze-gas", "oxygen-on", "cylinder-contents"]) {
      expect(stepStill(generation, step, { ...defaultUnit, oxygen: "offboard" }).label, step).toBe("Whole unit");
    }
    // A picture of two parts is right only while the setup keeps both.
    expect(stepStill(generation, "handsets-and-hud", { ...defaultUnit, display: "nerd2" }).label).toBe("Whole unit");
    expect(stepStill(generation, "hud-check")).toEqual(partStill(generation, "hud"));
  });
});
