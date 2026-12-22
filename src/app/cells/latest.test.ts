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

  it("say which run and position each is from, and the last pair apart from them", () => {
    const pair = { ...point("1", { air: reading("11.1", "1"), oxygen: reading("53", "2") }), hlc: "2", ratio: 4.7 };
    const moved = [{ ...point("3", { air: reading("11.2", "3") }), runId: "r" }, { ...point("4", { oxygen: reading("54", "4") }), runId: "r", position: "2" as const }];
    const latest = latestReadings([pair, ...moved], [], { cellId: "cell-1" });
    expect(latest).toMatchObject({ airFrom: { runId: "r", position: "1" }, oxygenFrom: { runId: "r", position: "2" } });
    expect(latest.ratioFrom).toBe(pair);
  });

  it("are the ones recorded last, whatever the clock said", () => {
    const ahead = { ...reading("9.9", "2027-12-19T09:00:00.000Z"), hlc: "1" };
    const right = { ...reading("12.1", "2026-12-19T09:00:00.000Z"), hlc: "2" };
    expect(latestReadings([point("a", { air: right }), point("b", { air: ahead })], [], { cellId: "cell-1" }).air?.raw).toBe("12.1");
  });

  it("say so when another device may have read the cell later", () => {
    const reading = (raw: string, at: string, stamped: string, device: string) => ({ raw, millivolts: Number(raw), at, hlc: `${String(Date.parse(stamped))}-0000-${device}` });
    const here = point("a", { air: reading("11.0", "2026-12-19T09:00:00.000Z", "2026-12-19T14:00:00.000Z", "device1") });
    const there = point("b", { air: reading("9.0", "2026-12-19T11:00:00.000Z", "2026-12-19T11:00:00.000Z", "device2") });
    expect(latestReadings([there, here], [], { cellId: "cell-1" })).toMatchObject({ air: { raw: "11.0" }, orderUnknown: true });
    expect(latestReadings([here], [], { cellId: "cell-1" }).orderUnknown).toBe(false);
  });

  it("say so when only the last check is in doubt, and neither gas nor ratio is", () => {
    const reading = (raw: string, time: string, stamped: string, device: string) => ({ raw, millivolts: Number(raw), at: `2026-12-19T${time}:00.000Z`, hlc: `${String(Date.parse(`2026-12-19T${stamped}:00.000Z`))}-0000-${device}` });
    const [air, oxygen, later] = [reading("11.0", "08:45", "08:45", "device1"), reading("53", "09:00", "14:00", "device1"), reading("10.8", "10:00", "10:00", "device2")];
    const pair = { ...point(oxygen.at, { air, oxygen }), hlc: oxygen.hlc, ratio: 4.8 };
    const half = { ...point(later.at, { air: later }), hlc: later.hlc };
    expect(latestReadings([half, pair], [], { cellId: "cell-1" })).toMatchObject({ air: { raw: "10.8" }, oxygen: { raw: "53" }, orderUnknown: true });
    expect(latestReadings([half], [], { cellId: "cell-1" }).orderUnknown).toBe(false);
  });

  it("are absent when nothing was read", () => {
    expect(latestReadings([], [], { position: "2" })).toEqual({ air: undefined, oxygen: undefined, airFrom: undefined, oxygenFrom: undefined, ratioFrom: undefined, newerLeftOut: false, newerPairLeftOut: false, orderUnknown: false });
  });
});
