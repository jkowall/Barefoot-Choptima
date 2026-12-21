import { describe, expect, it } from "vitest";
import { detectColumns, logNumber, parseCsv, readDiveLog } from "./diveLog";

const SHEARWATER_LIKE = [
  "Dive Number,Start Date,Product",
  "42,2026-12-01 09:14,Petrel 3",
  "",
  "Time (sec),Depth,First Stop Depth,External PPO2,Sensor 1 PPO2,Sensor 2 PPO2,Sensor 3 PPO2,Sensor 1 (mV),Sensor 2 (mV),Sensor 3 (mV)",
  "10,1.2,0,0.70,0.70,0.71,0.69,10.1,10.3,9.8",
  "20,3.4,0,0.70,0.71,0.70,0.70,10.2,10.2,9.9",
  "30,6.0,0,1.20,1.21,1.19,,17.3,17.1,",
].join("\r\n");

describe("dive log CSV", () => {
  it("splits quoted cells, doubled quotes, semicolons, and a byte-order mark", () => {
    expect(parseCsv('\uFEFFa,"b, c","say ""hi"""\n1,2,3\n')).toEqual([["a", "b, c", 'say "hi"'], ["1", "2", "3"]]);
    expect(parseCsv("Time;Sensor 1 mV;Sensor 2 mV\n0;10,5;11,0")).toEqual([["Time", "Sensor 1 mV", "Sensor 2 mV"], ["0", "10,5", "11,0"]]);
  });

  it("finds the header under a preamble and prefers PPO2 columns over millivolts", () => {
    const rows = parseCsv(SHEARWATER_LIKE);
    const mapping = detectColumns(rows);
    expect(mapping).toEqual({ headerRow: 2, time: 0, timeUnit: "seconds", cells: [4, 5, 6], unit: "ppo2" });
  });

  it("falls back to millivolt columns, and refuses a file without a time and two cells", () => {
    expect(detectColumns(parseCsv("Elapsed (min),Cell 1 mV,Cell 2 mV,Cell 3 mV\n0,10,10,10"))).toEqual({ headerRow: 0, time: 0, timeUnit: "minutes", cells: [1, 2, 3], unit: "mv" });
    expect(detectColumns(parseCsv("Depth,Temperature\n1,20"))).toBeUndefined();
    expect(detectColumns(parseCsv("Time,Sensor 1 PPO2\n0,0.7"))).toBeUndefined();
  });

  it("reads samples from zero, keeps a missing reading as missing, and counts rows with no time", () => {
    const rows = parseCsv(`${SHEARWATER_LIKE}\r\nsurface,,,,,,,,,`);
    const mapping = detectColumns(rows);
    if (mapping === undefined) throw new Error("no mapping");
    const log = readDiveLog(rows, mapping);
    expect(log.samples).toEqual([
      { seconds: 0, values: [0.7, 0.71, 0.69] },
      { seconds: 10, values: [0.71, 0.7, 0.7] },
      { seconds: 20, values: [1.21, 1.19, undefined] },
    ]);
    expect(log.skippedRows).toBe(1);
  });

  it("reads clock times and minutes", () => {
    const rows = parseCsv("Time,Sensor 1 PPO2,Sensor 2 PPO2\n0:00,1,1\n1:30,1,1\n1:01:05,1,1");
    const log = readDiveLog(rows, { headerRow: 0, time: 0, timeUnit: "clock", cells: [1, 2], unit: "ppo2" });
    expect(log.samples.map((sample) => sample.seconds)).toEqual([0, 90, 3665]);
    const minutes = readDiveLog(parseCsv("Time (min),Sensor 1 PPO2,Sensor 2 PPO2\n0.5,1,1\n1.5,1,1"), { headerRow: 0, time: 0, timeUnit: "minutes", cells: [1, 2], unit: "ppo2" });
    expect(minutes.samples.map((sample) => sample.seconds)).toEqual([0, 60]);
  });

  it("reads a number with a point or a comma, and nothing else", () => {
    expect(logNumber("1.25")).toBe(1.25);
    expect(logNumber("1,25")).toBe(1.25);
    expect(logNumber("-0.5")).toBe(-0.5);
    for (const raw of ["", "1.2.3", "abc", "1e3", undefined]) expect(logNumber(raw)).toBeUndefined();
  });
});
