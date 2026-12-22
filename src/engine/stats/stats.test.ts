import { describe, expect, it } from "vitest";
import { DEFAULT_THRESHOLDS, driveRun } from "../testing/realRuns";
import type { DrivenRun, RunPlan } from "../testing/realRuns";
import type { FieldInput } from "../values";
import { activity } from "./activity";
import { cellSeries, positionSeries, recordedCellIds } from "./cells";
import { PSI_PER_BAR, convertPressure, pressureSeries, roleSeries } from "./series";
import { scrubberFacts } from "./scrubber";
import type { StatsRun } from "./types";

const A = "0193e1a0-0000-7000-8000-00000000000a";
const B = "0193e1a0-0000-7000-8000-00000000000b";
const C = "0193e1a0-0000-7000-8000-00000000000c";
const LOOSE = { betweenCells: 0.05, absolute: 0.05 };
const num = (raw: string, unit: "mV" | "bar" | "psi" | "min" | "V" | "%"): FieldInput => ({ kind: "number", raw, unit });

const postDive = (plan: Omit<RunPlan, "kind" | "values">, diveTime: string, pressure: FieldInput): RunPlan => ({
  ...plan,
  kind: "postDive",
  values: { "oxygen-and-dive-time": { "dive-time": num(diveTime, "min"), "oxygen-pressure": pressure } },
});

/** Seven runs over a few days: both generations, a cell that moves, bar and psi, abandoned and deleted runs. */
function diary(): { readonly runs: readonly StatsRun[]; readonly driven: readonly DrivenRun[] } {
  const plans: RunPlan[] = [
    // 1. A build with cells A, B, C in positions 1, 2, 3C. Default readings (vector L1), pressure in bar.
    { kind: "assembly", generation: "gen2", seed: 30, startSeconds: 0, cellsByPosition: { "1": A, "2": B, "3C": C } },
    // 2. A dive after it, in bar.
    postDive({ generation: "gen2", seed: 31, startSeconds: 20_000 }, "62", num("120", "bar")),
    // 3. A build the next day with A and B swapped; A, now in position 2, reads low in oxygen (vector L2).
    //    Pressure in psi, a used scrubber, and the positive test finished early.
    {
      kind: "assembly",
      generation: "gen2",
      seed: 32,
      startSeconds: 90_000,
      cellsByPosition: { "1": B, "2": A, "3C": C },
      values: {
        "cells-in-oxygen": { "cell-1-mv": num("53.5", "mV"), "cell-2-mv": num("53.6", "mV"), "cell-3c-mv": num("59.2", "mV") },
        "oxygen-on": { "oxygen-pressure": num("2900", "psi") },
        "scrubber-record": { kind: { kind: "choice", option: "sorb" }, "sorb-type": { kind: "text", text: "Sofnolime 797" }, condition: { kind: "choice", option: "used" }, "minutes-used": num("95", "min") },
      },
      earlyFinish: { "positive-test": "repeated after a reseat" },
    },
    // 4. A first-generation dive, in psi, abandoned after the dive time was recorded.
    postDive({ generation: "gen1", seed: 33, startSeconds: 100_000, abandonAt: "close-valves" }, "45", num("1800", "psi")),
    // 5. A first-generation build with no registered cells, abandoned before the oxygen readings.
    { kind: "assembly", generation: "gen1", seed: 34, startSeconds: 200_000, abandonAt: "cells-in-oxygen" },
    // 6. A dive that was deleted: left out of everything.
    postDive({ generation: "gen2", seed: 35, startSeconds: 210_000 }, "999", num("50", "bar")),
    // 7. A survival check with a skipped step and an external battery below its range.
    {
      kind: "survival",
      generation: "gen1",
      seed: 36,
      startSeconds: 220_000,
      skip: { "scrubber-installed": "checked at the build" },
      values: { "voltages-and-cells-air": { "external-volts": num("7.2", "V") } },
    },
  ];
  const driven = plans.map(driveRun);
  return { driven, runs: driven.map((run, index) => ({ definition: run.definition, state: run.state, deleted: index === 5 })) };
}

describe("series", () => {
  it("values under a role, oldest first, exactly as typed, with run and status; deleted runs left out", () => {
    const { runs } = diary();
    const points = roleSeries(runs, "dive-time-minutes");
    expect(points.map((p) => [p.raw, p.unit, p.value, p.runStatus, p.generation])).toEqual([
      ["62", "min", 62, "completed", "gen2"],
      ["45", "min", 45, "abandoned", "gen1"],
    ]);
  });

  it("pressure in bar and psi keeps each typed value and unit, and converts only the chart position", () => {
    const { runs } = diary();
    const points = pressureSeries(runs, "oxygen-cylinder-pressure", "bar");
    expect(points.map((p) => [p.raw, p.unit])).toEqual([
      ["200", "bar"],
      ["2900", "psi"],
    ]);
    expect(points[0]?.chartValue).toBe(200);
    expect(points[1]?.chartValue).toBeCloseTo(2900 / PSI_PER_BAR, 9);
    const inPsi = pressureSeries(runs, "oxygen-pressure-remaining", "psi");
    expect(inPsi.map((p) => [p.raw, p.unit, p.chartValue])).toEqual([
      ["120", "bar", 120 * PSI_PER_BAR],
      ["1800", "psi", 1800],
    ]);
    expect(convertPressure(10, "V", "bar")).toBeUndefined();
  });

  it("a cell reading point carries its cell id, position, and gas", () => {
    const { runs } = diary();
    const first = roleSeries(runs, "cell-mv")[0];
    expect(first).toMatchObject({ raw: "11.2", unit: "mV", cellId: A, position: "1", gas: "air" });
  });
});

describe("cell series", () => {
  it("follows a cell by id through every position it held, with the thresholds and flags of each run's own check", () => {
    const { runs } = diary();
    const points = cellSeries(runs, A, LOOSE);
    expect(points.map((p) => [p.position, p.air?.raw, p.oxygen?.raw, p.flags])).toEqual([
      ["1", "11.2", "53.5", []],
      ["2", "11.8", "53.6", ["ratio-outlier"]],
    ]);
    expect(points[0]?.ratio).toBeCloseTo(53.5 / 11.2, 12);
    expect(points[1]?.ratio).toBeCloseTo(53.6 / 11.8, 12);
    // 6.8: both builds ended with the default thresholds, so the looser setting changes nothing.
    expect(points.map((p) => p.thresholds)).toEqual([DEFAULT_THRESHOLDS, DEFAULT_THRESHOLDS]);
    expect(points.map((p) => p.oxygenFraction)).toEqual([
      { value: 0.995, origin: "analyzed" },
      { value: 0.995, origin: "analyzed" },
    ]);
    expect(cellSeries(runs, B, LOOSE).map((p) => [p.position, p.flags])).toEqual([
      ["2", []],
      ["1", []],
    ]);
    expect(recordedCellIds(runs)).toEqual([A, B, C]);
  });

  it("readings with no registered cell form one series per position; an unpaired point has no ratio and no flags", () => {
    const { runs } = diary();
    const series = positionSeries(runs, LOOSE, new Set([A, B, C]));
    expect(Object.keys(series).sort()).toEqual(["1", "2", "3C"]);
    const one = series["1"] ?? [];
    expect(one.map((p) => [p.runStatus, p.generation, p.kind, p.air?.raw, p.oxygen?.raw, p.ratio === undefined])).toEqual([
      ["abandoned", "gen1", "assembly", "11.2", undefined, true],
      ["completed", "gen1", "survival", "11.2", "53.5", false],
    ]);
    expect(one[0]?.flags).toEqual([]);
    expect(one.every((p) => p.cellId === undefined)).toBe(true);
    // 6.8: the survival run ended with recorded thresholds, so it uses them.
    expect(one[1]?.thresholds).toEqual(DEFAULT_THRESHOLDS);
  });
});

describe("cell series: a deleted cell's readings", () => {
  it("with every recorded cell id in the set, the position series is unchanged", () => {
    const { runs } = diary();
    const series = positionSeries(runs, LOOSE, new Set(recordedCellIds(runs)));
    // Only the two runs read with no registered cell: the abandoned build and the survival check.
    expect(Object.values(series).flat().every((p) => p.runStatus === "abandoned" || p.kind === "survival")).toBe(true);
    expect(positionSeries(runs, LOOSE, new Set([A, B, C, "0193e1a0-0000-7000-8000-0000000000ff"]))).toEqual(series);
  });

  it("a reading whose cell id is not in the set appears in its position's series, as typed, with no cell id", () => {
    const { runs, driven } = diary();
    const series = positionSeries(runs, LOOSE, new Set([B, C]));
    const fromA = Object.values(series)
      .flat()
      .filter((p) => p.runId === driven[0]?.state.runId || p.runId === driven[2]?.state.runId);
    expect(fromA.map((p) => [p.runId, p.position, p.air?.raw, p.oxygen?.raw, p.cellId, p.flags])).toEqual([
      [driven[0]?.state.runId, "1", "11.2", "53.5", undefined, []],
      [driven[2]?.state.runId, "2", "11.8", "53.6", undefined, ["ratio-outlier"]],
    ]);
    // Pairing inside each run still went by the recorded id, so both points have a ratio.
    expect(fromA.every((p) => p.ratio !== undefined)).toBe(true);
    // Cells that exist keep their own series and stay out of the position series.
    expect(fromA.some((p) => p.position === "3C")).toBe(false);
  });
});

describe("activity", () => {
  it("counts runs by list and status, the latest completed run of each list, dives, and per-run counts", () => {
    const { runs, driven } = diary();
    const result = activity(runs);
    expect(result.byList).toEqual({
      assembly: { active: 0, completed: 2, abandoned: 1 },
      survival: { active: 0, completed: 1, abandoned: 0 },
      preflight: { active: 0, completed: 0, abandoned: 0 },
      postDive: { active: 0, completed: 1, abandoned: 1 },
    });
    expect(result.latestCompleted.assembly?.runId).toBe(driven[2]?.state.runId);
    expect(result.latestCompleted.postDive?.runId).toBe(driven[1]?.state.runId);
    expect(result.latestCompleted.preflight).toBeUndefined();
    expect(result.dives).toBe(2);
    expect(result.diveMinutes).toBe(107);
    expect(result.runs).toHaveLength(6);
    expect(result.runs.map((r) => [r.kind, r.skippedSteps, r.timersFinishedEarly, r.valuesOutOfRange])).toEqual([
      ["assembly", 0, 0, 0],
      ["postDive", 0, 0, 0],
      ["assembly", 0, 1, 0],
      ["postDive", 0, 0, 0],
      ["assembly", 0, 0, 0],
      ["survival", 1, 0, 1],
    ]);
  });
});

describe("scrubber", () => {
  it("reports the latest completed build's scrubber values as recorded and the dive time recorded since, with no limit", () => {
    const { runs, driven } = diary();
    const facts = scrubberFacts(runs);
    expect(facts.build).toMatchObject({
      runId: driven[2]?.state.runId,
      generation: "gen2",
      kind: { kind: "choice", option: "sorb" },
      sorbType: { kind: "text", text: "Sofnolime 797" },
      condition: { kind: "choice", option: "used" },
      minutesUsed: { kind: "number", raw: "95", unit: "min" },
    });
    // The abandoned first-generation dive counts: it is a recorded dive time. The deleted one does not.
    expect(facts.diveTimesSince.map((p) => p.raw)).toEqual(["45"]);
    expect(facts.diveMinutesSince).toBe(45);
    expect(Object.keys(facts).sort()).toEqual(["build", "diveMinutesSince", "diveTimesSince", "orderUnknown"]);
    expect(facts.orderUnknown).toBe(false);
  });

  it("goes by what was recorded after what, whatever the clock said", () => {
    const { driven } = diary();
    const [early, dive, late] = driven;
    if (early === undefined || dive === undefined || late === undefined) throw new Error("no runs");
    // The first build was dated a year ahead, before the clock was set right.
    const ahead = (at: string | undefined) => new Date(Date.parse(at ?? "") + 365 * 86_400_000).toISOString();
    const dated = { ...early.state, startedAt: ahead(early.state.startedAt), endedAt: ahead(early.state.endedAt), steps: Object.fromEntries(Object.entries(early.state.steps).map(([id, step]) => [id, step.completedAt === undefined ? step : { ...step, completedAt: ahead(step.completedAt) }])) };
    const runs: StatsRun[] = [{ definition: early.definition, state: dated }, { definition: dive.definition, state: dive.state }];
    expect(scrubberFacts(runs).diveTimesSince.map((p) => p.raw)).toEqual(["62"]);
    const all = [...runs, { definition: late.definition, state: late.state }];
    expect(scrubberFacts(all).build?.runId).toBe(late.state.runId);
    expect(activity(all).latestCompleted.assembly?.runId).toBe(late.state.runId);
    expect(activity(all).runs.map((run) => run.runId)).toEqual([dated.runId, dive.state.runId, late.state.runId]);
    expect(cellSeries(all, A, LOOSE).map((p) => p.runId)).toEqual([dated.runId, late.state.runId]);
    expect(roleSeries(all, "cell-mv").at(-1)?.runId).toBe(late.state.runId);
  });

  it("counts a dive on another device that may have come after the build, and says that it may not have", () => {
    const { driven } = diary();
    const [build, dive] = driven;
    if (build === undefined || dive === undefined) throw new Error("no runs");
    // The clock of the build's device had run days ahead before it was set right, so it stamps late.
    const stamped = { ...build.state, lastWorkHlc: `${String(Date.parse(dive.state.lastWorkAt) + 5 * 86_400_000)}-0000-another` };
    const facts = scrubberFacts([{ definition: build.definition, state: stamped }, { definition: dive.definition, state: dive.state }]);
    expect(facts).toMatchObject({ diveMinutesSince: 62, orderUnknown: true });
  });

  it("with no completed build there are no facts to report", () => {
    expect(scrubberFacts([])).toEqual({ diveTimesSince: [], diveMinutesSince: 0, orderUnknown: false });
  });
});
