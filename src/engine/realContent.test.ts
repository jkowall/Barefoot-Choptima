import { describe, expect, it } from "vitest";
import { CHECKLISTS, UNIT_GENERATIONS, getChecklistText } from "../checklists";
import { checkDefinition } from "./content";
import { runLinearity } from "./cells/readings";
import { DEFAULT_THRESHOLDS, driveRun } from "./testing/realRuns";
import { outstandingSteps, progress, runOutcome } from "./views";

describe("real content: a full Assembly run through the commands", () => {
  for (const generation of UNIT_GENERATIONS) {
    it(`assembly.${generation}: every step one at a time, the three timed steps run to their minimum, then completeRun`, () => {
      const run = driveRun({ kind: "assembly", generation, seed: generation === "gen1" ? 1 : 2, startSeconds: 0 });
      const { definition, state } = run;
      const text = getChecklistText(definition.id, "original");
      if (text === undefined) throw new Error("text");

      expect(state.status).toBe("completed");
      expect(state.anomalies).toEqual([]);
      expect(outstandingSteps(definition, state)).toEqual([]);
      expect(runOutcome(definition, text, state)).toEqual({ kind: "completed" });
      const counts = progress(definition, state);
      expect(counts.pending).toBe(0);
      expect(counts.skipped).toBe(0);
      expect(state.linearityThresholds).toEqual(DEFAULT_THRESHOLDS);

      const timed = definition.sections.flatMap((section) => section.steps).filter((step) => step.timer !== undefined);
      expect(timed.map((step) => step.id)).toEqual(["negative-test", "positive-test", "prebreathe"]);
      for (const step of timed) {
        const timer = state.steps[step.id]?.timer;
        expect(timer).toBeDefined();
        expect(timer?.override).toBeUndefined();
        expect(timer?.minimumSeconds).toBe(step.timer?.minimumSeconds);
      }
      expect(run.commands.filter((name) => name === "startTimer")).toHaveLength(3);
      // No bulk completion: one completeStep per completed step.
      expect(run.commands.filter((name) => name === "completeStep")).toHaveLength(counts.completed);

      // The default readings are vector L1 with the analyzed oxygen at 99.5%: no flag.
      const check = runLinearity(definition, state, DEFAULT_THRESHOLDS);
      expect(check.ratios.map((ratio) => ratio.position)).toEqual(["1", "2", "3C"]);
      expect(check.notMeasured).toEqual([]);
      expect(check.oxygenFraction).toEqual({ value: 0.995, origin: "analyzed" });
      expect(check.flags).toEqual([]);
    });
  }

  it("a timed step finished early records the override reason in the log (rule 7.3)", () => {
    const run = driveRun({ kind: "assembly", generation: "gen2", seed: 3, startSeconds: 0, earlyFinish: { "negative-test": "seal checked twice already" } });
    expect(run.state.steps["negative-test"]?.timer?.override).toEqual({ reason: "seal checked twice already" });
  });
});

describe("real content: rule 6.7 on every shipped checklist", () => {
  it("6.7 the added power-down step in postDive.gen2 is the only added step, and it is valid", () => {
    const added = CHECKLISTS.flatMap((definition) => definition.sections.flatMap((section) => section.steps.map((step) => ({ id: definition.id, step }))).filter(({ step }) => step.origin === "app"));
    expect(added.map(({ id, step }) => [id, step.id, step.officialNumber])).toEqual([["postDive.gen2", "power-off", null]]);
    expect(getChecklistText("postDive.gen2", "original")?.steps["power-off"]?.originNote).toBeTruthy();
  });

  // The brief expects this to fail until the content gains its reverify texts and timer labels.
  for (const definition of CHECKLISTS) {
    it(`6.7 ${definition.id} has no content violations`, () => {
      const text = getChecklistText(definition.id, "original");
      expect(text).toBeDefined();
      if (text === undefined) return;
      expect(checkDefinition(definition, text)).toEqual([]);
    });
  }
});
