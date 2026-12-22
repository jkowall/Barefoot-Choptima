import { describe, expect, it } from "vitest";
import type { CellPoint } from "../engine";
import { DEFAULT_LINEARITY_THRESHOLDS } from "../engine";
import { fieldMinimum, ratioPoints, readingPoints, runsInRange, seriesPoints, typed } from "./stats";
import { currentContent } from "./content";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2026-12-19T12:00:00Z");

function run(daysAgo: number) {
  return { state: { startedAt: new Date(NOW - daysAgo * DAY).toISOString() } };
}

function point(overrides: Partial<CellPoint>): CellPoint {
  return {
    runId: "r1",
    runStatus: "completed",
    kind: "assembly",
    generation: "gen2",
    at: "2026-12-18T10:00:00.000Z",
    hlc: "1",
    position: "1",
    oxygenFraction: { value: 1, origin: "default" },
    thresholds: DEFAULT_LINEARITY_THRESHOLDS,
    flags: [],
    ...overrides,
  };
}

describe("the Status range", () => {
  it("keeps the runs started inside the range, and every run in all", () => {
    const runs = [run(1), run(29), run(31), run(89), run(91), run(364), run(366)];
    expect(runsInRange(runs, "30d", NOW)).toHaveLength(2);
    expect(runsInRange(runs, "90d", NOW)).toHaveLength(4);
    expect(runsInRange(runs, "1y", NOW)).toHaveLength(6);
    expect(runsInRange(runs, "all", NOW)).toHaveLength(7);
  });

  it("keeps a run whose start cannot be read only in all", () => {
    const runs = [{ state: { startedAt: "not a time" } }];
    expect(runsInRange(runs, "30d", NOW)).toHaveLength(0);
    expect(runsInRange(runs, "all", NOW)).toHaveLength(1);
  });
});

describe("chart points keep the value as typed", () => {
  it("shows a cell reading exactly as typed, placed by its millivolts", () => {
    const points = readingPoints([point({ air: { raw: "010.60", millivolts: 10.6, at: "2026-12-18T10:00:00.000Z", hlc: "1" } })], "air", () => undefined);
    expect(points).toEqual([{ at: Date.parse("2026-12-18T10:00:00.000Z"), value: 10.6, display: "010.60\u00a0mV" }]);
  });

  it("leaves out a point with no reading of that gas", () => {
    expect(readingPoints([point({})], "oxygen", () => undefined)).toEqual([]);
  });

  it("flags a ratio point with the words its caller gives, and carries a note", () => {
    const points = ratioPoints([point({ ratio: 4.7712, flags: ["ratio-outlier"] })], () => "Possible cell problem: Cell 1", () => "From a run that was abandoned.");
    expect(points[0]).toMatchObject({ value: 4.7712, display: "4.77", flagged: "Possible cell problem: Cell 1", note: "From a run that was abandoned." });
    expect(ratioPoints([point({ ratio: 4.7712 })], () => undefined, () => undefined)[0]).not.toHaveProperty("flagged");
  });

  it("shows a pressure as typed in its unit while placing it in the chart's unit", () => {
    const base = { at: "2026-12-18T10:00:00.000Z", hlc: "1", runId: "r1", runStatus: "completed" as const, kind: "assembly" as const, generation: "gen2" as const, stepId: "s", fieldId: "f" };
    const points = seriesPoints([{ ...base, raw: "3000", unit: "psi" as const, value: 3000, chartValue: 206.84 }], () => undefined, (p) => p.chartValue);
    expect(points[0]).toMatchObject({ value: 206.84, display: "3000\u00a0psi" });
  });

  it("joins a value and its unit with a no-break space and changes neither", () => {
    expect(typed("7,9", "V")).toBe("7,9\u00a0V");
  });
});

describe("one gas's points", () => {
  it("go in the order that gas was read in, though two runs took their gases in turns", () => {
    const reading = (raw: string, hlc: string) => ({ raw, millivolts: Number(raw), at: "2026-12-18T10:00:00.000Z", hlc });
    const points = [point({ runId: "a", hlc: "3", air: reading("9", "2"), oxygen: reading("50", "3") }), point({ runId: "b", hlc: "4", air: reading("8", "1"), oxygen: reading("40", "4") })];
    expect(readingPoints(points, "air", () => undefined).map(({ value }) => value)).toEqual([8, 9]);
    expect(readingPoints(points, "oxygen", () => undefined).map(({ value }) => value)).toEqual([50, 40]);
  });
});

describe("the minimum line", () => {
  it("comes from the content's external battery field", () => {
    const minimum = fieldMinimum(currentContent("assembly", "gen2").definition, "battery-external-volts");
    expect(typeof minimum).toBe("number");
    expect(fieldMinimum(currentContent("assembly", "gen2").definition, "battery-internal-volts")).toBeUndefined();
  });
});
