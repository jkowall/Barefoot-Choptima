/**
 * Test helper: Assembly runs in the shape version 0.1.0, the first release, recorded them. Its
 * commands wrote the same events as today's, `alsoReopened` included, without `after`, which says
 * what each event's device held (engine.md rules 4.13 and 5.16). Never imported by application code.
 */
import type { UnitGeneration } from "../../checklists/types";
import { completeStep, reopenStep, resumeRun, reverifyStep, skipStep, startTimer, completeRun } from "../commands";
import type { CommandContext, CommandResult } from "../commands";
import { getChecklistText } from "../../checklists";
import { allSteps, findStep } from "../content";
import { foldRun } from "../fold";
import { nextHlc, parseHlc } from "../hlc";
import { uuidv7 } from "../ids";
import type { RunEvent, RunState } from "../types";
import { reverificationKind, stepsToReverify } from "../views";
import { DEFAULT_THRESHOLDS, continueRun, driveRun } from "./realRuns";
import type { DrivenRun } from "./realRuns";

/** The event as 0.1.0 recorded it: without `after`, which its commands did not write (engine.md rules 4.13 and 5.16). */
export function as010(event: RunEvent): RunEvent {
  return Object.fromEntries(Object.entries(event).filter(([key]) => key !== "after")) as unknown as RunEvent;
}

/**
 * The state 0.1.0 showed for a log: its fold applied a reopening that names other steps as one
 * reopening of each, and asked nothing of the entries after it. Written as the same log with each
 * such event split into plain reopenings, which no rule 4.13 touches.
 */
export function shownBy010(events: readonly RunEvent[]): RunState {
  const split = events.map(as010).flatMap((event): readonly RunEvent[] => {
    if (event.type !== "step.reopened" || event.alsoReopened === undefined) return [event];
    return [event.stepId, ...event.alsoReopened].map((stepId, index) => ({ id: `${event.id}-${String(index)}`, runId: event.runId, hlc: event.hlc, at: event.at, type: "step.reopened", stepId }));
  });
  const state = foldRun(split);
  if (state === null) throw new Error("no run");
  return state;
}

/** One device going on with a run: its own id and wall clock, one command at a time. */
export interface Hand {
  readonly events: () => readonly RunEvent[];
  readonly state: () => RunState;
  readonly definition: DrivenRun["definition"];
  readonly wait: (seconds: number) => void;
  readonly context: () => CommandContext;
  /** Issues a command and appends its event; throws when the engine refuses it. */
  readonly run: (command: (context: CommandContext) => CommandResult) => RunEvent;
  /** Completes a step with its default values, running its timer to the minimum first when it has one. */
  readonly complete: (stepId: string, overrideReason?: string) => RunEvent;
}

/** Every command of a hand is refused past this gap, as in the driven runs. */
const IDLE_GAP_THRESHOLD_SECONDS = 7200;

export function handOf(driven: DrivenRun, held: readonly RunEvent[], deviceId: string, seed: number, record: (event: RunEvent) => RunEvent): Hand {
  const { definition } = driven;
  const events: RunEvent[] = [...held];
  const is010 = record === as010;
  const defaults = continueRun(driven, seed).defaults;
  const state = (): RunState => {
    const folded = foldRun(events);
    if (folded === null) throw new Error("no run");
    return is010 ? { ...folded, lastWorkHlc: folded.lastWorkHlc.replace(/[a-z0-9]+$/, deviceId) } : folded;
  };
  const last = parseHlc(state().lastHlc);
  if (!last.ok) throw new Error("stamp");
  let ms = last.value.ms;
  let sequence = 0;
  const context = (): CommandContext => {
    const hlc = nextHlc(state().lastHlc, ms, deviceId);
    const id = uuidv7(ms, Uint8Array.from([0, 0, 0, 0, 0, 3, seed % 256, 0, Math.floor(sequence / 256) % 256, sequence % 256]));
    if (!hlc.ok || !id.ok) throw new Error("context");
    return { now: new Date(ms).toISOString(), hlc: hlc.value, newId: id.value, idleGapThresholdSeconds: IDLE_GAP_THRESHOLD_SECONDS };
  };
  // Version 0.1.0 knew no gap of unknown length (engine.md 8.1). A device on this build that takes a
  // run over does what the app asks of the diver first: the return, then each step it lists.
  const takeOver = () => {
    run((c) => resumeRun(definition, state(), {}, c));
    const again: string[] = [];
    for (const stepId of stepsToReverify(definition, state())) {
      if (reverificationKind(definition, stepId) === "confirm") run((c) => reverifyStep(definition, state(), { stepId }, c));
      else {
        again.unshift(stepId);
        run((c) => reopenStep(definition, state(), { stepId }, c));
      }
    }
    for (const stepId of again) complete(stepId);
  };
  const run: Hand["run"] = (command) => {
    ms += 5000;
    sequence += 1;
    const result = command(context());
    if (!result.ok && result.error.code === "idle-gap" && result.error.gapSeconds === undefined) {
      takeOver();
      return run(command);
    }
    if (!result.ok) throw new Error(JSON.stringify(result.error));
    const event = record(result.value);
    events.push(event);
    return event;
  };
  const wait = (seconds: number) => {
    ms += seconds * 1000;
  };
  const complete: Hand["complete"] = (stepId, overrideReason) => {
    const minimum = findStep(definition, stepId)?.step.timer?.minimumSeconds;
    if (minimum !== undefined && state().steps[stepId]?.timerStartedAt === undefined) run((c) => startTimer(definition, state(), { stepId }, c));
    if (minimum !== undefined && overrideReason === undefined) wait(minimum);
    return run((c) => completeStep(definition, state(), { stepId, values: defaults(stepId), cellsByPosition: {}, ...(overrideReason === undefined ? {} : { overrideReason }) }, c));
  };
  return { events: () => events, state, definition, wait, context, run, complete };
}

/** The step ids of Assembly's official steps `from` to `to`, in order. */
export function assemblySteps(definition: DrivenRun["definition"], from: number, to: number): readonly string[] {
  return allSteps(definition)
    .map((located) => located.step)
    .filter((step) => step.officialNumber !== null && step.officialNumber >= from && step.officialNumber <= to)
    .map((step) => step.id);
}

/** Records the return after a gap, then confirms every listed step the engine lets be confirmed. */
export function returnAndConfirm(hand: Hand): readonly string[] {
  hand.wait(IDLE_GAP_THRESHOLD_SECONDS + 60);
  hand.run((c) => resumeRun(hand.definition, hand.state(), {}, c));
  const listed = stepsToReverify(hand.definition, hand.state());
  for (const stepId of listed) {
    if (reverificationKind(hand.definition, stepId) !== "confirm") throw new Error(`${stepId} is not confirmed`);
    hand.run((c) => reverifyStep(hand.definition, hand.state(), { stepId }, c));
  }
  return listed;
}

export function finish(hand: Hand): RunEvent {
  const text = getChecklistText(hand.definition.id, "original");
  if (text === undefined) throw new Error("text");
  return hand.run((c) => completeRun(hand.definition, hand.state(), { text, linearityThresholds: DEFAULT_THRESHOLDS }, c));
}

export interface ReopenedRun {
  readonly driven: DrivenRun;
  /** The hand that recorded it, stopped with the first pressure test's timer running. */
  readonly hand: Hand;
  /** The steps confirmed after the gap that follows the redone calibration. */
  readonly confirmed: readonly string[];
}

/**
 * An Assembly run on one device in which the diver reopened step 14 after step 28, did steps 13 to
 * 28 again with a skip and an early finish among them, came back after a gap and confirmed, then
 * reopened step 13 and did steps 13 to 23 again. It stops with the timer of step 24 running.
 */
export function reopenedAssembly(generation: UnitGeneration, seed: number, record: (event: RunEvent) => RunEvent, deviceId = "device1"): ReopenedRun {
  const driven = driveRun({ kind: "assembly", generation, seed, startSeconds: 0, stopBefore: "computer-gases" });
  const hand = handOf(driven, driven.events.map(record), deviceId, seed, record);
  const { definition } = hand;
  hand.run((c) => reopenStep(definition, hand.state(), { stepId: "calibrate", reason: "cells moved" }, c));
  const again = assemblySteps(definition, 13, 28);
  for (const stepId of again) {
    if (stepId === "oxygen-supply") hand.run((c) => skipStep(definition, hand.state(), { stepId, reason: "done on the boat" }, c));
    else if (stepId === "positive-test") hand.complete(stepId, "gauge checked twice");
    else hand.complete(stepId);
  }
  const confirmed = returnAndConfirm(hand);
  hand.run((c) => reopenStep(definition, hand.state(), { stepId: "oxygen-flush" }, c));
  for (const stepId of assemblySteps(definition, 13, 23)) hand.complete(stepId);
  hand.run((c) => startTimer(definition, hand.state(), { stepId: "negative-test" }, c));
  return { driven, hand, confirmed };
}
