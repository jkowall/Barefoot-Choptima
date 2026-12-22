import { describe, expect, it } from "vitest";
import { CHECKLISTS, UNIT_GENERATIONS } from "../checklists";
import { defaultUnit, initialRig } from "./config";
import { cues } from "./guide";
import { partsForStep, shortNames, stepPart } from "./parts";
import { checklistView, highlightedNames, partLabel, runnerView, stepLayers } from "./stepView";

const steps = (generation: (typeof UNIT_GENERATIONS)[number]) =>
  [...new Set(CHECKLISTS.filter(list => list.generation === generation).flatMap(list => list.sections.flatMap(section => section.steps.map(step => step.id))))];
const offboard = { ...initialRig, unit: { ...defaultUnit, oxygen: "offboard" as const } };

describe.each(UNIT_GENERATIONS)("what the %s model shows for each step of a run", (generation) => {
  it("centers on the first part a step covers, highlights every one, and shows something for every step", () => {
    for (const step of steps(generation)) {
      const view = runnerView(generation, step);
      const covered = partsForStep(step);
      expect(view.selected?.part, step).toBe(stepPart(step));
      expect([...view.selected ? [view.selected.part] : [], ...(view.alsoParts ?? [])], step).toEqual(covered);
      expect(view.cue, step).toBe(step === "water-trap-tubes" ? view.cue : cues[step]);
      expect(view.layers.unit || view.layers.tanks || view.layers.bcd, step).toBe(true);
      expect([view.layers.diver, view.isolated, view.spread, view.tray?.length], step).toEqual([false, false, 0, 0]);
    }
  });

  it("highlights the gauge and the cylinder where a step reads the pressure, with the diver's tanks where it names them", () => {
    expect(highlightedNames(runnerView(generation, "cylinder-contents"), shortNames)).toEqual(["Oxygen cylinder", "Gauge", "Tanks"]);
    expect(highlightedNames(runnerView(generation, "oxygen-on"), shortNames)).toEqual(["Oxygen cylinder", "Gauge"]);
    expect(highlightedNames(runnerView(generation, "oxygen-on"))).toEqual(["Oxygen cylinder & valve", "First stage & SPG"]);
  });

  it("shows only the diver's gear for a step about it alone", () => {
    expect([stepLayers("bailout"), highlightedNames(runnerView(generation, "bailout"))]).toEqual([{ unit: false, tanks: true, bcd: true, diver: false }, ["Tanks"]]);
    expect([stepLayers("bcd-and-drysuit"), highlightedNames(runnerView(generation, "bcd-and-drysuit"))]).toEqual([{ unit: false, tanks: false, bcd: true, diver: false }, ["BCD"]]);
    expect(stepLayers("cylinder-contents")).toEqual({ unit: true, tanks: true, bcd: false, diver: false });
  });

  it("shows the whole unit, with nothing highlighted, without a step and for one about no part", () => {
    for (const step of [undefined, "rinse-unit", "no-such-step"]) {
      const view = runnerView(generation, step);
      expect([view.selected, view.cue, view.layers, highlightedNames(view)]).toEqual([undefined, undefined, { unit: true, tanks: false, bcd: false, diver: false }, []]);
    }
  });

  it("leaves out what an offboard oxygen supply replaces", () => {
    expect(runnerView(generation, "oxygen-on", offboard).selected).toBeUndefined();
    const contents = runnerView(generation, "cylinder-contents", offboard);
    expect([contents.selected, highlightedNames(contents)]).toEqual([undefined, ["Tanks"]]);
    expect(runnerView(generation, "cover-and-cylinder", offboard).cue).toBeUndefined();
    expect(runnerView(generation, "positive-test", offboard).cue).toBe(cues["positive-test"]);
  });

  it("fills the canister with what the run recorded over what the setup says", () => {
    const sorb = { ...initialRig, media: "granular" as const };
    // Loose sorb goes in without a motion, and an EAC slides in.
    expect(runnerView(generation, "load-scrubber", initialRig).cue).toBeDefined();
    expect(runnerView(generation, "load-scrubber", sorb).cue).toBeUndefined();
    expect(runnerView(generation, "load-scrubber", sorb, "cartridge").cue).toBeDefined();
    expect(runnerView(generation, "load-scrubber", initialRig, "granular").cue).toBeUndefined();
  });

  it("is the same view for the same step, so a tap elsewhere on the screen moves nothing", () => {
    const [once, again] = [runnerView(generation, "scrubber-record"), runnerView(generation, "scrubber-record")];
    expect(again).toEqual(once);
    expect([again.cue, again.tray]).toEqual([once.cue, once.tray]);
    expect(again.cue).toBe(once.cue);
    expect(again.tray).toBe(once.tray);
  });
});

describe("the explorer's view of a step", () => {
  const base = { rig: initialRig, layers: stepLayers(), isolated: false, spread: 0, tray: [] };

  it("has no motion while a part it moves is in the tray, and says so", () => {
    const view = checklistView({ ...base, tray: [{ part: "head" }] }, "gen2", "install-head");
    expect([view.blocked, view.cue, view.selected]).toEqual([true, undefined, { part: "head", detail: undefined }]);
    expect(checklistView(base, "gen2", "install-head").blocked).toBe(false);
  });

  it("names a detail before the part it belongs to", () => {
    expect(partLabel({ part: "scrubber", detail: "Bore plug nut" })).toBe("Bore plug nut");
    expect(highlightedNames(checklistView(base, "gen1", "bore-plug"))).toEqual(["Bore plug nut"]);
  });
});
