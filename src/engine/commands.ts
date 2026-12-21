/**
 * Commands (documentation/engine.md, section 5). Each is a pure function
 * `(definition, state, input, context) => Result<RunEvent, CommandError>` that returns the one event
 * to append, or a typed error. None mutates its inputs, none returns more than one event, and none
 * completes more than one step (rule 5.1).
 */
import type { AcknowledgementKind, Hlc, Instant, LinearityThresholds, RunEvent, RunState, TimerRecord } from "./types";
import type { ChecklistDefinition, ChecklistText, StepDefinition, TextPack } from "../checklists/types";
import type { Result } from "./result";
import { allSteps, findStep, stepDependencies } from "./content";
import { deviceOf, parseHlc } from "./hlc";
import { isUuidV7 } from "./ids";
import { isInstant } from "./instant";
import { stepApplies } from "./values";
import { idleGapSeconds, mustRunAgain, orderedSteps, outstandingSteps, staleSteps, stepsToReverify, timerStatus, valuesForCompletion } from "./views";
import type { CompletionValuesInput, ValueError } from "./views";

/**
 * What the caller supplies: the wall-clock instant, a fresh stamp, a fresh UUIDv7 for the event, and
 * the diver's idle-gap threshold (rule 8.2).
 */
export interface CommandContext {
  readonly now: Instant;
  readonly hlc: Hlc;
  readonly newId: string;
  readonly idleGapThresholdSeconds: number;
}

export type CommandError =
  | ValueError
  | { readonly code: "invalid-context"; readonly field: "now" | "hlc" | "newId" | "idleGapThresholdSeconds" }
  | { readonly code: "invalid-input"; readonly field: string }
  | { readonly code: "content-mismatch" }
  | { readonly code: "stamp-not-later"; readonly lastHlc: Hlc }
  | { readonly code: "run-already-started" }
  | { readonly code: "text-missing"; readonly checklistId: string }
  | { readonly code: "invalid-scope" }
  | { readonly code: "run-ended" }
  | { readonly code: "unknown-step"; readonly stepId: string }
  | { readonly code: "step-not-applicable"; readonly stepId: string }
  | { readonly code: "already-completed"; readonly stepId: string }
  | { readonly code: "timer-not-started"; readonly stepId: string }
  | { readonly code: "timer-minimum-not-met"; readonly stepId: string; readonly secondsRemaining: number }
  /**
   * Rule 7.5: the running timer was started on another device, so this device's clock cannot show
   * that its minimum passed. It is restarted here, or finished early with an override reason.
   */
  | { readonly code: "timer-started-elsewhere"; readonly stepId: string }
  | { readonly code: "reason-too-short" }
  | { readonly code: "timer-not-running"; readonly stepId: string }
  | { readonly code: "not-reopenable"; readonly stepId: string }
  | { readonly code: "no-timer"; readonly stepId: string }
  | { readonly code: "not-pending"; readonly stepId: string }
  | { readonly code: "not-awaiting-reverification"; readonly stepId: string }
  | { readonly code: "must-run-again"; readonly stepId: string }
  /**
   * Rule 8.7: `stepId` is in the content's `redoSequence` and `earlierStepId`, a step before it in
   * that sequence, applies and is pending. The earliest such step is named.
   */
  | { readonly code: "earlier-step-pending"; readonly stepId: string; readonly earlierStepId: string }
  | { readonly code: "idle-gap"; readonly gapSeconds: number }
  | { readonly code: "empty-note" }
  | { readonly code: "steps-outstanding"; readonly stepIds: readonly string[] }
  | { readonly code: "steps-stale"; readonly stepIds: readonly string[] }
  | { readonly code: "reverification-outstanding"; readonly stepIds: readonly string[] }
  | { readonly code: "invalid-thresholds"; readonly field: keyof LinearityThresholds };

export type CommandResult = Result<RunEvent, CommandError>;

function fail(error: CommandError): CommandResult {
  return { ok: false, error };
}

function ok(event: RunEvent): CommandResult {
  return { ok: true, value: event };
}

/** Rules 5.4 and 5.6: a reason must contain at least 3 non-whitespace characters. */
export function reasonIsSufficient(reason: string): boolean {
  return [...reason.replace(/\s/gu, "")].length >= 3;
}

function contextError(context: CommandContext): CommandError | undefined {
  if (!isInstant(context.now)) return { code: "invalid-context", field: "now" };
  if (!parseHlc(context.hlc).ok) return { code: "invalid-context", field: "hlc" };
  if (!isUuidV7(context.newId)) return { code: "invalid-context", field: "newId" };
  const threshold = context.idleGapThresholdSeconds;
  if (!Number.isFinite(threshold) || threshold < 0) return { code: "invalid-context", field: "idleGapThresholdSeconds" };
  return undefined;
}

interface GuardOptions {
  /** Rule 5.2: only `addNote` is accepted once the run has ended. */
  readonly allowEnded?: boolean;
  /** Rule 8.2: `resumeRun` and `abandonRun` are accepted after an idle gap. */
  readonly allowIdle?: boolean;
  /** Rule 8.5: rejected while steps await re-verification. */
  readonly blockedByReverification?: boolean;
}

/**
 * Checks shared by every command on an existing run, in this order: a well-formed context and
 * content that matches the run's ContentRef (5.14), a stamp later than `lastHlc` (5.13), the run not
 * ended (5.2), no idle gap past the threshold (8.2), and no re-verification outstanding (8.5).
 */
function guard(
  definition: ChecklistDefinition,
  state: RunState,
  context: CommandContext,
  options: GuardOptions = {},
): CommandError | undefined {
  const bad = contextError(context);
  if (bad !== undefined) return bad;
  if (definition.id !== state.content.checklistId || definition.structureVersion !== state.content.structureVersion) {
    return { code: "content-mismatch" };
  }
  // Rule 5.13: the new event must sort after everything in the state it was checked against.
  if (!(context.hlc > state.lastHlc)) return { code: "stamp-not-later", lastHlc: state.lastHlc };
  if (state.status !== "active") return options.allowEnded === true ? undefined : { code: "run-ended" };
  // An unreadable `lastEventAt` gives no gap; storage validates instants when events are read.
  const gapSeconds = idleGapSeconds(state, context.now) ?? 0;
  if (options.allowIdle !== true && gapSeconds > context.idleGapThresholdSeconds) return { code: "idle-gap", gapSeconds };
  if (options.blockedByReverification === true) {
    const stepIds = stepsToReverify(definition, state);
    if (stepIds.length > 0) return { code: "reverification-outstanding", stepIds };
  }
  return undefined;
}

/**
 * Rule 8.7: the earliest step that holds `stepId` back, or undefined. In the content's
 * `redoSequence`, that is the earliest step before it in the sequence that applies and is pending.
 * When the content also sets `redoReopensLaterSteps`, a step after the sequence's last step is held
 * the same way by every step of the sequence: the later steps describe the unit as assembled after
 * calibration, so none of them can be done, nor its timer started, while the flush, calibration,
 * or oxygen readings are pending (owner's decision, 20 December 2026). A skipped step does not hold
 * a later one back: the skip is the diver's recorded decision. A step that does not apply never can
 * be completed, so it does not hold one back either.
 */
function earlierPendingInSequence(definition: ChecklistDefinition, state: RunState, stepId: string): string | undefined {
  return heldBy(definition, state, stepId);
}

/**
 * Rule 8.7: the earlier step of the content's `redoSequence` that still holds `stepId` back, if any,
 * as `completeStep` and `startTimer` judge it. Screens use it to hold back entry of values too, so
 * nothing is typed for a step before the steps it depends on are done.
 */
export function heldBy(definition: ChecklistDefinition, state: RunState, stepId: string): string | undefined {
  const sequence = definition.redoSequence ?? [];
  let holding: readonly string[] = [];
  const index = sequence.indexOf(stepId);
  if (index > 0) holding = sequence.slice(0, index);
  else if (afterSequence(definition, stepId)) holding = sequence;
  return holding.find((earlierId) => {
    const located = findStep(definition, earlierId);
    if (located === undefined || !stepApplies(definition, located.step, state)) return false;
    return (state.steps[earlierId]?.status ?? "pending") === "pending";
  });
}

/**
 * Rule 8.7: true for a step after the last step of the content's `redoSequence`, when the content
 * also sets `redoReopensLaterSteps`. A reopening of the sequence takes such a step along, and the
 * sequence holds it back.
 */
function afterSequence(definition: ChecklistDefinition, stepId: string): boolean {
  const sequence = definition.redoSequence ?? [];
  if (definition.redoReopensLaterSteps !== true || sequence.length === 0 || sequence.includes(stepId)) return false;
  const steps = allSteps(definition);
  const lastIndex = steps.find((located) => located.step.id === sequence.at(-1))?.index;
  const own = steps.find((located) => located.step.id === stepId)?.index;
  return lastIndex !== undefined && own !== undefined && own > lastIndex;
}

/**
 * Rules 5.16 and 4.13: what an event for `stepId` records of the resets its state had seen. For
 * a step a reset can name (a step of the content's `redoSequence`, or one after it under
 * `redoReopensLaterSteps`), the ids of the resets of the step in `state`, sorted, an empty list
 * included, so the fold can refuse the event after a reset this state did not hold, and hold it
 * back on a copy that lacks one this state held. Nothing for any other step, whose events stay
 * exactly as before.
 */
function knownResets(definition: ChecklistDefinition, state: RunState, stepId: string): { readonly knownResets?: readonly string[] } {
  const reachable = (definition.redoSequence ?? []).includes(stepId) || afterSequence(definition, stepId);
  return reachable ? { knownResets: [...(state.steps[stepId]?.resetIds ?? [])] } : {};
}

/**
 * Rule 8.7: the other steps a reopening of `stepId` returns to pending, in checklist order.
 * Reopening any step of the content's `redoSequence` but the last takes the sequence's other steps
 * along. When the content sets `redoReopensLaterSteps`, it also takes every step after the
 * sequence's last step: redoing the sequence undoes what was done after it. Every pending step in
 * that range is named, so the reopening clears its running timer and marks anything typed for it
 * before now as spent. A completed or skipped later step is named only while it applies. Reopening
 * the last step of the sequence, or a step outside it, takes none.
 */
export function alsoReopenedBy(definition: ChecklistDefinition, state: RunState, stepId: string): readonly string[] {
  const sequence = definition.redoSequence ?? [];
  const index = sequence.indexOf(stepId);
  if (index === -1 || index === sequence.length - 1) return [];
  const affected = (otherId: string, onlyIfApplies: boolean) => {
    const located = findStep(definition, otherId);
    if (located === undefined) return false;
    if (!onlyIfApplies || (state.steps[otherId]?.status ?? "pending") === "pending") return true;
    return stepApplies(definition, located.step, state);
  };
  const others = sequence.filter((otherId) => otherId !== stepId && affected(otherId, false));
  let later: readonly string[] = [];
  if (definition.redoReopensLaterSteps === true) {
    const steps = allSteps(definition);
    const lastIndex = steps.find((located) => located.step.id === sequence.at(-1))?.index;
    if (lastIndex !== undefined) {
      later = steps.filter((located) => located.index > lastIndex && affected(located.step.id, true)).map((located) => located.step.id);
    }
  }
  return [...new Set([...others, ...later])].filter((otherId) => otherId !== stepId);
}

function base(state: RunState, context: CommandContext) {
  return { id: context.newId, runId: state.runId, hlc: context.hlc, at: context.now };
}

export interface StartRunInput {
  /** A fresh UUIDv7 for the run. */
  readonly runId: string;
  readonly textPack: TextPack;
  /** Rule 5.3: optional section scope, a non-empty list of the definition's section ids. */
  readonly sectionIds?: readonly string[];
}

/** Rule 5.3. `state` is the run's current state, which must be null: a run starts once. */
export function startRun(
  definition: ChecklistDefinition,
  state: RunState | null,
  input: StartRunInput,
  context: CommandContext,
): CommandResult {
  const bad = contextError(context);
  if (bad !== undefined) return fail(bad);
  if (state !== null) return fail(state.status === "active" ? { code: "run-already-started" } : { code: "run-ended" });
  if (!isUuidV7(input.runId)) return fail({ code: "invalid-input", field: "runId" });
  const text = input.textPack.checklists[definition.id];
  if (text === undefined || text.checklistId !== definition.id) return fail({ code: "text-missing", checklistId: definition.id });
  let scope: { readonly sectionIds?: readonly string[] } = {};
  if (input.sectionIds !== undefined) {
    const known = new Set(definition.sections.map((section) => section.id));
    const ids = input.sectionIds;
    const valid = ids.length > 0 && new Set(ids).size === ids.length && ids.every((id) => known.has(id));
    if (!valid) return fail({ code: "invalid-scope" });
    scope = { sectionIds: [...ids] };
  }
  return ok({
    id: context.newId,
    runId: input.runId,
    hlc: context.hlc,
    at: context.now,
    type: "run.started",
    content: {
      checklistId: definition.id,
      structureVersion: definition.structureVersion,
      textPackId: input.textPack.id,
      textVersion: text.textVersion,
    },
    kind: definition.kind,
    generation: definition.generation,
    ...scope,
  });
}

export interface CompleteStepInput extends CompletionValuesInput {
  /** Required to finish a timed step before its minimum; written to the run log (rule 7.3). */
  readonly overrideReason?: string;
  /**
   * The checklist text the run started with. Some of a step's dependencies are in its text variants
   * (rule 5.10), so the completion can say what it depended on only with it. Without it a dependent
   * step's completion records nothing, and a merged log then trusts it only against its own device's
   * answers, as it does one of version 0.1.0 (rule 5.17).
   */
  readonly text?: ChecklistText;
}

/**
 * Rules 5.4, 5.5, 7.5, 8.7, and 5.16. Completes exactly one step. A skipped step must be reopened
 * first, and a step of the content's `redoSequence` waits for the steps before it. A timer started
 * on another device counts as short of its minimum. A step a reset can reach records the resets of
 * it the state held (`knownResets`), and one that depends on another step's answer records which
 * answer that was (`dependedOn`).
 */
export function completeStep(
  definition: ChecklistDefinition,
  state: RunState,
  input: CompleteStepInput,
  context: CommandContext,
): CommandResult {
  const bad = guard(definition, state, context, { blockedByReverification: true });
  if (bad !== undefined) return fail(bad);
  const located = findStep(definition, input.stepId);
  if (located === undefined) return fail({ code: "unknown-step", stepId: input.stepId });
  const step = located.step;
  const current = { stepId: step.id, values: input.values };
  if (!stepApplies(definition, step, state, current)) return fail({ code: "step-not-applicable", stepId: step.id });
  const stepState = state.steps[step.id];
  if (stepState?.status === "completed") return fail({ code: "already-completed", stepId: step.id });
  if (stepState?.status === "skipped") return fail({ code: "not-pending", stepId: step.id });
  const earlierStepId = earlierPendingInSequence(definition, state, step.id);
  if (earlierStepId !== undefined) return fail({ code: "earlier-step-pending", stepId: step.id, earlierStepId });

  const values = valuesForCompletion(definition, state, input);
  if (!values.ok) return fail(values.error);

  let timer: { readonly timer?: TimerRecord; readonly timerStartedHlc?: Hlc } = {};
  // Rule 7.6: which start this ends. The instant alone could be another device's start too.
  const started = stepState?.timerStartedHlc === undefined ? {} : { timerStartedHlc: stepState.timerStartedHlc };
  if (step.timer !== undefined) {
    // Rule 7.5: a start read from another device's clock never shows the minimum as met here.
    const status = timerStatus(step, stepState, context.now, deviceOf(context.hlc));
    if (status.kind === "not-started" || status.kind === "none" || status.kind === "recorded") {
      return fail({ code: "timer-not-started", stepId: step.id });
    }
    const met = status.kind === "running" && status.minimumMet;
    const record: TimerRecord = { startedAt: status.startedAt, endedAt: context.now, minimumSeconds: status.minimumSeconds };
    if (met) {
      timer = { timer: record, ...started };
    } else {
      const reason = input.overrideReason;
      if (reason === undefined || !reasonIsSufficient(reason)) {
        if (status.kind === "running" && status.startedElsewhere === true) return fail({ code: "timer-started-elsewhere", stepId: step.id });
        const secondsRemaining = status.kind === "running" ? status.remainingSeconds : status.minimumSeconds;
        return fail({ code: "timer-minimum-not-met", stepId: step.id, secondsRemaining });
      }
      timer = { timer: { ...record, override: { reason } }, ...started };
    }
  }
  return ok({ ...base(state, context), type: "step.completed", stepId: step.id, values: values.value, ...timer, ...dependedOn(step, input.text, state), ...knownResets(definition, state, step.id) });
}

/** Rule 5.17: the latest change of each step this one depends on, as the state holds it. Nothing for a step with no dependency. */
function dependedOn(step: StepDefinition, text: ChecklistText | undefined, state: RunState): { readonly dependedOn?: Readonly<Record<string, Hlc>> } {
  if (text === undefined) return {};
  const dependencies = stepDependencies(step, text.steps[step.id]);
  if (dependencies.length === 0) return {};
  const held: Record<string, Hlc> = {};
  for (const stepId of dependencies) {
    const changed = state.steps[stepId]?.changedHlc;
    if (changed !== undefined) held[stepId] = changed;
  }
  return { dependedOn: held };
}

/**
 * Rule 5.6: a pending step that applies (rule 6.6), with a reason of at least 3 non-space
 * characters. A step a reset can reach records `knownResets` (rule 5.16).
 */
export function skipStep(
  definition: ChecklistDefinition,
  state: RunState,
  input: { readonly stepId: string; readonly reason: string },
  context: CommandContext,
): CommandResult {
  const bad = guard(definition, state, context, { blockedByReverification: true });
  if (bad !== undefined) return fail(bad);
  const located = findStep(definition, input.stepId);
  if (located === undefined) return fail({ code: "unknown-step", stepId: input.stepId });
  if (!stepApplies(definition, located.step, state)) return fail({ code: "step-not-applicable", stepId: input.stepId });
  if ((state.steps[input.stepId]?.status ?? "pending") !== "pending") return fail({ code: "not-pending", stepId: input.stepId });
  if (!reasonIsSufficient(input.reason)) return fail({ code: "reason-too-short" });
  return ok({ ...base(state, context), type: "step.skipped", stepId: input.stepId, reason: input.reason, ...knownResets(definition, state, input.stepId) });
}

/**
 * Rules 5.6 and 8.7: only a completed or skipped step can be reopened. Reopening a step of the
 * content's `redoSequence` other than its last also reopens the sequence's other steps and, when
 * the content sets `redoReopensLaterSteps`, every later step, named in checklist order in
 * `alsoReopened` on the same one event (`alsoReopenedBy` says which).
 * The field is left out when it would be empty, so any other reopening is the same event as before
 * the field existed.
 */
export function reopenStep(
  definition: ChecklistDefinition,
  state: RunState,
  input: { readonly stepId: string; readonly reason?: string },
  context: CommandContext,
): CommandResult {
  const bad = guard(definition, state, context);
  if (bad !== undefined) return fail(bad);
  if (findStep(definition, input.stepId) === undefined) return fail({ code: "unknown-step", stepId: input.stepId });
  const status = state.steps[input.stepId]?.status ?? "pending";
  if (status === "pending") return fail({ code: "not-reopenable", stepId: input.stepId });
  const reason = input.reason === undefined ? {} : { reason: input.reason };
  const others = alsoReopenedBy(definition, state, input.stepId);
  const also = others.length === 0 ? {} : { alsoReopened: others };
  return ok({ ...base(state, context), type: "step.reopened", stepId: input.stepId, ...reason, ...also });
}

/**
 * Rule 5.7: a pending step that applies and has a timer. Starting again restarts the timer, on
 * this device's clock (rule 7.5). A step a reset can reach records `knownResets` (rule 5.16).
 */
export function startTimer(
  definition: ChecklistDefinition,
  state: RunState,
  input: { readonly stepId: string },
  context: CommandContext,
): CommandResult {
  const bad = guard(definition, state, context, { blockedByReverification: true });
  if (bad !== undefined) return fail(bad);
  const located = findStep(definition, input.stepId);
  if (located === undefined) return fail({ code: "unknown-step", stepId: input.stepId });
  if (!stepApplies(definition, located.step, state)) return fail({ code: "step-not-applicable", stepId: input.stepId });
  if (located.step.timer === undefined) return fail({ code: "no-timer", stepId: input.stepId });
  if ((state.steps[input.stepId]?.status ?? "pending") !== "pending") return fail({ code: "not-pending", stepId: input.stepId });
  // Rule 8.7: a timed step after Assembly's calibration sequence waits for it, as its completion does.
  const earlierStepId = earlierPendingInSequence(definition, state, input.stepId);
  if (earlierStepId !== undefined) return fail({ code: "earlier-step-pending", stepId: input.stepId, earlierStepId });
  return ok({ ...base(state, context), type: "timer.started", stepId: input.stepId, ...knownResets(definition, state, input.stepId) });
}

/** Rule 5.7: stops a running timer without completing the step. */
export function cancelTimer(
  definition: ChecklistDefinition,
  state: RunState,
  input: { readonly stepId: string },
  context: CommandContext,
): CommandResult {
  const bad = guard(definition, state, context);
  if (bad !== undefined) return fail(bad);
  if (findStep(definition, input.stepId) === undefined) return fail({ code: "unknown-step", stepId: input.stepId });
  if (state.steps[input.stepId]?.timerStartedAt === undefined) return fail({ code: "timer-not-running", stepId: input.stepId });
  return ok({ ...base(state, context), type: "timer.cancelled", stepId: input.stepId });
}

/**
 * Rule 8.5: confirms one step on the `stepsToReverify` list. Values are not replaced (rule 8.6). A
 * listed step whose kind is `"run-again"` (a timer, or `reverifyRequiresRedo` in the content) is
 * refused with `must-run-again`: it is reopened and done again. A step a reset can reach records
 * `knownResets` (rule 5.16), so a confirmation made before a reset never confirms what came after it.
 * It records the stamp of the completion it confirms (`confirmedHlc`, rule 5.17).
 */
export function reverifyStep(
  definition: ChecklistDefinition,
  state: RunState,
  input: { readonly stepId: string },
  context: CommandContext,
): CommandResult {
  const bad = guard(definition, state, context);
  if (bad !== undefined) return fail(bad);
  const located = findStep(definition, input.stepId);
  if (located === undefined) return fail({ code: "unknown-step", stepId: input.stepId });
  if (!stepsToReverify(definition, state).includes(input.stepId)) {
    return fail({ code: "not-awaiting-reverification", stepId: input.stepId });
  }
  if (mustRunAgain(located.step)) return fail({ code: "must-run-again", stepId: input.stepId });
  // Rule 5.17: which completion this confirms, so a merged copy can tell it confirmed another one.
  const confirmed = state.steps[input.stepId]?.completedHlc;
  return ok({
    ...base(state, context),
    type: "step.reverified",
    stepId: input.stepId,
    ...knownResets(definition, state, input.stepId),
    ...(confirmed === undefined ? {} : { confirmedHlc: confirmed }),
  });
}

/** Rule 8.3: records the current idle gap. Accepted at any time on an active run, even past the threshold. */
export function resumeRun(
  definition: ChecklistDefinition,
  state: RunState,
  input: Readonly<Record<string, never>>,
  context: CommandContext,
): CommandResult {
  const bad = guard(definition, state, context, { allowIdle: true });
  if (bad !== undefined) return fail(bad);
  const gapSeconds = idleGapSeconds(state, context.now) ?? 0;
  // Rule 5.17: the rechecks this return calls for, as this device sees them.
  const awaitingRecheck = stepsToReverify(definition, { ...state, resumedHlc: context.hlc });
  return ok({ ...base(state, context), type: "run.resumed", gapSeconds, awaitingRecheck });
}

/** Rule 5.2: the one command accepted after the run has ended. */
export function addNote(
  definition: ChecklistDefinition,
  state: RunState,
  input: { readonly text: string; readonly stepId?: string },
  context: CommandContext,
): CommandResult {
  const bad = guard(definition, state, context, { allowEnded: true });
  if (bad !== undefined) return fail(bad);
  if (input.text.trim() === "") return fail({ code: "empty-note" });
  if (input.stepId === undefined) return ok({ ...base(state, context), type: "note.added", text: input.text });
  if (findStep(definition, input.stepId) === undefined) return fail({ code: "unknown-step", stepId: input.stepId });
  return ok({ ...base(state, context), type: "note.added", text: input.text, stepId: input.stepId });
}

/** Records that the diver acknowledged a warning, with what was acknowledged. */
export function acknowledge(
  definition: ChecklistDefinition,
  state: RunState,
  input: { readonly kind: AcknowledgementKind; readonly detail: Readonly<Record<string, string | number>> },
  context: CommandContext,
): CommandResult {
  const bad = guard(definition, state, context);
  if (bad !== undefined) return fail(bad);
  return ok({ ...base(state, context), type: "acknowledgement.recorded", kind: input.kind, detail: { ...input.detail } });
}

/**
 * Rules 5.8 and 5.10: every step that applies completed or skipped, and none stale. The text must be
 * the checklist text the run started with, because text variants are stale-rule dependencies.
 */
export function completeRun(
  definition: ChecklistDefinition,
  state: RunState,
  input: { readonly text: ChecklistText; readonly linearityThresholds: LinearityThresholds },
  context: CommandContext,
): CommandResult {
  const bad = guard(definition, state, context, { blockedByReverification: true }) ?? thresholdsError(input.linearityThresholds);
  if (bad !== undefined) return fail(bad);
  if (input.text.checklistId !== definition.id || input.text.textVersion !== state.content.textVersion) {
    return fail({ code: "content-mismatch" });
  }
  const outstanding = outstandingSteps(definition, state);
  if (outstanding.length > 0) return fail({ code: "steps-outstanding", stepIds: outstanding });
  const stale = staleSteps(definition, input.text, state);
  if (stale.length > 0) return fail({ code: "steps-stale", stepIds: stale });
  // Rule 5.17: the completions and skips this end closes, so a merged copy can tell it closed others.
  const closedSteps: Record<string, Hlc> = {};
  for (const { stepId } of orderedSteps(definition, state)) {
    const changed = state.steps[stepId]?.changedHlc;
    if (changed !== undefined) closedSteps[stepId] = changed;
  }
  return ok({ ...base(state, context), type: "run.completed", linearityThresholds: copyThresholds(input.linearityThresholds), closedSteps });
}

/** Ends the run without completing it (rule 4.3). Accepted after an idle gap (rule 8.2). */
export function abandonRun(
  definition: ChecklistDefinition,
  state: RunState,
  input: { readonly reason?: string; readonly linearityThresholds: LinearityThresholds },
  context: CommandContext,
): CommandResult {
  const bad = guard(definition, state, context, { allowIdle: true }) ?? thresholdsError(input.linearityThresholds);
  if (bad !== undefined) return fail(bad);
  const reason = input.reason === undefined ? {} : { reason: input.reason };
  return ok({ ...base(state, context), type: "run.abandoned", ...reason, linearityThresholds: copyThresholds(input.linearityThresholds) });
}

/** Rule 5.15: each threshold is a finite number above 0 and at most 1. */
function thresholdsError(thresholds: LinearityThresholds): CommandError | undefined {
  for (const field of ["betweenCells", "absolute"] as const) {
    const value: unknown = thresholds[field];
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > 1) return { code: "invalid-thresholds", field };
  }
  return undefined;
}

/** Only the two thresholds go onto the event, whatever else the caller's object holds. */
function copyThresholds(thresholds: LinearityThresholds): LinearityThresholds {
  return { betweenCells: thresholds.betweenCells, absolute: thresholds.absolute };
}
