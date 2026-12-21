/**
 * Rules 5.17 and 7.6 on real Assembly runs, both generations: what an event says of the state it
 * was recorded against, and what a run whose records are missing or did not meet reads as. Each
 * case once let a build whose work had been undone, or was not there, stand as a finished one.
 */
import { describe, expect, it } from "vitest";
import { getChecklistText, UNIT_GENERATIONS } from "../checklists";
import type { UnitGeneration } from "../checklists/types";
import { completeStep, reopenStep, resumeRun, reverifyStep, startTimer } from "./commands";
import { runConflicts, runStanding } from "./conflicts";
import type { ConflictContent } from "./conflicts";
import { foldRun } from "./fold";
import type { RunEvent } from "./types";
import { nextStep, runOutcome, staleSteps, stepsToReverify, timerRanSeconds } from "./views";
import { driveRun } from "./testing/realRuns";
import { as010, finish, handOf } from "./testing/release010";
import type { Hand } from "./testing/release010";

const same = (event: RunEvent) => event;
const BUILDS = [["this build", same], ["version 0.1.0", as010]] as const;

function contentOf(hand: Pick<Hand, "definition">): ConflictContent {
  const text = getChecklistText(hand.definition.id, "original");
  if (text === undefined) throw new Error("text");
  return { definition: hand.definition, text };
}

function union(...logs: readonly (readonly RunEvent[])[]): readonly RunEvent[] {
  return [...new Map(logs.flat().map((event) => [event.id, event])).values()];
}

/** An Assembly run up to `stopBefore`, or with every step done and the run not finished, on `count` devices that each hold it. */
function shared(generation: UnitGeneration, seed: number, record: (event: RunEvent) => RunEvent, stopBefore?: string) {
  const driven = driveRun({ kind: "assembly", generation, seed, startSeconds: 0, ...(stopBefore === undefined ? {} : { stopBefore }) });
  const held = driven.events.filter((event) => event.type !== "run.completed").map(record);
  return { held, phone: handOf(driven, held, "device1", seed + 1, record), tablet: handOf(driven, held, "device2", seed + 2, record) };
}

function doEveryStep(hand: Hand): void {
  for (let next = nextStep(hand.definition, hand.state()); next !== undefined; next = nextStep(hand.definition, hand.state())) hand.complete(next.stepId);
}

describe.each(UNIT_GENERATIONS)("assembly.%s", (generation) => {
  it("a finished build missing one step's record is incomplete, not finished, though one device recorded it", () => {
    const driven = driveRun({ kind: "assembly", generation, seed: 40, startSeconds: 0 });
    const content = contentOf(driven);
    expect(runStanding(driven.events, content)).toEqual({ kind: "clear" });
    const part = driven.events.filter((event) => event.type !== "step.completed" || event.stepId !== "cells-in-oxygen");
    const state = foldRun(part);
    expect(state?.anomalies).toEqual([]);
    expect(state && runOutcome(content.definition, content.text, state).kind).toBe("completed-with-open-steps");
    expect(runStanding(part, content).kind).toBe("incomplete");
    // What the end closed is in the events, so the missing step shows without the list too.
    expect(runStanding(part)).toMatchObject({ kind: "incomplete", conflicts: [{ kind: "closed-other", stepIds: ["cells-in-oxygen"] }] });
  });

  describe.each(BUILDS)("recorded by %s", (build, record) => {
    it("a finish that had not seen a recalibration done on the other device clashes with it", () => {
      const { held, phone, tablet } = shared(generation, 41, record);
      phone.run((c) => reopenStep(phone.definition, phone.state(), { stepId: "calibrate" }, c));
      doEveryStep(phone);
      tablet.wait(3600);
      const end = finish(tablet);
      const merged = union(phone.events(), tablet.events());
      const content = contentOf(phone);
      const state = foldRun(merged);
      // Every step reads done and nothing was refused: only the finish itself says what it closed.
      expect(state?.anomalies).toEqual([]);
      expect(state && runOutcome(content.definition, content.text, state).kind).toBe("completed");
      const conflicts = runConflicts(merged, content);
      expect(conflicts).toMatchObject([{ eventId: end.id, kind: "closed-other" }]);
      expect(conflicts[0]?.kind === "closed-other" ? conflicts[0].stepIds : []).toEqual(expect.arrayContaining(["calibrate", "cells-in-oxygen", "prebreathe"]));
      expect(runStanding(merged, content).kind).toBe("conflict");
      // The tablet alone did finish what it held.
      expect(runStanding([...held, end], content)).toEqual({ kind: "clear" });
    });

    it("a finish on a second device that held the whole build is no clash", () => {
      const { phone, tablet } = shared(generation, 42, record);
      finish(tablet);
      expect(runStanding(union(phone.events(), tablet.events()), contentOf(phone))).toEqual({ kind: "clear" });
    });

    it("rechecks a return called for are not lost to work the other device did without it, whichever sorts first", () => {
      const early = shared(generation, 43, record, "oxygen-on");
      const content = contentOf(early.phone);
      // The tablet's step 26 is stamped before the phone's return: the merged log lists no recheck.
      early.tablet.complete("oxygen-on");
      early.phone.wait(600);
      const back = early.phone.run((c) => resumeRun(content.definition, early.phone.state(), {}, c));
      expect(stepsToReverify(content.definition, early.phone.state())).toEqual(expect.arrayContaining(["negative-test", "positive-test"]));
      const merged = union(early.phone.events(), early.tablet.events());
      const state = foldRun(merged);
      expect(state && stepsToReverify(content.definition, state)).not.toEqual(expect.arrayContaining(["negative-test"]));
      const conflicts = runConflicts(merged, content);
      expect(conflicts).toMatchObject([{ eventId: back.id, kind: "recheck-lost" }]);
      expect(conflicts[0]?.kind === "recheck-lost" ? [...conflicts[0].stepIds].sort() : []).toEqual(["negative-test", "positive-test"]);
      // Going on from the merged copy to the end does not make it a finished build.
      const later = handOf(driveRun({ kind: "assembly", generation, seed: 43, startSeconds: 0, stopBefore: "oxygen-on" }), merged, "device1", 47, record);
      for (const stepId of stepsToReverify(content.definition, later.state())) later.run((c) => reverifyStep(content.definition, later.state(), { stepId }, c));
      doEveryStep(later);
      finish(later);
      expect(later.state().steps["negative-test"]?.completions).toBe(1);
      expect(runStanding(later.events(), content).kind).toBe("conflict");

      // The return is stamped first: step 26 was done with the rechecks outstanding.
      const late = shared(generation, 44, record, "oxygen-on");
      late.phone.run((c) => resumeRun(content.definition, late.phone.state(), {}, c));
      late.tablet.wait(600);
      const done = late.tablet.complete("oxygen-on");
      expect(runConflicts(union(late.phone.events(), late.tablet.events()), content)).toEqual([{ eventId: done.id, kind: "refused", code: "reverification-outstanding" }]);
    });

    it("a scrubber loaded for the canister this device recorded clashes with the other device's change of it, stamped before or after", () => {
      const sorb = { kind: { kind: "choice", option: "sorb" }, condition: { kind: "choice", option: "new" }, "sorb-type": { kind: "text", text: "test" } } as const;
      const change = (hand: Hand) => {
        hand.run((c) => reopenStep(hand.definition, hand.state(), { stepId: "scrubber-record" }, c));
        hand.run((c) => completeStep(hand.definition, hand.state(), { stepId: "scrubber-record", values: sorb, cellsByPosition: {} }, c));
      };
      // The change is stamped first, so the loading is not stale: only what it depended on tells.
      const early = shared(generation, 51, record, "load-scrubber");
      const content = contentOf(early.phone);
      change(early.tablet);
      early.phone.wait(600);
      const loading = early.phone.complete("load-scrubber");
      const merged = union(early.phone.events(), early.tablet.events());
      const state = foldRun(merged);
      expect(state?.steps["scrubber-record"]?.values["kind"]).toEqual({ kind: "choice", option: "sorb" });
      expect(state && staleSteps(content.definition, content.text, state)).toEqual([]);
      expect(runConflicts(merged, content)).toEqual([{ eventId: loading.id, kind: "depends-on-other", stepIds: ["scrubber-record"] }]);

      // Stamped after it, the change leaves the loading stale, as it does on one device.
      const late = shared(generation, 52, record, "load-scrubber");
      late.phone.complete("load-scrubber");
      late.tablet.wait(600);
      change(late.tablet);
      const after = foldRun(union(late.phone.events(), late.tablet.events()));
      expect(after && staleSteps(content.definition, content.text, after)).toEqual(["load-scrubber"]);
    });

    it("a scrubber loaded on a second device that held the answer is clear only when the records say which answer it held", () => {
      const { phone, tablet } = shared(generation, 53, record, "load-scrubber");
      tablet.complete("load-scrubber");
      const kinds = { "this build": "clear", "version 0.1.0": "conflict" } as const;
      // The step itself was recorded by "device1", the driven run's device.
      expect(runStanding(tablet.events(), contentOf(phone)).kind).toBe(kinds[build]);
      phone.complete("load-scrubber");
      expect(runStanding(phone.events(), contentOf(phone))).toEqual({ kind: "clear" });
    });

    it("a timer both devices started at the same instant is no measurement when the other device's start counts", () => {
      const { phone, tablet } = shared(generation, 45, record, "prebreathe");
      const own = phone.run((c) => startTimer(phone.definition, phone.state(), { stepId: "prebreathe" }, c));
      const other = tablet.run((c) => startTimer(tablet.definition, tablet.state(), { stepId: "prebreathe" }, c));
      expect(own.at).toBe(other.at);
      const driven = driveRun({ kind: "assembly", generation, seed: 45, startSeconds: 0, stopBefore: "prebreathe" });
      const merged = handOf(driven, union(phone.events(), tablet.events()), "device1", 48, record);
      expect(merged.state().steps["prebreathe"]?.timerStartedHlc).toBe(other.hlc);
      merged.wait(400);
      merged.complete("prebreathe", "timed on the tablet");
      const step = merged.state().steps["prebreathe"];
      expect(step).toMatchObject({ status: "completed", timerUnmeasured: true, timer: { startedAt: own.at, override: { reason: "timed on the tablet" } } });
      expect(timerRanSeconds(step)).toBeUndefined();
      expect(runStanding(merged.events(), contentOf(merged))).toEqual({ kind: "clear" });
    });

    it("a reopening of the calibration that does not take every later step along leaves the build unresolved", () => {
      const { phone } = shared(generation, 46, (event) => {
        const written = record(event);
        return written.type === "step.reopened" && written.alsoReopened !== undefined ? { ...written, alsoReopened: ["oxygen-flush"] } : written;
      });
      const content = contentOf(phone);
      const reset = phone.run((c) => reopenStep(phone.definition, phone.state(), { stepId: "calibrate" }, c));
      phone.complete("oxygen-flush");
      phone.complete("calibrate");
      expect(phone.state().steps["cells-in-oxygen"]?.status).toBe("completed");
      finish(phone);
      const conflicts = runConflicts(phone.events(), content);
      expect(conflicts).toMatchObject([{ eventId: reset.id, kind: "reset-incomplete" }]);
      expect(conflicts[0]?.kind === "reset-incomplete" ? conflicts[0].stepIds : []).toEqual(expect.arrayContaining(["cells-in-oxygen", "prebreathe"]));
      expect(runStanding(phone.events(), content).kind).toBe("incomplete");
    });
  });

  it("two finishes that closed other work do not agree, and one that names a start this copy lacks measures nothing", () => {
    const { phone, tablet } = shared(generation, 49, same);
    finish(phone);
    tablet.run((c) => reopenStep(tablet.definition, tablet.state(), { stepId: "pre-packed-scrubber" in tablet.state().steps ? "pre-packed-scrubber" : "calibrate" }, c));
    doEveryStep(tablet);
    const second = finish(tablet);
    const ends = union(phone.events(), [second]);
    expect(runConflicts(ends, contentOf(phone))).toEqual([{ eventId: second.id, kind: "anomaly", reason: "after-run-ended" }]);

    const part = phone.events().filter((event) => event.type !== "timer.started" || event.stepId !== "prebreathe");
    expect(foldRun(part)?.steps["prebreathe"]?.timerUnmeasured).toBe(true);
    expect(runStanding(part, contentOf(phone)).kind).toBe("incomplete");
  });

  it("a completion names the exact start it ended", () => {
    const { phone } = shared(generation, 50, same, "prebreathe");
    const start = phone.run((c) => startTimer(phone.definition, phone.state(), { stepId: "prebreathe" }, c));
    phone.wait(400);
    const done = phone.run((c) => completeStep(phone.definition, phone.state(), { stepId: "prebreathe", values: {}, cellsByPosition: {} }, c));
    expect(done).toMatchObject({ timerStartedHlc: start.hlc });
  });
});
