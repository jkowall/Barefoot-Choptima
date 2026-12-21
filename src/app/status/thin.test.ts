import { describe, expect, it } from "vitest";
import { thinIndexes } from "./thin";

describe("chart thinning", () => {
  it("keeps every point when there are few", () => {
    expect(thinIndexes([0, 1, 2], () => 1, new Set(), 10)).toEqual([0, 1, 2]);
  });

  it("keeps a short excursion and the edges of a flagged stretch in a long 1 Hz log", () => {
    // 7,201 samples; one cell is apart only at seconds 1003 to 1008.
    const present = Array.from({ length: 7201 }, (_, i) => i);
    const value = (i: number) => (i >= 1003 && i <= 1008 ? 0.8 : 1.2);
    const drawn = thinIndexes(present, value, new Set([1003, 1008]), 720);
    expect(drawn.length).toBeLessThanOrEqual(740);
    expect(drawn).toContain(1003);
    expect(drawn).toContain(1008);
    expect(drawn.some((i) => value(i) === 0.8)).toBe(true);
    expect(drawn.at(-1)).toBe(7200);
    expect(drawn).toEqual([...drawn].sort((a, b) => a - b));
  });
});
