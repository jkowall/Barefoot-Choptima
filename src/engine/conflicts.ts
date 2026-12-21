/**
 * Rule 5.17: the clashes in a run's events (documentation/engine.md). On one device every command
 * is checked against the whole log before its event is appended, so the log never holds an event
 * its command would refuse. A merge of two devices' logs can: one device completes steps while
 * the other has reopened the calibration, is rechecking after a gap, or has ended the run, and
 * neither saw the other. The fold applies events by stamp and cannot tell; this view can. It asks
 * the commands about every applied event against the state just before it in the merged log, and
 * lists the events they would refuse, the completions they would record differently, and the
 * fold's anomalies. A run with any clash is never a finished list: it does not count anywhere a
 * completed run counts, and the diver starts the list again.
 *
 * Pure, and a function of the event set alone, like the fold (rule 3.3).
 */
import type { CellPosition, ChecklistDefinition, ChecklistText } from "../checklists/types";
import { DEFAULT_LINEARITY_THRESHOLDS } from "./cells/linearity";
import { alsoReopenedBy, completeRun, completeStep, reverifyStep, skipStep, startTimer } from "./commands";
import type { CommandContext, CommandError, CommandResult } from "./commands";
import { allSteps, findStep, stepDependencies } from "./content";
import { canonicalJson, canonicalOrder, foldRun, foldRunVisiting } from "./fold";
import { deviceOf, sameDevice } from "./hlc";
import type { FoldAnomaly, LinearityThresholds, RecordedValue, RunEvent, RunState, TimerRecord } from "./types";
import { stepApplies } from "./values";
import type { FieldInput } from "./values";
import { orderedSteps, runOutcome, stepsToReverify } from "./views";

export type RunConflict =
  /**
   * An event the fold did not apply (section 4), other than a second end that agrees with the
   * first; or an id two different events share, of which the fold kept one (`conflicting-id`).
   */
  | { readonly eventId: string; readonly kind: "anomaly"; readonly reason: FoldAnomaly["reason"] }
  /** An applied event that its command refuses against the merged log just before it. */
  | { readonly eventId: string; readonly kind: "refused"; readonly code: CommandError["code"] }
  /**
   * An applied event that its command, against that log, records differently: a completion with
   * other values or another timer, or a confirmation of a completion its device did not hold.
   */
  | { readonly eventId: string; readonly kind: "differs" }
  /**
   * An end of the run that closed other work than this log holds just before it: these steps were
   * done again, or skipped, by a device the finishing one had not heard from, or the work it closed
   * has not reached this copy.
   */
  | { readonly eventId: string; readonly kind: "closed-other"; readonly stepIds: readonly string[] }
  /** A completion recorded under other answers to the steps its wording or fields depend on than the ones this log holds just before it. */
  | { readonly eventId: string; readonly kind: "depends-on-other"; readonly stepIds: readonly string[] }
  /** A return after an idle gap that called for these rechecks, which this log no longer lists though the steps still stand. */
  | { readonly eventId: string; readonly kind: "recheck-lost"; readonly stepIds: readonly string[] }
  /** A reopening that should have returned these steps to pending too (rule 8.7) and does not name them. */
  | { readonly eventId: string; readonly kind: "reset-incomplete"; readonly stepIds: readonly string[] };

/**
 * Whether a run's records can be taken as what one diver did, in order (rule 5.17). Everything but
 * `clear` is unresolved: the run counts as no finished list.
 */
export type RunStanding =
  | { readonly kind: "clear" }
  /** Records from more than one device, and some do not fit the others. */
  | { readonly kind: "conflict"; readonly conflicts: readonly RunConflict[] }
  /** Records from more than one device, and no content to ask the commands with. */
  | { readonly kind: "unchecked"; readonly conflicts: readonly RunConflict[] }
  /** Records from one device that do not follow from each other, so some are missing or damaged. */
  | { readonly kind: "incomplete"; readonly conflicts: readonly RunConflict[] };

/** The content a run started with: the definition and text its `ContentRef` names. */
export interface ConflictContent {
  readonly definition: ChecklistDefinition;
  readonly text: ChecklistText;
}

/** The value a completion's command takes for a value it recorded. */
function inputOf(value: RecordedValue): FieldInput {
  switch (value.kind) {
    case "number":
      return { kind: "number", raw: value.raw, unit: value.unit };
    case "choice":
      return { kind: "choice", option: value.option };
    case "text":
      return { kind: "text", text: value.text };
    case "toggle":
      return { kind: "toggle", on: value.on };
  }
}

/** Only what a value means, so a key a later build adds does not count as a difference. */
function valueKey(value: RecordedValue): unknown {
  switch (value.kind) {
    case "number":
      return [value.kind, value.raw, value.unit, value.cellId ?? null];
    case "choice":
      return [value.kind, value.option];
    case "text":
      return [value.kind, value.text];
    case "toggle":
      return [value.kind, value.on, value.cellId ?? null];
  }
}

function valuesKey(values: Readonly<Record<string, RecordedValue>>): string {
  return canonicalJson(Object.fromEntries(Object.entries(values).map(([fieldId, value]) => [fieldId, valueKey(value)])));
}

function timerKey(timer: TimerRecord | undefined): string {
  if (timer === undefined) return "none";
  return canonicalJson([timer.startedAt, timer.endedAt, timer.minimumSeconds, timer.override?.reason ?? null]);
}

/** An end that recorded no thresholds is read with the current setting, so it agrees only with another such end. */
function thresholdsKey(thresholds: LinearityThresholds | undefined): string {
  return thresholds === undefined ? "none" : canonicalJson([thresholds.betweenCells, thresholds.absolute]);
}

/**
 * True when a confirmation confirms the completion `before` holds. One that names it must name
 * that one; one from version 0.1.0, which had no `confirmedHlc`, is trusted only for a completion
 * its own device recorded, because a device holds every event it made (rule 5.13), as the fold
 * trusts an entry of 0.1.0 only against its own device's resets (rule 4.13).
 */
function confirmsHeld(before: RunState, event: Extract<RunEvent, { readonly type: "step.reverified" }>): boolean {
  const completed = before.steps[event.stepId]?.completedHlc;
  if (event.confirmedHlc !== undefined) return event.confirmedHlc === completed;
  return sameDevice(completed, event.hlc);
}

/**
 * The steps whose standing completion or skip is not the one an end of the run closed. An end that
 * says what it closed (`closedSteps`) is compared with it. One of version 0.1.0 does not, and is
 * taken to have closed what stands only where the log shows it: its own device made the standing
 * change, since a device holds every event it made, or the step changed only once in the whole log,
 * since the end could not be made with the step still pending.
 */
function closedOther(before: RunState, event: Extract<RunEvent, { readonly type: "run.completed" }>, applying: readonly string[], changes: ReadonlyMap<string, number>): readonly string[] {
  const closed = event.closedSteps;
  if (closed !== undefined) {
    return [...new Set([...applying, ...Object.keys(closed)])].filter((stepId) => closed[stepId] !== before.steps[stepId]?.changedHlc);
  }
  return applying.filter((stepId) => (changes.get(stepId) ?? 0) > 1 && !sameDevice(before.steps[stepId]?.changedHlc, event.hlc));
}

/**
 * The steps a completion depends on (rule 5.10) that stand otherwise than they did where it was
 * recorded. Staleness cannot show it: that is a change stamped after the completion, and here the
 * change sorts before it, unseen by the device that completed the step. A completion that does not
 * say what it depended on, as every one of version 0.1.0, is trusted only against its own device's
 * answers, since a device holds every event it made.
 */
function dependsOnOther(content: ConflictContent, before: RunState, event: Extract<RunEvent, { readonly type: "step.completed" }>): readonly string[] {
  const step = findStep(content.definition, event.stepId)?.step;
  if (step === undefined) return [];
  const dependencies = stepDependencies(step, content.text.steps[step.id]);
  const held = event.dependedOn;
  if (held !== undefined) return [...new Set([...dependencies, ...Object.keys(held)])].filter((stepId) => held[stepId] !== before.steps[stepId]?.changedHlc);
  return dependencies.filter((stepId) => {
    const changed = before.steps[stepId]?.changedHlc;
    return changed !== undefined && !sameDevice(changed, event.hlc);
  });
}

/**
 * The rechecks a return after an idle gap called for that this log no longer lists, though the
 * steps are still completed: another device did the step that ends the recheck (`reverifyUntil`)
 * without having received the return, and its stamp sorts first. A step it reopened is done again
 * anyway. A return of version 0.1.0 does not say what it called for, so a recheck that another
 * device's work ended before the return counts as lost: nothing shows that the returning device had
 * received that work.
 */
function lostRechecks(definition: ChecklistDefinition, before: RunState, event: Extract<RunEvent, { readonly type: "run.resumed" }>): readonly string[] {
  const listed = new Set(stepsToReverify(definition, { ...before, resumedHlc: event.hlc }));
  const lost = (stepId: string) => before.steps[stepId]?.status === "completed" && !listed.has(stepId);
  if (event.awaitingRecheck !== undefined) return event.awaitingRecheck.filter(lost);
  return allSteps(definition).flatMap(({ step }) => {
    if (!step.reverifyOnResume || step.reverifyUntil === undefined || !lost(step.id) || !stepApplies(definition, step, before)) return [];
    const until = before.steps[step.reverifyUntil];
    return until === undefined || until.status === "pending" || sameDevice(until.changedHlc, event.hlc) ? [] : [step.id];
  });
}

/**
 * The command context an event was issued with, as far as the event records it. The idle gap is
 * not judged again: its threshold was the diver's setting on that device, which the event does not
 * record, and a merged copy's gap would measure one device's clock against another's. A return
 * after a gap is recorded (`run.resumed`), and the recheck it calls for is judged from the events.
 */
function contextOf(event: RunEvent): CommandContext {
  return { now: event.at, hlc: event.hlc, newId: event.id, idleGapThresholdSeconds: Number.MAX_SAFE_INTEGER };
}

/**
 * What the command behind an applied event says about it against `before`: undefined when it
 * issues the same event, or the clash. Only the commands whose refusals protect the record are
 * asked: a completion, a skip, a timer start, a confirmation, and the run's completion. Of a
 * reopening only its reach is judged, and of a return after a gap only the rechecks it called for:
 * a second one from another device adds work and clashes with nothing. A cancelled timer, an
 * acknowledgement, and a note only add work or words. `changes` counts the changes of each step so
 * far, for an end of version 0.1.0.
 */
function replay(content: ConflictContent, before: RunState, event: RunEvent, changes: ReadonlyMap<string, number>): RunConflict | undefined {
  const { definition, text } = content;
  const context = contextOf(event);
  let result: CommandResult;
  switch (event.type) {
    case "step.completed": {
      const fields = findStep(definition, event.stepId)?.step.fields ?? [];
      const values: Record<string, FieldInput> = {};
      const cells: Partial<Record<CellPosition, string>> = {};
      for (const [fieldId, value] of Object.entries(event.values)) {
        values[fieldId] = inputOf(value);
        const field = fields.find((candidate) => candidate.id === fieldId);
        const position = field !== undefined && (field.kind === "number" || field.kind === "toggle") ? field.cell?.position : undefined;
        if (position !== undefined && (value.kind === "number" || value.kind === "toggle") && value.cellId !== undefined) cells[position] = value.cellId;
      }
      const overrideReason = event.timer?.override?.reason;
      result = completeStep(definition, before, { stepId: event.stepId, values, cellsByPosition: cells, ...(overrideReason === undefined ? {} : { overrideReason }) }, context);
      if (result.ok && result.value.type === "step.completed") {
        const otherStart = event.timerStartedHlc !== undefined && event.timerStartedHlc !== result.value.timerStartedHlc;
        if (otherStart || valuesKey(result.value.values) !== valuesKey(event.values) || timerKey(result.value.timer) !== timerKey(event.timer)) {
          return { eventId: event.id, kind: "differs" };
        }
        const stepIds = dependsOnOther(content, before, event);
        if (stepIds.length > 0) return { eventId: event.id, kind: "depends-on-other", stepIds };
      }
      break;
    }
    case "step.skipped":
      result = skipStep(definition, before, { stepId: event.stepId, reason: event.reason }, context);
      break;
    case "timer.started":
      result = startTimer(definition, before, { stepId: event.stepId }, context);
      break;
    case "step.reverified":
      result = reverifyStep(definition, before, { stepId: event.stepId }, context);
      if (result.ok && !confirmsHeld(before, event)) return { eventId: event.id, kind: "differs" };
      break;
    case "run.completed":
      result = completeRun(definition, before, { text, linearityThresholds: event.linearityThresholds ?? DEFAULT_LINEARITY_THRESHOLDS }, context);
      if (result.ok) {
        const stepIds = closedOther(before, event, orderedSteps(definition, before).map((view) => view.stepId), changes);
        if (stepIds.length > 0) return { eventId: event.id, kind: "closed-other", stepIds };
      }
      break;
    case "run.resumed": {
      const stepIds = lostRechecks(definition, before, event);
      return stepIds.length === 0 ? undefined : { eventId: event.id, kind: "recheck-lost", stepIds };
    }
    case "step.reopened": {
      // Rule 8.7: every completed or skipped step the reopening should have taken along. A step it
      // names beyond those was pending where it was recorded, and one more reopened only adds work.
      const named = new Set(event.alsoReopened ?? []);
      const stepIds = alsoReopenedBy(definition, before, event.stepId).filter((stepId) => !named.has(stepId) && (before.steps[stepId]?.status ?? "pending") !== "pending");
      return stepIds.length === 0 ? undefined : { eventId: event.id, kind: "reset-incomplete", stepIds };
    }
    default:
      return undefined;
  }
  return result.ok ? undefined : { eventId: event.id, kind: "refused", code: result.error.code };
}

/**
 * Rule 5.17: every clash in the run's events, the fold's anomalies first, in the fold's order,
 * then the applied events that clash, in canonical order. Empty for a log one device recorded.
 * Without `content`, or with content that is not the version the run started with, only the
 * anomalies and an end that closed other work are listed, because the commands cannot be asked. A
 * second end of the run that agrees with the first (a completion after a completion that closed the
 * same work, an abandonment after an abandonment, each with the same cell check thresholds) is no
 * clash: both devices ended the run the same way. With other thresholds it is one, because a run's
 * flags are worked out with the pair its end recorded (rule 6.8), and the kept end would settle them
 * without a word. Thresholds decide nothing in a list with no cell readings, so there they are not
 * compared.
 */
export function runConflicts(events: readonly RunEvent[], content?: ConflictContent): readonly RunConflict[] {
  const { ordered } = canonicalOrder(events);
  const start = ordered.find((event) => event.type === "run.started");
  if (start === undefined || start.type !== "run.started") return [];
  // The content must be the version the run started with, or every command refuses it.
  const usable =
    content !== undefined &&
    content.definition.id === start.content.checklistId &&
    content.definition.structureVersion === start.content.structureVersion &&
    content.text.checklistId === content.definition.id &&
    content.text.textVersion === start.content.textVersion;
  const replayed: RunConflict[] = [];
  const changes = new Map<string, number>();
  const state = foldRunVisiting(events, (before, event) => {
    if (usable) {
      const clash = replay(content, before, event, changes);
      if (clash !== undefined) replayed.push(clash);
    } else if (event.type === "run.completed" && event.closedSteps !== undefined) {
      // What an end closed is in the events themselves, so it is compared without the content too.
      const stepIds = closedOther(before, event, [], changes);
      if (stepIds.length > 0) replayed.push({ eventId: event.id, kind: "closed-other", stepIds });
    }
    if (event.type === "step.completed" || event.type === "step.skipped" || event.type === "step.reopened") {
      for (const stepId of new Set([event.stepId, ...(event.type === "step.reopened" ? (event.alsoReopened ?? []) : [])])) changes.set(stepId, (changes.get(stepId) ?? 0) + 1);
    }
  });
  if (state === null) return [];
  const byId = new Map(ordered.map((event) => [event.id, event]));
  // The end that stands is the first the fold applied: only notes apply after it.
  const standingEnd = ordered.find((event) => event.type === "run.completed" && !state.anomalies.some((anomaly) => anomaly.eventId === event.id)) as Extract<RunEvent, { readonly type: "run.completed" }> | undefined;
  const readsCells = !usable || content.definition.sections.some((section) => section.steps.some((step) => step.fields.some((field) => field.role === "cell-mv")));
  const anomalies = state.anomalies
    .filter((anomaly) => {
      if (anomaly.reason !== "after-run-ended") return true;
      const event = byId.get(anomaly.eventId);
      if (event?.type !== "run.completed" && event?.type !== "run.abandoned") return true;
      const sameEnd = event.type === (state.status === "completed" ? "run.completed" : "run.abandoned");
      const closedKey = (steps: Readonly<Record<string, string>> | undefined) => (steps === undefined ? "none" : canonicalJson(steps));
      if (event.type === "run.completed" && closedKey(event.closedSteps) !== closedKey(standingEnd?.closedSteps)) return true;
      return !(sameEnd && (!readsCells || thresholdsKey(event.linearityThresholds) === thresholdsKey(state.linearityThresholds)));
    })
    .map((anomaly): RunConflict => ({ eventId: anomaly.eventId, kind: "anomaly", reason: anomaly.reason }));
  return [...anomalies, ...replayed];
}

/** How many devices stamped the events. */
function deviceCount(events: readonly RunEvent[]): number {
  return new Set(events.flatMap((event) => deviceOf(event.hlc) ?? [])).size;
}

/**
 * Rule 5.17: whether the run's records can count. Every run whose content is held has the commands
 * asked about each event, one device's log included: a whole log one device recorded never clashes,
 * so one that does is missing an event, or holds a damaged one, as part of an export can. A
 * completed run with open steps (rule 5.12) never counts either, whatever left it so. Without the
 * content, records from more than one device cannot be told to fit, and one device's are taken as
 * they are unless an anomaly or the run's own end says otherwise.
 */
export function runStanding(events: readonly RunEvent[], content?: ConflictContent): RunStanding {
  const conflicts = runConflicts(events, content);
  const merged = deviceCount(events) > 1;
  if (merged && content === undefined) return { kind: "unchecked", conflicts };
  const state = conflicts.length > 0 || content === undefined ? null : foldRun(events);
  const open = content !== undefined && state !== null && runOutcome(content.definition, content.text, state).kind === "completed-with-open-steps";
  if (conflicts.length === 0 && !open) return { kind: "clear" };
  return { kind: merged ? "conflict" : "incomplete", conflicts };
}
