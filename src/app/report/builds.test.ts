import { describe, expect, it } from "vitest";
import type { LoadedRun } from "../store";
import { newerUnreadableReading } from "./builds";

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
