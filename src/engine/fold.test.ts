import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import type { RunEvent } from "./types";
import { canonicalOrder, foldRun } from "./fold";
import { instantAt, testHlc, testId } from "./testing/fixtures";
import { timerRanSeconds } from "./views";

const RUN = "run-1";
const content = { checklistId: "assembly.gen2", structureVersion: 1, textPackId: "original", textVersion: 3 } as const;

type Body = RunEvent extends infer E ? (E extends RunEvent ? Omit<E, "id" | "runId" | "hlc" | "at"> : never) : never;

/** An event with sequence number `n`: id, stamp, and instant all follow `n`. */
function ev(n: number, body: Body, overrides: Partial<Pick<RunEvent, "id" | "hlc" | "at">> = {}): RunEvent {
  return { id: testId(n), runId: RUN, hlc: testHlc(1_000_000 + n * 1000), at: instantAt(n), ...body, ...overrides } as RunEvent;
}

const started: Body = { type: "run.started", content, kind: "assembly", generation: "gen2" };
const mv = (raw: string) => ({ kind: "number", raw, unit: "mV" }) as const;

describe("foldRun: model and order", () => {
  it("1.2 state is a function of the event set alone", () => {
    const events = [ev(1, started), ev(2, { type: "step.completed", stepId: "a", values: { x: mv("10") } })];
    expect(foldRun(events)).toEqual(foldRun([...events]));
  });

  it("1.4 a correction leaves both completions in the log and counts them", () => {
    const state = foldRun([
      ev(1, started),
      ev(2, { type: "step.completed", stepId: "a", values: { x: mv("10") } }),
      ev(3, { type: "step.reopened", stepId: "a" }),
      ev(4, { type: "step.completed", stepId: "a", values: { x: mv("11") } }),
    ]);
    expect(state?.steps["a"]).toMatchObject({ status: "completed", values: { x: mv("11") }, completions: 2 });
  });

  it("3.1 events fold in ascending hlc, then id as the tiebreak", () => {
    const sameHlc = testHlc(5_000_000);
    const a = ev(2, { type: "step.completed", stepId: "s", values: { x: mv("1") } }, { hlc: sameHlc, id: testId(20) });
    const b = ev(3, { type: "step.reopened", stepId: "s" }, { hlc: sameHlc, id: testId(10) });
    const { ordered } = canonicalOrder([ev(1, started), a, b]);
    expect(ordered.map((e) => e.id)).toEqual([testId(1), testId(10), testId(20)]);
    // The reopen sorts first by id, so the completion stands.
    expect(foldRun([a, b, ev(1, started)])?.steps["s"]?.status).toBe("completed");
  });

  it("3.2 events with the same id are one event", () => {
    const completion = ev(2, { type: "step.completed", stepId: "s", values: {} });
    const state = foldRun([ev(1, started), completion, completion, { ...completion }]);
    expect(state?.steps["s"]?.completions).toBe(1);
  });

  it("3.2 two different events that share an id resolve the same way in any order and report conflicting-id", () => {
    const one = ev(2, { type: "note.added", text: "first" });
    const two = { ...one, text: "second" } as RunEvent;
    const state = foldRun([ev(1, started), one, two]);
    expect(state).toEqual(foldRun([two, ev(1, started), one]));
    expect(state?.notes).toEqual([{ at: instantAt(2), text: "first" }]);
    expect(state?.anomalies).toEqual([{ eventId: testId(2), reason: "conflicting-id" }]);
    // Identical copies are not a conflict, whatever their key order.
    const reordered = { text: "first", type: "note.added", at: one.at, hlc: one.hlc, runId: one.runId, id: one.id } as RunEvent;
    expect(foldRun([ev(1, started), one, reordered])?.anomalies).toEqual([]);
  });

  it("3.2 of two conflicting events the one with the lower stamp is kept", () => {
    const low = ev(2, { type: "note.added", text: "low" });
    const high = { ...ev(2, { type: "note.added", text: "high" }), hlc: testHlc(9_000_000) } as RunEvent;
    expect(foldRun([high, ev(1, started), low])?.notes).toEqual([{ at: instantAt(2), text: "low" }]);
  });
});

describe("foldRun: rules", () => {
  it("4.1 the first run.started defines content, kind, generation, scope, and startedAt; later ones are duplicate-start", () => {
    const scoped: Body = { ...started, sectionIds: ["prep"] } as Body;
    const second: Body = { type: "run.started", content, kind: "postDive", generation: "gen1" };
    const state = foldRun([ev(2, second), ev(1, scoped)]);
    expect(state).toMatchObject({
      runId: RUN,
      content,
      kind: "assembly",
      generation: "gen2",
      sectionIds: ["prep"],
      startedAt: instantAt(1),
      status: "active",
    });
    expect(state?.anomalies).toEqual([{ eventId: testId(2), reason: "duplicate-start" }]);
    expect(foldRun([ev(1, started)])?.sectionIds).toBeUndefined();
  });

  it("4.2 events before the first run.started are before-run-started; no run.started folds to null", () => {
    const early = ev(1, { type: "note.added", text: "early" });
    const state = foldRun([early, ev(2, started)]);
    expect(state?.notes).toEqual([]);
    expect(state?.anomalies).toEqual([{ eventId: testId(1), reason: "before-run-started" }]);
    expect(foldRun([early])).toBeNull();
    expect(foldRun([])).toBeNull();
  });

  it("4.3 the first terminal event ends the run; every later event is after-run-ended", () => {
    const state = foldRun([
      ev(1, started),
      ev(2, { type: "run.abandoned", reason: "flood" }),
      ev(3, { type: "run.completed" }),
      ev(4, { type: "step.completed", stepId: "s", values: {} }),
      ev(5, started),
    ]);
    expect(state).toMatchObject({ status: "abandoned", endedAt: instantAt(2), abandonedReason: "flood", lastEventAt: instantAt(2) });
    expect(state?.steps).toEqual({});
    expect(state?.anomalies).toEqual([
      { eventId: testId(3), reason: "after-run-ended" },
      { eventId: testId(4), reason: "after-run-ended" },
      { eventId: testId(5), reason: "after-run-ended" },
    ]);
    expect(foldRun([ev(1, started), ev(2, { type: "run.completed" })])).toMatchObject({ status: "completed", endedAt: instantAt(2) });
  });

  it("4.4 step.completed sets values, timer, completedAt, completedHlc, clears timerStartedAt, and counts", () => {
    const timer = { startedAt: instantAt(2), endedAt: instantAt(3), minimumSeconds: 1 };
    const state = foldRun([
      ev(1, started),
      ev(2, { type: "timer.started", stepId: "s" }),
      ev(3, { type: "step.completed", stepId: "s", values: { x: mv("9.0") }, timer }),
    ]);
    expect(state?.steps["s"]).toEqual({
      status: "completed",
      values: { x: mv("9.0") },
      timer,
      completedAt: instantAt(3),
      completedHlc: testHlc(1_000_000 + 3000),
      changedHlc: testHlc(1_000_000 + 3000),
      completions: 1,
    });
  });

  it("4.4 step.completed clears skippedReason when a skipped step is completed directly", () => {
    const state = foldRun([
      ev(1, started),
      ev(2, { type: "step.skipped", stepId: "s", reason: "later" }),
      ev(3, { type: "step.completed", stepId: "s", values: {} }),
    ]);
    expect(state?.steps["s"]?.skippedReason).toBeUndefined();
    expect(state?.steps["s"]?.status).toBe("completed");
  });

  it("4.5 step.reopened returns the step to pending and clears what it says; completions keep their count", () => {
    const state = foldRun([
      ev(1, started),
      ev(2, { type: "step.completed", stepId: "s", values: { x: mv("1") } }),
      ev(3, { type: "step.reopened", stepId: "s", reason: "typo" }),
    ]);
    expect(state?.steps["s"]).toEqual({ status: "pending", values: {}, changedHlc: testHlc(1_003_000), completions: 1 });
    const fromSkip = foldRun([ev(1, started), ev(2, { type: "step.skipped", stepId: "s", reason: "n/a" }), ev(3, { type: "step.reopened", stepId: "s" })]);
    expect(fromSkip?.steps["s"]).toEqual({ status: "pending", values: {}, changedHlc: testHlc(1_003_000), completions: 0 });
  });

  it("4.5 and 8.7 step.reopened applies the same rule to every step in alsoReopened", () => {
    const state = foldRun([
      ev(1, started),
      ev(2, { type: "step.completed", stepId: "a", values: { x: mv("1") } }),
      ev(3, { type: "step.completed", stepId: "b", values: { x: mv("2") } }),
      ev(4, { type: "step.skipped", stepId: "c", reason: "n/a" }),
      ev(5, { type: "run.resumed", gapSeconds: 4000 }),
      ev(6, { type: "step.reverified", stepId: "b" }),
      ev(7, { type: "step.reopened", stepId: "b", reason: "recalibrate", alsoReopened: ["a", "c", "unknown"] }),
    ]);
    const reopened = { status: "pending", values: {}, changedHlc: testHlc(1_007_000) };
    expect(state?.steps["a"]).toEqual({ ...reopened, completions: 1 });
    expect(state?.steps["b"]).toEqual({ ...reopened, completions: 1 });
    expect(state?.steps["c"]).toEqual({ ...reopened, completions: 0 });
    // Rule 4.11: an id the fold does not know is accepted, as for the event's own step.
    expect(state?.steps["unknown"]).toEqual({ ...reopened, completions: 0 });
    expect(state?.anomalies).toEqual([]);
  });

  it("4.5 and 8.7 a step.reopened without alsoReopened, as every older event is, folds exactly as before", () => {
    const log = [ev(1, started), ev(2, { type: "step.completed", stepId: "a", values: { x: mv("1") } }), ev(3, { type: "step.completed", stepId: "b", values: { x: mv("2") } })];
    const state = foldRun([...log, ev(4, { type: "step.reopened", stepId: "b" })]);
    expect(state?.steps["a"]).toMatchObject({ status: "completed", completions: 1 });
    expect(state?.steps["b"]).toEqual({ status: "pending", values: {}, changedHlc: testHlc(1_004_000), completions: 1 });
    // A running timer on a step named in alsoReopened is cleared, as rule 4.5 says for the step itself.
    const timed = foldRun([ev(1, started), ev(2, { type: "timer.started", stepId: "a" }), ev(3, { type: "step.reopened", stepId: "b", alsoReopened: ["a"] })]);
    expect(timed?.steps["a"]?.timerStartedAt).toBeUndefined();
  });

  it("4.6 step.skipped records the reason and clears values, timer, and completion fields", () => {
    const state = foldRun([
      ev(1, started),
      ev(2, { type: "step.completed", stepId: "s", values: { x: mv("1") } }),
      ev(3, { type: "step.skipped", stepId: "s", reason: "not fitted" }),
    ]);
    expect(state?.steps["s"]).toEqual({
      status: "skipped",
      values: {},
      skippedReason: "not fitted",
      changedHlc: testHlc(1_003_000),
      completions: 1,
    });
  });

  it("4.7 timer.started applies only while pending, uses the latest start, and timer.cancelled clears it", () => {
    const restarted = foldRun([
      ev(1, started),
      ev(2, { type: "timer.started", stepId: "t" }),
      ev(3, { type: "timer.started", stepId: "t" }),
    ]);
    expect(restarted?.steps["t"]?.timerStartedAt).toBe(instantAt(3));
    // Rule 7.5: the start's stamp is kept with it, so a view can tell whose clock it was read from.
    expect(restarted?.steps["t"]?.timerStartedHlc).toBe(testHlc(1_003_000));
    const cancelled = foldRun([ev(1, started), ev(2, { type: "timer.started", stepId: "t" }), ev(3, { type: "timer.cancelled", stepId: "t" })]);
    expect(cancelled?.steps["t"]).toEqual({ status: "pending", values: {}, completions: 0 });
    const reopenedThenTimed = foldRun([
      ev(1, started),
      ev(2, { type: "step.skipped", stepId: "t", reason: "why" }),
      ev(3, { type: "step.reopened", stepId: "t" }),
      ev(4, { type: "timer.started", stepId: "t" }),
      ev(5, { type: "timer.cancelled", stepId: "t" }),
    ]);
    expect(reopenedThenTimed?.steps["t"]).toEqual({ status: "pending", values: {}, changedHlc: testHlc(1_003_000), completions: 0 });
    const afterCompletion = foldRun([
      ev(1, started),
      ev(2, { type: "step.completed", stepId: "t", values: {} }),
      ev(3, { type: "timer.started", stepId: "t" }),
    ]);
    expect(afterCompletion?.steps["t"]?.timerStartedAt).toBeUndefined();
  });

  it("4.8 step.reverified sets reverifiedAt and reverifiedHlc while completed, without changing status or changedHlc", () => {
    const state = foldRun([
      ev(1, started),
      ev(2, { type: "step.completed", stepId: "s", values: { x: mv("1") } }),
      ev(3, { type: "step.reverified", stepId: "s" }),
    ]);
    expect(state?.steps["s"]).toMatchObject({
      status: "completed",
      values: { x: mv("1") },
      reverifiedAt: instantAt(3),
      reverifiedHlc: testHlc(1_003_000),
      changedHlc: testHlc(1_002_000),
    });
  });

  it("4.8 step.reverified does nothing to a step that is not completed", () => {
    const state = foldRun([
      ev(1, started),
      ev(2, { type: "step.skipped", stepId: "s", reason: "why" }),
      ev(3, { type: "step.reverified", stepId: "s" }),
      ev(4, { type: "step.reverified", stepId: "never-touched" }),
    ]);
    expect(state?.steps["s"]?.reverifiedAt).toBeUndefined();
    expect(state?.steps["never-touched"]).toBeUndefined();
    expect(state?.lastEventAt).toBe(instantAt(4));
  });

  it("4.12 completed, reopened, and skipped set changedHlc and clear reverifiedAt and reverifiedHlc", () => {
    const base = [
      ev(1, started),
      ev(2, { type: "step.completed", stepId: "s", values: {} }),
      ev(3, { type: "step.reverified", stepId: "s" }),
    ];
    const reopened = foldRun([...base, ev(4, { type: "step.reopened", stepId: "s" })])?.steps["s"];
    expect(reopened).toEqual({ status: "pending", values: {}, changedHlc: testHlc(1_004_000), completions: 1 });
    const recompleted = foldRun([...base, ev(4, { type: "step.reopened", stepId: "s" }), ev(5, { type: "step.completed", stepId: "s", values: {} })])
      ?.steps["s"];
    expect(recompleted?.reverifiedHlc).toBeUndefined();
    expect(recompleted?.changedHlc).toBe(testHlc(1_005_000));
    const skipped = foldRun([...base, ev(4, { type: "step.skipped", stepId: "s", reason: "why" })])?.steps["s"];
    expect(skipped?.reverifiedAt).toBeUndefined();
    expect(skipped?.changedHlc).toBe(testHlc(1_004_000));
  });

  it("4.9 acknowledgements and notes append in canonical order; run.resumed sets resumedHlc", () => {
    const events = [
      ev(1, started),
      ev(4, { type: "note.added", text: "second", stepId: "s" }),
      ev(3, { type: "note.added", text: "first" }),
      ev(2, { type: "acknowledgement.recorded", kind: "expired-cell", detail: { cellId: "c", days: 3 } }),
    ];
    const state = foldRun(events);
    expect(state?.notes).toEqual([
      { at: instantAt(3), text: "first" },
      { at: instantAt(4), text: "second", stepId: "s" },
    ]);
    expect(state?.acknowledgements).toEqual([{ at: instantAt(2), kind: "expired-cell", detail: { cellId: "c", days: 3 } }]);
    const resumed = foldRun([...events, ev(5, { type: "run.resumed", gapSeconds: 900 })]);
    expect(resumed).toEqual({ ...state, heads: [...(state?.heads ?? []), testId(5)], lastEventAt: instantAt(5), lastWorkAt: instantAt(5), lastWorkHlc: testHlc(1_005_000), lastHlc: testHlc(1_005_000), resumedHlc: testHlc(1_005_000) });
  });

  it("4.10 lastEventAt is the at of the last applied event; lastHlc is the highest stamp, applied or not", () => {
    const state = foldRun([ev(0, { type: "note.added", text: "early" }), ev(1, started), ev(2, { type: "note.added", text: "n" }), ev(3, started)]);
    expect(state?.lastEventAt).toBe(instantAt(2));
    expect(state?.lastHlc).toBe(testHlc(1_003_000));
    expect(foldRun([ev(1, started)])?.lastHlc).toBe(testHlc(1_001_000));
    // The last work is the last applied event that is no note and no acknowledgement.
    expect(state).toMatchObject({ lastWorkAt: instantAt(1), lastWorkHlc: testHlc(1_001_000) });
    const worked = foldRun([ev(1, started), ev(2, { type: "step.skipped", stepId: "s", reason: "later" }), ev(3, { type: "note.added", text: "n" }), ev(4, { type: "acknowledgement.recorded", kind: "expired-cell", detail: {} })]);
    expect(worked).toMatchObject({ lastEventAt: instantAt(4), lastWorkAt: instantAt(2), lastWorkHlc: testHlc(1_002_000) });
  });

  it("4.11 the fold accepts events for step ids it does not know", () => {
    const state = foldRun([ev(1, started), ev(2, { type: "step.completed", stepId: "from-a-newer-version", values: {} })]);
    expect(state?.steps["from-a-newer-version"]?.status).toBe("completed");
    expect(state?.anomalies).toEqual([]);
  });

  it("4.3 a note.added ordered after the run ended still applies", () => {
    const state = foldRun([ev(1, started), ev(2, { type: "run.completed" }), ev(3, { type: "note.added", text: "after" })]);
    expect(state?.notes).toEqual([{ at: instantAt(3), text: "after" }]);
    expect(state?.anomalies).toEqual([]);
    expect(state?.status).toBe("completed");
  });

  it("4.3 the ending event's thresholds go onto the state; an active run and an ending event without them carry none", () => {
    const strict = { betweenCells: 0.02, absolute: 0.04 };
    expect(foldRun([ev(1, started), ev(2, { type: "run.completed", linearityThresholds: strict })])?.linearityThresholds).toEqual(strict);
    expect(foldRun([ev(1, started), ev(2, { type: "run.abandoned", linearityThresholds: strict })])?.linearityThresholds).toEqual(strict);
    expect(foldRun([ev(1, started)])).not.toHaveProperty("linearityThresholds");
    expect(foldRun([ev(1, started), ev(2, { type: "run.completed" })])).not.toHaveProperty("linearityThresholds");
  });

  it("4.3 two ending events from two devices: the first in canonical order wins, with its thresholds, in either arrival order", () => {
    const a = ev(2, { type: "run.completed", linearityThresholds: { betweenCells: 0.03, absolute: 0.05 } }, { hlc: testHlc(1_002_000, 0, "devicea") });
    const b = ev(3, { type: "run.abandoned", reason: "x", linearityThresholds: { betweenCells: 0.1, absolute: 0.1 } }, { hlc: testHlc(1_002_000, 0, "deviceb") });
    for (const order of [[a, b], [b, a]]) {
      const state = foldRun([ev(1, started), ...order]);
      expect(state).toMatchObject({ status: "completed", linearityThresholds: { betweenCells: 0.03, absolute: 0.05 } });
      expect(state?.anomalies).toEqual([{ eventId: testId(3), reason: "after-run-ended" }]);
    }
  });
});

describe("foldRun: how long a recorded timer ran is known only on one clock (rule 7.6)", () => {
  const begin = (n: number, device = "testdevice1") => ev(n, { type: "timer.started", stepId: "t" }, { hlc: testHlc(1_000_000 + n * 1000, 0, device) });
  const end = (n: number, from: number, overrides: Partial<Pick<RunEvent, "hlc">> = {}) =>
    ev(n, { type: "step.completed", stepId: "t", values: {}, timer: { startedAt: instantAt(from), endedAt: instantAt(n), minimumSeconds: 60 } }, overrides);

  it("7.6 a start in the log from the completing device's clock, at the instant the record names, makes it a measurement", () => {
    const state = foldRun([ev(1, started), begin(2), end(9, 2)]);
    expect(state?.steps["t"]).not.toHaveProperty("timerUnmeasured");
    expect(timerRanSeconds(state?.steps["t"])).toBe(7);
  });

  it("7.6 a start from another device's clock does not, override or not, and a reopening clears the mark with the record", () => {
    const log = [ev(1, started), begin(2, "otherdevice"), end(9, 2)];
    const state = foldRun(log);
    expect(state?.steps["t"]).toMatchObject({ status: "completed", timerUnmeasured: true });
    expect(timerRanSeconds(state?.steps["t"])).toBeUndefined();
    const reopened = foldRun([...log, ev(10, { type: "step.reopened", stepId: "t" })]);
    expect(reopened?.steps["t"]).not.toHaveProperty("timerUnmeasured");
    // Started again on the completing device, it is a measurement again.
    const linked = [...log, ev(10, { type: "step.reopened", stepId: "t" }), begin(11), end(20, 11)].map((event, index, all): RunEvent => ({ ...event, after: all.slice(Math.max(0, index - 1), index).map((before) => before.id) }));
    const again = foldRun(linked);
    expect(again?.steps["t"]).not.toHaveProperty("timerUnmeasured");
    expect(timerRanSeconds(again?.steps["t"])).toBe(9);
  });

  it("7.6 a copy that lacks the start, or on which another start stood when the step was completed, shows no measurement", () => {
    expect(foldRun([ev(1, started), end(9, 2)])?.steps["t"]).toMatchObject({ timerUnmeasured: true });
    expect(foldRun([ev(1, started), begin(3), end(9, 2)])?.steps["t"]).toMatchObject({ timerUnmeasured: true });
    // Another device restarted it meanwhile, before this device's completion.
    expect(foldRun([ev(1, started), begin(2), begin(5, "otherdevice"), end(9, 2)])?.steps["t"]).toMatchObject({ timerUnmeasured: true });
    // A start stamped after the completion is not the one it ended, whatever instant it gives.
    expect(foldRun([ev(1, started), end(9, 12), begin(12)])?.steps["t"]).toMatchObject({ timerUnmeasured: true });
  });

  it("7.6 a log that lacks an entry another one names, or an entry of 0.1.0 after another device's, shows no measurement", () => {
    const linked = (...after: readonly number[]) => ({ after: after.map((n) => testId(n)) });
    const whole = [{ ...ev(1, started), after: [] }, { ...begin(2), ...linked(1) }, { ...end(9, 2), ...linked(2) }];
    expect(foldRun(whole)?.steps["t"]).not.toHaveProperty("timerUnmeasured");
    // A later start of the timer may be the entry it lacks.
    expect(foldRun([...whole.slice(0, 2), { ...end(9, 2), ...linked(2, 5) }])?.steps["t"]).toMatchObject({ timerUnmeasured: true });
    // Nothing in an entry of 0.1.0 says what its device held, so its timer is trusted only alone.
    const elsewhere = ev(1, started, { hlc: testHlc(1_001_000, 0, "otherdevice") });
    expect(foldRun([elsewhere, begin(2), end(9, 2)])?.steps["t"]).toMatchObject({ timerUnmeasured: true });
    expect(foldRun([{ ...elsewhere, after: [] }, { ...begin(2), ...linked(1) }, { ...end(9, 2), ...linked(2) }])?.steps["t"]).not.toHaveProperty("timerUnmeasured");
  });

  it("7.6 a completion with no timer carries no mark", () => {
    expect(foldRun([ev(1, started), ev(2, { type: "step.completed", stepId: "a", values: {} })])?.steps["a"]).not.toHaveProperty("timerUnmeasured");
    expect(timerRanSeconds(undefined)).toBeUndefined();
  });
});

describe("foldRun: the entries no other entry names (rule 4.13)", () => {
  it("4.13 are what the next entry names: the last of a linked log, and every one of a log of version 0.1.0", () => {
    const note = (n: number): Body => ({ type: "note.added", text: String(n) });
    const plain = [ev(1, started), ev(2, note(2)), ev(3, note(3))];
    expect(foldRun(plain)?.heads).toEqual([testId(1), testId(2), testId(3)]);
    // The first entry of this build on such a log names them all, and is then the only one.
    const joined = [...plain, { ...ev(4, note(4)), after: [testId(1), testId(2), testId(3)] }];
    expect(foldRun(joined)?.heads).toEqual([testId(4)]);
    // Two devices that each go on from there leave two, until an entry names both.
    const apart = [...joined, { ...ev(5, note(5)), after: [testId(4)] }, { ...ev(6, note(6)), after: [testId(4)] }];
    expect(foldRun([...apart].reverse())?.heads).toEqual([testId(5), testId(6)]);
    expect(foldRun([...apart, { ...ev(7, note(7)), after: [testId(6), testId(5)] }])?.heads).toEqual([testId(7)]);
  });

  it("4.13 count an entry the fold does not apply, since the device held it too", () => {
    const state = foldRun([{ ...ev(1, started), after: [] }, { ...ev(2, { type: "run.completed" }), after: [testId(1)] }, { ...ev(3, { type: "step.reopened", stepId: "a" }), after: [testId(1)] }]);
    expect(state?.anomalies).toEqual([{ eventId: testId(3), reason: "after-run-ended" }]);
    expect(state?.heads).toEqual([testId(2), testId(3)]);
  });
});

/** A small event vocabulary over a few steps, with stamps that often collide. */
function eventArbitrary(): fc.Arbitrary<RunEvent[]> {
  const makeBody = (kind: number, stepId: string, variant: number): Body => {
    switch (kind) {
      case 0:
        return started;
      case 1:
        return { type: "step.completed", stepId, values: { x: mv(variant === 0 ? "1" : "2.50") } };
      case 2:
        return { type: "step.reopened", stepId };
      case 3:
        return { type: "step.skipped", stepId, reason: "why" };
      case 4:
        return { type: "step.reverified", stepId };
      case 5:
        return { type: "timer.started", stepId };
      case 6:
        return { type: "timer.cancelled", stepId };
      case 7:
        return { type: "note.added", text: variant === 0 ? "n1" : "n2" };
      case 8:
        return { type: "acknowledgement.recorded", kind: "stale-build", detail: { s: variant } };
      case 9:
        return { type: "run.resumed", gapSeconds: variant };
      case 10:
        return { type: "run.completed" };
      case 11:
        return { type: "run.abandoned" };
      default:
        // Rule 8.7: a reopening that takes other steps along.
        return { type: "step.reopened", stepId, alsoReopened: ["a", "b", "c"].filter((other) => other !== stepId).slice(variant) };
    }
  };
  const body = fc
    .tuple(fc.nat(13), fc.constantFrom("a", "b", "c"), fc.nat(1))
    .map(([kind, stepId, variant]) => makeBody(kind, stepId, variant));
  // Rule 4.13: the entries it names, as ids that may or may not be in the log, or no field at all.
  const after = fc.option(fc.uniqueArray(fc.nat(25), { maxLength: 3 }), { nil: undefined });
  return fc
    .array(fc.tuple(body, fc.nat(6), fc.nat(3), after), { maxLength: 25 })
    .map((items) =>
      items.map(([b, tick, counter, named], index) => ({
        ...ev(index, b, { hlc: testHlc(2_000_000 + tick, counter, `d${counter}`), at: instantAt(tick) }),
        ...(named === undefined ? {} : { after: named.map((n) => testId(n)) }),
      })),
    );
}

describe("foldRun: properties", () => {
  it("3.3 and 4.13 every permutation and every duplication of an event set folds to a deeply equal state", () => {
    fc.assert(
      fc.property(
        eventArbitrary().chain((events) =>
          fc.tuple(
            fc.constant(events),
            fc.shuffledSubarray(events, { minLength: events.length, maxLength: events.length }),
            fc.array(fc.nat(Math.max(0, events.length - 1)), { maxLength: events.length === 0 ? 0 : 10 }),
          ),
        ),
        ([events, shuffled, duplicates]) => {
          const withDuplicates = [...shuffled, ...duplicates.flatMap((i) => (events[i] === undefined ? [] : [{ ...events[i] }]))];
          expect(foldRun(withDuplicates)).toEqual(foldRun(events));
        },
      ),
      { numRuns: 300 },
    );
  });

  it("3.3 and 4.13 the fold of two devices' logs is the same in either merge order", () => {
    fc.assert(
      fc.property(
        eventArbitrary().chain((events) => fc.tuple(fc.subarray(events), fc.subarray(events))),
        ([deviceA, deviceB]) => {
          const ab = foldRun([...deviceA, ...deviceB]);
          expect(foldRun([...deviceB, ...deviceA])).toEqual(ab);
          const union = [...new Map([...deviceA, ...deviceB].map((e) => [e.id, e])).values()];
          expect(foldRun(union)).toEqual(ab);
        },
      ),
      { numRuns: 300 },
    );
  });
});
