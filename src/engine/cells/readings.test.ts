import { describe, expect, it } from "vitest";
import { foldRun } from "../fold";
import { DEFAULT_THRESHOLDS, driveRun } from "../testing/realRuns";
import type { RunEvent } from "../types";
import { runCellReadings, runLinearity, runLinearityInput, runThresholds } from "./readings";

const CELL_1 = "0193e1a0-0000-7000-8000-00000000c001";
const CELL_2 = "0193e1a0-0000-7000-8000-00000000c002";
const mv = (raw: string) => ({ kind: "number", raw, unit: "mV" }) as const;

// Cell 2 reads about 4.9% low against the median: a ratio-outlier at 0.03, none at 0.05 (vector L2).
const L2_VALUES = { "cells-in-oxygen": { "cell-1-mv": mv("53.5"), "cell-2-mv": mv("53.6"), "cell-3c-mv": mv("59.2") } };
const LOOSE = { betweenCells: 0.05, absolute: 0.05 };

describe("run cell readings", () => {
  it("reads every cell-mv value of the standing completions, with the cell id recorded with it", () => {
    const run = driveRun({ kind: "assembly", generation: "gen2", seed: 10, startSeconds: 0, cellsByPosition: { "1": CELL_1 } });
    const readings = runCellReadings(run.definition, run.state);
    expect(readings.map((r) => `${r.position}/${r.gas}/${r.raw}/${r.cellId ?? "-"}`)).toEqual([
      `1/air/11.2/${CELL_1}`,
      "2/air/11.8/-",
      "3C/air/12.4/-",
      `1/oxygen/53.5/${CELL_1}`,
      "2/oxygen/56.3/-",
      "3C/oxygen/59.2/-",
    ]);
    expect(readings.every((r) => r.runId === run.state.runId)).toBe(true);
    expect(runLinearityInput(run.definition, run.state, DEFAULT_THRESHOLDS).oxygenPercent).toBe("99.5");
  });

  it("works with no registered cells: readings pair by position", () => {
    const run = driveRun({ kind: "survival", generation: "gen1", seed: 11, startSeconds: 0 });
    const check = runLinearity(run.definition, run.state, DEFAULT_THRESHOLDS);
    expect(check.ratios.map((r) => [r.position, r.cellId])).toEqual([
      ["1", undefined],
      ["2", undefined],
      ["3C", undefined],
    ]);
    // Survival records no analyzed oxygen, so the default fraction applies.
    expect(check.oxygenFraction).toEqual({ value: 1, origin: "default" });
  });

  it("3.3.4 a cell swapped between the air and oxygen steps leaves its position not measured", () => {
    const run = driveRun({ kind: "survival", generation: "gen2", seed: 12, startSeconds: 0, cellsByPosition: { "2": CELL_2 } });
    // Rewrite the oxygen completion as if another cell had been registered in position 2 by then.
    const events: RunEvent[] = run.events.map((event) =>
      event.type === "step.completed" && event.stepId === "oxygen-flush-and-calibration"
        ? { ...event, values: { ...event.values, "cell-2-mv": { ...mv("56.3"), cellId: CELL_1 } } }
        : event,
    );
    const state = foldRun(events);
    if (state === null) throw new Error("run");
    expect(runLinearity(run.definition, state, DEFAULT_THRESHOLDS).notMeasured).toEqual(["2"]);
  });
});

describe("6.8 the thresholds a run's check uses", () => {
  it("6.8 an ended run keeps its flag when the caller passes looser thresholds", () => {
    const run = driveRun({ kind: "assembly", generation: "gen2", seed: 20, startSeconds: 0, values: L2_VALUES, thresholds: DEFAULT_THRESHOLDS });
    expect(run.state.status).toBe("completed");
    const check = runLinearity(run.definition, run.state, LOOSE);
    expect(check.thresholds).toEqual(DEFAULT_THRESHOLDS);
    expect(check.flags.map((flag) => [flag.kind, flag.positions])).toEqual([["ratio-outlier", ["2"]]]);
    expect(runThresholds(run.state, LOOSE)).toEqual(DEFAULT_THRESHOLDS);
  });

  it("6.8 an abandoned run that recorded thresholds uses them too", () => {
    const run = driveRun({ kind: "assembly", generation: "gen1", seed: 21, startSeconds: 0, values: L2_VALUES, end: "abandon" });
    expect(runLinearity(run.definition, run.state, LOOSE).flags).toHaveLength(1);
  });

  it("6.8 an active run follows the caller's thresholds", () => {
    const run = driveRun({ kind: "assembly", generation: "gen2", seed: 22, startSeconds: 0, values: L2_VALUES, end: "none" });
    expect(run.state.status).toBe("active");
    expect(runLinearity(run.definition, run.state, LOOSE)).toMatchObject({ thresholds: LOOSE, flags: [] });
    expect(runLinearity(run.definition, run.state, DEFAULT_THRESHOLDS).flags).toHaveLength(1);
  });

  it("6.8 an ended run with no recorded thresholds falls back to the caller's", () => {
    const run = driveRun({ kind: "assembly", generation: "gen2", seed: 23, startSeconds: 0, values: L2_VALUES });
    const events = run.events.map((event) => (event.type === "run.completed" ? { id: event.id, runId: event.runId, hlc: event.hlc, at: event.at, type: event.type } : event));
    const state = foldRun(events);
    if (state === null) throw new Error("run");
    expect(state.status).toBe("completed");
    expect(state).not.toHaveProperty("linearityThresholds");
    expect(runLinearity(run.definition, state, LOOSE)).toMatchObject({ thresholds: LOOSE, flags: [] });
  });
});
