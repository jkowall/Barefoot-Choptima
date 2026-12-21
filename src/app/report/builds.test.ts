import { describe, expect, it } from "vitest";
import type { LoadedRun } from "../store";
import { byReadingTime, newerUnreadableReading } from "./builds";

/** A run with one completed step holding one value recorded for `cellId`. */
function run(cellId: string, completedAt: string, readable: boolean): LoadedRun {
  return {
    runId: `run-${cellId}-${completedAt}`,
    events: [],
    state: { steps: { s1: { status: "completed", completedAt, values: { c1: { kind: "number", raw: "10.1", unit: "mV", cellId } } } } },
    ...(readable ? { content: {} } : {}),
  } as unknown as LoadedRun;
}

describe("newerUnreadableReading", () => {
  it("finds a newer reading of the cell only in a run whose content version is not held", () => {
    expect(newerUnreadableReading([run("A", "2026-12-02T10:00:00Z", false)], "A", "2026-12-01T10:00:00Z")).toBe(true);
    expect(newerUnreadableReading([run("A", "2026-11-30T10:00:00Z", false)], "A", "2026-12-01T10:00:00Z")).toBe(false);
    expect(newerUnreadableReading([run("A", "2026-12-02T10:00:00Z", true)], "A", "2026-12-01T10:00:00Z")).toBe(false);
    expect(newerUnreadableReading([run("B", "2026-12-02T10:00:00Z", false)], "A", "2026-12-01T10:00:00Z")).toBe(false);
    // With no readable reading at all, any unreadable one counts.
    expect(newerUnreadableReading([run("A", "2026-11-30T10:00:00Z", false)], "A")).toBe(true);
  });
});

describe("byReadingTime", () => {
  it("orders runs by when their cell readings were taken, not when they were finished", () => {
    const older = { ...run("A", "2026-12-01T10:00:00Z", true), runId: "older", state: { ...run("A", "2026-12-01T10:00:00Z", true).state, endedAt: "2026-12-05T10:00:00Z" } } as LoadedRun;
    const newer = { ...run("A", "2026-12-03T10:00:00Z", true), runId: "newer", state: { ...run("A", "2026-12-03T10:00:00Z", true).state, endedAt: "2026-12-03T11:00:00Z" } } as LoadedRun;
    expect(byReadingTime([older, newer]).map((item) => item.runId)).toEqual(["newer", "older"]);
  });
});
