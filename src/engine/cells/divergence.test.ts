import { describe, expect, it } from "vitest";
import { compareCells, DEFAULT_DIVERGENCE_THRESHOLDS } from "./divergence";
import type { DiveLogSample } from "./diveLog";
import { describeComparison } from "./divergenceMessages";

/** One sample every 10 seconds; `third` gives cell 3's reading at each time. */
function dive(seconds: number, third: (t: number) => number | undefined, others: readonly [number, number] = [1.2, 1.2]): DiveLogSample[] {
  return Array.from({ length: seconds / 10 + 1 }, (_, i) => ({ seconds: i * 10, values: [others[0], others[1], third(i * 10)] }));
}

/** The rule's cases are written at 30 seconds, so each sample-level case stays short. */
const T30 = { percent: 20, seconds: 30 } as const;

describe("in-water cell comparison", () => {
  it("starts at the owner's default of 20% of the middle reading for ten minutes", () => {
    expect(DEFAULT_DIVERGENCE_THRESHOLDS).toEqual({ percent: 20, seconds: 600 });
    // A cell apart for five minutes is not flagged at the default; one apart for ten is.
    expect(compareCells(dive(1800, (t) => (t >= 300 && t < 600 ? 0.9 : 1.2))).stretches).toMatchObject([]);
    expect(compareCells(dive(1800, (t) => (t >= 300 && t <= 900 ? 0.9 : 1.2))).stretches).toHaveLength(1);
  });

  it("compares all four cells of a four-cell unit against the median of the four", () => {
    // The median of four readings is the mean of the middle two. With cell 4 at 0.9 they are 1.19 and
    // 1.2, so the median is 1.195 and cell 4 is 0.295 apart.
    const samples = Array.from({ length: 61 }, (_, i) => ({ seconds: i * 10, values: [1.2, 1.21, 1.19, i >= 30 && i <= 36 ? 0.9 : 1.2] }));
    const result = compareCells(samples, T30);
    expect(result.coverage.map((item) => item.cell)).toEqual([0, 1, 2, 3]);
    expect(result.stretches).toMatchObject([{ kind: "apart", cells: [3], fromSeconds: 300, toSeconds: 360, largestBar: expect.closeTo(0.295, 6) as number }]);
    expect(describeComparison(result, "ppo2", 4).flags[0]?.headline).toBe("Possible divergence: cell 4 in the log");
  });

  it("raises nothing when the cells stay within the threshold", () => {
    const result = compareCells(dive(600, () => 1.35), T30);
    expect(result.stretches).toMatchObject([]);
    expect(result.comparedSamples).toBe(61);
    const report = describeComparison(result, "ppo2", 3);
    expect(report.headline).toBe("No cell apart by more than 20% of the middle reading for 30 seconds or longer");
    expect(report.severity).toBe("note");
    expect(report.headline).not.toMatch(/good|safe|pass/i);
  });

  it("flags one cell apart from the median for at least the minimum time, with its span and largest gap", () => {
    const result = compareCells(dive(600, (t) => (t >= 300 && t <= 360 ? 0.9 : 1.2)), T30);
    expect(result.stretches).toMatchObject([{ kind: "apart", cells: [2], fromSeconds: 300, toSeconds: 360, largestBar: expect.closeTo(0.3, 6) as number }]);
    const report = describeComparison(result, "ppo2", 3);
    expect(report.severity).toBe("alert");
    expect(report.flags[0]?.headline).toBe("Possible divergence: cell 3 in the log");
    expect(report.flags[0]?.detail).toContain("From 5:00 to 6:00 into the dive");
    expect(report.flags[0]?.detail).toContain("Threshold: a difference of more than 20% of the middle reading for 30 seconds or longer.");
    expect(report.flags[0]?.action).toMatch(/Replace a suspect cell before diving\.$/);
  });

  it("ignores a stretch shorter than the minimum time", () => {
    expect(compareCells(dive(600, (t) => (t >= 300 && t <= 320 ? 0.5 : 1.2)), T30).stretches).toMatchObject([]);
    expect(compareCells(dive(600, (t) => (t >= 300 && t <= 320 ? 0.5 : 1.2)), { percent: 20, seconds: 20 }).stretches).toHaveLength(1);
  });

  it("compares two readings with each other only, and says nothing shows which is off", () => {
    const result = compareCells(dive(120, () => undefined, [1.0, 1.4]), T30);
    expect(result.stretches).toMatchObject([{ kind: "disagree", cells: [0, 1], fromSeconds: 0, toSeconds: 120, largestBar: expect.closeTo(0.4, 6) as number }]);
    const report = describeComparison(result, "ppo2", 3);
    expect(report.flags[0]?.detail).toContain("No third reading showed which one is off");
  });

  it("ends a stretch at a sample without that cell, and counts samples with fewer than two readings as not compared", () => {
    const samples: DiveLogSample[] = [
      ...dive(100, () => 0.8).map((s) => s),
      { seconds: 110, values: [1.2, undefined, undefined] },
    ];
    const result = compareCells(samples, T30);
    expect(result.stretches).toHaveLength(1);
    expect(result.comparedSamples).toBe(11);
    expect(result.totalSamples).toBe(12);
    expect(describeComparison(result, "ppo2", 3).summary.join(" ")).toContain("1 sample had fewer than two readings");
  });

  it("never compares a millivolt log", () => {
    const report = describeComparison(undefined, "mv", 3);
    expect(report.headline).toBe("Not compared");
    expect(report.flags).toEqual([]);
    expect(report.notes.map((note) => note.text).join(" ")).toContain("millivolts scale differently");
  });
  it("does not flag a difference of exactly the threshold", () => {
    const three = Array.from({ length: 7 }, (_, i) => ({ seconds: i * 10, values: [1, 1, 0.8] }));
    expect(compareCells(three, T30).stretches).toMatchObject([]);
    const two = Array.from({ length: 7 }, (_, i) => ({ seconds: i * 10, values: [1.1, 0.9] }));
    expect(compareCells(two, T30).stretches).toMatchObject([]);
    const over = Array.from({ length: 7 }, (_, i) => ({ seconds: i * 10, values: [1, 1, 0.79] }));
    expect(compareCells(over, T30).stretches).toHaveLength(1);
  });

  it("scales the limit with the middle reading, high or low", () => {
    const at = (values: number[]) => compareCells(Array.from({ length: 7 }, (_, i) => ({ seconds: i * 10, values })), T30).stretches;
    // At 1.3 the limit is 0.26 bar; at 0.7 it is 0.14 bar.
    expect(at([1.3, 1.3, 1.05])).toEqual([]);
    expect(at([1.3, 1.3, 1.03])).toMatchObject([{ kind: "apart", cells: [2] }]);
    expect(at([1.3, 1.3, 1.57])).toMatchObject([{ kind: "apart", cells: [2] }]);
    expect(at([0.7, 0.7, 0.57])).toEqual([]);
    expect(at([0.7, 0.7, 0.55])).toMatchObject([{ kind: "apart", cells: [2] }]);
  });

  it("measures a pair against the sample's middle reading, so a cell inside the limit is not reported through the pair", () => {
    // 0.81 is 19% below the middle reading of 1.0, though more than 20% of the pair's own mean.
    const samples = Array.from({ length: 7 }, (_, i) => ({ seconds: i * 10, values: [1, 1, 0.81] }));
    expect(compareCells(samples, T30).stretches).toEqual([]);
    // Two cells either side of the middle, each inside the limit, still disagree with each other.
    const spread = Array.from({ length: 7 }, (_, i) => ({ seconds: i * 10, values: [0.85, 1, 1.15] }));
    expect(compareCells(spread, T30).stretches).toMatchObject([{ kind: "disagree", cells: [0, 2], largestPercent: expect.closeTo(30, 6) as number }]);
  });

  it("keeps the largest percentage and the largest bar apart, so neither understates the difference", () => {
    // 0.30 of 1.2 is 25%; the later 0.28 of 0.7 is 40%.
    const samples = Array.from({ length: 7 }, (_, i) => ({ seconds: i * 10, values: i < 4 ? [1.2, 1.2, 0.9] : [0.7, 0.7, 0.42] }));
    const result = compareCells(samples, T30);
    expect(result.stretches).toMatchObject([{ largestPercent: expect.closeTo(40, 6) as number, largestBar: expect.closeTo(0.3, 6) as number, largestTogether: false }]);
    expect(describeComparison(result, "ppo2", 3).flags[0]?.detail).toContain("from the middle reading by up to 40% and, at another time, by up to 0.30 bar.");
  });

  it("never lets one near-zero sample hide the largest bar", () => {
    const samples = Array.from({ length: 7 }, (_, i) => ({ seconds: i * 10, values: i === 3 ? [0, 0, 0.01] : [1.2, 1.2, 0.8] }));
    const detail = describeComparison(compareCells(samples, T30), "ppo2", 3).flags[0]?.detail;
    expect(detail).toContain("by up to 0.40 bar, with a middle reading of 0 at least once.");
  });

  it("keeps a pair open while another reading drops out or returns for a moment and moves the middle reading", () => {
    // 1.00 and 1.23 are 20.6% of their own mean apart; a third reading of 1.23 makes that 18.7%.
    const returns = Array.from({ length: 61 }, (_, i) => ({ seconds: i * 10, values: [1, 1.23, i === 30 ? 1.23 : undefined] }));
    expect(compareCells(returns).stretches).toMatchObject([{ kind: "disagree", cells: [0, 1], fromSeconds: 0, toSeconds: 600 }]);
    // 1.00 and 1.21: 21% from a middle reading of 1.00, 19% of their own mean when the third drops out.
    const drops = Array.from({ length: 61 }, (_, i) => ({ seconds: i * 10, values: [1, 1.21, i === 30 ? undefined : 1] }));
    expect(compareCells(drops).stretches).toMatchObject([{ kind: "disagree", cells: [0, 1], fromSeconds: 0, toSeconds: 600 }]);
  });

  it("ends the pair when the change lasts past the longest interval, or the pair closes with the same cells present", () => {
    const lasting = Array.from({ length: 61 }, (_, i) => ({ seconds: i * 10, values: [1, 1.23, i >= 27 && i <= 33 ? 1.23 : undefined] }));
    expect(compareCells(lasting).stretches).toEqual([]);
    const sixty = Array.from({ length: 61 }, (_, i) => ({ seconds: i * 10, values: [1, 1.23, i >= 27 && i <= 31 ? 1.23 : undefined] }));
    expect(compareCells(sixty).stretches).toHaveLength(1);
    // 0.19 is inside the threshold with the same three cells present: the ten minutes start again.
    const dips = Array.from({ length: 61 }, (_, i) => ({ seconds: i * 10, values: [1, 1, i === 30 ? 0.81 : 0.79] }));
    expect(compareCells(dips).stretches).toEqual([]);
    // A pair that comes together ends, whatever the cells present.
    const closes = Array.from({ length: 61 }, (_, i) => ({ seconds: i * 10, values: [1, i === 30 ? 1.05 : 1.23, i === 30 ? 1.05 : undefined] }));
    expect(compareCells(closes).stretches).toEqual([]);
    // Samples 40 seconds apart: 80 seconds pass between the two that show the pair, though no single interval is too long.
    const sparse = [0, 40, 80, 120, 160].map((seconds) => ({ seconds, values: [1, 1.23, seconds === 80 ? 1.23 : undefined] }));
    expect(compareCells(sparse, { percent: 20, seconds: 60 }).stretches).toEqual([]);
    // The bridged samples are never the stretch's end.
    const tail = Array.from({ length: 64 }, (_, i) => ({ seconds: i * 10, values: [1, 1.23, i > 60 ? 1.23 : undefined] }));
    expect(compareCells(tail).stretches).toMatchObject([{ toSeconds: 600, toSample: 60 }]);
  });

  it("states bar alone when the middle reading is 0", () => {
    const samples = Array.from({ length: 7 }, (_, i) => ({ seconds: i * 10, values: [0, 0, 1.2] }));
    const detail = describeComparison(compareCells(samples, T30), "ppo2", 3).flags[0]?.detail;
    expect(detail).toContain("by up to 1.20 bar, with a middle reading of 0 at least once.");
    expect(detail).not.toMatch(/Infinity|NaN/);
    expect(compareCells(samples.map((s) => ({ ...s, values: [0, 0, 0] })), T30).stretches).toEqual([]);
  });

  it("names a cell by the log's own number when another is missing", () => {
    const samples = Array.from({ length: 7 }, (_, i) => ({ seconds: i * 10, values: [1.2, undefined, 0.8] }));
    const report = describeComparison(compareCells(samples, T30), "ppo2", 2);
    expect(report.flags[0]?.headline).toMatch(/cell 1 in the log and cell 3 in the log|cells? 1 .*3/i);
  });
  it("ends a stretch across rows left out or a long interval between samples", () => {
    const apart = (seconds: number, afterGap?: true) => ({ seconds, values: [1.2, 1.2, 0.8], ...(afterGap ? { afterGap } : {}) });
    // 0 to 20 s, rows left out, then 30 to 50 s: neither half lasts 30 seconds.
    expect(compareCells([apart(0), apart(10), apart(20), apart(30, true), apart(40), apart(50)], T30).stretches).toMatchObject([]);
    // Readings at 0 and 600 seconds only: ten minutes not observed is not ten minutes apart.
    expect(compareCells([apart(0), apart(600)], T30).stretches).toMatchObject([]);
    const report = describeComparison(compareCells([apart(0), apart(600)], T30), "ppo2", 3);
    expect(report.severity).toBe("caution");
    expect(report.summary.join(" ")).toContain("The log has 1 gap");
  });

  it("says when a cell was missing from samples, and keeps the result a caution", () => {
    const samples = Array.from({ length: 10 }, (_, i) => ({ seconds: i * 10, values: [1.2, 1.2, undefined] }));
    const result = compareCells(samples, T30, [0, 1, 2]);
    expect(result.coverage).toEqual([{ cell: 0, readings: 10 }, { cell: 1, readings: 10 }, { cell: 2, readings: 0 }]);
    const report = describeComparison(result, "ppo2", 3);
    expect(report.severity).toBe("caution");
    expect(report.summary.join(" ")).toContain("Cell 3 in the log had a reading in 0 of 10 samples");
  });
  it("finds the covering stretch among many apart stretches of one cell, and stays quick on a long log", () => {
    // Cell 3 is apart for 40 seconds out of every 100 through a 20-hour log: 720 apart stretches.
    const samples = dive(72_000, (t) => (t % 100 < 40 ? 0.8 : 1.2));
    const started = performance.now();
    const result = compareCells(samples, T30);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(result.stretches).toHaveLength(720);
    // Each pair disagreement of cell 3 lies inside one of its apart stretches, so none is reported.
    expect(result.stretches.every((item) => item.kind === "apart" && item.cells[0] === 2)).toBe(true);
    expect(result.stretches[5]).toMatchObject({ kind: "apart", cells: [2], fromSeconds: 500, toSeconds: 530, largestBar: expect.closeTo(0.4, 6) as number });
  });

  it("does not take an interval of exactly 60 seconds as a gap, despite rounding", () => {
    const samples = [{ seconds: 0, values: [1.2, 1.2, 1.2] }, { seconds: 5.9, values: [1.2, 1.2, 0.8] }, { seconds: 65.9, values: [1.2, 1.2, 0.8] }];
    expect(compareCells(samples, { percent: 20, seconds: 60 }).stretches).toHaveLength(1);
  });

  it("keeps a disagreement the other two still show while the third reading is missing for a moment", () => {
    const samples = Array.from({ length: 7 }, (_, i) => ({ seconds: i * 10, values: [1.2, 0.8, i === 3 ? undefined : 1.2] }));
    expect(compareCells(samples, T30).stretches).toMatchObject([{ kind: "disagree", cells: [0, 1], fromSeconds: 0, toSeconds: 60, largestBar: expect.closeTo(0.4, 6) as number }]);
  });

  it("keeps a disagreement when a third reading returns, without naming a culprit for the whole time", () => {
    const samples = [0, 10, 20, 30, 40, 50].map((seconds) => ({ seconds, values: [1.2, 0.8, seconds < 30 ? undefined : 1.2] }));
    expect(compareCells(samples, T30).stretches).toMatchObject([{ kind: "disagree", cells: [0, 1], fromSeconds: 0, toSeconds: 50, largestBar: expect.closeTo(0.4, 6) as number }]);
  });

  it("does not depend on sensor order when two cells are apart and the middle reading drops out", () => {
    const samples = Array.from({ length: 7 }, (_, i) => ({ seconds: i * 10, values: [0.6, i === 3 ? undefined : 1.2, 1.8] }));
    expect(compareCells(samples, T30).stretches).toMatchObject([{ kind: "disagree", cells: [0, 2], fromSeconds: 0, toSeconds: 60, largestBar: expect.closeTo(1.2, 6) as number }]);
  });

  it("reports an apart stretch by distance from the median only, and leaves out the pairs it covers", () => {
    const samples = Array.from({ length: 7 }, (_, i) => ({ seconds: i * 10, values: [1.3, 0.8, 1.1] }));
    expect(compareCells(samples, T30).stretches).toMatchObject([{ kind: "apart", cells: [1], fromSeconds: 0, toSeconds: 60, largestBar: expect.closeTo(0.3, 6) as number }]);
  });

  it("counts a stretch of exactly the minimum time with fractional timestamps", () => {
    const at = (times: number[]) => times.map((seconds) => ({ seconds, values: [1.2, 1.2, 0.8] }));
    expect(compareCells(at([63.1, 73.1, 83.1, 93.1]), T30).stretches).toHaveLength(1);
    expect(compareCells(at([63.1, 73.1, 83.1, 93.0]), T30).stretches).toMatchObject([]);
    expect(compareCells(at([63.1, 73.1, 83.1, 93.2]), T30).stretches).toHaveLength(1);
    // The report agrees with the detector: a flagged stretch is never called too short.
    const report = describeComparison(compareCells(at([63.1, 73.1, 83.1, 93.1]), T30), "ppo2", 3);
    expect(report.flags).toHaveLength(1);
    expect(report.summary.join(" ")).not.toContain("could be long enough");
  });

  it("rounds a measured difference up, so it never reads as the threshold", () => {
    const samples = Array.from({ length: 7 }, (_, i) => ({ seconds: i * 10, values: [1.2, 1.2, 0.9599] }));
    expect(describeComparison(compareCells(samples, T30), "ppo2", 3).flags[0]?.detail).toContain("from the middle reading by up to 20.1% (0.25 bar)");
  });

  it("says when no part of the log lasts the minimum time", () => {
    const samples = [0, 61, 122, 183].map((seconds) => ({ seconds, values: [1.2, 1.2, 0.8] }));
    const result = compareCells(samples, T30);
    expect(result.stretches).toMatchObject([]);
    expect(result.longestSpanSeconds).toBe(0);
    const report = describeComparison(result, "ppo2", 3);
    expect(report.severity).toBe("caution");
    expect(report.summary.join(" ")).toContain("No part of the log without a gap lasts 30 seconds");
    expect(report.headline).toBe("Nothing could be flagged: no part of the log without a gap lasts 30 seconds");
  });

  it("qualifies a result with no flag when rows were left out at the edges of the log", () => {
    const samples = [0, 10, 20, 30].map((seconds) => ({ seconds, values: [1.2, 1.2, 1.2] }));
    const report = describeComparison(compareCells(samples, T30), "ppo2", 3, 2);
    expect(report.severity).toBe("caution");
    expect(report.headline).toContain("in the parts of the log that could be compared");
    expect(report.summary.join(" ")).toContain("2 rows were left out of the log without a readable time");
  });

  it("qualifies a result with no flag when gaps left part of the log unchecked", () => {
    const samples = [0, 10, 20, 30, 40, 101, 111, 121, 131].map((seconds) => ({ seconds, values: [1.2, 1.2, 1.2] }));
    const report = describeComparison(compareCells(samples, T30), "ppo2", 3);
    expect(report.severity).toBe("caution");
    expect(report.headline).toBe("No cell apart by more than 20% of the middle reading for 30 seconds or longer in the parts of the log that could be compared");
  });

  it("names each stretch's first and last sample, so a reading that shares an edge's time is told apart", () => {
    const samples: DiveLogSample[] = [0, 10, 20, 30, 40, 50, 60].map((seconds) => ({ seconds, values: [1.2, 1.2, 0.8] }));
    samples.push({ seconds: 60, values: [1.2, 1.2, 1.2] });
    const [stretch] = compareCells(samples, { percent: 20, seconds: 30 }).stretches;
    expect(stretch).toMatchObject({ kind: "apart", cells: [2], fromSeconds: 0, toSeconds: 60, fromSample: 0, toSample: 6 });
  });
});
