/**
 * Rules 5.17 and 7.6 on real Assembly runs, both generations: what a run whose records are missing
 * or did not meet reads as. Each case once let a build whose work had been undone, or was not
 * there, stand as a finished one.
 */
import { describe, expect, it } from "vitest";
import { getChecklistText, UNIT_GENERATIONS } from "../checklists";
import type { UnitGeneration } from "../checklists/types";
import { addNote, completeStep, reopenStep, resumeRun, reverifyStep, startTimer } from "./commands";
import { runConflicts, runStanding } from "./conflicts";
import type { ConflictContent } from "./conflicts";
import { foldRun } from "./fold";
import type { RunEvent, RunState } from "./types";
import { idleGapSeconds, nextStep, reverificationKind, stepsToReverify, timerRanSeconds } from "./views";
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

/** Comes back after a gap and deals with every step it lists: confirmed, or done again when it cannot be. */
function comeBack(hand: Hand): void {
  hand.run((c) => resumeRun(hand.definition, hand.state(), {}, c));
  for (const stepId of stepsToReverify(hand.definition, hand.state())) {
    if (reverificationKind(hand.definition, stepId) === "confirm") hand.run((c) => reverifyStep(hand.definition, hand.state(), { stepId }, c));
    else hand.run((c) => reopenStep(hand.definition, hand.state(), { stepId }, c));
  }
}

/** Confirms the steps a reopening after a return brings back onto the list. */
function confirmListed(hand: Hand): void {
  for (const stepId of stepsToReverify(hand.definition, hand.state())) hand.run((c) => reverifyStep(hand.definition, hand.state(), { stepId }, c));
}

describe.each(UNIT_GENERATIONS)("assembly.%s", (generation) => {
  it("a finished build missing any one record is incomplete, not finished, though one device recorded it", () => {
    const { phone } = shared(generation, 40, same, "oxygen-on");
    comeBack(phone);
    doEveryStep(phone);
    finish(phone);
    const content = contentOf(phone);
    const whole = phone.events();
    expect(runStanding(whole, content)).toEqual({ kind: "clear" });
    expect(runStanding(whole)).toEqual({ kind: "clear" });
    for (const event of whole.slice(0, -1)) {
      const part = whole.filter((other) => other !== event);
      expect(runStanding(part, content).kind).toBe("incomplete");
      expect(runStanding(part).kind).toBe("incomplete");
    }
    // Every confirmation of the return taken out at once, and the finish kept.
    const unconfirmed = whole.filter((event) => event.type !== "step.reverified");
    expect(unconfirmed.length).toBeLessThan(whole.length - 1);
    expect(runStanding(unconfirmed, content).kind).toBe("incomplete");
  });

  describe.each(BUILDS)("recorded by %s", (build, record) => {
    /** Both devices' records together, in both arrival orders, with the list and without: never a finished build. */
    const expectClash = (phone: Hand, tablet: Hand) => {
      const merged = union(phone.events(), tablet.events());
      for (const events of [merged, [...merged].reverse()]) {
        expect(runStanding(events, contentOf(phone)).kind).toBe("conflict");
        expect(runStanding(events).kind).toBe("conflict");
      }
    };
    /** Plays the case with the phone's records stamped first, then with the tablet's. */
    const bothWays = (seed: number, stopBefore: string | undefined, onPhone: (hand: Hand) => void, onTablet: (hand: Hand) => void) => {
      for (const [index, waits] of ([[0, 20_000], [20_000, 0]] as const).entries()) {
        const { phone, tablet } = shared(generation, seed + index * 5, record, stopBefore);
        phone.wait(waits[0] / 10);
        tablet.wait(waits[1] / 10);
        onPhone(phone);
        onTablet(tablet);
        expectClash(phone, tablet);
      }
    };
    const reopen = (hand: Hand, stepId: string) => hand.run((c) => reopenStep(hand.definition, hand.state(), { stepId }, c));

    it("a finish that had not seen a recalibration done on the other device", () => {
      bothWays(100, undefined, (phone) => {
        reopen(phone, "calibrate");
        doEveryStep(phone);
      }, finish);
    });

    it("a return after a gap, and pressure tests started again or steps done on the other device without it", () => {
      bothWays(110, "oxygen-on", (phone) => phone.run((c) => resumeRun(phone.definition, phone.state(), {}, c)), (tablet) => {
        tablet.complete("oxygen-on");
        for (const stepId of ["positive-test", "negative-test"]) {
          reopen(tablet, stepId);
          tablet.run((c) => startTimer(tablet.definition, tablet.state(), { stepId }, c));
        }
        doEveryStep(tablet);
        finish(tablet);
      });
    });

    it("two returns, each confirmed only on its own device", () => {
      bothWays(120, "oxygen-on", comeBack, (tablet) => {
        comeBack(tablet);
        doEveryStep(tablet);
        finish(tablet);
      });
    });

    it("one step reopened on both devices and done again once", () => {
      bothWays(130, undefined, (phone) => void reopen(phone, "cells-in-oxygen"), (tablet) => {
        reopen(tablet, "cells-in-oxygen");
        confirmListed(tablet);
        tablet.complete("cells-in-oxygen");
        doEveryStep(tablet);
        finish(tablet);
      });
    });

    it("a scrubber loaded for the canister this device recorded, and the other device's change of it", () => {
      bothWays(140, "load-scrubber", (phone) => phone.complete("load-scrubber"), (tablet) => {
        reopen(tablet, "scrubber-record");
        tablet.run((c) => completeStep(tablet.definition, tablet.state(), { stepId: "scrubber-record", values: { kind: { kind: "choice", option: "sorb" }, condition: { kind: "choice", option: "new" }, "sorb-type": { kind: "text", text: "test" } }, cellsByPosition: {} }, c));
      });
    });

    it("both devices finishing the build apart is a clash, even when both held all of it", () => {
      const { phone, tablet } = shared(generation, 42, record);
      finish(tablet);
      // The tablet took the whole run over, and says so. Version 0.1.0 recorded nothing that does.
      const kinds = { "this build": "clear", "version 0.1.0": "conflict" } as const;
      expect(runStanding(tablet.events(), contentOf(phone)).kind).toBe(kinds[build]);
      finish(phone);
      expect(runStanding(phone.events(), contentOf(phone))).toEqual({ kind: "clear" });
      expect(runStanding(union(phone.events(), tablet.events()), contentOf(phone)).kind).toBe("conflict");
    });

    it("a timer both devices started at the same instant is no measurement when the other device's start counts", () => {
      const { phone, tablet } = shared(generation, 45, record, "prebreathe");
      const other = tablet.run((c) => startTimer(tablet.definition, tablet.state(), { stepId: "prebreathe" }, c));
      phone.wait((Date.parse(other.at) - Date.parse(phone.context().now)) / 1000 - 5);
      const own = phone.run((c) => startTimer(phone.definition, phone.state(), { stepId: "prebreathe" }, c));
      expect(own.at).toBe(other.at);
      const driven = driveRun({ kind: "assembly", generation, seed: 45, startSeconds: 0, stopBefore: "prebreathe" });
      const merged = handOf(driven, union(phone.events(), tablet.events()), "device1", 48, record);
      expect(merged.state().steps["prebreathe"]?.timerStartedHlc).toBe(other.hlc);
      merged.wait(400);
      merged.complete("prebreathe", "timed on the tablet");
      const step = merged.state().steps["prebreathe"];
      expect(step).toMatchObject({ status: "completed", timerUnmeasured: true, timer: { startedAt: own.at, override: { reason: "timed on the tablet" } } });
      expect(timerRanSeconds(step)).toBeUndefined();
      expect(runStanding(merged.events(), contentOf(merged)).kind).toBe("conflict");
    });

    it("a reopening of the calibration that does not take every later step along leaves the build unresolved", () => {
      const { phone } = shared(generation, 46, (event) => {
        const written = record(event);
        return written.type === "step.reopened" && written.alsoReopened !== undefined ? { ...written, alsoReopened: ["oxygen-flush"] } : written;
      });
      const content = contentOf(phone);
      const reset = reopen(phone, "calibrate");
      phone.complete("oxygen-flush");
      phone.complete("calibrate");
      expect(phone.state().steps["cells-in-oxygen"]?.status).toBe("completed");
      finish(phone);
      const conflicts = runConflicts(phone.events(), content);
      expect(conflicts).toMatchObject([{ eventId: reset.id, kind: "reset-incomplete" }]);
      expect(conflicts[0]?.kind === "reset-incomplete" ? conflicts[0].stepIds : []).toEqual(expect.arrayContaining(["cells-in-oxygen", "prebreathe"]));
      expect(runStanding(phone.events(), content).kind).toBe("incomplete");
    });

    it("a run of part of the list, or of a list its start misnames, is no build", () => {
      const { phone } = shared(generation, 47, record);
      finish(phone);
      const content = contentOf(phone);
      const first = content.definition.sections[0]?.id ?? "";
      for (const change of [{ sectionIds: [] }, { sectionIds: [first] }, { kind: "preflight" }, { generation: generation === "gen1" ? "gen2" : "gen1" }]) {
        const log = phone.events().map((event) => (event.type === "run.started" ? ({ ...event, ...change } as RunEvent) : event));
        expect(runStanding(log, content).kind).toBe("incomplete");
        expect(runConflicts(log, content)[0]).toMatchObject({ kind: "start-differs" });
      }
    });
  });

  it("a run taken over by another device needs a return and its recheck, whatever that device's clock says", () => {
    // Astra's fourth review, finding 46: after 31 minutes, a tablet 30 minutes behind read a gap of a minute.
    const { phone, tablet } = shared(generation, 50, same, "oxygen-on");
    const values = { "oxygen-pressure": { kind: "number", raw: "196", unit: "bar" } } as const;
    const refused = completeStep(tablet.definition, tablet.state(), { stepId: "oxygen-on", values, cellsByPosition: {} }, { ...tablet.context(), idleGapThresholdSeconds: 1800 });
    expect(refused).toEqual({ ok: false, error: { code: "idle-gap" } });
    const back = tablet.run((c) => resumeRun(tablet.definition, tablet.state(), {}, c));
    expect(back).not.toHaveProperty("gapSeconds");
    expect(stepsToReverify(tablet.definition, tablet.state())).toEqual(expect.arrayContaining(["positive-test", "negative-test"]));
    // The same finish without the return, as a build that knew no such rule would record it, is no build.
    const state = foldRun(phone.events());
    if (state === null) throw new Error("no run");
    const blind = { ...state, lastWorkHlc: tablet.context().hlc };
    const step = completeStep(tablet.definition, blind, { stepId: "oxygen-on", values, cellsByPosition: {} }, tablet.context());
    if (!step.ok) throw new Error(step.error.code);
    const content = contentOf(phone);
    expect(runConflicts([...phone.events(), step.value], content)).toEqual([{ eventId: step.value.id, kind: "refused", code: "idle-gap" }]);
    expect(runStanding([...phone.events(), step.value], content).kind).toBe("incomplete");
  });

  it("a note, this device's or one that arrives from another, does not shorten a gap", () => {
    // Finding 47: a note between the pressure tests and step 26 made a gap of 31 minutes read as 16.
    const { phone, tablet } = shared(generation, 51, same, "oxygen-on");
    phone.wait(900);
    tablet.wait(900);
    const notes = [phone, tablet].map((hand) => {
      const note = addNote(hand.definition, foldRun(hand.events()) as RunState, { text: "windy" }, hand.context());
      if (!note.ok) throw new Error(note.error.code);
      return note.value;
    });
    phone.wait(960);
    const now = phone.context().now;
    for (const log of [phone.events(), ...notes.map((note) => [...phone.events(), note])]) {
      const state = foldRun(log) as RunState;
      expect(idleGapSeconds(state, now)).toBe(1860);
      const c = { ...phone.context(), hlc: phone.context().hlc.replace(/-[0-9a-f]{4}-/, "-0fff-"), idleGapThresholdSeconds: 1800 };
      expect(completeStep(phone.definition, state, { stepId: "oxygen-on", values: {}, cellsByPosition: {} }, c)).toEqual({ ok: false, error: { code: "idle-gap", gapSeconds: 1860 } });
    }
  });

  it("a recalibration cut out of a build and its finish stripped of what would show it is incomplete", () => {
    // Finding 49.
    const { phone } = shared(generation, 52, same);
    const held = phone.events().length;
    phone.run((c) => reopenStep(phone.definition, phone.state(), { stepId: "calibrate" }, c));
    doEveryStep(phone);
    const end = finish(phone);
    const cut = [...phone.events().slice(0, held), as010(end)];
    expect(foldRun(cut)?.status).toBe("completed");
    expect(runStanding(cut, contentOf(phone))).toEqual({ kind: "incomplete", conflicts: [{ eventId: end.id, kind: "unstated" }] });
    expect(runStanding(cut).kind).toBe("incomplete");
  });

  it("a copy that lacks a timer's start measures nothing", () => {
    const { phone } = shared(generation, 49, same);
    finish(phone);
    const part = phone.events().filter((event) => event.type !== "timer.started" || event.stepId !== "prebreathe");
    expect(foldRun(part)?.steps["prebreathe"]?.timerUnmeasured).toBe(true);
    expect(runStanding(part, contentOf(phone)).kind).toBe("incomplete");
  });
});
