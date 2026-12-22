import { describe, expect, it } from "vitest";
import type { CellPosition } from "../../checklists/types";
import { parseDecimal } from "../values";
import { DEFAULT_LINEARITY_THRESHOLDS, checkLinearity, flagsForPosition, ratioBand, readingResolution } from "./linearity";
import type { CellReading, LinearityFlag, LinearityResult, LinearityThresholds } from "./types";

// Vectors copied from documentation/cells.md section 6. The document names cells c1 to c4 at
// positions 1, 2, 3C, 3H and lists flags by cell id; the contract in ./types.ts lists flags by
// position, so the expected flags below name the positions those cells sit in.
const IDS: Readonly<Record<CellPosition, string>> = { "1": "c1", "2": "c2", "3C": "c3", "3H": "c4" };
const RUN = "run-1";
const AT = "2026-12-19T12:00:00.000Z";

type Pair = readonly [CellPosition, string | undefined, string | undefined];
type FlagRow = readonly [LinearityFlag["kind"], readonly CellPosition[], "low" | "high" | undefined, number, number];

function reading(position: CellPosition, gas: "air" | "oxygen", raw: string, cellId: string | undefined): CellReading {
  const parsed = parseDecimal(raw);
  return { ...(cellId === undefined ? {} : { cellId }), position, gas, raw, millivolts: parsed.ok ? parsed.value : Number.NaN, at: AT, hlc: AT, runId: RUN };
}

function readings(pairs: readonly Pair[], withIds = true): CellReading[] {
  return pairs.flatMap(([position, air, oxygen]) => {
    const id = withIds ? IDS[position] : undefined;
    return [...(air === undefined ? [] : [reading(position, "air", air, id)]), ...(oxygen === undefined ? [] : [reading(position, "oxygen", oxygen, id)])];
  });
}

interface Vector {
  readonly id: string;
  readonly pairs: readonly Pair[];
  readonly oxygen?: string;
  readonly thresholds?: LinearityThresholds;
  readonly ratios: readonly (readonly [CellPosition, number])[];
  readonly median?: number;
  readonly expected: number | undefined;
  readonly fraction: readonly [number | undefined, "analyzed" | "default" | "invalid"];
  readonly betweenChecked: boolean;
  readonly notMeasured: readonly CellPosition[];
  readonly resolution?: number;
  readonly flags: readonly FlagRow[];
}

const L1: readonly Pair[] = [["1", "11.2", "53.5"], ["2", "11.8", "56.3"], ["3C", "12.4", "59.2"]];
const L2: readonly Pair[] = [["1", "11.2", "53.5"], ["2", "11.8", "53.6"], ["3C", "12.4", "59.2"]];
const L1_RATIOS: Vector["ratios"] = [["1", 4.776786], ["2", 4.771186], ["3C", 4.774194]];
const L2_RATIOS: Vector["ratios"] = [["1", 4.776786], ["2", 4.542373], ["3C", 4.774194]];
const DEFAULT = { expected: 4.77327, fraction: [1, "default"] as const, notMeasured: [] };

const VECTORS: readonly Vector[] = [
  { ...DEFAULT, id: "L1", pairs: L1, ratios: L1_RATIOS, median: 4.774194, betweenChecked: true, resolution: 0.005423, flags: [] },
  { ...DEFAULT, id: "L2", pairs: L2, ratios: L2_RATIOS, median: 4.774194, betweenChecked: true, resolution: 0.005423, flags: [["ratio-outlier", ["2"], "low", 0.048557, 0.03]] },
  {
    ...DEFAULT,
    id: "L3",
    pairs: [["1", "11.2", "49.8"], ["2", "11.8", "52.5"], ["3C", "12.4", "55.1"]],
    ratios: [["1", 4.446429], ["2", 4.449153], ["3C", 4.443548]],
    median: 4.446429,
    betweenChecked: true,
    resolution: 0.005493,
    flags: [["all-cells-off-expected", [], "low", 0.068473, 0.05]],
  },
  {
    ...DEFAULT,
    id: "L4",
    pairs: [["1", "11.2", "53.5"], ["2", "11.8", "53.6"]],
    ratios: [["1", 4.776786], ["2", 4.542373]],
    median: 4.659579,
    betweenChecked: false,
    resolution: 0.005423,
    flags: [["cells-disagree", ["1", "2"], undefined, 0.050308, 0.03]],
  },
  {
    ...DEFAULT,
    id: "L5",
    pairs: [...L1, ["3H", "10.9", "52.0"]],
    ratios: [...L1_RATIOS, ["3H", 4.770642]],
    median: 4.77269,
    betweenChecked: true,
    resolution: 0.005574,
    flags: [],
  },
  { ...DEFAULT, id: "L6", pairs: L1, oxygen: "98.5", ratios: L1_RATIOS, median: 4.774194, expected: 4.701671, fraction: [0.985, "analyzed"], betweenChecked: true, resolution: 0.005423, flags: [] },
  {
    ...DEFAULT,
    id: "L7",
    pairs: [["1", "11.2", "53.5"], ["2", "11.8", "52.9"], ["3C", "12.4", "59.2"]],
    ratios: [["1", 4.776786], ["2", 4.483051], ["3C", 4.774194]],
    median: 4.774194,
    betweenChecked: true,
    resolution: 0.005423,
    flags: [
      ["ratio-outlier", ["2"], "low", 0.060983, 0.03],
      ["ratio-off-expected", ["2"], "low", 0.060801, 0.05],
    ],
  },
  {
    ...DEFAULT,
    id: "L8",
    pairs: [["1", "10.4", "53.5"], ["2", "11.0", "56.3"], ["3C", "11.5", "62.6"]],
    ratios: [["1", 5.144231], ["2", 5.118182], ["3C", 5.443478]],
    median: 5.144231,
    betweenChecked: true,
    resolution: 0.00577,
    flags: [
      ["all-cells-off-expected", [], "high", 0.077716, 0.05],
      ["ratio-outlier", ["3C"], "high", 0.058171, 0.03],
    ],
  },
  {
    ...DEFAULT,
    id: "L9",
    pairs: [["1", "11.2", "53.5"], ["2", "0", "56.3"], ["3C", "12.4", "59.2"]],
    ratios: [["1", 4.776786], ["3C", 4.774194]],
    median: 4.77549,
    betweenChecked: false,
    notMeasured: ["2"],
    resolution: 0.005423,
    flags: [],
  },
  {
    ...DEFAULT,
    id: "L10",
    pairs: [["1", "11.2", "53.5"], ["2", "-11.8", "56.3"], ["3C", "12.4", undefined]],
    ratios: [["1", 4.776786]],
    betweenChecked: false,
    notMeasured: ["2", "3C"],
    resolution: 0.005423,
    flags: [],
  },
  {
    ...DEFAULT,
    id: "L11",
    pairs: [["1", "11.2", "50.0"]],
    ratios: [["1", 4.464286]],
    betweenChecked: false,
    resolution: 0.005489,
    flags: [["ratio-off-expected", ["1"], "low", 0.064732, 0.05]],
  },
  {
    ...DEFAULT,
    id: "L12",
    pairs: [["1", "11.2", "49.8"], ["2", "11.8", "52.5"]],
    ratios: [["1", 4.446429], ["2", 4.449153]],
    median: 4.447791,
    betweenChecked: false,
    resolution: 0.005493,
    flags: [["all-cells-off-expected", [], "low", 0.068188, 0.05]],
  },
  {
    ...DEFAULT,
    id: "L13",
    pairs: [["1", "11.0", "55.7"], ["2", "11.0", "49.3"], ["3C", "11.0", "52.5"]],
    ratios: [["1", 5.063636], ["2", 4.481818], ["3C", 4.772727]],
    median: 4.772727,
    betweenChecked: true,
    resolution: 0.005585,
    flags: [
      ["ratio-outlier", ["1"], "high", 0.060952, 0.03],
      ["ratio-outlier", ["2"], "low", 0.060952, 0.03],
      ["ratio-off-expected", ["1"], "high", 0.060832, 0.05],
      ["ratio-off-expected", ["2"], "low", 0.061059, 0.05],
    ],
  },
  {
    ...DEFAULT,
    id: "L14",
    pairs: [["1", "11.0", "52.5"], ["2", "11.0", "52.5"], ["3C", "11.0", "50.93"]],
    ratios: [["1", 4.772727], ["2", 4.772727], ["3C", 4.63]],
    median: 4.772727,
    betweenChecked: true,
    resolution: 0.005523,
    flags: [],
  },
  {
    ...DEFAULT,
    id: "L15",
    pairs: [["1", "11.0", "52.5"], ["2", "11.0", "52.5"], ["3C", "11.0", "50.92"]],
    ratios: [["1", 4.772727], ["2", 4.772727], ["3C", 4.629091]],
    median: 4.772727,
    betweenChecked: true,
    resolution: 0.005523,
    flags: [["ratio-outlier", ["3C"], "low", 0.030095, 0.03]],
  },
  {
    ...DEFAULT,
    id: "L16",
    pairs: [["1", "11", "54"], ["2", "12", "56"], ["3C", "12", "59"]],
    ratios: [["1", 4.909091], ["2", 4.666667], ["3C", 4.916667]],
    median: 4.909091,
    betweenChecked: true,
    resolution: 0.057319,
    flags: [["ratio-outlier", ["2"], "low", 0.049383, 0.03]],
  },
  {
    ...DEFAULT,
    id: "L17",
    pairs: [["1", "11,2", "53,5"], ["2", "11,8", "56,3"], ["3C", "12,4", "59,2"]],
    ratios: L1_RATIOS,
    median: 4.774194,
    betweenChecked: true,
    resolution: 0.005423,
    flags: [],
  },
  { ...DEFAULT, id: "L18", pairs: [], ratios: [], betweenChecked: false, flags: [] },
  { ...DEFAULT, id: "L19", pairs: L1, oxygen: "100.4", ratios: L1_RATIOS, median: 4.774194, fraction: [undefined, "invalid"], expected: undefined, betweenChecked: true, resolution: 0.005423, flags: [] },
  {
    ...DEFAULT,
    id: "L20",
    pairs: [["1", "11.2", "37.5"], ["2", "11.8", "39.4"], ["3C", "12.4", "41.5"]],
    oxygen: "70",
    ratios: [["1", 3.348214], ["2", 3.338983], ["3C", 3.346774]],
    median: 3.346774,
    expected: 3.341289,
    fraction: [0.7, "analyzed"],
    betweenChecked: true,
    resolution: 0.005824,
    flags: [],
  },
  { ...DEFAULT, id: "L21", pairs: L2, thresholds: { betweenCells: 0.05, absolute: 0.05 }, ratios: L2_RATIOS, median: 4.774194, betweenChecked: true, resolution: 0.005423, flags: [] },
  {
    ...DEFAULT,
    id: "L22",
    pairs: [["1", "11.2", "50.3"], ["2", "11.8", "53.0"], ["3C", "12.4", "59.2"]],
    ratios: [["1", 4.491071], ["2", 4.491525], ["3C", 4.774194]],
    median: 4.491525,
    betweenChecked: true,
    resolution: 0.005483,
    flags: [
      ["ratio-outlier", ["3C"], "high", 0.062934, 0.03],
      ["ratio-off-expected", ["1"], "low", 0.059121, 0.05],
      ["ratio-off-expected", ["2"], "low", 0.059025, 0.05],
    ],
  },
  { ...DEFAULT, id: "L23", pairs: L1, oxygen: "0", fraction: [undefined, "invalid"], expected: undefined, ratios: L1_RATIOS, median: 4.774194, betweenChecked: true, resolution: 0.005423, flags: [] },
  {
    ...DEFAULT,
    id: "L27",
    pairs: [["1", "11.2", "54"], ["2", "11.8", "56"], ["3C", "12.4", "59"]],
    ratios: [["1", 4.821429], ["2", 4.745763], ["3C", 4.758065]],
    median: 4.758065,
    betweenChecked: true,
    resolution: 0.013785,
    flags: [],
  },
];

/** The document rounds to 6 decimals; compare to within half of the last digit plus float noise. */
function close(actual: number | undefined, expected: number | undefined): void {
  if (expected === undefined) {
    expect(actual).toBeUndefined();
    return;
  }
  expect(actual).toBeDefined();
  expect(Math.abs((actual ?? Number.NaN) - expected)).toBeLessThanOrEqual(0.0000006);
}

function verify(result: LinearityResult, vector: Vector, withIds: boolean): void {
  expect(result.ratios.map((ratio) => ratio.position)).toEqual(vector.ratios.map(([position]) => position));
  vector.ratios.forEach(([position, ratio], index) => {
    close(result.ratios[index]?.ratio, ratio);
    expect(result.ratios[index]?.cellId).toBe(withIds ? IDS[position] : undefined);
  });
  close(result.medianRatio, vector.median);
  close(result.expectedRatio, vector.expected);
  expect(result.oxygenFraction.origin).toBe(vector.fraction[1]);
  close(result.oxygenFraction.value, vector.fraction[0]);
  expect(result.betweenCellsChecked).toBe(vector.betweenChecked);
  expect(result.notMeasured).toEqual(vector.notMeasured);
  close(result.resolution, vector.resolution);
  expect(result.thresholds).toEqual(vector.thresholds ?? DEFAULT_LINEARITY_THRESHOLDS);
  expect(result.flags.map((flag) => [flag.kind, flag.positions, flag.direction, flag.threshold])).toEqual(
    vector.flags.map(([kind, positions, direction, , threshold]) => [kind, positions, direction, threshold]),
  );
  vector.flags.forEach(([, , , deviation], index) => close(result.flags[index]?.deviation, deviation));
}

function run(vector: Vector, withIds: boolean): LinearityResult {
  return checkLinearity({
    readings: readings(vector.pairs, withIds),
    thresholds: vector.thresholds ?? DEFAULT_LINEARITY_THRESHOLDS,
    ...(vector.oxygen === undefined ? {} : { oxygenPercent: vector.oxygen }),
  });
}

describe("linearity vectors (cells.md section 6)", () => {
  for (const vector of VECTORS) {
    it(`${vector.id} with a registered cell in each position`, () => verify(run(vector, true), vector, true));
    it(`${vector.id} with no registered cells pairs by position and gives the same result`, () => verify(run(vector, false), vector, false));
  }
});

describe("linearity vectors L24 to L26 (cells.md section 6): pairing by cell id or by position", () => {
  const L2_VECTOR = VECTORS.find((vector) => vector.id === "L2");
  const PAIRED_1_3C: Vector = {
    ...DEFAULT,
    id: "L25/L26",
    pairs: L1,
    ratios: [["1", 4.776786], ["3C", 4.774194]],
    median: 4.77549,
    betweenChecked: false,
    notMeasured: ["2"],
    resolution: 0.005423,
    flags: [],
  };

  it("L24 no registered cells: the same result as L2, and no ratio carries a cell id", () => {
    if (L2_VECTOR === undefined) throw new Error("L2");
    const result = checkLinearity({ readings: readings(L2, false), thresholds: DEFAULT_LINEARITY_THRESHOLDS });
    verify(result, L2_VECTOR, false);
    expect(result.ratios.some((ratio) => ratio.cellId !== undefined)).toBe(false);
    expect(result.flags.map((flag) => [flag.kind, flag.positions, flag.direction])).toEqual([["ratio-outlier", ["2"], "low"]]);
  });

  it("L25 a cell registered between the two readings: position 2 is not measured", () => {
    const input = readings(L1).map((r) => (r.position === "2" && r.gas === "air" ? reading("2", "air", r.raw, undefined) : r));
    const result = checkLinearity({ readings: input, thresholds: DEFAULT_LINEARITY_THRESHOLDS });
    verify(result, PAIRED_1_3C, true);
  });

  it("L26 a cell swapped between the two readings: position 2 is not measured", () => {
    const input = readings(L1).map((r) => (r.position === "2" && r.gas === "oxygen" ? reading("2", "oxygen", r.raw, "c5") : r));
    verify(checkLinearity({ readings: input, thresholds: DEFAULT_LINEARITY_THRESHOLDS }), PAIRED_1_3C, true);
  });
});

describe("linearity rules", () => {
  it("3.3.4 a cell swapped between the two readings is not a pair; nor is one reading with an id and one without", () => {
    const swapped = readings(L1).map((r) => (r.position === "2" && r.gas === "oxygen" ? { ...r, cellId: "c9" } : r));
    expect(checkLinearity({ readings: swapped, thresholds: DEFAULT_LINEARITY_THRESHOLDS })).toMatchObject({ notMeasured: ["2"], betweenCellsChecked: false });
    const half = readings(L1).map((r) => (r.position === "3C" && r.gas === "air" ? { position: r.position, gas: r.gas, raw: r.raw, millivolts: r.millivolts, at: r.at, hlc: r.hlc, runId: r.runId } : r));
    expect(checkLinearity({ readings: half, thresholds: DEFAULT_LINEARITY_THRESHOLDS }).notMeasured).toEqual(["3C"]);
  });

  it("3.2 readings from different runs are never paired, and two readings of one gas in a position are not a pair", () => {
    const mixed = readings(L1).map((r) => (r.position === "1" && r.gas === "oxygen" ? { ...r, runId: "run-2" } : r));
    expect(checkLinearity({ readings: mixed, thresholds: DEFAULT_LINEARITY_THRESHOLDS }).notMeasured).toEqual(["1"]);
    const doubled = [...readings(L1), reading("2", "air", "11.9", "c2")];
    expect(checkLinearity({ readings: doubled, thresholds: DEFAULT_LINEARITY_THRESHOLDS }).notMeasured).toEqual(["2"]);
  });

  it("3.3.2 a reading that does not parse is not measured, and nothing is divided by it", () => {
    const bad = readings(L1).map((r) => (r.position === "1" && r.gas === "air" ? { ...r, raw: "1e1", millivolts: Number.NaN } : r));
    const result = checkLinearity({ readings: bad, thresholds: DEFAULT_LINEARITY_THRESHOLDS });
    expect(result.notMeasured).toEqual(["1"]);
    expect(result.ratios.every((ratio) => Number.isFinite(ratio.ratio))).toBe(true);
  });

  it("invalid oxygen preserves between-cell flags but cannot raise an absolute flag", () => {
    const result = checkLinearity({ readings: readings([["1", "10", "20"], ["2", "10", "20"], ["3C", "10", "30"]]), oxygenPercent: "0", thresholds: DEFAULT_LINEARITY_THRESHOLDS });
    expect(result.flags.map((flag) => flag.kind)).toEqual(["ratio-outlier"]);
    expect(result.expectedRatio).toBeUndefined();
  });

  it("3.4.2 an unreadable oxygen percentage is invalid and a decimal comma is read", () => {
    expect(checkLinearity({ readings: readings(L1), oxygenPercent: "pure", thresholds: DEFAULT_LINEARITY_THRESHOLDS }).oxygenFraction).toEqual({ value: undefined, origin: "invalid" });
    expect(checkLinearity({ readings: readings(L1), oxygenPercent: " 99,5 ", thresholds: DEFAULT_LINEARITY_THRESHOLDS }).oxygenFraction).toEqual({ value: 0.995, origin: "analyzed" });
  });

  it("3.7.1 a deviation equal to its threshold raises no flag", () => {
    const pairs: Pair[] = [["1", "10", "50"], ["2", "10", "50"], ["3C", "10", "48.5"]];
    const exact = Math.abs(48.5 / 10 - 50 / 10) / (50 / 10);
    expect(checkLinearity({ readings: readings(pairs), thresholds: { betweenCells: exact, absolute: 1 } }).flags).toEqual([]);
    expect(checkLinearity({ readings: readings(pairs), thresholds: { betweenCells: exact * 0.999, absolute: 1 } }).flags).toHaveLength(1);
  });

  it("3.7.5 resolution examples", () => {
    const cases: readonly (readonly [string, string, number])[] = [
      ["11", "54", 0.057319],
      ["11.2", "53.5", 0.005423],
      ["11.20", "53.50", 0.00054],
      ["12", "56.3", 0.044405],
      ["0.4", "53.5", 0.143925],
    ];
    for (const [air, oxygen, expected] of cases) close(readingResolution(air, Number(air), oxygen, Number(oxygen)), expected);
    expect(readingResolution("0", 0.4, "53.5", 53.5)).toBe(Number.POSITIVE_INFINITY);
  });

  it("3.8 the band for 100% oxygen and the default thresholds", () => {
    const band = ratioBand(1, DEFAULT_LINEARITY_THRESHOLDS);
    close(band.low, 4.534606);
    close(band.high, 5.011933);
  });

  it("never mutates its input", () => {
    const input = Object.freeze(readings(L2).map((r) => Object.freeze(r)));
    expect(() => checkLinearity({ readings: input, thresholds: Object.freeze({ ...DEFAULT_LINEARITY_THRESHOLDS }) })).not.toThrow();
  });
});

describe("flagsForPosition (cells.md section 7)", () => {
  const vector = (id: string): Vector => {
    const found = VECTORS.find((candidate) => candidate.id === id);
    if (found === undefined) throw new Error(`no vector ${id}`);
    return found;
  };

  it("L7 keeps both flags on position 2, in the result's order, and gives none to the other measured positions", () => {
    for (const withIds of [true, false]) {
      const result = run(vector("L7"), withIds);
      expect(flagsForPosition(result, "2").map((flag) => [flag.kind, flag.threshold])).toEqual([
        ["ratio-outlier", 0.03],
        ["ratio-off-expected", 0.05],
      ]);
      expect(flagsForPosition(result, "1")).toEqual([]);
      expect(flagsForPosition(result, "3C")).toEqual([]);
    }
  });

  it("L3 gives the whole-set flag to every measured position and nothing to the position it did not measure", () => {
    const result = run(vector("L3"), true);
    for (const position of ["1", "2", "3C"] as const) expect(flagsForPosition(result, position)).toEqual(result.flags);
    expect(flagsForPosition(result, "3H")).toEqual([]);
  });

  it("L18 measured nothing, so no position has a flag", () => {
    const result = run(vector("L18"), false);
    for (const position of ["1", "2", "3C", "3H"] as const) expect(flagsForPosition(result, position)).toEqual([]);
  });
});
