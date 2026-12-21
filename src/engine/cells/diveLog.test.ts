import { describe, expect, it } from "vitest";
import { compareCells } from "./divergence";
import { cellUnitConflicts, cellUnitStated, detectColumns, detectSeparator, logNumber, MalformedCsvError, mappedCellCount, mappingProblem, namedCells, parseCsv, readDiveLog, statedTimeUnit, timeUnitStated } from "./diveLog";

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
    expect(mapping).toEqual({ headerRow: 3, time: 0, timeUnit: "seconds", cells: [4, 5, 6], unit: "ppo2" });
  });

  it("reads all four cells of a four-cell unit", () => {
    const rows = parseCsv("Time (sec),Sensor 1 PPO2 (bar),Sensor 2 PPO2 (bar),Sensor 3 PPO2 (bar),Sensor 4 PPO2 (bar)\n0,1.2,1.21,1.19,0.9\n10,1.2,1.2,1.2,0.9\n");
    const mapping = detectColumns(rows);
    expect(mapping).toMatchObject({ time: 0, cells: [1, 2, 3, 4], unit: "ppo2" });
    if (mapping === undefined) throw new Error("not detected");
    expect(mappedCellCount(mapping)).toBe(4);
    expect(namedCells(rows[0] ?? [])).toEqual([0, 1, 2, 3]);
    expect(readDiveLog(rows, mapping).samples[0]?.values).toEqual([1.2, 1.21, 1.19, 0.9]);
    // A fifth sensor is not a cell this app knows of, so its column is not taken as one.
    expect(namedCells(["Time", "Sensor 5 PPO2 (bar)"])).toEqual([]);
  });

  it("falls back to millivolt columns, and refuses a file without a time and two cells", () => {
    expect(detectColumns(parseCsv("Elapsed (min),Cell 1 mV,Cell 2 mV,Cell 3 mV\n0,10,10,10"))).toEqual({ headerRow: 0, time: 0, timeUnit: "minutes", cells: [1, 2, 3], unit: "mv" });
    expect(detectColumns(parseCsv("Depth,Temperature\n1,20"))).toBeUndefined();
    expect(detectColumns(parseCsv("Time,Sensor 1 PPO2\n0,0.7"))).toBeUndefined();
    // A partial pressure in another unit is never taken as bar.
    expect(detectColumns(parseCsv("Time,Sensor 1 PPO2 (kPa),Sensor 2 PPO2 (kPa)\n0,120,110"))).toBeUndefined();
    expect(detectColumns(parseCsv("Time,Sensor 1 PPO2 (Pa),Sensor 2 PPO2 (Pa)\n0,120000,110000"))).toBeUndefined();
    expect(detectColumns(parseCsv("Time,Sensor 1 PPO2 (hPa),Sensor 2 PPO2 (hPa)\n0,1200,1100"))).toBeUndefined();
    expect(detectColumns(parseCsv("Time,Sensor 1 PPO2 (mmHg),Sensor 2 PPO2 (mmHg)\n0,900,840"))).toBeUndefined();
    expect(detectColumns(parseCsv("Time,Sensor 1 PPO2 (Torr),Sensor 2 PPO2 (Torr)\n0,900,840"))).toBeUndefined();
  });

  it("keeps the log's elapsed time, keeps a missing reading as missing, and counts rows with no time", () => {
    const rows = parseCsv(`${SHEARWATER_LIKE}\r\nsurface,,,,,,,,,`);
    const mapping = detectColumns(rows);
    if (mapping === undefined) throw new Error("no mapping");
    const log = readDiveLog(rows, mapping);
    expect(log.samples).toEqual([
      { seconds: 10, values: [0.7, 0.71, 0.69] },
      { seconds: 20, values: [0.71, 0.7, 0.7] },
      { seconds: 30, values: [1.21, 1.19, undefined] },
    ]);
    expect(log.skippedRows).toBe(1);
  });

  it("refuses a file whose quoted value never closes, and reads a quote inside a cell as a character", () => {
    expect(() => parseCsv('Time,Sensor 1 PPO2,Sensor 2 PPO2,Note\n0,1,1,"open\n10,1,1,\n20,1,1,')).toThrow(MalformedCsvError);
    expect(parseCsv('Time,Note\n0,12"3\n10,ok')).toEqual([["Time", "Note"], ["0", '12"3'], ["10", "ok"]]);
  });

  it("reads clock-style times by what the header says they are: into the dive, or a time of day", () => {
    const at = (header: string, times = ["12:00", "13:30"]) => {
      const rows = parseCsv(`${header},Sensor 1 PPO2 (bar),Sensor 2 PPO2 (bar)\n${times[0] ?? ""},1,1\n${times[1] ?? ""},1,1`);
      const mapping = detectColumns(rows);
      if (mapping === undefined) throw new Error("no mapping");
      return { unit: mapping.timeUnit, stated: timeUnitStated(rows, mapping), seconds: readDiveLog(rows, mapping).samples.map((sample) => sample.seconds) };
    };
    // A time into the dive keeps its offset, so an export that starts at 12:00 starts there.
    expect(at("Dive time")).toEqual({ unit: "clock", stated: true, seconds: [720, 810] });
    expect(at("Time of day", ["12:00:00", "12:01:30"])).toEqual({ unit: "timeOfDay", stated: true, seconds: [0, 90] });
    // Without its hours a time of day is not taken as stated: 12:00 could be minutes.
    expect(at("Time of day").stated).toBe(false);
    // A bare "Time" could be either, so the diver is asked.
    expect(at("Time").stated).toBe(false);
  });

  it("names the cell columns whose header states a unit other than the one chosen", () => {
    const rows = parseCsv("Time (sec),Sensor 1 PPO2 (bar),Sensor 2 PPO2 (bar),Sensor 3 PPO2 (kPa),Sensor 1 (mV),Cell 2\n0,1,1,100,10,1");
    expect(cellUnitConflicts(rows, { headerRow: 0, time: 0, timeUnit: "seconds", cells: [1, 2, 3], unit: "ppo2" })).toEqual([2]);
    expect(cellUnitConflicts(rows, { headerRow: 0, time: 0, timeUnit: "seconds", cells: [4, 1], unit: "ppo2" })).toEqual([0]);
    expect(cellUnitConflicts(rows, { headerRow: 0, time: 0, timeUnit: "seconds", cells: [4, 1], unit: "mv" })).toEqual([1]);
    // A header that names no unit is the diver's to confirm.
    expect(cellUnitConflicts(rows, { headerRow: 0, time: 0, timeUnit: "seconds", cells: [1, 5], unit: "ppo2" })).toEqual([]);
  });

  it("asks for the columns when a cell the header names has no column in a readable unit", () => {
    expect(detectColumns(parseCsv("Time (sec),Sensor 1 PPO2 (bar),Sensor 2 PPO2 (bar),Sensor 3 PPO2 (kPa)\n0,1,1,100"))).toBeUndefined();
    // Millivolts beside complete partial pressures do not stop the partial pressures being used.
    expect(detectColumns(parseCsv("Time (sec),Sensor 1 PPO2,Sensor 2 PPO2,Sensor 3 PPO2,Sensor 1 (mV),Sensor 2 (mV)\n0,1,1,1,10,10"))?.unit).toBe("ppo2");
  });

  it("reads clock times and minutes", () => {
    const rows = parseCsv("Time,Sensor 1 PPO2,Sensor 2 PPO2\n0:00,1,1\n1:30,1,1\n1:01:05,1,1");
    const log = readDiveLog(rows, { headerRow: 0, time: 0, timeUnit: "clock", cells: [1, 2], unit: "ppo2" });
    expect(log.samples.map((sample) => sample.seconds)).toEqual([0, 90, 3665]);
    const minutes = readDiveLog(parseCsv("Time (min),Sensor 1 PPO2,Sensor 2 PPO2\n0.5,1,1\n1.5,1,1"), { headerRow: 0, time: 0, timeUnit: "minutes", cells: [1, 2], unit: "ppo2" });
    // An elapsed-time export that begins partway through the dive keeps its offset.
    expect(minutes.samples.map((sample) => sample.seconds)).toEqual([30, 90]);
    // A time of day counts from the log's first sample.
    const clock = readDiveLog(parseCsv("Time,Sensor 1 PPO2,Sensor 2 PPO2\n9:14:00,1,1\n9:15:30,1,1"), { headerRow: 0, time: 0, timeUnit: "timeOfDay", cells: [1, 2], unit: "ppo2" });
    expect(clock.samples.map((sample) => sample.seconds)).toEqual([0, 90]);
  });

  it("reads a semicolon file with decimal commas as semicolons, even when commas outnumber them", () => {
    const text = ["Dive log", "Time;Sensor 1 PPO2;Sensor 2 PPO2;Sensor 3 PPO2", ...Array.from({ length: 30 }, (_, i) => `${String(i * 10)};1,05;0,98;1,01`)].join("\n");
    expect(detectSeparator(text)).toBe(";");
    const rows = parseCsv(text);
    expect(rows[1]).toEqual(["Time", "Sensor 1 PPO2", "Sensor 2 PPO2", "Sensor 3 PPO2"]);
    // Without a recognizable header, the separator that splits rows evenly wins over raw counts.
    expect(detectSeparator(Array.from({ length: 10 }, () => "1;2,5;3,5;4,5").join("\n"))).toBe(";");
  });

  it("keeps each cell's own number when the log skips one", () => {
    const rows = parseCsv("Time,Sensor 1 PPO2,Sensor 3 PPO2\n0,1.0,1.1");
    const mapping = detectColumns(rows);
    expect(mapping).toEqual({ headerRow: 0, time: 0, timeUnit: "seconds", cells: [1, undefined, 2], unit: "ppo2" });
    if (mapping === undefined) throw new Error("no mapping");
    expect(mappedCellCount(mapping)).toBe(2);
    expect(readDiveLog(rows, mapping).samples[0]?.values).toEqual([1.0, undefined, 1.1]);
  });

  it("refuses a mapping that uses a column twice", () => {
    const base = { headerRow: 0, time: 0, timeUnit: "seconds", unit: "ppo2" } as const;
    expect(mappingProblem({ ...base, cells: [1, 2, 3] })).toBeUndefined();
    expect(mappingProblem({ ...base, time: -1, cells: [1, 2] })).toBe("time");
    expect(mappingProblem({ ...base, cells: [1, undefined] })).toBe("few");
    expect(mappingProblem({ ...base, cells: [1, 1, 2] })).toBe("repeated");
    expect(mappingProblem({ ...base, cells: [0, 1] })).toBe("repeated");
  });

  it("reads a millisecond time column as milliseconds", () => {
    const rows = parseCsv("Time (ms),Sensor 1 PPO2,Sensor 2 PPO2\n0,1,1\n30000,1,1");
    const mapping = detectColumns(rows);
    expect(mapping?.timeUnit).toBe("milliseconds");
    if (mapping === undefined) throw new Error("no mapping");
    expect(readDiveLog(rows, mapping).samples.map((sample) => sample.seconds)).toEqual([0, 30]);
  });

  it("reads a time of day only with its hours, so 12:10 is never taken as 12 minutes", () => {
    const log = readDiveLog(parseCsv("Time of day,Sensor 1 PPO2,Sensor 2 PPO2\n12:00,1,1\n12:10,1,1\n12:20:00,1,1\n12:30:00,1,1"), { headerRow: 0, time: 0, timeUnit: "timeOfDay", cells: [1, 2], unit: "ppo2" });
    expect(log.samples.map((sample) => sample.seconds)).toEqual([0, 600]);
    expect(log.skippedRows).toBe(2);
  });

  it("carries a time of day past midnight, and still refuses a row out of time order", () => {
    const at = (times: string[]) => readDiveLog(parseCsv(`Time of day,Sensor 1 PPO2,Sensor 2 PPO2\n${times.map((t) => `${t},1,1`).join("\n")}`), { headerRow: 0, time: 0, timeUnit: "timeOfDay", cells: [1, 2], unit: "ppo2" });
    const night = at(["23:59:50", "00:00:00", "00:00:10"]);
    expect(night.samples.map((sample) => sample.seconds)).toEqual([0, 10, 20]);
    expect(night.backwardRows).toBe(0);
    expect(at(["12:00:10", "12:00:00"]).backwardRows).toBe(1);
  });

  it("names every cell a header names, in any unit", () => {
    expect(namedCells(["Time", "Sensor 1 PPO2", "Sensor 3 (mV)", "Cell 2", "Depth"])).toEqual([0, 1, 2]);
    expect(namedCells(["Time", "Depth"])).toEqual([]);
  });

  it("leaves out a negative time into the dive as unreadable", () => {
    const log = readDiveLog(parseCsv("Time (sec),Sensor 1 PPO2,Sensor 2 PPO2\n-600,1,1\n0,1,1\n10,1,1"), { headerRow: 0, time: 0, timeUnit: "seconds", cells: [1, 2], unit: "ppo2" });
    expect(log.samples.map((sample) => sample.seconds)).toEqual([0, 10]);
    expect(log.skippedRows).toBe(1);
  });

  it("keeps fractions of a second in a clock time", () => {
    const rows = parseCsv("Time,Sensor 1 PPO2,Sensor 2 PPO2\n0:00.90,1,1\n0:30.10,1,1\n0:31,5,1,1");
    const log = readDiveLog(rows, { headerRow: 0, time: 0, timeUnit: "clock", cells: [1, 2], unit: "ppo2" });
    expect(log.samples[1]?.seconds).toBeCloseTo(30.1, 6);
  });

  it("asks for the time unit unless the header or clock times state it", () => {
    const stated = (text: string) => { const rows = parseCsv(text); const mapping = detectColumns(rows); return mapping !== undefined && timeUnitStated(rows, mapping); };
    expect(stated("Time,Sensor 1 PPO2,Sensor 2 PPO2\n0,1,1\n40,1,1")).toBe(false);
    expect(stated("Elapsed,Sensor 1 PPO2,Sensor 2 PPO2\n0,1,1\n40,1,1")).toBe(false);
    expect(stated("Time (sec),Sensor 1 PPO2,Sensor 2 PPO2\n0,1,1")).toBe(true);
    expect(stated("Time (s),Sensor 1 PPO2,Sensor 2 PPO2\n0,1,1")).toBe(true);
    expect(stated("Elapsed (min),Sensor 1 PPO2,Sensor 2 PPO2\n0,1,1")).toBe(true);
    expect(stated("Time (ms),Sensor 1 PPO2,Sensor 2 PPO2\n0,1,1")).toBe(true);
    expect(stated("Seconds,Sensor 1 PPO2,Sensor 2 PPO2\n0,1,1")).toBe(true);
    expect(stated("Dive time,Sensor 1 PPO2,Sensor 2 PPO2\n0:00,1,1\n1:30,1,1\n1:01:05,1,1")).toBe(true);
    expect(stated("Time,Sensor 1 PPO2,Sensor 2 PPO2\n0:00,1,1\n1:30,1,1")).toBe(false);
    expect(stated("Time,Sensor 1 PPO2,Sensor 2 PPO2\n0:00,1,1\n90,1,1")).toBe(false);
  });

  it("names the unit a time column states, for a column picked by hand", () => {
    const rows = parseCsv("Time (min),a,b\n0,1,1\n1,1,1");
    const mapping = { headerRow: 0, time: 0, timeUnit: "seconds", cells: [1, 2], unit: "ppo2" } as const;
    expect(statedTimeUnit(rows, mapping)).toBe("minutes");
    expect(statedTimeUnit(parseCsv("Time (ms),a,b\n0,1,1"), mapping)).toBe("milliseconds");
    expect(statedTimeUnit(parseCsv("Run time,a,b\n0:00,1,1"), mapping)).toBe("clock");
    expect(statedTimeUnit(parseCsv("Time (local),a,b\n9:14:00,1,1"), mapping)).toBe("timeOfDay");
    expect(statedTimeUnit(parseCsv("Time,a,b\n0:00,1,1"), mapping)).toBeUndefined();
    expect(statedTimeUnit(parseCsv("t,a,b\n0,1,1"), mapping)).toBeUndefined();
  });

  it("reads a negative PPO2 as missing, so it is never counted as a reading", () => {
    const rows = parseCsv("Time (s),Sensor 1 PPO2,Sensor 2 PPO2,Sensor 3 PPO2\n0,1.2,1.2,-1\n10,1.2,1.2,-1");
    const mapping = detectColumns(rows);
    expect(mapping).toBeDefined();
    if (mapping === undefined) return;
    expect(readDiveLog(rows, mapping).samples.map((sample) => sample.values)).toEqual([[1.2, 1.2, undefined], [1.2, 1.2, undefined]]);
  });

  it("asks for the cell unit unless every cell header names bar or mV, and refuses MPa", () => {
    const stated = (text: string) => { const rows = parseCsv(text); const mapping = detectColumns(rows); return mapping !== undefined && cellUnitStated(rows, mapping); };
    expect(stated("Time (s),Sensor 1 PPO2,Sensor 2 PPO2\n0,1,1")).toBe(false);
    expect(stated("Time (s),Sensor 1 PPO2 (bar),Sensor 2 PPO2 (bar)\n0,1,1")).toBe(true);
    expect(stated("Time (s),Sensor 1 PPO2 (bar),Sensor 2 PPO2\n0,1,1")).toBe(false);
    expect(stated("Time (s),Cell 1 mV,Cell 2 mV\n0,10,10")).toBe(true);
    expect(detectColumns(parseCsv("Time,Sensor 1 PPO2 (MPa),Sensor 2 PPO2 (MPa)\n0,0.12,0.11"))).toBeUndefined();
    expect(detectColumns(parseCsv("Time,Sensor 1 PPO2_kPa,Sensor 2 PPO2_kPa\n0,120,121"))).toBeUndefined();
    expect(stated("Time_s,Sensor_1_PPO2_bar,Sensor_2_PPO2_bar\n0,1,1")).toBe(true);
  });

  it("leaves out a plain number in a clock time column, so it breaks the stretch", () => {
    const rows = parseCsv("Time,Sensor 1 PPO2,Sensor 2 PPO2\n0:00,1,1\n0:10,1,1\n20,1,1\n0:30,1,1");
    const log = readDiveLog(rows, { headerRow: 0, time: 0, timeUnit: "clock", cells: [1, 2], unit: "ppo2" });
    expect(log.skippedRows).toBe(1);
    expect(log.samples.map((sample) => sample.afterGap === true)).toEqual([false, false, true]);
  });

  it("keeps blank lines and rows of empty cells, so the gap they mark is seen", () => {
    const rows = parseCsv("Time,Sensor 1 PPO2,Sensor 2 PPO2\n0,1,1\n\n,,\n20,1,1");
    expect(rows).toHaveLength(5);
    const log = readDiveLog(rows, { headerRow: 0, time: 0, timeUnit: "seconds", cells: [1, 2], unit: "ppo2" });
    expect(log.skippedRows).toBe(2);
    expect(log.samples[1]?.afterGap).toBe(true);
  });

  it("breaks a stretch at a blank line between samples, and ignores blank lines before or after them", () => {
    const mapping = { headerRow: 0, time: 0, timeUnit: "seconds", cells: [1, 2, 3], unit: "ppo2" } as const;
    const log = readDiveLog(parseCsv("Time,Sensor 1 PPO2,Sensor 2 PPO2,Sensor 3 PPO2\n\n0,1.2,1.2,0.8\n10,1.2,1.2,0.8\n\n20,1.2,1.2,0.8\n30,1.2,1.2,0.8\n\n"), mapping);
    expect(log.skippedRows).toBe(1);
    expect(log.samples.map((sample) => sample.afterGap === true)).toEqual([false, false, true, false]);
    // Without the gap marker this would be one 30-second stretch and a flag.
    expect(compareCells(log.samples).stretches).toEqual([]);
  });

  it("marks the sample after rows left out, and counts rows out of time order", () => {
    const rows = parseCsv("Time,Sensor 1 PPO2,Sensor 2 PPO2\n0,1,1\nx,1,1\n20,1,1\n10,1,1");
    const log = readDiveLog(rows, { headerRow: 0, time: 0, timeUnit: "seconds", cells: [1, 2], unit: "ppo2" });
    expect(log.samples[1]).toEqual({ seconds: 20, values: [1, 1], afterGap: true });
    expect(log.samples[2]?.afterGap).toBeUndefined();
    expect(log.backwardRows).toBe(1);
  });

  it("reads a number with a point or a comma, and nothing else", () => {
    expect(logNumber("1.25")).toBe(1.25);
    expect(logNumber("1,25")).toBe(1.25);
    expect(logNumber("-0.5")).toBe(-0.5);
    for (const raw of ["", "1.2.3", "abc", "1e3", undefined]) expect(logNumber(raw)).toBeUndefined();
  });
});
