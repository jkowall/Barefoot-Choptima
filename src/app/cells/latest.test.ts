import { describe, expect, it } from "vitest";
import { DEFAULT_LINEARITY_THRESHOLDS, type CellPoint } from "../../engine";
import { latestReadings } from "./latest";

const point = (at: string, readings: Pick<CellPoint, "air" | "oxygen">): CellPoint => ({
  runId: `run-${at}`,
  runStatus: "completed",
  kind: "assembly",
  generation: "gen2",
  at,
  hlc: at,
  position: "1",
  cellId: "cell-1",
  oxygenFraction: { value: 1, origin: "default" },
  thresholds: DEFAULT_LINEARITY_THRESHOLDS,
  flags: [],
  ...readings,
});

const reading = (raw: string, at: string) => ({ raw, millivolts: Number(raw), at, hlc: at });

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

  it("are each gas's own last one when two runs took them in turns", () => {
    const [one, two, three, four] = ["1", "2", "3", "4"].map((hlc) => ({ ...reading(hlc, "2026-12-19T09:00:00.000Z"), hlc })) as [ReturnType<typeof reading>, ReturnType<typeof reading>, ReturnType<typeof reading>, ReturnType<typeof reading>];
    // The run that sorts last has the older air reading.
    const points = [point("a", { air: three, oxygen: two }), point("b", { air: one, oxygen: four })];
    expect(latestReadings(points, [], { cellId: "cell-1" })).toMatchObject({ air: { raw: "3" }, oxygen: { raw: "4" } });
  });

  it("are the ones recorded last, whatever the clock said", () => {
    const ahead = { ...reading("9.9", "2027-12-19T09:00:00.000Z"), hlc: "1" };
    const right = { ...reading("12.1", "2026-12-19T09:00:00.000Z"), hlc: "2" };
    expect(latestReadings([point("a", { air: right }), point("b", { air: ahead })], [], { cellId: "cell-1" }).air?.raw).toBe("12.1");
  });

  it("are absent when nothing was read", () => {
    expect(latestReadings([], [], { position: "2" })).toEqual({ air: undefined, oxygen: undefined, newerLeftOut: false });
  });
});
