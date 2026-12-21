import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { foldRun } from "../engine";
import type { RunEvent } from "../engine";
import { middleContent, preludeOps, simulateDevices } from "../engine/testing/devices";
import type { DeviceOp } from "../engine/testing/devices";
import { ClashNotice } from "./ClashNotice";
import { runStatus } from "./history/status";
import { lastReadingEventAt, newerUnresolvedFinish, newerUnresolvedReading } from "./omitted";
import { unitBuilds, unresolvedBuilds, cellReadingAt } from "./report/builds";
import { standingOf } from "./standing";
import type { LoadedRun } from "./store";
import { CONFLICT, SUMMARY } from "./words";

const op = (device: number, action: number, step = 0, more: Partial<DeviceOp> = {}): DeviceOp => ({ device, action, step, radial: false, to: 0, mask: -1, reverse: false, advance: 5, ...more });
const send = (from: number, to: number): DeviceOp => op(from, 9, 0, { to });

function loaded(events: readonly RunEvent[], withContent = true): LoadedRun {
  const state = foldRun(events);
  if (state === null) throw new Error("no run");
  return { runId: state.runId, state, events, ...(withContent ? { content: middleContent } : {}) };
}

const html = (run: LoadedRun) => renderToStaticMarkup(<ClashNotice run={run} />).replaceAll("\u00a0", " ");

/** The recorded number `raw` of the matching event, changed in place, as another diver could have typed it. */
function typed(events: readonly RunEvent[], id: string, fieldId: string, raw: string): readonly RunEvent[] {
  return events.map((event) => {
    const value = event.type === "step.completed" && event.id === id ? event.values[fieldId] : undefined;
    return event.type === "step.completed" && value?.kind === "number" ? { ...event, values: { ...event.values, [fieldId]: { ...value, raw } } } : event;
  });
}

describe("the clash caution shows what each entry recorded", () => {
  it("shows an entry the run does not hold with its step, time, and values, marked as not applied", () => {
    // Device A reopens the calibration; device B, which has not heard, completes the scrubber step.
    const { union, madeBy } = simulateDevices([0, 0], [op(0, 0, 0), op(0, 0, 1), send(0, 1), op(0, 2, 1), op(1, 0, 2)]);
    const entry = union.find((event) => madeBy.get(event.id) === 1);
    const run = loaded(union);
    expect(run.state.steps["scrubber"]?.values).toEqual({});
    const shown = html(run);
    expect(shown).toContain(SUMMARY.anomalyWords["reset-not-seen"]);
    expect(shown).toContain(CONFLICT.notApplied);
    expect(shown).toContain(middleContent.text.steps["scrubber"]?.action);
    expect(shown).toContain(entry?.id);
    expect(shown).toContain("bf-clash__entry");
  });

  it("shows both completions of a step done on two devices, the replaced one marked, each value as typed with its flag", () => {
    const { union, madeBy } = simulateDevices([0, 0], [op(0, 0, 0), send(0, 1), op(0, 0, 1), op(1, 0, 1)]);
    const first = union.find((event) => madeBy.get(event.id) === 0 && event.type === "step.completed" && event.stepId === "pressure");
    const shown = html(loaded(typed(union, first?.id ?? "", "o2", "3.50")));
    expect(shown).toContain("200 bar");
    expect(shown).toContain("3.50 bar");
    expect(shown).toContain(CONFLICT.replaced);
    expect(shown.indexOf("200 bar")).toBeLessThan(shown.indexOf("3.50 bar"));
  });

  it("names the values by field when this build does not hold the list, and says unchecked, not clashing", () => {
    const { union } = simulateDevices([0, 0], [...preludeOps(2), op(0, 6), op(1, 2, 0), op(1, 0, 0)]);
    const run = loaded(union, false);
    expect(standingOf(run).kind).toBe("unchecked");
    const shown = html(run);
    expect(shown).toContain(CONFLICT.uncheckedTitle);
    expect(shown).not.toContain(CONFLICT.title);
    expect(shown).toContain("<dt>c1</dt>");
    expect(shown).toContain("10.5 mV");
    expect(runStatus(run)).toEqual({ label: "Records not checked", tone: "caution" });
    expect(runStatus(loaded(union))).toEqual({ label: "Records clash", tone: "caution" });
  });

  it("says one device's records are incomplete, lists what does not follow, and blames no other device", () => {
    const { union } = simulateDevices([0], [...preludeOps(1), op(0, 6)]);
    const shown = html(loaded(union.filter((event) => event.type !== "step.completed" || event.stepId !== "scrubber")));
    expect(shown).toContain(CONFLICT.incompleteTitle.replaceAll("'", "&#x27;"));
    expect(shown).toContain(CONFLICT.incompleteEntry);
    expect(shown).toContain(CONFLICT.entries["run.completed"]);
    expect(shown).not.toContain("more than one device");
    expect(shown).not.toContain("another device");
  });

  it("keeps a line for each reason when one event is listed twice", () => {
    const { union, madeBy } = simulateDevices([0, 0], [...preludeOps(2), op(0, 6), op(1, 2, 1)]);
    const reset = union.find((event) => madeBy.get(event.id) === 1);
    if (reset === undefined) throw new Error("no reset");
    const run = loaded([...union, { ...reset, at: "2026-12-19T23:00:00.000Z" }]);
    const standing = standingOf(run);
    expect(standing.kind === "conflict" ? standing.conflicts.map((conflict) => [conflict.eventId, conflict.kind === "anomaly" ? conflict.reason : ""]) : []).toEqual([[reset.id, "conflicting-id"], [reset.id, "after-run-ended"]]);
    const shown = html(run);
    expect(shown).toContain(SUMMARY.anomalyWords["conflicting-id"]);
    expect(shown).toContain(SUMMARY.anomalyWords["after-run-ended"]);
  });
});

describe("a newer reading in an unresolved run is never passed over silently", () => {
  // Device A reopens the calibration after its build; device B completes the cells step again.
  const { union } = simulateDevices([0, 0], [...preludeOps(2), op(0, 6), op(1, 2, 0), op(1, 0, 0)]);
  const clear = loaded(simulateDevices([0], [...preludeOps(1), op(0, 6)]).union);
  const run = loaded(union);

  it("finds it by cell and by position, from the events, applied or not", () => {
    expect(standingOf(run).kind).toBe("conflict");
    const at = lastReadingEventAt(run);
    const applied = run.state.steps["cells"]?.completedAt;
    // Device B's completion came after the end of the run, so the folded state does not hold it.
    expect(at !== undefined && applied !== undefined && at > applied).toBe(true);
    expect(newerUnresolvedReading([run], { cellId: "cell-A" }, applied)).toBe(true);
    expect(newerUnresolvedReading([run], { cellId: "cell-A" }, at)).toBe(false);
    expect(newerUnresolvedReading([run], { cellId: "cell-Z" })).toBe(false);
    expect(newerUnresolvedReading([run], { position: "1" }, applied)).toBe(true);
    expect(newerUnresolvedReading([run], { position: "3C" })).toBe(false);
    expect(newerUnresolvedReading([clear], { cellId: "cell-A" })).toBe(false);
    // Without the list a reading's position is not known, so it may be any position's.
    expect(newerUnresolvedReading([loaded(union, false)], { position: "3C" })).toBe(true);
    expect(cellReadingAt(run)).toBe(at);
  });

  it("counts the build it left out, and finds a finished one newer than the last that counts", () => {
    expect(unitBuilds([run, clear])).toEqual([clear]);
    expect(unresolvedBuilds([run, clear])).toEqual([run]);
    expect(newerUnresolvedFinish([run, clear], [run.state.kind])).toBe(run);
    expect(newerUnresolvedFinish([run, clear], [run.state.kind], run.state.endedAt)).toBeUndefined();
    expect(newerUnresolvedFinish([run, clear], ["postDive"])).toBeUndefined();
  });
});
