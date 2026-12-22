import { describe, expect, it } from "vitest";
import { UNIT_GENERATIONS } from "../checklists";
import { ASSEMBLY_GEN2 } from "../checklists/assembly";
import { describeCellCheck, describeLinearityResult } from "./cells/messages";
import { runLinearity } from "./cells/readings";
import { cellDrift } from "./cells/drift";
import { findStep } from "./content";
import { analyzeGas, analyzedFraction } from "./gas";
import { describeGas } from "./gasMessages";
import { cellSeries } from "./stats/cells";
import { driveRun, DEFAULT_THRESHOLDS } from "./testing/realRuns";
import { valuesForCompletion } from "./views";

const stepId = "analyze-gas";
const percent = (raw: string) => ({ kind: "number", raw, unit: "%" }) as const;
const analyze = (oxygen: string, helium = "") => {
  const step = findStep(ASSEMBLY_GEN2, stepId)?.step;
  if (!step) throw new Error(stepId);
  return analyzeGas(step.fields, {
    "oxygen-o2": percent(oxygen),
    "diluent-o2": percent(oxygen), "diluent-he": percent(helium),
    "bailout2-o2": percent(oxygen), "bailout2-he": percent(helium),
  });
};

describe("Build gas analysis", () => {
  it.each([
    ["0", "anoxic"], ["15,99999999999999999", "hypoxic"], ["16", "low"], ["17.99", "low"],
    ["18", undefined], ["20.9", undefined], ["21", undefined], ["21.01", "enriched"], ["100", "enriched"],
  ] as const)("uses the entered O2 digits for either bailout at %s", (value, caution) => {
    const groups = analyze(value).slice(1);
    expect(groups).toHaveLength(2);
    for (const group of groups) {
      expect(group.caution).toBe(caution);
      expect(group.errors).toEqual([]);
      expect(group.balance).toBeUndefined();
      const { messages } = describeGas(group);
      expect(messages.map((m) => m.severity)).toEqual(caution ? ["caution"] : []);
      expect(JSON.stringify(messages)).not.toMatch(/\b(safe|breathable|passed|good)\b/i);
    }
  });

  it("distinguishes cylinder roles and shows the calibration limit separately", () => {
    expect(analyze("69.99")[0]?.caution).toBe("below-calibration");
    expect(analyze("70")[0]?.caution).toBe("calibration");
    expect(analyze("99,50")[0]?.caution).toBe("calibration");
    expect(analyze("100")[0]?.caution).toBeUndefined();
    expect(analyzedFraction("99.99999999999999999")).toBeLessThan(1);
    expect(analyzedFraction("100.00000000000000001")).toBeUndefined();
  });

  it("uses exact decimal sums, and never fills blank He with zero", () => {
    expect(analyze("12", "65")[1]?.balance).toBe("23");
    expect(analyze("12,5", "65.25")[1]?.balance).toBe("22.25");
    expect(analyze("12,50", "87.500")[1]?.balance).toBe("0");
    expect(analyze("12,50", "87.500000000000001")[1]?.errors).toEqual(["total"]);
    expect(analyze("21", "0")[1]?.balance).toBe("79");
    expect(analyze("21")[1]?.balance).toBeUndefined();
    expect(analyze("-1", "101")[1]?.errors).toEqual(["oxygen-percent", "helium-percent"]);
  });

  for (const generation of UNIT_GENERATIONS) {
    it(generation + " prevents contradictory entries in the engine and preserves raw analyses", () => {
      const { definition, state } = driveRun({ kind: "assembly", generation, seed: 102, startSeconds: 0, stopBefore: stepId });
      const values = { "oxygen-o2": percent("99,50"), "diluent-o2": percent("12.00") };
      const complete = (changes: Record<string, ReturnType<typeof percent>>) => valuesForCompletion(definition, state, {
        stepId, values: { ...values, ...changes }, cellsByPosition: {},
      });
      expect(complete({})).toEqual({ ok: true, value: values });
      const invalidInputs: Record<string, ReturnType<typeof percent>>[] = [
        { "oxygen-o2": percent("0") }, { "oxygen-o2": percent("100.1") },
        { "diluent-he": percent("88.1") }, { "bailout2-he": percent("0") },
        { "diluent-o2": percent("-0.1") }, { "bailout2-o2": percent("101") },
        { "bailout2-o2": percent("50"), "bailout2-he": percent("51") },
      ];
      for (const invalid of invalidInputs) expect(complete(invalid)).toMatchObject({ ok: false, error: { code: "invalid-gas" } });
      expect(complete({ "diluent-he": percent("65"), "bailout2-o2": percent("50") }).ok).toBe(true);
    });
  }
});

describe("old readings with unusable oxygen", () => {
  const run = driveRun({ kind: "assembly", generation: "gen2", seed: 100, startSeconds: 0, cellsByPosition: { "1": "one" } });
  const gas = run.state.steps[stepId];
  if (!gas) throw new Error(stepId);
  it.each(["0", "-1", "100.4", "abc", ""])("never substitutes pure oxygen for '%s'", (raw) => {
    const state = { ...run.state, steps: { ...run.state.steps, [stepId]: { ...gas, values: { ...gas.values, "oxygen-o2": percent(raw) } } } };
    const result = runLinearity(run.definition, state, DEFAULT_THRESHOLDS);
    expect(result.oxygenFraction.origin).toBe("invalid");
    expect(result.expectedRatio).toBeUndefined();
    expect(result.betweenCellsChecked).toBe(true);
    expect(describeLinearityResult(result)).toMatchObject({ severity: "caution", headline: "Only the comparison between cells ran" });
    expect(describeCellCheck(result, "1")).toMatchObject({ kind: "not-checked", notice: { severity: "caution" } });
    const points = cellSeries([{ definition: run.definition, state }], "one", DEFAULT_THRESHOLDS);
    expect(points[0]?.oxygenFraction.origin).toBe("invalid");
    const trend = cellDrift(points, new Map([[state.runId, "1013"]]));
    expect(trend.points[0]?.normalized).toBeUndefined();
    expect(trend.points[0]?.oxygenOrigin).toBe("invalid");
  });
  it("still discloses the assumption for a skipped analysis and Quick check", () => {
    for (const kind of ["assembly", "survival"] as const) {
      const { definition, state } = driveRun({ kind, generation: "gen1", seed: 101, startSeconds: 0, skip: { [stepId]: "Skipped" } });
      const result = runLinearity(definition, state, DEFAULT_THRESHOLDS);
      expect(result.oxygenFraction).toEqual({ value: 1, origin: "default" });
      expect(describeLinearityResult(result).summary.join(" ")).toContain("assumed 100% oxygen");
    }
  });
});
