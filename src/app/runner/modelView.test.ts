import { describe, expect, it } from "vitest";
import { getChecklistText, UNIT_GENERATIONS } from "../../checklists";
import type { UnitGeneration } from "../../checklists/types";
import { driveRun, type RunPlan } from "../../engine/testing/realRuns";
import { defaultUnit, initialRig } from "../../rig/config";
import type { LoadedRun } from "../store";
import { scrubberMedia, stepCaption } from "./modelView";

const DAY = 86_400;

function ran(plan: RunPlan): LoadedRun {
  const { definition, events, state } = driveRun(plan);
  const text = getChecklistText(definition.id, "original");
  if (text === undefined) throw new Error("text");
  return { runId: state.runId, state, events, content: { definition, text } };
}

/** An Assembly run that records the scrubber as an EAC or as sorb, or stops before it does. */
const build = (generation: UnitGeneration, seed: number, kind?: "eac" | "sorb", end: RunPlan["end"] = "complete") => ran({
  kind: "assembly", generation, seed, startSeconds: seed * DAY,
  ...(kind === undefined ? { stopBefore: "scrubber-record" } : { end, values: { "scrubber-record": { kind: { kind: "choice", option: kind } } } }),
});
const check = (generation: UnitGeneration, seed: number) => ran({ kind: "survival", generation, seed, startSeconds: seed * DAY, stopBefore: "cylinder-contents" });
const sorbRig = { ...initialRig, media: "granular" as const };

describe.each(UNIT_GENERATIONS)("the scrubber in the %s model during a run", (generation) => {
  const other = generation === "gen1" ? "gen2" : "gen1";

  it("is the one this run recorded, whatever the setup or an earlier build says", () => {
    const [eac, sorb] = [build(generation, 1, "eac"), build(generation, 2, "sorb", "none")];
    expect(scrubberMedia(sorb, [eac, sorb], initialRig)).toEqual({ media: "granular", from: "run" });
    expect(scrubberMedia(eac, [eac, sorb], sorbRig)).toEqual({ media: "cartridge", from: "run" });
  });

  it("is the setup's until a build records its own, because it may not be the last build's", () => {
    const [sorb, begun] = [build(generation, 1, "sorb"), build(generation, 2)];
    expect(scrubberMedia(begun, [sorb, begun], initialRig)).toEqual({ media: "cartridge", from: "rig" });
    expect(scrubberMedia(begun, [sorb, begun], sorbRig)).toEqual({ media: "granular", from: "rig" });
  });

  it("is the last finished build's in every other list, whatever order the runs come in", () => {
    const [eac, sorb, later] = [build(generation, 1, "eac"), build(generation, 2, "sorb"), check(generation, 9)];
    for (const runs of [[eac, sorb, later], [later, sorb, eac]]) expect(scrubberMedia(later, runs, initialRig)).toEqual({ media: "granular", from: "build" });
  });

  it("is never one from a build that is not finished, or from the other generation", () => {
    const later = check(generation, 9);
    const runs = [build(generation, 1, "eac"), build(generation, 2, "sorb", "none"), build(generation, 3, "sorb", "abandon"), build(other, 4, "sorb"), later];
    expect(scrubberMedia(later, runs, sorbRig)).toEqual({ media: "cartridge", from: "build" });
    expect(scrubberMedia(later, runs.slice(1), initialRig)).toEqual({ media: "cartridge", from: "rig" });
  });

  it("is an EAC when nothing says otherwise", () => {
    const later = check(generation, 9);
    expect(scrubberMedia(later, [later], { ...initialRig, media: undefined })).toEqual({ media: "cartridge", from: "rig" });
  });
});

describe.each(UNIT_GENERATIONS)("the words under the %s model", (generation) => {
  const eac = { media: "cartridge", from: "run" } as const;
  const caption = (step: string | undefined, scrubber: Parameters<typeof stepCaption>[3] = eac, rig = initialRig) => stepCaption(generation, step, rig, scrubber);

  it("name what is highlighted, in the names under the pictures", () => {
    expect(caption("cylinder-contents")).toEqual({ label: "Oxygen cylinder, Gauge, Tanks" });
    expect(caption("negative-test")).toEqual({ label: "DSV, Hoses" });
    expect(caption("cover-and-cylinder")).toEqual({ label: "Rear cover & oxygen cylinder" });
    expect(caption("bcd-and-drysuit")).toEqual({ label: "BCD" });
  });

  it("say which scrubber is shown and why, where the step looks at it, and nowhere else", () => {
    expect(caption("scrubber-installed", { media: "granular", from: "build" })).toEqual({ label: "Scrubber", note: "Granular, as you last recorded it." });
    expect(caption("scrubber-record", { media: "cartridge", from: "rig" })).toEqual({ label: "Scrubber", note: "Cartridge, as in your rig setup." });
    expect(caption("load-scrubber")).toEqual({ label: "EAC and canister", note: "Cartridge, as recorded in this checklist." });
    expect(caption("bore-plug", { media: "granular", from: "run" })).toEqual({ label: "Bore plug, sorb", note: "Granular, as recorded in this checklist." });
    expect(caption("install-head")).toEqual({ label: "Head" });
    // Nothing is in the canister yet, and the closed one does not show what is.
    expect([caption("inspect-canister").note, caption("oxygen-flush").note]).toEqual([undefined, undefined]);
  });

  it("say nothing for the whole unit", () => {
    expect([caption(undefined), caption("rinse-unit"), caption("no-such-step")]).toEqual([{}, {}, {}]);
  });

  it("say why the onboard cylinder is not there with an offboard supply", () => {
    const offboard = { ...initialRig, unit: { ...defaultUnit, oxygen: "offboard" as const } };
    expect(caption("oxygen-on", eac, offboard)).toEqual({ note: "Offboard oxygen selected. The onboard bottle and regulator are hidden." });
    expect(caption("cylinder-contents", eac, offboard)).toEqual({ label: "Tanks", note: "Offboard oxygen selected. The onboard bottle and regulator are hidden." });
    expect(caption("negative-test", eac, offboard)).toEqual({ label: "DSV, Hoses" });
  });
});
