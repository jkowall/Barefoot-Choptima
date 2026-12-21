/**
 * Runs that version 0.1.0 recorded (documentation/engine.md rules 4.13 and 5.17). 0.1.0 is
 * released and writes `alsoReopened`, but neither `knownResets` nor `confirmedHlc`. What it
 * recorded on one device must read in this build exactly as it read there, and what two devices
 * recorded without hearing of each other must still show as a clash.
 */
import { describe, expect, it } from "vitest";
import { UNIT_GENERATIONS, getChecklistText } from "../checklists";
import type { UnitGeneration } from "../checklists/types";
import { addNote, completeStep, reopenStep } from "./commands";
import { runConflicts } from "./conflicts";
import type { ConflictContent } from "./conflicts";
import { foldRun } from "./fold";
import { as010, assemblySteps, finish, handOf, reopenedAssembly, returnAndConfirm, shownBy010 } from "./testing/release010";
import type { Hand } from "./testing/release010";
import type { RunEvent, RunState } from "./types";
import { nextStep, progress, runOutcome, staleSteps, stepsToReverify, timerRanSeconds, timerStatus } from "./views";

function contentOf(hand: Hand): ConflictContent {
  const text = getChecklistText(hand.definition.id, "original");
  if (text === undefined) throw new Error("text");
  return { definition: hand.definition, text };
}

/** The state without the ids of the resets, which 0.1.0 did not keep and no view reads. */
function readable(state: RunState): RunState {
  return {
    ...state,
    steps: Object.fromEntries(
      Object.entries(state.steps).map(([stepId, step]) => [stepId, Object.fromEntries(Object.entries(step).filter(([key]) => key !== "resetIds"))]),
    ) as unknown as RunState["steps"],
  };
}

function folded(events: readonly RunEvent[]): RunState {
  const state = foldRun(events);
  if (state === null) throw new Error("no run");
  return state;
}

/** The run reads as 0.1.0 showed it, and nothing in it clashes, asked with the content or without. */
function expectAsShown(events: readonly RunEvent[], content: ConflictContent): void {
  const state = folded(events);
  expect(state.anomalies).toEqual([]);
  expect(readable(state)).toEqual(readable(shownBy010(events)));
  expect(runConflicts(events, content)).toEqual([]);
  expect(runConflicts(events)).toEqual([]);
  // Order never matters (rule 3.3).
  expect(folded([...events].reverse())).toEqual(state);
}

const FIELDS_010_LACKS = ["knownResets", "confirmedHlc"];

describe("rule 4.13: a run version 0.1.0 recorded on one device reads as 0.1.0 showed it", () => {
  for (const generation of UNIT_GENERATIONS) {
    it(`assembly.${generation}: in progress, with steps 14 and then 13 reopened, later steps done again, confirmations, and a timer running`, () => {
      const { hand, confirmed } = reopenedAssembly(generation, 60, as010);
      const events = hand.events();
      const content = contentOf(hand);
      // The log has the shape at issue: resets, entries after them of every kind the rule checks,
      // and none of the fields 0.1.0 lacks.
      expect(events.filter((event) => FIELDS_010_LACKS.some((field) => field in event))).toEqual([]);
      const resets = events.filter((event) => event.type === "step.reopened" && event.alsoReopened !== undefined);
      expect(resets.map((event) => (event.type === "step.reopened" ? event.stepId : ""))).toEqual(["calibrate", "oxygen-flush"]);
      const firstReset = resets[0]?.hlc ?? "";
      for (const type of ["step.completed", "step.skipped", "timer.started", "step.reverified"]) {
        expect(events.some((event) => event.type === type && event.hlc > firstReset)).toBe(true);
      }
      expect(confirmed).toContain("calibrate");

      expectAsShown(events, content);
      const state = folded(events);
      expect(state.status).toBe("active");
      for (const stepId of assemblySteps(hand.definition, 13, 23)) expect(state.steps[stepId]?.status).toBe("completed");
      expect(state.steps["calibrate"]).toMatchObject({ completions: 3, resetIds: resets.map((event) => event.id).sort() });
      expect(nextStep(hand.definition, state)?.stepId).toBe("negative-test");
      // The timer runs on, on the clock it was started on, and its minimum is met when it was met there.
      const step = hand.definition.sections.flatMap((section) => section.steps).find((candidate) => candidate.id === "negative-test");
      if (step?.timer === undefined) throw new Error("timed step");
      hand.wait(step.timer.minimumSeconds);
      const running = timerStatus(step, state.steps["negative-test"], hand.context().now, "device1");
      expect(running).toMatchObject({ kind: "running", minimumMet: true });
      expect(running).not.toHaveProperty("startedElsewhere");
    });

    it(`assembly.${generation}: completed, it is a finished list with every step done or skipped, its timers measured, and no open step`, () => {
      const { hand } = reopenedAssembly(generation, 61, as010);
      const content = contentOf(hand);
      for (const stepId of assemblySteps(hand.definition, 24, 28)) hand.complete(stepId);
      returnAndConfirm(hand);
      for (const stepId of assemblySteps(hand.definition, 29, 30)) hand.complete(stepId);
      finish(hand);
      const events = hand.events();
      expectAsShown(events, content);
      const state = folded(events);
      expect(state.status).toBe("completed");
      expect(runOutcome(hand.definition, content.text, state)).toEqual({ kind: "completed" });
      expect(progress(hand.definition, state).pending).toBe(0);
      expect(staleSteps(hand.definition, content.text, state)).toEqual([]);
      expect(stepsToReverify(hand.definition, state)).toEqual([]);
      // Rule 7.6: each timer's start is in the log, from the clock that ended it.
      for (const stepId of ["negative-test", "positive-test", "prebreathe"]) {
        const timed = state.steps[stepId];
        expect(timed).not.toHaveProperty("timerUnmeasured");
        expect(timerRanSeconds(timed)).toBeGreaterThanOrEqual(timed?.timer?.minimumSeconds ?? Number.POSITIVE_INFINITY);
      }
      // A remark another device adds makes the log one of two devices, so the commands are asked
      // about every entry. None is refused: what 0.1.0 left out is told by its device id.
      const elsewhere = handOf(reopenedAssembly(generation, 61, as010).driven, events, "device2", 62, (event) => event);
      elsewhere.run((c) => addNote(elsewhere.definition, elsewhere.state(), { text: "read on the tablet" }, c));
      expect(runConflicts(elsewhere.events(), content)).toEqual([]);
      expect(folded(elsewhere.events()).anomalies).toEqual([]);
    });

    it(`assembly.${generation}: gone on with in this build after an update, its older entries still stand and the run finishes`, () => {
      const { driven, hand } = reopenedAssembly(generation, 63, as010);
      const updated = handOf(driven, hand.events(), "device1", 64, (event) => event);
      for (const stepId of assemblySteps(hand.definition, 24, 28)) updated.complete(stepId);
      // A reset this build records takes the steps 0.1.0 recorded along with it.
      updated.run((c) => reopenStep(updated.definition, updated.state(), { stepId: "calibrate" }, c));
      expect(updated.state().steps["water-trap-tubes"]?.status).toBe("pending");
      for (const stepId of assemblySteps(hand.definition, 13, 28)) updated.complete(stepId);
      returnAndConfirm(updated);
      for (const stepId of assemblySteps(hand.definition, 29, 30)) updated.complete(stepId);
      finish(updated);
      expect(updated.events().some((event) => "knownResets" in event)).toBe(true);
      expect(updated.state()).toMatchObject({ status: "completed", anomalies: [] });
      expect(updated.state().steps["calibrate"]?.resetIds).toHaveLength(3);
      expect(runConflicts(updated.events(), contentOf(updated))).toEqual([]);
    });
  }
});

describe("rules 4.13 and 5.17: runs 0.1.0 recorded on two devices still clash", () => {
  /** Two devices that both held the run through step 28, each going on by itself. */
  function apart(generation: UnitGeneration, seed: number, record: (event: RunEvent) => RunEvent = as010) {
    const { driven, hand } = reopenedAssembly(generation, seed, record);
    for (const stepId of assemblySteps(hand.definition, 24, 28)) hand.complete(stepId);
    const a = handOf(driven, hand.events(), "device1", seed + 1, record);
    const b = handOf(driven, hand.events(), "device2", seed + 2, record);
    const union = () => [...new Map([...a.events(), ...b.events()].map((event) => [event.id, event])).values()];
    return { a, b, union, content: contentOf(hand) };
  }

  for (const generation of UNIT_GENERATIONS) {
    it(`assembly.${generation}: an entry of the device that did not hear of the other's reopening is not applied`, () => {
      const { a, b, union, content } = apart(generation, 70);
      const reset = a.run((c) => reopenStep(a.definition, a.state(), { stepId: "calibrate" }, c));
      b.wait(60);
      const late = b.complete("computer-gases");
      expect(late.hlc > reset.hlc).toBe(true);
      const state = folded(union());
      expect(state.steps["computer-gases"]?.status).toBe("pending");
      expect(state.anomalies).toEqual([{ eventId: late.id, reason: "reset-unknown" }]);
      expect(runConflicts(union(), content)).toEqual([{ eventId: late.id, kind: "anomaly", reason: "reset-unknown" }]);
      // 0.1.0 showed it as done, which is what the rule is there to end.
      expect(shownBy010(union()).steps["computer-gases"]?.status).toBe("completed");
    });

    it(`assembly.${generation}: a redo after the device's own reopening is not applied while another device's sorts before it`, () => {
      const { a, b, union, content } = apart(generation, 73);
      b.run((c) => reopenStep(b.definition, b.state(), { stepId: "oxygen-flush" }, c));
      a.wait(60);
      a.run((c) => reopenStep(a.definition, a.state(), { stepId: "calibrate" }, c));
      const redo = a.complete("oxygen-flush");
      // On its own device it stands; beside the other's reopening it cannot say that it saw it.
      expect(a.state().steps["oxygen-flush"]?.status).toBe("completed");
      expect(runConflicts(a.events(), content)).toEqual([]);
      const state = folded(union());
      expect(state.steps["oxygen-flush"]?.status).toBe("pending");
      expect(runConflicts(union(), content)).toContainEqual({ eventId: redo.id, kind: "anomaly", reason: "reset-unknown" });
    });

    it(`assembly.${generation}: taken over from another device after its reopening, it reads as a clash, since 0.1.0 did not record what it had received`, () => {
      const { a, b, union, content } = apart(generation, 76);
      a.run((c) => reopenStep(a.definition, a.state(), { stepId: "calibrate" }, c));
      const taken = handOf(reopenedAssembly(generation, 76, as010).driven, a.events(), "device2", 79, as010);
      // The engine that recorded it held the reopening, and this build cannot tell. The redo is
      // refused by the fold from its first entry on.
      const redo = taken.run((c) => completeStep(taken.definition, taken.state(), { stepId: "oxygen-flush", values: {}, cellsByPosition: {} }, c));
      expect(taken.state().steps["oxygen-flush"]?.status).toBe("pending");
      expect(runConflicts(taken.events(), content)).toEqual([{ eventId: redo.id, kind: "anomaly", reason: "reset-unknown" }]);
      expect(union().length).toBe(b.events().length + 1);
      // The same take-over in this build names the reopening, and stands.
      const now = handOf(reopenedAssembly(generation, 76, as010).driven, a.events(), "device2", 80, (event) => event);
      now.run((c) => completeStep(now.definition, now.state(), { stepId: "oxygen-flush", values: {}, cellsByPosition: {} }, c));
      expect(now.state().steps["oxygen-flush"]?.status).toBe("completed");
      expect(runConflicts(now.events(), content)).toEqual([]);
    });

    it(`assembly.${generation}: a copy that lacks one of the device's own reopenings cannot tell from the entry; the commands refuse the redo`, () => {
      const { hand } = reopenedAssembly(generation, 82, as010);
      const reset = hand.events().filter((event) => event.type === "step.reopened").at(-1);
      const part = hand.events().filter((event) => event !== reset);
      expect(folded(part).anomalies).toEqual([]);
      const refused = runConflicts(part, contentOf(hand));
      expect(refused[0]).toMatchObject({ kind: "refused", code: "already-completed" });
      expect(runConflicts([...part, ...(reset === undefined ? [] : [reset])], contentOf(hand))).toEqual([]);
    });
  }
});
