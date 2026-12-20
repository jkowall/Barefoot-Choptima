import { describe, expect, it } from "vitest";
import { compareInstants } from "./instant";
import { byInstant } from "./stats/types";

describe("ordering instants by time", () => {
  it("puts an instant without fractional seconds before a later one with them, which string order reverses", () => {
    expect("2026-12-19T12:00:00.500Z" < "2026-12-19T12:00:00Z").toBe(true);
    expect(compareInstants("2026-12-19T12:00:00Z", "2026-12-19T12:00:00.500Z")).toBeLessThan(0);
    expect(compareInstants("2026-12-19T12:00:00.500Z", "2026-12-19T12:00:00Z")).toBeGreaterThan(0);
    expect(["2026-12-19T12:00:01Z", "2026-12-19T12:00:00.5Z", "2026-12-19T12:00:00Z"].sort(compareInstants)).toEqual([
      "2026-12-19T12:00:00Z",
      "2026-12-19T12:00:00.5Z",
      "2026-12-19T12:00:01Z",
    ]);
  });

  it("orders equal times by their strings and sorts a string that is not an instant first, so the order is total", () => {
    expect(compareInstants("2026-12-19T12:00:00Z", "2026-12-19T12:00:00Z")).toBe(0);
    expect(compareInstants("2026-12-19T12:00:00.000Z", "2026-12-19T12:00:00Z")).toBeLessThan(0);
    expect(compareInstants("", "2026-12-19T12:00:00Z")).toBeLessThan(0);
    expect(compareInstants("2026-12-19T12:00:00Z", "not a time")).toBeGreaterThan(0);
  });

  it("orders statistics by the time of their first key, then by the tiebreak keys", () => {
    expect(byInstant(["2026-12-19T12:00:00.500Z", "a"], ["2026-12-19T12:00:00Z", "b"])).toBeGreaterThan(0);
    expect(byInstant(["2026-12-19T12:00:00Z", "a"], ["2026-12-19T12:00:00Z", "b"])).toBeLessThan(0);
    expect(byInstant(["2026-12-19T12:00:00Z", "a"], ["2026-12-19T12:00:00Z", "a"])).toBe(0);
  });
});
