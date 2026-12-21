import { describe, expect, it } from "vitest";
import { foldRun } from "../engine";
import type { RunEvent } from "../engine";
import { checklistText } from "../engine/testing/fixtures";
import { middleContent, preludeOps, simulateDevices } from "../engine/testing/devices";
import type { DeviceOp } from "../engine/testing/devices";
import { unitBuilds } from "./report/builds";
import { runStatus } from "./history/status";
import { countedRuns, countedStates, isUnresolved, standingOf } from "./standing";
import { statsRuns } from "./stats";
import type { LoadedRun } from "./store";
import { buildFacts, suggestNext } from "./suggest";
import { runningTimers } from "./timerSignals";

const op = (device: number, action: number, step = 0, more: Partial<DeviceOp> = {}): DeviceOp => ({ device, action, step, radial: false, to: 0, mask: -1, reverse: false, advance: 5, ...more });

function loaded(events: readonly RunEvent[], withContent = true): LoadedRun {
  const content = withContent ? middleContent : undefined;
  const state = foldRun(events);
  if (state === null) throw new Error("no run");
  return { runId: state.runId, state, events, ...(content === undefined ? {} : { content }) };
}

describe("rule 5.17 in the app: a run whose merged records clash counts as no finished list", () => {
  // Device A finishes the build; device B, which had a copy, reopens the calibration afterwards.
  const clashing = simulateDevices([0, 0], [...preludeOps(2), op(0, 6), op(1, 2, 1)]);
  // Device A finishes the build alone.
  const alone = simulateDevices([0], [...preludeOps(1), op(0, 6)]);

  it("names the clash, and a run one device recorded is clear", () => {
    expect(standingOf(loaded(alone.union))).toEqual({ kind: "clear" });
    const run = loaded(clashing.union);
    expect(run.state.status).toBe("completed");
    expect(standingOf(run)).toMatchObject({ kind: "conflict", conflicts: [{ kind: "anomaly", reason: "after-run-ended" }] });
    expect(isUnresolved(run)).toBe(true);
    // Worked out once for each events array.
    expect(standingOf(run)).toBe(standingOf(run));
  });

  it("calls records from more than one device that this build cannot check unchecked, and counts them as unresolved", () => {
    const merged = simulateDevices([0, 0], [...preludeOps(2), op(1, 6)]);
    expect(standingOf(loaded(merged.union))).toEqual({ kind: "clear" });
    expect(standingOf(loaded(merged.union, false))).toEqual({ kind: "unchecked", conflicts: [] });
    expect(standingOf(loaded(alone.union, false))).toEqual({ kind: "clear" });
  });

  it("is never the last build, the day's latest list, a report build, or a statistic", () => {
    const run = loaded(clashing.union);
    const ended = Date.parse(run.state.endedAt ?? "");
    expect(countedStates([run])).toEqual([]);
    expect(countedRuns([run])).toEqual([]);
    expect(buildFacts(countedStates([run]), ended + 60_000, 3600)).toEqual({ stale: true });
    expect(suggestNext(countedStates([run]), ended + 60_000, 3600).reason).toBe("no-build");
    expect(unitBuilds([run])).toEqual([]);
    expect(statsRuns([run])).toEqual([]);
    expect(runStatus(run)).toEqual({ label: "Records clash", tone: "caution" });
    // The same build recorded on one device counts.
    const clear = loaded(alone.union);
    expect(buildFacts(countedStates([clear]), ended + 60_000, 3600).latest?.runId).toBe(clear.runId);
    expect(suggestNext(countedStates([run, clear]), ended + 60_000, 3600).reason).toBe("after-build");
    expect(unitBuilds([run, clear])).toEqual([clear]);
    expect(statsRuns([run, clear])).toHaveLength(1);
    expect(runStatus(clear)).toEqual({ label: "Completed", tone: "neutral" });
    expect(checklistText.checklistId).toBe(run.state.content.checklistId);
  });
});

describe("rule 7.5 in the app: a timer started on another device never signals here", () => {
  it("leaves out a running timer whose start another device recorded", () => {
    // Device A starts the prebreathe timer and sends its copy to device B.
    const sent = simulateDevices([0, 0], [op(0, 0, 0), op(0, 0, 1), op(0, 0, 2), op(0, 3, 4), op(0, 9, 0, { to: 1 })]);
    const copy = loaded(sent.logs[1] ?? []);
    expect(copy.state.steps["prebreathe"]?.timerStartedAt).toBeDefined();
    expect(runningTimers([copy], "devicea")).toHaveLength(1);
    expect(runningTimers([copy], "deviceb")).toEqual([]);
    // Without the device's id, as before it is read, the timer is listed.
    expect(runningTimers([copy])).toHaveLength(1);
  });
});
