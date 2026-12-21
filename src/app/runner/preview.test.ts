import { describe, expect, it } from "vitest";
import { UNIT_GENERATIONS } from "../../checklists";
import { reopenStep } from "../../engine";
import { continueRun, driveRun } from "../../engine/testing/realRuns";
import { RUNNER } from "../words";
import { reopenDescription, reopenedWith } from "./preview";

/**
 * The reopen dialog previews what the engine's own `reopenStep` would return to pending
 * (documentation/engine.md, rule 8.7), and nothing is written until the diver confirms.
 */
describe("the preview of what a reopening returns", () => {
  for (const generation of UNIT_GENERATIONS) {
    it(`assembly.${generation}: step 14 with steps 16 to 28 done names 13 and 15, then counts the later steps from step 16 on`, () => {
      const run = driveRun({ kind: "assembly", generation, seed: 40, startSeconds: 0, stopBefore: "computer-gases" });
      const others = reopenedWith(run.definition, run.state, "calibrate");
      expect(others.slice(0, 3)).toEqual(["oxygen-flush", "cells-in-oxygen", "water-trap-tubes"]);
      expect(others).toHaveLength(15);
      expect(reopenDescription(run.definition, run.state, "calibrate")).toBe(
        `${RUNNER.reopenDescription} Reopening this step also returns step 13 and step 15 to pending, along with 13 later steps from step 16 on.`,
      );
      // The preview writes nothing: the state still has every step done.
      expect(run.state.steps["prebreathe"]?.status).toBe("completed");
    });

    it(`assembly.${generation}: with only steps up to 15 done, the dialog keeps the sentence that names 13 and 15`, () => {
      const run = driveRun({ kind: "assembly", generation, seed: 41, startSeconds: 0, stopBefore: "water-trap-tubes" });
      expect(reopenedWith(run.definition, run.state, "calibrate")).toEqual(["oxygen-flush", "cells-in-oxygen"]);
      expect(reopenDescription(run.definition, run.state, "calibrate")).toBe(`${RUNNER.reopenDescription} Reopening this step also returns step 13 and step 15 to pending.`);
    });

    it(`assembly.${generation}: one later step is named as one`, () => {
      const run = driveRun({ kind: "assembly", generation, seed: 42, startSeconds: 0, stopBefore: "mount-canister" });
      expect(reopenDescription(run.definition, run.state, "oxygen-flush")).toBe(
        `${RUNNER.reopenDescription} Reopening this step also returns step 14 and step 15 to pending, along with 1 later step, step 16.`,
      );
    });

    it(`assembly.${generation}: step 15, or a step after the sequence, previews no other step`, () => {
      const run = driveRun({ kind: "assembly", generation, seed: 43, startSeconds: 0, end: "none" });
      expect(reopenedWith(run.definition, run.state, "cells-in-oxygen")).toEqual([]);
      expect(reopenDescription(run.definition, run.state, "cells-in-oxygen")).toBe(RUNNER.reopenDescription);
      expect(reopenedWith(run.definition, run.state, "mount-canister")).toEqual([]);
    });

    it(`assembly.${generation}: after step 15 was reopened alone, step 14 names 13 and counts the later steps`, () => {
      const run = continueRun(driveRun({ kind: "assembly", generation, seed: 44, startSeconds: 0, stopBefore: "computer-gases" }), 44);
      expect(run.run((c) => reopenStep(run.definition, run.state(), { stepId: "cells-in-oxygen" }, c)).ok).toBe(true);
      expect(reopenDescription(run.definition, run.state(), "calibrate")).toBe(
        `${RUNNER.reopenDescription} Reopening this step also returns step 13 to pending, along with 13 later steps from step 16 on.`,
      );
    });
  }
});

describe("the reopen dialog's sentence", () => {
  it("names the sequence, counts later steps, and keeps the old sentence when none come back", () => {
    expect(RUNNER.reopenAlso("step 13 and step 15")).toBe("Reopening this step also returns step 13 and step 15 to pending.");
    expect(RUNNER.reopenAlso("step 13 and step 15", 0, "")).toBe("Reopening this step also returns step 13 and step 15 to pending.");
    expect(RUNNER.reopenAlso("step 13", 2, "step 16")).toBe("Reopening this step also returns step 13 to pending, along with 2 later steps from step 16 on.");
    expect(RUNNER.reopenAlso("", 13, "step 16")).toBe("Reopening this step also returns 13 later steps from step 16 on to pending.");
    expect(RUNNER.reopenAlso("", 1, "step 16")).toBe("Reopening this step also returns 1 later step, step 16, to pending.");
  });
});
