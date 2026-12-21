/**
 * Runs that version 0.1.0 recorded (documentation/engine.md rules 4.13 and 5.17). 0.1.0 is
 * released, and nothing in its entries says what its device held (`after`). What it recorded on one
 * device must read in this build exactly as it read there, and what two devices recorded shows as a
 * clash, since nothing says that either had the other's entries.
 */
import { describe, expect, it } from "vitest";
import { UNIT_GENERATIONS, getChecklistText } from "../checklists";
import type { UnitGeneration } from "../checklists/types";
import { addNote, reopenStep, skipStep } from "./commands";
import { runConflicts, runStanding } from "./conflicts";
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

function folded(events: readonly RunEvent[]): RunState {
  const state = foldRun(events);
  if (state === null) throw new Error("no run");
  return state;
}

/** The run reads as 0.1.0 showed it, and nothing in it clashes, asked with the content or without. */
function expectAsShown(events: readonly RunEvent[], content: ConflictContent): void {
  const state = folded(events);
  expect(state.anomalies).toEqual([]);
  // The heads are the split log's in one and this one's in the other; no view reads them.
  expect({ ...state, heads: [] }).toEqual({ ...shownBy010(events), heads: [] });
  expect(runConflicts(events, content)).toEqual([]);
  expect(runConflicts(events)).toEqual([]);
  // Order never matters (rule 3.3).
  expect(folded([...events].reverse())).toEqual(state);
}

describe("rule 4.13: a run version 0.1.0 recorded on one device reads as 0.1.0 showed it", () => {
  for (const generation of UNIT_GENERATIONS) {
    it(`assembly.${generation}: in progress, with steps 14 and then 13 reopened, later steps done again, confirmations, and a timer running`, () => {
      const { hand, confirmed } = reopenedAssembly(generation, 60, as010);
      const events = hand.events();
      const content = contentOf(hand);
      // The log has the shape 0.1.0 wrote: reopenings that take other steps along, entries of every
      // kind after them, and nothing that says what came before.
      expect(events.filter((event) => "after" in event)).toEqual([]);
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
      expect(state.steps["calibrate"]).toMatchObject({ completions: 3 });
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
      // A remark another device adds names them all, and changes nothing.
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
      // The first entry of this build names every one of 0.1.0's, and the rest name the one before.
      expect(updated.events()[hand.events().length]?.after).toEqual(hand.events().map((event) => event.id));
      expect(updated.state()).toMatchObject({ status: "completed", anomalies: [] });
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

  const standing = (events: readonly RunEvent[], content: ConflictContent) => runStanding(events, content).kind;

  for (const generation of UNIT_GENERATIONS) {
    it(`assembly.${generation}: an entry of the device that did not hear of the other's reopening clashes with it`, () => {
      const { a, b, union, content } = apart(generation, 70);
      const reset = a.run((c) => reopenStep(a.definition, a.state(), { stepId: "calibrate" }, c));
      b.wait(60);
      const late = b.complete("computer-gases");
      expect(late.hlc > reset.hlc).toBe(true);
      const conflicts = runConflicts(union(), content);
      expect(conflicts).toMatchObject([{ eventId: late.id, kind: "unseen" }]);
      expect(conflicts[0]?.kind === "unseen" ? conflicts[0].unseenIds : []).toContain(reset.id);
      expect(standing(union(), content)).toBe("conflict");
    });

    it(`assembly.${generation}: taken over from another device whole, it reads as a clash too, since 0.1.0 did not record what it had received; in this build it is none`, () => {
      const { a, content } = apart(generation, 76);
      a.run((c) => reopenStep(a.definition, a.state(), { stepId: "calibrate" }, c));
      const { driven } = reopenedAssembly(generation, 76, as010);
      const taken = handOf(driven, a.events(), "device2", 79, as010);
      const redo = taken.complete("oxygen-flush");
      expect(runConflicts(taken.events(), content)).toMatchObject([{ eventId: redo.id, kind: "unseen" }]);
      expect(standing(taken.events(), content)).toBe("conflict");
      const now = handOf(driven, a.events(), "device2", 80, (event) => event);
      now.complete("oxygen-flush");
      expect(standing(now.events(), content)).toBe("clear");
    });

    it(`assembly.${generation}: a copy that lacks one of the device's own entries cannot tell from the others; the commands refuse what does not follow`, () => {
      const { hand } = reopenedAssembly(generation, 82, as010);
      const content = contentOf(hand);
      const reset = hand.events().filter((event) => event.type === "step.reopened").at(-1);
      const part = hand.events().filter((event) => event !== reset);
      expect(folded(part).anomalies).toEqual([]);
      expect(runConflicts(part, content)[0]).toMatchObject({ kind: "refused", code: "already-completed" });
      expect(standing(part, content)).toBe("incomplete");
      expect(standing(hand.events(), content)).toBe("clear");
      // Gone on with here from such a part, it clashes once the entry it lacked arrives.
      const { driven } = reopenedAssembly(generation, 82, as010);
      const other = handOf(driven, hand.events().slice(0, 5), "device2", 83, (event) => event);
      other.run((c) => addNote(other.definition, other.state(), { text: "n" }, c));
      const skipped = other.run((c) => skipStep(other.definition, other.state(), { stepId: "calibrate", reason: "test" }, c));
      expect(runConflicts([...hand.events(), ...other.events().slice(5)], content)).toContainEqual(expect.objectContaining({ eventId: skipped.id, kind: "unseen" }));
    });
  }
});
