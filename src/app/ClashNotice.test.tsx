import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULT_LINEARITY_THRESHOLDS, foldRun, lastWork } from "../engine";
import type { RunEvent } from "../engine";
import { middleContent, preludeOps, simulateDevices } from "../engine/testing/devices";
import type { DeviceOp } from "../engine/testing/devices";
import { as010 } from "../engine/testing/release010";
import { ClashNotice } from "./ClashNotice";
import { latestReadings } from "./cells/latest";
import { runStatus } from "./history/status";
import { lastReading, newerUnresolvedFinish, newerUnresolvedReading } from "./omitted";
import { unitBuilds, unresolvedBuilds, cellReadingStamp } from "./report/builds";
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
  it("shows an entry made without the other device's with its step, time, and values, and how many it had not received", () => {
    // Device A reopens the calibration; device B, which has not heard, completes the scrubber step.
    const { union, madeBy } = simulateDevices([0, 0], [op(0, 0, 0), op(0, 0, 1), send(0, 1), op(0, 2, 1), op(1, 0, 2)]);
    const entry = union.find((event) => madeBy.get(event.id) === 1);
    const shown = html(loaded(union));
    expect(shown).toContain(CONFLICT.title);
    expect(shown).toContain(CONFLICT.unseen(1));
    expect(shown).toContain(CONFLICT.applied);
    expect(shown).toContain(middleContent.text.steps["scrubber"]?.action);
    // Its step and time say which entry it is, so its internal id is not shown.
    expect(entry).toBeDefined();
    expect(shown).not.toContain(entry?.id);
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

  it("names the values by field when this build does not hold the list, and says a clash the entries show is one", () => {
    const { union } = simulateDevices([0, 0], [...preludeOps(2), op(0, 6), op(1, 2, 0), op(1, 0, 0)]);
    const run = loaded(union, false);
    expect(standingOf(run).kind).toBe("conflict");
    const shown = html(run);
    expect(shown).toContain(CONFLICT.title);
    expect(shown).toContain("<dt>c1</dt>");
    expect(shown).toContain("10.5 mV");
    expect(runStatus(run)).toEqual({ label: "Records clash", tone: "caution" });
  });

  it("says unchecked, not clashing, of a run 0.1.0 recorded on a list this build does not hold", () => {
    const run = loaded(simulateDevices([0], [...preludeOps(1), op(0, 6)], as010).union, false);
    const shown = html(run);
    expect(shown).toContain(CONFLICT.uncheckedTitle.replaceAll("'", "&#x27;"));
    expect(shown).not.toContain(CONFLICT.title);
    expect(shown).not.toContain("more than one device");
    expect(runStatus(run)).toEqual({ label: "Records not checked", tone: "caution" });
  });

  it("says one device's records are incomplete, lists what does not follow, and blames no other device", () => {
    const { union } = simulateDevices([0], [...preludeOps(1), op(0, 6)]);
    const shown = html(loaded(union.filter((event) => event.type !== "step.completed" || event.stepId !== "scrubber")));
    expect(shown).toContain(CONFLICT.incompleteTitle.replaceAll("'", "&#x27;"));
    expect(shown).toContain(CONFLICT.missing(1).replaceAll("'", "&#x27;"));
    expect(shown).toContain(CONFLICT.entries["timer.started"]);
    expect(shown).not.toContain("more than one device");
    expect(shown).not.toContain("another device");
  });

  it("keeps a line for each reason when one event is listed twice", () => {
    const { union, madeBy } = simulateDevices([0, 0], [...preludeOps(2), op(0, 6), op(1, 2, 1)]);
    const reset = union.find((event) => madeBy.get(event.id) === 1 && event.type === "step.reopened");
    if (reset === undefined) throw new Error("no reset");
    const run = loaded([...union, { ...reset, at: "2026-12-19T23:00:00.000Z" }]);
    const standing = standingOf(run);
    expect(standing.kind === "conflict" ? standing.conflicts.filter((conflict) => conflict.eventId === reset.id).map((conflict) => [conflict.eventId, conflict.kind === "anomaly" ? conflict.reason : ""]) : []).toEqual([[reset.id, "conflicting-id"], [reset.id, "after-run-ended"]]);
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
    const at = lastReading(run);
    const step = run.state.steps["cells"];
    const applied = { at: step?.completedAt ?? "", hlc: step?.completedHlc ?? "" };
    // Device B's completion came after the end of the run, so the folded state does not hold it.
    expect(at !== undefined && applied.hlc !== "" && at.hlc > applied.hlc).toBe(true);
    expect(newerUnresolvedReading([run], { cellId: "cell-A" }, "air", applied)).toBe(true);
    expect(newerUnresolvedReading([run], { cellId: "cell-A" }, "air", at)).toBe(false);
    expect(newerUnresolvedReading([run], { cellId: "cell-Z" }, "air")).toBe(false);
    expect(newerUnresolvedReading([run], { position: "1" }, "air", applied)).toBe(true);
    expect(newerUnresolvedReading([run], { position: "3C" }, "air")).toBe(false);
    expect(newerUnresolvedReading([clear], { cellId: "cell-A" }, "air")).toBe(false);
    // It read in air alone. Without the list its gas is not known.
    expect(newerUnresolvedReading([run], { cellId: "cell-A" }, "oxygen")).toBe(false);
    expect(newerUnresolvedReading([run], { position: "1" }, "oxygen")).toBe(false);
    expect(newerUnresolvedReading([loaded(union, false)], { cellId: "cell-A" }, "oxygen")).toBe(true);
    // A mark that the cell was slow is no reading, though it names the cell.
    const slow = union.map((event): RunEvent => (event.type === "step.completed" && event.stepId === "cells" ? { ...event, values: { slow1: { kind: "toggle", on: true, cellId: "cell-A" } } } : event));
    expect(newerUnresolvedReading([loaded(slow)], { cellId: "cell-A" }, "air")).toBe(false);
    expect(newerUnresolvedReading([loaded(slow)], { position: "1" }, "air")).toBe(false);
    // Newer readings in each gas alone say nothing of the ratio, which is of the last pair.
    const read = (hlc: string) => ({ raw: "10", millivolts: 10, at: "2027-12-19T12:00:00.000Z", hlc });
    const base = { runId: "r", runStatus: "completed", kind: "survival", generation: "gen2", at: "2026-12-19T12:00:00.000Z", position: "1", cellId: "cell-A", oxygenFraction: { value: 1, origin: "default" }, thresholds: DEFAULT_LINEARITY_THRESHOLDS, flags: [] } as const;
    const points = [{ ...base, hlc: "1", air: read("0"), oxygen: read("1"), ratio: 4.7 }, { ...base, hlc: "9998", air: read("9998") }, { ...base, hlc: "9999", oxygen: read("9999") }];
    expect(latestReadings(points, [run], { cellId: "cell-A" })).toMatchObject({ newerLeftOut: false, newerPairLeftOut: true });
    // Without the list a reading's position is not known, so it may be any position's.
    expect(newerUnresolvedReading([loaded(union, false)], { position: "3C" }, "air")).toBe(true);
    expect(cellReadingStamp(run)).toBe(at?.hlc);
    // Another device that stamps late, since its clock once ran ahead, may have read the cell before.
    const from = (seconds: number) => ({ at: new Date(Date.parse(at?.at ?? "") + seconds * 1000).toISOString(), hlc: "9999999999999-0000-another" });
    expect(newerUnresolvedReading([run], { cellId: "cell-A" }, "air", from(-7200))).toBe(true);
    expect(newerUnresolvedReading([run], { cellId: "cell-A" }, "air", from(7200))).toBe(false);
    expect(newerUnresolvedFinish([run], [run.state.kind], from(-7200))).toBe(run);
  });

  it("counts the build it left out, and finds a finished one newer than the last that counts", () => {
    expect(unitBuilds([run, clear])).toEqual([clear]);
    expect(unresolvedBuilds([run, clear])).toEqual([run]);
    expect(newerUnresolvedFinish([run, clear], [run.state.kind])).toBe(run);
    expect(newerUnresolvedFinish([run, clear], [run.state.kind], lastWork(run.state))).toBeUndefined();
    expect(newerUnresolvedFinish([run, clear], ["postDive"])).toBeUndefined();
  });
});
