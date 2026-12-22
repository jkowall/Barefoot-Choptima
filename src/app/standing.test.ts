import { describe, expect, it } from "vitest";
import { getChecklistText, UNIT_GENERATIONS } from "../checklists";
import { addNote, foldRun, reopenStep, runConflicts } from "../engine";
import type { RunEvent } from "../engine";
import { checklistText } from "../engine/testing/fixtures";
import { as010, assemblySteps, finish, handOf, reopenedAssembly, returnAndConfirm } from "../engine/testing/release010";
import type { Hand } from "../engine/testing/release010";
import { middleContent, preludeOps, simulateDevices } from "../engine/testing/devices";
import type { DeviceOp } from "../engine/testing/devices";
import { unitBuilds } from "./report/builds";
import { runStatus } from "./history/status";
import { canGoOn, countedRuns, countedStates, isLeftOut, isUnresolved, standingOf } from "./standing";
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
    expect(standingOf(run)).toMatchObject({ kind: "conflict", conflicts: expect.arrayContaining([expect.objectContaining({ kind: "anomaly", reason: "after-run-ended" })]) as unknown });
    expect(isUnresolved(run)).toBe(true);
    // Worked out once for each events array.
    expect(standingOf(run)).toBe(standingOf(run));
  });

  it("counts a run this device may hold only part of as unresolved, whatever its entries show, and no longer once it holds all", () => {
    const run = loaded(alone.union);
    const none = { runId: run.runId, held: [], arriving: false, uncovered: [], headerless: false };
    for (const hold of [{ ...none, arriving: true }, { ...none, held: ["e"] }, { ...none, uncovered: ["e"] }, { ...none, headerless: true }]) {
      const held = { ...run, hold };
      expect(standingOf(held)).toEqual({ kind: "incomplete", conflicts: [] });
      expect([countedStates([held]), countedRuns([held]), statsRuns([held])]).toEqual([[], [], []]);
      expect(runStatus(held)).toEqual({ label: "Records incomplete", tone: "caution" });
      expect([isLeftOut(held), canGoOn({ ...held, state: { ...held.state, status: "active" } })]).toEqual([true, false]);
    }
    expect(standingOf(run)).toEqual({ kind: "clear" });
    expect([isLeftOut(run), canGoOn({ ...run, state: { ...run.state, status: "active" } })]).toEqual([false, true]);
    // A clash its entries show is still named as one.
    expect(standingOf({ ...loaded(clashing.union), hold: { ...none, arriving: true } }).kind).toBe("conflict");
  });

  it("calls a run 0.1.0 recorded on a list this build does not hold unchecked, and counts it as unresolved; entries that name what came before them need no list", () => {
    const merged = simulateDevices([0, 0], [...preludeOps(2), op(1, 6)]);
    expect(standingOf(loaded(merged.union))).toEqual({ kind: "clear" });
    expect(standingOf(loaded(merged.union, false))).toEqual({ kind: "clear" });
    const older = loaded(alone.union.map(as010), false);
    expect(standingOf(older)).toEqual({ kind: "unchecked", conflicts: [] });
    expect(countedStates([older])).toEqual([]);
  });

  it("calls one device's build with a record missing incomplete, never clashing, and counts it as unresolved", () => {
    const part = alone.union.filter((event) => event.type !== "step.completed" || event.stepId !== "scrubber");
    const run = loaded(part);
    expect(run.state.status).toBe("completed");
    expect(standingOf(run).kind).toBe("incomplete");
    expect(countedStates([run])).toEqual([]);
    expect(unitBuilds([run])).toEqual([]);
    expect(statsRuns([run])).toEqual([]);
    // The step it lacks is open, which says more than incomplete does.
    expect(runStatus(run)).toEqual({ label: "Finished with open steps", tone: "caution" });
    const active = loaded(part.filter((event) => event.type !== "run.completed"));
    expect(standingOf(active).kind).toBe("incomplete");
    expect(runStatus(active)).toEqual({ label: "Records incomplete", tone: "caution" });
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

describe("rule 4.13 in the app: a run version 0.1.0 recorded reads as it read there", () => {
  function real(hand: Hand, events: readonly RunEvent[] = hand.events()): LoadedRun {
    const state = foldRun(events);
    const text = getChecklistText(hand.definition.id, "original");
    if (state === null || text === undefined) throw new Error("no run");
    return { runId: state.runId, state, events, content: { definition: hand.definition, text } };
  }

  for (const generation of UNIT_GENERATIONS) {
    it(`assembly.${generation}: with steps 13 and 14 reopened on one device it is clear in progress and finished, and counts`, () => {
      const { hand } = reopenedAssembly(generation, 90, as010);
      const active = real(hand, [...hand.events()]);
      expect(standingOf(active)).toEqual({ kind: "clear" });
      expect(runStatus(active)).toEqual({ label: "In progress", tone: "neutral" });
      for (const stepId of assemblySteps(hand.definition, 24, 28)) hand.complete(stepId);
      returnAndConfirm(hand);
      for (const stepId of assemblySteps(hand.definition, 29, 30)) hand.complete(stepId);
      finish(hand);
      const done = real(hand);
      expect(standingOf(done)).toEqual({ kind: "clear" });
      // The screens' reading and the engine's agree, asked with the content too.
      expect(runConflicts(done.events, done.content)).toEqual([]);
      expect(runStatus(done)).toEqual({ label: "Completed", tone: "neutral" });
      expect(countedRuns([done])).toEqual([done]);
      expect(unitBuilds([done])).toEqual([done]);
      expect(statsRuns([done])).toHaveLength(1);
      // A build that no longer holds its list version cannot put the entries to the commands.
      expect(standingOf({ events: [...done.events] }).kind).toBe("unchecked");
      // A note from another device names them all and changes nothing.
      const { driven } = reopenedAssembly(generation, 90, as010);
      const tablet = handOf(driven, done.events, "device2", 91, (event) => event);
      tablet.run((c) => addNote(tablet.definition, tablet.state(), { text: "read on the tablet" }, c));
      expect(standingOf(real(tablet))).toEqual({ kind: "clear" });
    });

    it(`assembly.${generation}: recorded on two devices that did not hear of each other's reopening, it clashes`, () => {
      const { driven, hand } = reopenedAssembly(generation, 92, as010);
      const phone = handOf(driven, hand.events(), "device1", 93, as010);
      const tablet = handOf(driven, hand.events(), "device2", 94, as010);
      phone.run((c) => reopenStep(phone.definition, phone.state(), { stepId: "calibrate" }, c));
      tablet.wait(60);
      const late = tablet.complete("negative-test", "timed on the tablet");
      const merged = real(hand, [...new Map([...phone.events(), ...tablet.events()].map((event) => [event.id, event])).values()]);
      const standing = standingOf(merged);
      expect(standing.kind).toBe("conflict");
      expect(standing.kind === "conflict" ? standing.conflicts.map((conflict) => [conflict.eventId, conflict.kind]) : []).toContainEqual([late.id, "unseen"]);
      expect(standing.kind === "conflict" ? standing.conflicts : []).toEqual(runConflicts(merged.events, merged.content));
      expect(runStatus(merged)).toEqual({ label: "Records clash", tone: "caution" });
      expect(countedRuns([merged])).toEqual([]);
    });
  }
});

describe("rule 7.5 in the app: a timer started on another device never signals here", () => {
  it("leaves out a running timer whose start another device recorded", () => {
    // Device A starts the prebreathe timer and sends its copy to device B.
    const sent = simulateDevices([0, 0], [op(0, 0, 0), op(0, 0, 1), op(0, 0, 2), op(0, 3, 4), op(0, 9, 0, { to: 1 })]);
    const copy = loaded(sent.logs[1] ?? []);
    expect(copy.state.steps["prebreathe"]?.timerStartedAt).toBeDefined();
    expect(runningTimers([copy], "devicea")).toHaveLength(1);
    expect(runningTimers([copy], "deviceb")).toEqual([]);
    // Without the device's id none can be shown to be its own.
    expect(runningTimers([copy])).toEqual([]);
  });
});
