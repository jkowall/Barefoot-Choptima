import { describe, expect, it } from "vitest";
import { DEFAULT_LINEARITY_THRESHOLDS, type CellPoint } from "../../engine";
import { latestReadings } from "./latest";

const point = (at: string, readings: Pick<CellPoint, "air" | "oxygen">): CellPoint => ({
  runId: `run-${at}`,
  runStatus: "completed",
  kind: "assembly",
  generation: "gen2",
  at,
  position: "1",
  cellId: "cell-1",
  oxygenFraction: { value: 1, origin: "default" },
  thresholds: DEFAULT_LINEARITY_THRESHOLDS,
  flags: [],
  ...readings,
});

const reading = (raw: string, at: string) => ({ raw, millivolts: Number(raw), at });

describe("a cell's latest readings", () => {
  it("are the last one typed in each gas, as typed, even from different runs", () => {
    const points = [
      point("2026-12-12T09:00:00.000Z", { air: reading("12.10", "2026-12-12T09:00:00.000Z"), oxygen: reading("56.4", "2026-12-12T09:10:00.000Z") }),
      point("2026-12-19T09:00:00.000Z", { oxygen: reading("55.9", "2026-12-19T09:00:00.000Z") }),
    ];
    const latest = latestReadings(points, [], { cellId: "cell-1" });
    expect(latest.air?.raw).toBe("12.10");
    expect(latest.oxygen?.raw).toBe("55.9");
    expect(latest.newerLeftOut).toBe(false);
  });

  it("are absent when nothing was read", () => {
    expect(latestReadings([], [], { position: "2" })).toEqual({ air: undefined, oxygen: undefined, newerLeftOut: false });
  });
});
