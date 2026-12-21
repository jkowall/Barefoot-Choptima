import { describe, expect, it } from "vitest";
import { CHECKLISTS, UNIT_GENERATIONS, getChecklist, getChecklistText } from "../checklists";
import type { UnitGeneration } from "../checklists/types";
import { checkDefinition } from "./content";
import { runLinearity } from "./cells/readings";
import { completeRun, completeStep, reopenStep, reverifyStep, skipStep, startTimer } from "./commands";
import type { CommandResult } from "./commands";
import { foldRun } from "./fold";
import { nextHlc, parseHlc } from "./hlc";
import { uuidv7 } from "./ids";
import type { RunEvent } from "./types";
import type { FieldInput } from "./values";
import { DEFAULT_THRESHOLDS, continueRun, driveRun } from "./testing/realRuns";
import type { DrivenRun, RunContinuation } from "./testing/realRuns";
import { outstandingSteps, progress, reverificationKind, runOutcome, stepsToReverify } from "./views";

describe("real content: a full Assembly run through the commands", () => {
  for (const generation of UNIT_GENERATIONS) {
    it(`assembly.${generation}: every step one at a time, the three timed steps run to their minimum, then completeRun`, () => {
      const run = driveRun({ kind: "assembly", generation, seed: generation === "gen1" ? 1 : 2, startSeconds: 0 });
      const { definition, state } = run;
      const text = getChecklistText(definition.id, "original");
      if (text === undefined) throw new Error("text");

      expect(state.status).toBe("completed");
      expect(state.anomalies).toEqual([]);
      expect(outstandingSteps(definition, state)).toEqual([]);
      expect(runOutcome(definition, text, state)).toEqual({ kind: "completed" });
      const counts = progress(definition, state);
      expect(counts.pending).toBe(0);
      expect(counts.skipped).toBe(0);
      expect(state.linearityThresholds).toEqual(DEFAULT_THRESHOLDS);

      const timed = definition.sections.flatMap((section) => section.steps).filter((step) => step.timer !== undefined);
      expect(timed.map((step) => step.id)).toEqual(["negative-test", "positive-test", "prebreathe"]);
      for (const step of timed) {
        const timer = state.steps[step.id]?.timer;
        expect(timer).toBeDefined();
        expect(timer?.override).toBeUndefined();
        expect(timer?.minimumSeconds).toBe(step.timer?.minimumSeconds);
      }
      expect(run.commands.filter((name) => name === "startTimer")).toHaveLength(3);
      // No bulk completion: one completeStep per completed step.
      expect(run.commands.filter((name) => name === "completeStep")).toHaveLength(counts.completed);

      // The default readings are vector L1 with the analyzed oxygen at 99.5%: no flag.
      const check = runLinearity(definition, state, DEFAULT_THRESHOLDS);
      expect(check.ratios.map((ratio) => ratio.position)).toEqual(["1", "2", "3C"]);
      expect(check.notMeasured).toEqual([]);
      expect(check.oxygenFraction).toEqual({ value: 0.995, origin: "analyzed" });
      expect(check.flags).toEqual([]);
    });
  }

  it("a timed step finished early records the override reason in the log (rule 7.3)", () => {
    const run = driveRun({ kind: "assembly", generation: "gen2", seed: 3, startSeconds: 0, earlyFinish: { "negative-test": "seal checked twice already" } });
    expect(run.state.steps["negative-test"]?.timer?.override).toEqual({ reason: "seal checked twice already" });
  });
});

describe("real content: which completed steps a return after a gap lists in Assembly", () => {
  // The owner's decision of 20 December 2026: the pressure tests (24, 25) are rechecked only while
  // step 26 is pending, so a repeat keeps the official order with the oxygen still closed, and the
  // prebreathe (28) is not rechecked. Steps 14 and 22 are rechecked for the whole run.
  const listedWhenPausedBefore = (generation: UnitGeneration, stepId: string): readonly string[] => {
    const run = driveRun({ kind: "assembly", generation, seed: 4, startSeconds: 0, pauseBefore: stepId });
    expect(run.state.status).toBe("active");
    expect(run.commands.at(-1)).toBe("resumeRun");
    return stepsToReverify(run.definition, run.state);
  };

  for (const generation of UNIT_GENERATIONS) {
    it(`assembly.${generation}: both pressure tests before step 26, neither after it, and never the prebreathe`, () => {
      expect(listedWhenPausedBefore(generation, "oxygen-on")).toEqual(["positive-test", "negative-test", "oxygen-supply", "calibrate"]);
      expect(listedWhenPausedBefore(generation, "leak-down")).toEqual(["oxygen-supply", "calibrate"]);
      expect(listedWhenPausedBefore(generation, "computer-gases")).toEqual(["oxygen-supply", "calibrate"]);
      // A listed pressure test is reopened and run again, never confirmed.
      const definition = getChecklist("assembly", generation);
      expect(reverificationKind(definition, "negative-test")).toBe("run-again");
      expect(reverificationKind(definition, "positive-test")).toBe("run-again");
    });
  }
});

/** Completes one step of a continued run with its default values, or the values given. */
function completeIn(run: RunContinuation, stepId: string, values?: Readonly<Record<string, FieldInput>>) {
  return run.run((c) => completeStep(run.definition, run.state(), { stepId, values: values ?? run.defaults(stepId), cellsByPosition: {} }, c));
}

function reopenIn(run: RunContinuation, stepId: string): RunEvent {
  const result = run.run((c) => reopenStep(run.definition, run.state(), { stepId }, c));
  if (!result.ok) throw new Error(`reopen rejected: ${result.error.code}`);
  return result.value;
}

const SEQUENCE = ["oxygen-flush", "calibrate", "cells-in-oxygen"];

function must(result: CommandResult): RunEvent {
  if (!result.ok) throw new Error(`expected ok, got ${JSON.stringify(result.error)}`);
  return result.value;
}

function assemblyText(generation: UnitGeneration) {
  const text = getChecklistText(getChecklist("assembly", generation).id, "original");
  if (text === undefined) throw new Error("text");
  return text;
}

/** Every Assembly step after step 15, in list order: the steps a reopening of step 13 or 14 can take along. */
function stepIdsAfterSequence(generation: UnitGeneration): readonly string[] {
  const ids = getChecklist("assembly", generation).sections.flatMap((section) => section.steps.map((step) => step.id));
  return ids.slice(ids.indexOf("cells-in-oxygen") + 1);
}

describe("real content: Assembly's calibration sequence, steps 13 to 15 (rule 8.7)", () => {
  for (const generation of UNIT_GENERATIONS) {
    it(`assembly.${generation}: a reopen of step 14 after a gap reopens 13 and 15 too, in one event`, () => {
      const run = continueRun(driveRun({ kind: "assembly", generation, seed: 10, startSeconds: 0, pauseBefore: "water-trap-tubes" }), 10);
      expect(stepsToReverify(run.definition, run.state())).toEqual(["calibrate"]);
      expect(reverificationKind(run.definition, "calibrate")).toBe("confirm");
      const before = run.events().length;
      const event = reopenIn(run, "calibrate");
      expect(run.events()).toHaveLength(before + 1);
      const after = stepIdsAfterSequence(generation);
      expect(event).toMatchObject({ type: "step.reopened", stepId: "calibrate", alsoReopened: ["oxygen-flush", "cells-in-oxygen", ...after] });
      const state = run.state();
      for (const stepId of SEQUENCE) {
        expect(state.steps[stepId]).toEqual({ status: "pending", values: {}, changedHlc: event.hlc, completions: 1, resetIds: [event.id] });
      }
      // The later steps were pending: they are named too, and stay pending with nothing recorded.
      for (const stepId of after) expect(state.steps[stepId]).toEqual({ status: "pending", values: {}, changedHlc: event.hlc, completions: 0, resetIds: [event.id] });
      expect(stepsToReverify(run.definition, state)).toEqual([]);
    });

    it(`assembly.${generation}: step 14 cannot complete before 13, nor step 15 before 14`, () => {
      const run = continueRun(driveRun({ kind: "assembly", generation, seed: 11, startSeconds: 0, pauseBefore: "water-trap-tubes" }), 11);
      reopenIn(run, "calibrate");
      expect(completeIn(run, "calibrate")).toEqual({ ok: false, error: { code: "earlier-step-pending", stepId: "calibrate", earlierStepId: "oxygen-flush" } });
      expect(completeIn(run, "cells-in-oxygen")).toEqual({ ok: false, error: { code: "earlier-step-pending", stepId: "cells-in-oxygen", earlierStepId: "oxygen-flush" } });
      expect(completeIn(run, "oxygen-flush").ok).toBe(true);
      expect(completeIn(run, "cells-in-oxygen")).toEqual({ ok: false, error: { code: "earlier-step-pending", stepId: "cells-in-oxygen", earlierStepId: "calibrate" } });
      expect(completeIn(run, "calibrate").ok).toBe(true);
      expect(completeIn(run, "cells-in-oxygen").ok).toBe(true);
      expect(SEQUENCE.map((stepId) => run.state().steps[stepId]?.completions)).toEqual([2, 2, 2]);

      // The same order holds on the first pass, with no gap.
      const fresh = continueRun(driveRun({ kind: "assembly", generation, seed: 12, startSeconds: 0, stopBefore: "oxygen-flush" }), 12);
      expect(completeIn(fresh, "cells-in-oxygen")).toEqual({ ok: false, error: { code: "earlier-step-pending", stepId: "cells-in-oxygen", earlierStepId: "oxygen-flush" } });
      expect(completeIn(fresh, "oxygen-flush").ok).toBe(true);
      expect(completeIn(fresh, "cells-in-oxygen")).toEqual({ ok: false, error: { code: "earlier-step-pending", stepId: "cells-in-oxygen", earlierStepId: "calibrate" } });
    });

    it(`assembly.${generation}: a reopen of step 13 takes 14 and 15 along, done or pending`, () => {
      // Paused before step 15: steps 13 and 14 are listed, 15 is pending.
      const after = stepIdsAfterSequence(generation);
      const paused = continueRun(driveRun({ kind: "assembly", generation, seed: 13, startSeconds: 0, pauseBefore: "cells-in-oxygen" }), 13);
      expect(stepsToReverify(paused.definition, paused.state())).toEqual(["calibrate", "oxygen-flush"]);
      expect(reopenIn(paused, "oxygen-flush")).toMatchObject({ stepId: "oxygen-flush", alsoReopened: ["calibrate", "cells-in-oxygen", ...after] });
      expect(stepsToReverify(paused.definition, paused.state())).toEqual([]);
      // With all three done, reopening step 13 reopens all three.
      const done = continueRun(driveRun({ kind: "assembly", generation, seed: 14, startSeconds: 0, stopBefore: "water-trap-tubes" }), 14);
      expect(reopenIn(done, "oxygen-flush")).toMatchObject({ stepId: "oxygen-flush", alsoReopened: ["calibrate", "cells-in-oxygen", ...after] });
    });

    it(`assembly.${generation}: reopening step 15 alone reopens only it, with the event shape from before`, () => {
      const run = continueRun(driveRun({ kind: "assembly", generation, seed: 15, startSeconds: 0, stopBefore: "water-trap-tubes" }), 15);
      const event = reopenIn(run, "cells-in-oxygen");
      expect(event).not.toHaveProperty("alsoReopened");
      expect(run.state().steps["calibrate"]?.status).toBe("completed");
      expect(run.state().steps["oxygen-flush"]?.status).toBe("completed");
      expect(completeIn(run, "cells-in-oxygen").ok).toBe(true);
    });
  }
});

/** Assembly's step ids in list order, from the official number `from` to `to`. */
function stepIdsBetween(generation: UnitGeneration, from: number, to: number): readonly string[] {
  return getChecklist("assembly", generation)
    .sections.flatMap((section) => section.steps)
    .filter((step) => step.officialNumber !== null && step.officialNumber >= from && step.officialNumber <= to)
    .map((step) => step.id);
}

describe("real content: reopening calibration late reopens the later steps too (rule 8.7, owner's decision of 20 December 2026)", () => {
  for (const generation of UNIT_GENERATIONS) {
    it(`assembly.${generation}: declares it, so the engine names no step itself`, () => {
      const definition = getChecklist("assembly", generation);
      expect(definition.redoReopensLaterSteps).toBe(true);
      expect(definition.structureVersion).toBe(6);
    });

    it(`assembly.${generation}: a reopening of step 14 with steps 16 to 28 done returns them all to pending in one event, in list order`, () => {
      const run = continueRun(driveRun({ kind: "assembly", generation, seed: 30, startSeconds: 0, stopBefore: "computer-gases" }), 30);
      const later = stepIdsBetween(generation, 16, 28);
      expect(later).toHaveLength(13);
      for (const stepId of later) expect(run.state().steps[stepId]?.status).toBe("completed");
      const before = run.events().length;
      const event = reopenIn(run, "calibrate");
      expect(run.events()).toHaveLength(before + 1);
      expect(event).toMatchObject({ type: "step.reopened", stepId: "calibrate", alsoReopened: ["oxygen-flush", "cells-in-oxygen", ...stepIdsAfterSequence(generation)] });
      const state = run.state();
      for (const stepId of [...SEQUENCE, ...later]) {
        expect(state.steps[stepId]).toEqual({ status: "pending", values: {}, changedHlc: event.hlc, completions: 1, resetIds: [event.id] });
      }
      // Steps 29 and 30 were never done: named, and still pending with nothing recorded. Steps 1 to
      // 12 come before the sequence: untouched.
      for (const stepId of stepIdsBetween(generation, 29, 30)) expect(state.steps[stepId]).toEqual({ status: "pending", values: {}, changedHlc: event.hlc, completions: 0, resetIds: [event.id] });
      for (const stepId of stepIdsBetween(generation, 1, 12)) expect(state.steps[stepId]?.status).toBe("completed");
      // The run then goes on from step 13, in order.
      expect(completeIn(run, "calibrate")).toEqual({ ok: false, error: { code: "earlier-step-pending", stepId: "calibrate", earlierStepId: "oxygen-flush" } });
    });

    it(`assembly.${generation}: a reopening of step 13 with every step done takes 14, 15, and 16 to 30 along; a skipped later step is named too`, () => {
      const run = continueRun(
        driveRun({ kind: "assembly", generation, seed: 31, startSeconds: 0, skip: { "leak-down": "no second gauge today" }, end: "none" }),
        31,
      );
      expect(run.state().steps["leak-down"]?.status).toBe("skipped");
      const event = reopenIn(run, "oxygen-flush");
      expect(event).toMatchObject({ stepId: "oxygen-flush", alsoReopened: ["calibrate", "cells-in-oxygen", ...stepIdsBetween(generation, 16, 30)] });
      expect(run.state().steps["leak-down"]).toEqual({ status: "pending", values: {}, changedHlc: event.hlc, completions: 0, resetIds: [event.id] });
    });

    it(`assembly.${generation}: a pending later step is named too, done steps and pending ones in one list order`, () => {
      // Steps 16 and 17 done, 18 onwards pending.
      const run = continueRun(driveRun({ kind: "assembly", generation, seed: 32, startSeconds: 0, stopBefore: "inspect-loop-parts" }), 32);
      const after = stepIdsAfterSequence(generation);
      expect(after.slice(0, 2)).toEqual(["water-trap-tubes", "mount-canister"]);
      expect(reopenIn(run, "calibrate")).toMatchObject({ alsoReopened: ["oxygen-flush", "cells-in-oxygen", ...after] });
    });

    it(`assembly.${generation}: a prebreathe timer running when step 14 is reopened stops, so the prebreathe starts again after reassembly`, () => {
      const run = continueRun(driveRun({ kind: "assembly", generation, seed: 33, startSeconds: 0, stopBefore: "prebreathe" }), 33);
      const started = run.run((c) => startTimer(run.definition, run.state(), { stepId: "prebreathe" }, c));
      expect(started.ok).toBe(true);
      expect(run.state().steps["prebreathe"]?.timerStartedAt).toBeDefined();
      const event = reopenIn(run, "calibrate");
      expect(event.type === "step.reopened" ? event.alsoReopened : undefined).toContain("prebreathe");
      expect(run.state().steps["prebreathe"]).toEqual({ status: "pending", values: {}, changedHlc: event.hlc, completions: 0, resetIds: [event.id] });
    });

    it(`assembly.${generation}: after a reopening of step 14, step 16 and the prebreathe wait for steps 13 to 15`, () => {
      const run = continueRun(driveRun({ kind: "assembly", generation, seed: 38, startSeconds: 0, stopBefore: "prebreathe" }), 38);
      reopenIn(run, "calibrate");
      expect(completeIn(run, "water-trap-tubes")).toEqual({ ok: false, error: { code: "earlier-step-pending", stepId: "water-trap-tubes", earlierStepId: "oxygen-flush" } });
      expect(run.run((c) => startTimer(run.definition, run.state(), { stepId: "prebreathe" }, c))).toEqual({
        ok: false,
        error: { code: "earlier-step-pending", stepId: "prebreathe", earlierStepId: "oxygen-flush" },
      });
      for (const stepId of SEQUENCE) expect(completeIn(run, stepId).ok).toBe(true);
      expect(completeIn(run, "water-trap-tubes").ok).toBe(true);
    });

    it(`assembly.${generation}: step 15 reopens alone, whatever is done after it`, () => {
      const run = continueRun(driveRun({ kind: "assembly", generation, seed: 34, startSeconds: 0, end: "none" }), 34);
      const event = reopenIn(run, "cells-in-oxygen");
      expect(event).not.toHaveProperty("alsoReopened");
      for (const stepId of [...stepIdsBetween(generation, 13, 14), ...stepIdsBetween(generation, 16, 30)]) {
        expect(run.state().steps[stepId]?.status).toBe("completed");
      }
      // A step after the sequence reopens alone too.
      expect(reopenIn(run, "mount-canister")).not.toHaveProperty("alsoReopened");
    });

    it(`assembly.${generation}: confirming step 14 in the recheck after a gap reopens nothing`, () => {
      const run = continueRun(driveRun({ kind: "assembly", generation, seed: 35, startSeconds: 0, pauseBefore: "computer-gases" }), 35);
      expect(stepsToReverify(run.definition, run.state())).toEqual(["oxygen-supply", "calibrate"]);
      const result = run.run((c) => reverifyStep(run.definition, run.state(), { stepId: "calibrate" }, c));
      expect(result.ok && result.value.type).toBe("step.reverified");
      expect(result.ok ? result.value : undefined).not.toHaveProperty("alsoReopened");
      for (const stepId of stepIdsBetween(generation, 1, 28)) expect(run.state().steps[stepId]?.status).toBe("completed");
      expect(stepsToReverify(run.definition, run.state())).toEqual(["oxygen-supply"]);
    });

    it(`assembly.${generation}: after a gap, reopening step 14 instead takes the later steps along and clears the recheck`, () => {
      const run = continueRun(driveRun({ kind: "assembly", generation, seed: 36, startSeconds: 0, pauseBefore: "computer-gases" }), 36);
      expect(reopenIn(run, "calibrate")).toMatchObject({ alsoReopened: ["oxygen-flush", "cells-in-oxygen", ...stepIdsAfterSequence(generation)] });
      expect(stepsToReverify(run.definition, run.state())).toEqual([]);
    });

    it(`assembly.${generation}: an older event that named only steps 13 and 15 folds to the same state as before`, () => {
      const driven = driveRun({ kind: "assembly", generation, seed: 37, startSeconds: 0, stopBefore: "computer-gases" });
      const run = continueRun(driven, 37);
      const fresh = reopenIn(run, "calibrate");
      if (fresh.type !== "step.reopened") throw new Error("type");
      // The same event as an older build wrote it: the sequence only.
      const older: RunEvent = { ...fresh, alsoReopened: ["oxygen-flush", "cells-in-oxygen"] };
      const state = foldRun([...driven.events, older]);
      // Rule 4.13: the event carries alsoReopened, so it is a reset of the steps it names.
      for (const stepId of SEQUENCE) expect(state?.steps[stepId]).toEqual({ status: "pending", values: {}, changedHlc: fresh.hlc, completions: 1, resetIds: [fresh.id] });
      for (const stepId of stepIdsBetween(generation, 16, 28)) {
        expect(state?.steps[stepId]).toEqual(driven.state.steps[stepId]);
        expect(state?.steps[stepId]?.status).toBe("completed");
      }
    });
  }
});

/**
 * One device's copy of a run, with its own device id and its own wall clock, for rule 4.13. Each
 * command stamps with `nextHlc` on the copy's latest stamp, five seconds of its clock after the
 * last, so a copy whose clock is behind still stamps after everything it holds.
 */
interface Copy extends RunContinuation {
  /** Takes in events from another copy, as a merge does; ones it already holds are left as they are. */
  readonly receive: (events: readonly RunEvent[]) => void;
  /** Moves this copy's wall clock to `ms`. */
  readonly setClock: (ms: number) => void;
}

function copyOf(driven: DrivenRun, deviceId: string, seed: number, clockMs: number): Copy {
  const events: RunEvent[] = [...driven.events];
  const defaults = continueRun(driven, seed).defaults;
  let ms = clockMs;
  let sequence = 0;
  const state = () => {
    const folded = foldRun(events);
    if (folded === null) throw new Error("no run");
    return folded;
  };
  const context = () => {
    const hlc = nextHlc(state().lastHlc, ms, deviceId);
    const id = uuidv7(ms, Uint8Array.from([0, 0, 0, 0, 0, 2, seed % 256, 0, Math.floor(sequence / 256) % 256, sequence % 256]));
    if (!hlc.ok || !id.ok) throw new Error("context");
    return { now: new Date(ms).toISOString(), hlc: hlc.value, newId: id.value, idleGapThresholdSeconds: 7200 };
  };
  return {
    definition: driven.definition,
    events: () => events,
    state,
    context,
    run: (command) => {
      ms += 5000;
      sequence += 1;
      const result = command(context());
      if (result.ok) events.push(result.value);
      return result;
    },
    defaults,
    receive: (more) => {
      const held = new Set(events.map((event) => event.id));
      events.push(...more.filter((event) => !held.has(event.id)));
    },
    setClock: (next) => {
      ms = next;
    },
  };
}

/** The latest stamp's milliseconds in a driven run. */
function lastMs(driven: DrivenRun): number {
  const parsed = parseHlc(driven.state.lastHlc);
  if (!parsed.ok) throw new Error("stamp");
  return parsed.value.ms;
}

/** Both copies' events, merged. */
function merged(...copies: readonly Copy[]) {
  const state = foldRun(copies.flatMap((copy) => copy.events()));
  if (state === null) throw new Error("fold");
  return state;
}

const anomaliesOf = (state: { readonly anomalies: readonly { readonly eventId: string; readonly reason: string }[] }) => state.anomalies.map((anomaly) => [anomaly.eventId, anomaly.reason]);

describe("real content: a reopening of step 13 or 14 holds across devices (rule 4.13)", () => {
  for (const generation of UNIT_GENERATIONS) {
    it(`assembly.${generation}: entries for steps 13 to 30 name the resets they had seen; steps 1 to 12 carry nothing`, () => {
      const run = driveRun({ kind: "assembly", generation, seed: 40, startSeconds: 0 });
      const before = new Set(stepIdsBetween(generation, 1, 12));
      for (const event of run.events) {
        if (event.type !== "step.completed" && event.type !== "timer.started") continue;
        if (before.has(event.stepId)) expect(event).not.toHaveProperty("knownResets");
        else expect(event.knownResets).toEqual([]);
      }
      expect(run.state.anomalies).toEqual([]);
      // No other list declares a redo sequence, so none of its events changes.
      for (const kind of ["survival", "preflight", "postDive"] as const) {
        const other = driveRun({ kind, generation, seed: 41, startSeconds: 0 });
        expect(other.events.filter((event) => "knownResets" in event)).toEqual([]);
      }
    });

    it(`assembly.${generation}: a step completed on a device that had not seen the reopening of step 14, and the run completed there, do not stand`, () => {
      const driven = driveRun({ kind: "assembly", generation, seed: 42, startSeconds: 0, stopBefore: "computer-gases" });
      const a = copyOf(driven, "devicea", 42, lastMs(driven) + 60_000);
      const b = copyOf(driven, "deviceb", 43, lastMs(driven) + 120_000);
      const reset = reopenIn(a, "calibrate");
      // Device B never hears of it, finishes the list, and completes the run, all stamped later.
      const late = [must(completeIn(b, "computer-gases")), must(completeIn(b, "bailout-regulators"))];
      must(b.run((c) => completeRun(b.definition, b.state(), { text: assemblyText(generation), linearityThresholds: DEFAULT_THRESHOLDS }, c)));
      expect(late.every((event) => event.hlc > reset.hlc)).toBe(true);

      const state = merged(a, b);
      expect(anomaliesOf(state)).toEqual(late.map((event) => [event.id, "reset-not-seen"]));
      for (const stepId of [...SEQUENCE, ...stepIdsAfterSequence(generation)]) expect(state.steps[stepId]?.status).toBe("pending");
      expect(state.status).toBe("completed");
      const outcome = runOutcome(a.definition, assemblyText(generation), state);
      expect(outcome.kind).toBe("completed-with-open-steps");
      expect(outcome.kind === "completed-with-open-steps" ? outcome.outstanding : []).toEqual([...SEQUENCE, ...stepIdsAfterSequence(generation)]);
      // Either device folds the same state once it holds both logs.
      b.receive(a.events());
      a.receive(b.events());
      expect(a.state()).toEqual(b.state());
    });

    it(`assembly.${generation}: a step completed before the reopening, and stamped before it, applies and is then reset`, () => {
      const driven = driveRun({ kind: "assembly", generation, seed: 44, startSeconds: 0, stopBefore: "computer-gases" });
      const a = copyOf(driven, "devicea", 44, lastMs(driven) + 120_000);
      const b = copyOf(driven, "deviceb", 45, lastMs(driven) + 60_000);
      const early = must(completeIn(b, "computer-gases"));
      const reset = reopenIn(a, "calibrate");
      expect(early.hlc < reset.hlc).toBe(true);
      const state = merged(a, b);
      expect(state.anomalies).toEqual([]);
      expect(state.steps["computer-gases"]).toEqual({ status: "pending", values: {}, changedHlc: reset.hlc, completions: 1, resetIds: [reset.id] });
    });

    it(`assembly.${generation}: a prebreathe timer started, then completed, on the unaware device does not stand`, () => {
      const driven = driveRun({ kind: "assembly", generation, seed: 46, startSeconds: 0, stopBefore: "prebreathe" });
      const a = copyOf(driven, "devicea", 46, lastMs(driven) + 60_000);
      const b = copyOf(driven, "deviceb", 47, lastMs(driven) + 120_000);
      reopenIn(a, "oxygen-flush");
      const timer = must(b.run((c) => startTimer(b.definition, b.state(), { stepId: "prebreathe" }, c)));
      b.setClock(lastMs(driven) + 120_000 + 1000 * 1000);
      const done = must(completeIn(b, "prebreathe"));
      expect(done.type === "step.completed" ? done.timer?.override : "missing").toBeUndefined();
      const state = merged(a, b);
      expect(anomaliesOf(state)).toEqual([
        [timer.id, "reset-not-seen"],
        [done.id, "reset-not-seen"],
      ]);
      expect(state.steps["prebreathe"]).toEqual({ status: "pending", values: {}, changedHlc: state.steps["oxygen-flush"]?.changedHlc, completions: 0, resetIds: state.steps["oxygen-flush"]?.resetIds });
    });

    it(`assembly.${generation}: a skip and a confirmation after a gap on the unaware device do not stand either`, () => {
      const driven = driveRun({ kind: "assembly", generation, seed: 48, startSeconds: 0, pauseBefore: "computer-gases" });
      const a = copyOf(driven, "devicea", 48, lastMs(driven) + 60_000);
      const b = copyOf(driven, "deviceb", 49, lastMs(driven) + 120_000);
      // Device A redoes the calibration and every step through 28.
      reopenIn(a, "calibrate");
      for (const stepId of [...SEQUENCE, ...stepIdsBetween(generation, 16, 28)]) {
        if (a.definition.sections.flatMap((section) => section.steps).find((step) => step.id === stepId)?.timer !== undefined) {
          must(a.run((c) => startTimer(a.definition, a.state(), { stepId }, c)));
          a.setClock(Date.parse(a.context().now) + 1000 * 1000);
        }
        must(completeIn(a, stepId));
      }
      // Device B confirms its own steps 22 and 14 from before the calibration after the gap, and
      // skips step 29.
      const confirmed = ["oxygen-supply", "calibrate"].map((stepId) => must(b.run((c) => reverifyStep(b.definition, b.state(), { stepId }, c))));
      const skipped = must(b.run((c) => skipStep(b.definition, b.state(), { stepId: "computer-gases", reason: "set on the boat" }, c)));
      for (const event of confirmed) expect(event).toMatchObject({ type: "step.reverified", knownResets: [] });
      const state = merged(a, b);
      expect(anomaliesOf(state)).toEqual([...confirmed, skipped].map((event) => [event.id, "reset-not-seen"]));
      // Step 22 stands with device A's completion from after the calibration, unconfirmed by B.
      expect(state.steps["oxygen-supply"]).toMatchObject({ status: "completed", completions: 2 });
      expect(state.steps["oxygen-supply"]?.resetIds).toHaveLength(1);
      expect(state.steps["oxygen-supply"]).not.toHaveProperty("reverifiedHlc");
      expect(state.steps["computer-gases"]?.status).toBe("pending");
    });

    it(`assembly.${generation}: two reopenings made apart both count, so a redo that saw one of them is refused, whichever sorts later`, () => {
      for (const [aOffset, bOffset] of [
        [60_000, 30_000],
        [30_000, 60_000],
      ] as const) {
        const driven = driveRun({ kind: "assembly", generation, seed: 50, startSeconds: 0, stopBefore: "computer-gases" });
        const a = copyOf(driven, "devicea", 50, lastMs(driven) + aOffset);
        const b = copyOf(driven, "deviceb", 51, lastMs(driven) + bOffset);
        const fromA = reopenIn(a, "calibrate");
        const fromB = reopenIn(b, "oxygen-flush");
        // Device A redoes step 13 well after both, having seen only its own reopening.
        a.setClock(lastMs(driven) + 600_000);
        const redo = must(completeIn(a, "oxygen-flush"));
        expect(redo).toMatchObject({ knownResets: [fromA.id] });
        expect(redo.hlc > fromA.hlc && redo.hlc > fromB.hlc).toBe(true);
        const state = merged(a, b);
        expect(anomaliesOf(state)).toEqual([[redo.id, "reset-not-seen"]]);
        const both = [fromA.id, fromB.id].sort();
        expect(state.steps["oxygen-flush"]).toMatchObject({ status: "pending", resetIds: both });
        // Once device A holds device B's reopening, its redo counts both and stands.
        a.receive(b.events());
        const aware = must(completeIn(a, "oxygen-flush"));
        expect(aware).toMatchObject({ knownResets: both });
        const after = merged(a, b);
        expect(after.steps["oxygen-flush"]).toMatchObject({ status: "completed", completions: 2, resetIds: both });
        expect(anomaliesOf(after)).toEqual([[redo.id, "reset-not-seen"]]);
      }
    });
  }
});

describe("real content: Survival's flush and calibration is redone after a gap, never confirmed (rules 8.4 and 8.5)", () => {
  for (const generation of UNIT_GENERATIONS) {
    it(`survival.${generation}: listed after a gap, refused a confirmation, and kept listed by a step.reverified event from another device`, () => {
      const run = continueRun(driveRun({ kind: "survival", generation, seed: 20, startSeconds: 0, pauseBefore: "preflight-next" }), 20);
      const definition = run.definition;
      expect(reverificationKind(definition, "oxygen-flush-and-calibration")).toBe("run-again");
      expect(reverificationKind(definition, "cylinder-contents")).toBe("confirm");
      expect(reverificationKind(definition, "valves-and-pressure-checks")).toBe("confirm");
      expect(stepsToReverify(definition, run.state())).toEqual(["oxygen-flush-and-calibration", "valves-and-pressure-checks", "cylinder-contents"]);
      expect(run.run((c) => reverifyStep(definition, run.state(), { stepId: "oxygen-flush-and-calibration" }, c))).toEqual({
        ok: false,
        error: { code: "must-run-again", stepId: "oxygen-flush-and-calibration" },
      });
      for (const stepId of ["valves-and-pressure-checks", "cylinder-contents"]) {
        expect(run.run((c) => reverifyStep(definition, run.state(), { stepId }, c)).ok).toBe(true);
      }
      expect(stepsToReverify(definition, run.state())).toEqual(["oxygen-flush-and-calibration"]);
      expect(completeIn(run, "preflight-next")).toEqual({ ok: false, error: { code: "reverification-outstanding", stepIds: ["oxygen-flush-and-calibration"] } });

      // Another device, or an older build, confirmed it. The event folds in, and changes nothing.
      const c = run.context();
      const forged: RunEvent = { id: c.newId, runId: run.state().runId, hlc: c.hlc.replace("device1", "otherdevice"), at: c.now, type: "step.reverified", stepId: "oxygen-flush-and-calibration" };
      const merged = foldRun([...run.events(), forged]);
      const reversed = foldRun([forged, ...[...run.events()].reverse()]);
      if (merged === null || reversed === null) throw new Error("fold");
      expect(merged.steps["oxygen-flush-and-calibration"]?.reverifiedHlc).toBe(forged.hlc);
      expect(stepsToReverify(definition, merged)).toEqual(["oxygen-flush-and-calibration"]);
      expect(reversed).toEqual(merged);
    });

    it(`survival.${generation}: reopened and done again with fresh readings, it leaves the list`, () => {
      const run = continueRun(driveRun({ kind: "survival", generation, seed: 21, startSeconds: 0, pauseBefore: "preflight-next" }), 21);
      const definition = run.definition;
      // Reopening is not blocked while the other two steps still await re-verification.
      expect(reopenIn(run, "oxygen-flush-and-calibration")).not.toHaveProperty("alsoReopened");
      expect(run.state().steps["oxygen-flush-and-calibration"]?.values).toEqual({});
      expect(stepsToReverify(definition, run.state())).toEqual(["valves-and-pressure-checks", "cylinder-contents"]);
      for (const stepId of ["valves-and-pressure-checks", "cylinder-contents"]) {
        expect(run.run((c) => reverifyStep(definition, run.state(), { stepId }, c)).ok).toBe(true);
      }
      const fresh = Object.fromEntries(
        Object.entries(run.defaults("oxygen-flush-and-calibration")).map(([fieldId, value]): [string, FieldInput] => [fieldId, value.kind === "number" ? { ...value, raw: "54.0" } : value]),
      );
      expect(completeIn(run, "oxygen-flush-and-calibration", fresh).ok).toBe(true);
      expect(stepsToReverify(definition, run.state())).toEqual([]);
      const redone = run.state().steps["oxygen-flush-and-calibration"];
      expect(redone).toMatchObject({ status: "completed", completions: 2 });
      expect(Object.values(redone?.values ?? {}).some((value) => value.kind === "number" && value.raw === "54.0")).toBe(true);
    });
  }
});

describe("real content: rule 6.7 on every shipped checklist", () => {
  it("6.7 the added power-down step in postDive.gen2 is the only added step, and it is valid", () => {
    const added = CHECKLISTS.flatMap((definition) => definition.sections.flatMap((section) => section.steps.map((step) => ({ id: definition.id, step }))).filter(({ step }) => step.origin === "app"));
    expect(added.map(({ id, step }) => [id, step.id, step.officialNumber])).toEqual([["postDive.gen2", "power-off", null]]);
    expect(getChecklistText("postDive.gen2", "original")?.steps["power-off"]?.originNote).toBeTruthy();
  });

  // The brief expects this to fail until the content gains its reverify texts and timer labels.
  for (const definition of CHECKLISTS) {
    it(`6.7 ${definition.id} has no content violations`, () => {
      const text = getChecklistText(definition.id, "original");
      expect(text).toBeDefined();
      if (text === undefined) return;
      expect(checkDefinition(definition, text)).toEqual([]);
    });
  }
});
