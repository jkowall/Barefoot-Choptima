import { describe, expect, it } from "vitest";
import {
  buildLineChartModel,
  buildSparklineModel,
  formatTickNumber,
  linePath,
  nearestColumn,
  niceTicks,
  scaleLinear,
  timeTicks,
  type ChartPointInput,
  type ChartSeriesInput,
} from "./lineChartModel";

const DAY = 86_400_000;
const START = new Date(2026, 9, 1, 9, 30).getTime();

function point(day: number, value: number | null, extra: Partial<ChartPointInput> = {}): ChartPointInput {
  return { at: START + day * DAY, value, display: value === null ? "Not recorded" : `${value} mV`, ...extra };
}

const options = { width: 640, height: 300 };

describe("scales and ticks", () => {
  it("maps a domain onto a range and centers a zero-width domain", () => {
    const scale = scaleLinear([0, 10], [100, 200]);
    expect(scale(0)).toBe(100);
    expect(scale(5)).toBe(150);
    expect(scaleLinear([3, 3], [0, 50])(3)).toBe(25);
  });

  it("covers the data with round ticks", () => {
    expect(niceTicks(0, 10, 5)).toEqual([0, 2.5, 5, 7.5, 10]);
    expect(niceTicks(9.2, 11.8, 5)).toEqual([9, 10, 11, 12]);
    expect(niceTicks(0.91, 1.02, 5)).toEqual([0.9, 0.95, 1, 1.05]);
    expect(niceTicks(4, 4)).toEqual([4]);
    expect(niceTicks(10, 0, 3)).toEqual(niceTicks(0, 10, 3));
    expect(niceTicks(Number.NaN, 1)).toEqual([]);
  });

  it("prints tick numbers with only the decimals the step needs", () => {
    expect(formatTickNumber(10, [9, 10, 11])).toBe("10");
    expect(formatTickNumber(10, [9.5, 10, 10.5])).toBe("10.0");
    expect(formatTickNumber(0.94, [0.92, 0.94, 0.96])).toBe("0.94");
    expect(formatTickNumber(7.5, [0, 2.5, 5, 7.5])).toBe("7.5");
  });

  it("aligns day ticks to local midnight inside the domain", () => {
    const { ticks, unit } = timeTicks(START, START + 12 * DAY, 5);
    expect(unit).toBe("day");
    expect(ticks.length).toBeGreaterThanOrEqual(3);
    for (const tick of ticks) {
      const date = new Date(tick);
      expect(date.getHours()).toBe(0);
      expect(date.getMinutes()).toBe(0);
      expect(tick).toBeGreaterThanOrEqual(START);
      expect(tick).toBeLessThanOrEqual(START + 12 * DAY);
    }
    expect([...ticks].sort((a, b) => a - b)).toEqual(ticks);
  });

  it("switches to hour and month ticks for short and long spans", () => {
    expect(timeTicks(START, START + 6 * 3_600_000, 4).unit).toBe("hour");
    const long = timeTicks(START, START + 400 * DAY, 5);
    expect(long.unit).toBe("month");
    for (const tick of long.ticks) expect(new Date(tick).getDate()).toBe(1);
    expect(timeTicks(10, 5).ticks).toEqual([]);
  });
});

describe("paths", () => {
  it("breaks the line at a gap and reports a point left on its own", () => {
    const { path, isolatedIndexes } = linePath([
      { x: 0, y: 0 }, { x: 10, y: 5 }, { x: 0, y: 0, gap: true }, { x: 30, y: 2 }, { x: 0, y: 0, gap: true }, { x: 50, y: 1 }, { x: 60, y: 3 },
    ]);
    expect(path).toBe("M0 0 L10 5 M50 1 L60 3");
    expect(isolatedIndexes).toEqual([3]);
  });
});

describe("buildLineChartModel", () => {
  const cells: ChartSeriesInput[] = [
    { id: "a", label: "Cell 1", points: Array.from({ length: 12 }, (_, day) => point(day, 10.4 + (day % 3) * 0.1)) },
    { id: "b", label: "Cell 2", points: Array.from({ length: 12 }, (_, day) => point(day, 10.9 - (day % 2) * 0.1)) },
    { id: "c", label: "Cell 3C", points: Array.from({ length: 12 }, (_, day) => point(day, day > 8 ? 8.1 : 10.2, day > 8 ? { flagged: "Below the expected range" } : {})) },
    { id: "d", label: "Cell 3H", points: Array.from({ length: 12 }, (_, day) => point(day, 10.6)) },
  ];

  it("draws every value-axis tick inside the plot, never above it where the readout sits", () => {
    // Readings the Status air chart held when its top tick sat above the plot.
    const values = [11.8, 12.0, 12.2, 12.3, 11.9];
    for (const height of [232, 260, 300, 340]) {
      const model = buildLineChartModel([{ id: "a", label: "Cell", points: values.map((value, day) => point(day, value)) }], { ...options, height });
      for (const tick of model.yTicks) {
        expect(tick.position).toBeGreaterThanOrEqual(model.plot.top - 1e-6);
        expect(tick.position).toBeLessThanOrEqual(model.plot.bottom + 1e-6);
      }
    }
  });

  it("places every value inside the plot and every time in a column", () => {
    const model = buildLineChartModel(cells, options);
    expect(model.empty).toBe(false);
    expect(model.columns).toHaveLength(12);
    for (const series of model.series) {
      expect(series.points).toHaveLength(12);
      for (const p of series.points) {
        expect(p.x).toBeGreaterThan(model.plot.left);
        expect(p.x).toBeLessThan(model.plot.right);
        expect(p.y).toBeGreaterThanOrEqual(model.plot.top);
        expect(p.y).toBeLessThanOrEqual(model.plot.bottom);
      }
    }
    expect(model.yDomain[0]).toBeLessThanOrEqual(8.1);
    expect(model.yDomain[1]).toBeGreaterThanOrEqual(10.9);
  });

  it("keeps the value as recorded and the out-of-range mark on each point", () => {
    const model = buildLineChartModel(cells, options);
    const low = model.series[2].points.at(-1)!;
    expect(low.display).toBe("8.1 mV");
    expect(low.flagged).toBe("Below the expected range");
    expect(model.series[0].points[0].flagged).toBeUndefined();
  });

  it("gives each series its slot, explicit slots winning over order", () => {
    const model = buildLineChartModel([{ ...cells[3], slot: 3 }, { ...cells[0], slot: 0 }], options);
    expect(model.series.map((series) => series.slot)).toEqual([3, 0]);
    expect(buildLineChartModel(cells, options).series.map((series) => series.slot)).toEqual([0, 1, 2, 3]);
  });

  it("shows no more than four series", () => {
    const five = [...cells, { id: "e", label: "Extra", points: [point(0, 1)] }];
    expect(buildLineChartModel(five, options).series).toHaveLength(4);
  });

  it("reads correctly with a single point", () => {
    const model = buildLineChartModel([{ id: "a", label: "Cell 1", points: [point(0, 10.6)] }], options);
    const only = model.series[0].points[0];
    expect(model.series[0].path).toBe("");
    expect(model.series[0].isolated).toHaveLength(1);
    expect(only.x).toBeCloseTo((model.plot.left + model.plot.right) / 2, 5);
    expect(only.y).toBeGreaterThan(model.plot.top);
    expect(only.y).toBeLessThan(model.plot.bottom);
    expect(model.yTicks.length).toBeGreaterThanOrEqual(2);
    expect(model.columns).toHaveLength(1);
    // Dated day ticks, not hours of one day, so the reading's date shows on the axis.
    expect(model.xTickUnit).toBe("day");
    expect(model.xTicks.length).toBeGreaterThanOrEqual(2);
  });

  it("breaks lines at gaps and lines up series of different lengths by time", () => {
    const model = buildLineChartModel([
      { id: "a", label: "Cell 1", points: [point(0, 10), point(1, null), point(2, 10.2), point(3, 10.1)] },
      { id: "b", label: "Cell 2", points: [point(2, 9.8), point(3, 9.9)] },
    ], options);
    expect(model.columns.map((column) => column.at)).toEqual([0, 1, 2, 3].map((day) => START + day * DAY));
    expect(model.series[0].path.match(/M/g)).toHaveLength(1);
    expect(model.series[0].isolated.map((p) => p.at)).toEqual([START]);
    expect(model.series[1].gaps).toBe(2);
    expect(model.columns[0].entries[1].points).toEqual([]);
    expect(model.columns[1].entries[0].points.map((entry) => entry.value)).toEqual([null]);
    expect(model.columns[2].entries.map((entry) => entry.points.map((reading) => reading.display))).toEqual([["10.2 mV"], ["9.8 mV"]]);
  });

  it("keeps every reading that shares a time, in recorded order", () => {
    const model = buildLineChartModel([
      { id: "a", label: "Cell 1", points: [point(0, 10), point(1, 10.4, { note: "Run A" }), point(1, 9.6, { note: "Run B", flagged: "Possible low cell" }), point(2, 10.1)] },
      { id: "b", label: "Cell 2", points: [point(1, 9.9)] },
    ], options);
    expect(model.columns.map((column) => column.at)).toEqual([0, 1, 2].map((day) => START + day * DAY));
    expect(model.columns[1].entries[0].points.map((entry) => [entry.display, entry.note, entry.flagged])).toEqual([["10.4 mV", "Run A", undefined], ["9.6 mV", "Run B", "Possible low cell"]]);
    expect(model.columns[1].entries[1].points.map((entry) => entry.display)).toEqual(["9.9 mV"]);
    expect(model.columns[0].entries[1].points).toEqual([]);
    // Both readings are drawn, and both belong to the column a tap or a key selects.
    expect(model.series[0].points.filter((entry) => entry.columnIndex === 1).map((entry) => entry.display)).toEqual(["10.4 mV", "9.6 mV"]);
  });

  it("marks the lone point after a gap, not an earlier point at the same time", () => {
    const model = buildLineChartModel([
      { id: "a", label: "Cell 1", points: [point(0, 10), point(1, 10.5), point(1, null), point(1, 9.5)] },
    ], options);
    expect(model.series[0].isolated.map((entry) => entry.display)).toEqual(["9.5 mV"]);
  });

  it("includes the reference line and band in the value domain", () => {
    const model = buildLineChartModel([{ id: "a", label: "Ratio", points: [point(0, 0.95), point(1, 0.96)] }], {
      ...options,
      reference: { value: 1.2, label: "Expected 1.2" },
      band: { from: 0.8, to: 1.4, label: "Threshold band" },
    });
    expect(model.yDomain[0]).toBeLessThanOrEqual(0.8);
    expect(model.yDomain[1]).toBeGreaterThanOrEqual(1.4);
    expect(model.reference?.y).toBeGreaterThanOrEqual(model.plot.top);
    expect(model.band!.top).toBeLessThan(model.band!.bottom);
  });

  it("names lines at their ends only when every label fits", () => {
    const apart = buildLineChartModel([
      { id: "a", label: "Ext", points: [point(0, 9), point(1, 9.1)] },
      { id: "b", label: "Int", points: [point(0, 6), point(1, 6.1)] },
    ], { ...options, endLabels: true });
    expect(apart.endLabels.map((label) => label.label)).toEqual(["Ext", "Int"]);
    expect(apart.frame.marginRight).toBeGreaterThan(16);

    const crowded = buildLineChartModel(cells, { ...options, endLabels: true });
    expect(crowded.endLabels).toEqual([]);
    expect(crowded.frame.marginRight).toBe(16);

    const narrow = buildLineChartModel(apart.series.map((s, i) => ({ id: s.id, label: s.label, points: i ? [point(0, 6)] : [point(0, 9)] })), { width: 340, height: 220, endLabels: true });
    expect(narrow.endLabels).toEqual([]);
  });

  it("returns an empty model when nothing was recorded", () => {
    const model = buildLineChartModel([{ id: "a", label: "Cell 1", points: [] }], options);
    expect(model.empty).toBe(true);
    expect(model.columns).toEqual([]);
  });

  it("finds the nearest column to a pointer", () => {
    const columns = [{ x: 10 }, { x: 50 }, { x: 90 }];
    expect(nearestColumn(columns, 0)).toBe(0);
    expect(nearestColumn(columns, 69)).toBe(1);
    expect(nearestColumn(columns, 72)).toBe(2);
    expect(nearestColumn([], 5)).toBe(-1);
  });
});

describe("buildSparklineModel", () => {
  it("draws a trend with its last point and flags out-of-range points", () => {
    const model = buildSparklineModel([point(0, 10), point(1, 10.2), point(2, 8, { flagged: "Below the expected range" })], { width: 120, height: 32 });
    expect(model.path.startsWith("M")).toBe(true);
    expect(model.points).toHaveLength(3);
    expect(model.last?.flagged).toBe(true);
    expect(model.last?.x).toBeCloseTo(115, 5);
  });

  it("handles a single point, gaps, and nothing at all", () => {
    expect(buildSparklineModel([point(0, 4)], { width: 120, height: 32 }).points[0]).toMatchObject({ x: 60, y: 16, isolated: true });
    const gapped = buildSparklineModel([point(0, 1), point(1, null), point(2, 2), point(3, 3)], { width: 120, height: 32 });
    expect(gapped.path.match(/M/g)).toHaveLength(1);
    expect(gapped.points.filter((p) => p.isolated)).toHaveLength(1);
    expect(buildSparklineModel([], { width: 120, height: 32 })).toEqual({ path: "", points: [] });
  });
});
