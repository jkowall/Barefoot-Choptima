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
import { completeRun, completeStep, reverifyStep, skipStep, startTimer } from "./commands";
import type { CommandContext, CommandError, CommandResult } from "./commands";
import { findStep } from "./content";
import { canonicalJson, canonicalOrder, foldRunVisiting } from "./fold";
import { sameDevice } from "./hlc";
import type { FoldAnomaly, LinearityThresholds, RecordedValue, RunEvent, RunState, TimerRecord } from "./types";
import type { FieldInput } from "./values";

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
  | { readonly eventId: string; readonly kind: "differs" };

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
 * asked: a completion, a skip, a timer start, a confirmation, and the run's completion. A
 * reopening, a cancelled timer, a resume, an acknowledgement, and a note only add work or words,
 * and a second one from another device clashes with nothing.
 */
function replay(content: ConflictContent, before: RunState, event: RunEvent): RunConflict | undefined {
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
        if (valuesKey(result.value.values) !== valuesKey(event.values) || timerKey(result.value.timer) !== timerKey(event.timer)) {
          return { eventId: event.id, kind: "differs" };
        }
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
      break;
    default:
      return undefined;
  }
  return result.ok ? undefined : { eventId: event.id, kind: "refused", code: result.error.code };
}

/**
 * Rule 5.17: every clash in the run's events, the fold's anomalies first, in the fold's order,
 * then the applied events that clash, in canonical order. Empty for a log one device recorded.
 * Without `content`, or with content that is not the version the run started with, only the
 * anomalies are listed, because the commands cannot be asked. A second end of the run that agrees
 * with the first (a completion after a completion, an abandonment after an abandonment, with the
 * same cell check thresholds) is no clash: both devices ended the run the same way. With other
 * thresholds it is one, because a run's flags are worked out with the pair its end recorded (rule
 * 6.8), and the kept end would settle them without a word. Thresholds decide nothing in a list with
 * no cell readings, so there they are not compared.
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
  const state = foldRunVisiting(events, (before, event) => {
    if (!usable) return;
    const clash = replay(content, before, event);
    if (clash !== undefined) replayed.push(clash);
  });
  if (state === null) return [];
  const byId = new Map(ordered.map((event) => [event.id, event]));
  const readsCells = !usable || content.definition.sections.some((section) => section.steps.some((step) => step.fields.some((field) => field.role === "cell-mv")));
  const anomalies = state.anomalies
    .filter((anomaly) => {
      if (anomaly.reason !== "after-run-ended") return true;
      const event = byId.get(anomaly.eventId);
      if (event?.type !== "run.completed" && event?.type !== "run.abandoned") return true;
      const sameEnd = event.type === (state.status === "completed" ? "run.completed" : "run.abandoned");
      return !(sameEnd && (!readsCells || thresholdsKey(event.linearityThresholds) === thresholdsKey(state.linearityThresholds)));
    })
    .map((anomaly): RunConflict => ({ eventId: anomaly.eventId, kind: "anomaly", reason: anomaly.reason }));
  return [...anomalies, ...replayed];
}
