import { describe, expect, it } from "vitest";
import type { CellPoint } from "../stats/cells";
import { cellDrift, slope, usableSurfacePressure } from "./drift";
import { describeDrift } from "./driftMessages";

const DAY = 86_400_000;
const START = Date.parse("2026-01-01T09:00:00Z");

function point(day: number, raw: string, runId = `run-${day.toString()}`, fraction = 1): CellPoint {
  const at = new Date(START + day * DAY).toISOString();
  return {
    runId,
    runStatus: "completed",
    kind: "assembly",
    generation: "gen2",
    at,
    hlc: at,
    position: "1",
    cellId: "A",
    oxygen: { raw, millivolts: Number(raw), at, hlc: at },
    oxygenFraction: { value: fraction, origin: fraction === 1 ? "default" : "analyzed" },
    thresholds: { betweenCells: 0.05, absolute: 0.05 },
    flags: [],
  };
}

describe("usableSurfacePressure", () => {
  it("takes a typed number of millibar from 500 to 1100", () => {
    expect(usableSurfacePressure("1013")).toBe(1013);
    expect(usableSurfacePressure(" 980.5 ")).toBe(980.5);
    expect(usableSurfacePressure("1100")).toBe(1100);
    expect(usableSurfacePressure("1101")).toBeUndefined();
    expect(usableSurfacePressure("499")).toBeUndefined();
    expect(usableSurfacePressure("abc")).toBeUndefined();
    expect(usableSurfacePressure("")).toBeUndefined();
    expect(usableSurfacePressure(undefined)).toBeUndefined();
  });
});

describe("slope", () => {
  it("fits a straight line and has none when every x is the same", () => {
    expect(slope([0, 1, 2], [1, 3, 5])).toBeCloseTo(2);
    expect(slope([1, 1], [1, 2])).toBeUndefined();
    expect(slope([1], [1])).toBeUndefined();
  });
});

describe("cellDrift", () => {
  it("needs three oxygen readings over fourteen days", () => {
    expect(cellDrift([point(0, "55"), point(20, "54")], new Map()).kind).toBe("not-enough");
    expect(cellDrift([point(0, "55"), point(5, "54"), point(10, "53")], new Map()).kind).toBe("not-enough");
    expect(cellDrift([point(0, "55"), point(7, "54"), point(14, "53")], new Map()).kind).toBe("estimate");
  });

  it("fits readings as typed when any build lacks a surface pressure", () => {
    const points = [point(0, "56"), point(30, "55"), point(60, "54")];
    const estimate = cellDrift(points, new Map([["run-0", "1013.25"]]));
    if (estimate.kind !== "estimate") throw new Error("estimate");
    expect(estimate.basis).toBe("as-typed");
    expect(estimate.withPressure).toBe(1);
    expect(estimate.changePerPeriod).toBeCloseTo(-1);
  });

  it("normalizes to 1013.25 mbar and to 100% oxygen when every build has a surface pressure", () => {
    // A cell that does not change, read at three pressures: as typed it moves, normalized it does not.
    const points = [point(0, "55"), point(30, String((55 * 900) / 1013.25)), point(60, String((55 * 0.98 * 1000) / 1013.25), "run-60", 0.98)];
    const pressures = new Map([["run-0", "1013.25"], ["run-30", "900"], ["run-60", "1000"]]);
    const estimate = cellDrift(points, pressures);
    if (estimate.kind !== "estimate") throw new Error("estimate");
    expect(estimate.basis).toBe("normalized");
    expect(estimate.changePerPeriod).toBeCloseTo(0, 10);
    expect(estimate.points.map((p) => p.normalized)).toEqual([expect.closeTo(55, 10), expect.closeTo(55, 10), expect.closeTo(55, 10)]);
    // The typed text stays as typed.
    expect(estimate.points[0]?.raw).toBe("55");
  });

  it("leaves out readings with no millivolt value, so they neither count nor reach the fit", () => {
    const unreadable: CellPoint = { ...point(7, "55"), oxygen: { raw: "5x", millivolts: Number.NaN, at: point(7, "55").at, hlc: "" } };
    const estimate = cellDrift([point(0, "55"), unreadable, point(14, "54")], new Map());
    expect(estimate.kind).toBe("not-enough");
    expect(estimate.points).toHaveLength(2);
    const fitted = cellDrift([point(0, "55"), unreadable, point(7, "54.5"), point(14, "54")], new Map());
    if (fitted.kind !== "estimate") throw new Error("estimate");
    expect(Number.isFinite(fitted.changePerPeriod)).toBe(true);
  });

  it("counts normalized readings that assumed 100% oxygen because no analysis was recorded", () => {
    const pressures = new Map([["run-0", "1000"], ["run-30", "1000"], ["run-60", "1000"]]);
    const estimate = cellDrift([point(0, "55", "run-0", 0.99), point(30, "55", "run-30", 1), point(60, "55", "run-60", 0.98)], pressures);
    if (estimate.kind !== "estimate") throw new Error("estimate");
    expect(estimate.fractionAssumed).toBe(1);
    expect(describeDrift(estimate).basis).toContain("1 of 3 builds recorded no oxygen analysis, so 100% oxygen was assumed");
    const asTyped = cellDrift([point(0, "55"), point(30, "55"), point(60, "55")], new Map());
    if (asTyped.kind !== "estimate") throw new Error("estimate");
    expect(asTyped.fractionAssumed).toBe(0);
  });

  it("leaves out points with no oxygen reading", () => {
    const noOxygen: CellPoint = { ...point(5, "1"), oxygen: undefined };
    expect(cellDrift([point(0, "55"), noOxygen, point(20, "54"), point(40, "53")], new Map()).points).toHaveLength(3);
  });
});

describe("describeDrift", () => {
  it("is always a note and never projects a date", () => {
    const messages = [
      describeDrift(cellDrift([], new Map())),
      describeDrift(cellDrift([point(0, "55"), point(3, "55")], new Map())),
      describeDrift(cellDrift([point(0, "56"), point(30, "55"), point(60, "54")], new Map())),
      describeDrift(cellDrift([point(0, "54"), point(30, "55"), point(60, "56")], new Map([["run-0", "1000"], ["run-30", "1000"], ["run-60", "1000"]]))),
      describeDrift(cellDrift([point(0, "55"), point(30, "55"), point(60, "55")], new Map([["run-0", "1000"]]))),
    ];
    for (const message of messages) {
      expect(message.severity).toBe("note");
      expect(`${message.headline} ${message.detail} ${message.basis}`).not.toMatch(/\b(good|ok|safe|fail by|will fail|replace by)\b/i);
    }
    expect(messages[0]?.headline).toBe("No trend yet");
    expect(messages[2]?.headline).toBe("Oxygen reading: falling about 1.0 mV per 30 days");
    expect(messages[3]?.headline).toBe("Oxygen reading: rising about 1.0 mV per 30 days");
    expect(messages[4]?.headline).toBe("Oxygen reading: changing by less than 0.1 mV per 30 days");
    expect(messages[4]?.basis).toContain("1 of 3 builds");
  });

  it("does not round a span just short of the minimum up to the minimum", () => {
    const short = cellDrift([point(0, "55"), point(13.6, "54")], new Map());
    expect(describeDrift(short).detail).toContain("over 13 days");
  });
});
