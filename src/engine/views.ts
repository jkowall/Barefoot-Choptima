/**
 * What screens need, derived from a definition and a folded state (rule 1.5). Pure. Steps outside
 * the run's section scope, and steps whose `appliesWhen` does not hold, are left out of the lists
 * screens show (rule 6.6).
 */
import type {
  CellPosition,
  ChecklistDefinition,
  ChecklistText,
  ExpectedRange,
  FieldDefinition,
  NumberField,
  Quantity,
  StepDefinition,
  StepText,
  StepWording,
} from "../checklists/types";
import type { Instant, NumberUnit, RecordedValue, RunState, StepState, StepStatus, TimerRecord } from "./types";
import type { Result } from "./result";
import { allSteps, findStep, stepDependencies } from "./content";
import { deviceOf } from "./hlc";
import { instantMs } from "./instant";
import { conditionHolds, fieldVisible, parseDecimal, stepApplies } from "./values";
import { analyzeGas } from "./gas";
import type { CurrentInput, FieldInput } from "./values";

export interface StepView {
  readonly stepId: string;
  readonly sectionId: string;
  readonly officialNumber: number | null;
  readonly status: StepStatus;
}

function statusOf(state: RunState, stepId: string): StepStatus {
  return state.steps[stepId]?.status ?? "pending";
}

/** The steps that apply to this run, in official order, with their status (rule 6.6). */
export function orderedSteps(definition: ChecklistDefinition, state: RunState): readonly StepView[] {
  return allSteps(definition)
    .filter(({ step }) => stepApplies(definition, step, state))
    .map(({ step, sectionId }) => ({
      stepId: step.id,
      sectionId,
      officialNumber: step.officialNumber,
      status: statusOf(state, step.id),
    }));
}

/** The first applicable step that is still pending, or undefined when none is. */
export function nextStep(definition: ChecklistDefinition, state: RunState): StepView | undefined {
  return orderedSteps(definition, state).find((view) => view.status === "pending");
}

export interface Progress {
  readonly applicable: number;
  readonly completed: number;
  readonly skipped: number;
  readonly pending: number;
}

export function progress(definition: ChecklistDefinition, state: RunState): Progress {
  const views = orderedSteps(definition, state);
  const count = (status: StepStatus) => views.filter((view) => view.status === status).length;
  return { applicable: views.length, completed: count("completed"), skipped: count("skipped"), pending: count("pending") };
}

/** Steps that apply and are neither completed nor skipped (rule 5.8). Works on ended runs (rule 5.12). */
export function outstandingSteps(definition: ChecklistDefinition, state: RunState): readonly string[] {
  return orderedSteps(definition, state)
    .filter((view) => view.status === "pending")
    .map((view) => view.stepId);
}

/**
 * Rule 5.10: completed steps that apply and depend, through a condition, on a step whose
 * `changedHlc` is later than their own `completedHlc`. Completing a step again gives it a later
 * `completedHlc`, which always clears its staleness. Works on ended runs too (rule 5.12).
 */
export function staleSteps(definition: ChecklistDefinition, text: ChecklistText, state: RunState): readonly string[] {
  return allSteps(definition)
    .filter(({ step }) => {
      const own = state.steps[step.id];
      if (own === undefined || own.status !== "completed" || !stepApplies(definition, step, state)) return false;
      const ownHlc = own.completedHlc ?? "";
      return stepDependencies(step, text.steps[step.id]).some((dependencyId) => {
        const changed = state.steps[dependencyId]?.changedHlc;
        return changed !== undefined && changed > ownHlc;
      });
    })
    .map(({ step }) => step.id);
}

/**
 * Rule 5.11: completed steps that no longer apply. They are neither stale nor required; their
 * completion stays in the record and is shown as no longer applying.
 */
export function noLongerApplying(definition: ChecklistDefinition, state: RunState): readonly StepView[] {
  return allSteps(definition)
    .filter(({ step }) => statusOf(state, step.id) === "completed" && !stepApplies(definition, step, state))
    .map(({ step, sectionId }) => ({ stepId: step.id, sectionId, officialNumber: step.officialNumber, status: "completed" }));
}

/**
 * Rule 8.4: after a resume, the steps awaiting re-verification: they apply, are completed, are
 * marked `reverifyOnResume`, were completed before the latest resume, and have not been re-verified
 * since. A step with `reverifyUntil` is listed only while that later step applies and is pending.
 * A step whose re-verification kind is `"run-again"` (a step with a timer, or one the content marks
 * `reverifyRequiresRedo`) ignores `reverifiedHlc`: it stays listed until it is reopened or completed
 * again after the latest resume, so a `step.reverified` event from any source never clears it.
 * Most recently completed first.
 */
export function stepsToReverify(definition: ChecklistDefinition, state: RunState): readonly string[] {
  const resumed = state.resumedHlc;
  if (resumed === undefined) return [];
  return allSteps(definition)
    .filter(({ step }) => {
      const own = state.steps[step.id];
      if (!step.reverifyOnResume || own === undefined || own.status !== "completed") return false;
      if (!stepApplies(definition, step, state)) return false;
      if (step.reverifyUntil !== undefined) {
        // Listed only while the named later step applies and is pending. An unknown target is
        // invalid content (rule 6.7); the step then stays listed, the conservative reading.
        const until = findStep(definition, step.reverifyUntil);
        if (until !== undefined && (!stepApplies(definition, until.step, state) || statusOf(state, until.step.id) !== "pending")) {
          return false;
        }
      }
      const completed = own.completedHlc ?? "";
      if (!(completed < resumed)) return false;
      // Rule 8.4: a step that is run again is never confirmed, so a re-verification does not count.
      if (mustRunAgain(step)) return true;
      return own.reverifiedHlc === undefined || own.reverifiedHlc < resumed;
    })
    .map(({ step }) => ({ id: step.id, hlc: state.steps[step.id]?.completedHlc ?? "" }))
    .sort((a, b) => (a.hlc < b.hlc ? 1 : a.hlc > b.hlc ? -1 : 0))
    .map((entry) => entry.id);
}

/** Rules 8.4 and 8.5: a step with a timer, or one the content marks `reverifyRequiresRedo`. */
export function mustRunAgain(step: StepDefinition): boolean {
  return step.timer !== undefined || step.reverifyRequiresRedo === true;
}

/**
 * Rule 8.5: how a step on the `stepsToReverify` list is dealt with. A step with a timer, or one the
 * content marks `reverifyRequiresRedo` (Survival's flush and calibration), is `"run-again"`
 * (reopened and done again; `reverifyStep` refuses it with `must-run-again`); any other step is
 * `"confirm"` (`reverifyStep` accepts it). It does not say whether the step is listed. For a step
 * id the definition does not hold it returns `"run-again"`, the reading that never offers a
 * confirmation; `reverifyStep` refuses such an id with `unknown-step`.
 */
export function reverificationKind(definition: ChecklistDefinition, stepId: string): "confirm" | "run-again" {
  const located = findStep(definition, stepId);
  if (located === undefined || mustRunAgain(located.step)) return "run-again";
  return "confirm";
}

export type RunOutcome =
  | { readonly kind: "active" }
  | { readonly kind: "abandoned" }
  | { readonly kind: "completed" }
  /** Rule 5.12: the run ended as completed, but merged events left steps pending, stale, or awaiting re-verification. */
  | {
      readonly kind: "completed-with-open-steps";
      readonly outstanding: readonly string[];
      readonly stale: readonly string[];
      readonly reverify: readonly string[];
    };

/** How the record should present a run's end. Never a verdict: completed means every step was done or skipped. */
export function runOutcome(definition: ChecklistDefinition, text: ChecklistText, state: RunState): RunOutcome {
  if (state.status !== "completed") return { kind: state.status };
  const outstanding = outstandingSteps(definition, state);
  const stale = staleSteps(definition, text, state);
  // A resume merged with another copy's completion leaves steps to recheck in an ended run.
  const reverify = stepsToReverify(definition, state);
  if (outstanding.length === 0 && stale.length === 0 && reverify.length === 0) return { kind: "completed" };
  return { kind: "completed-with-open-steps", outstanding, stale, reverify };
}

/** The step's wording: the first text variant whose condition holds replaces action and detail. */
export function stepWording(text: StepText, state: RunState, current?: CurrentInput): StepWording {
  const variant = text.variants?.find((candidate) => conditionHolds(candidate.when, state, current));
  const chosen: StepWording = variant ?? text;
  return chosen.detail === undefined ? { action: chosen.action } : { action: chosen.action, detail: chosen.detail };
}

export type ValueError =
  | { readonly code: "invalid-gas"; readonly fieldIds: readonly string[] }
  | { readonly code: "missing-value"; readonly fieldIds: readonly string[] }
  | { readonly code: "invalid-number"; readonly fieldIds: readonly string[] }
  | { readonly code: "invalid-choice"; readonly fieldIds: readonly string[] }
  | { readonly code: "text-too-long"; readonly fieldIds: readonly string[] }
  /** A value of the wrong kind for its field, or a number in a unit the field does not take. */
  | { readonly code: "invalid-value"; readonly fieldIds: readonly string[] }
  | { readonly code: "unexpected-value"; readonly fieldIds: readonly string[] };

export interface CompletionValuesInput {
  readonly stepId: string;
  readonly values: Readonly<Record<string, FieldInput>>;
  /** The cell id that currently sits in each position, from the cell inventory. */
  readonly cellsByPosition: Readonly<Partial<Record<CellPosition, string>>>;
}

const FIXED_UNITS: Readonly<Record<Exclude<Quantity, "pressure">, NumberUnit>> = {
  millivolts: "mV",
  volts: "V",
  percent: "%",
  minutes: "min",
};

function unitAllowed(field: NumberField, unit: NumberUnit): boolean {
  if (field.quantity === "pressure") return unit === "bar" || unit === "psi";
  return FIXED_UNITS[field.quantity] === unit;
}

/** An input that holds nothing: a number or text that is empty after trimming. */
function isBlank(value: FieldInput | undefined): boolean {
  if (value === undefined) return true;
  if (value.kind === "number") return value.raw.trim() === "";
  if (value.kind === "text") return value.text.trim() === "";
  return false;
}

type FieldCheck =
  | { readonly kind: "ok"; readonly value: RecordedValue }
  | { readonly kind: "invalid-number" }
  | { readonly kind: "invalid-choice" }
  | { readonly kind: "text-too-long" }
  | { readonly kind: "invalid-value" };

function withCell(cellId: string | undefined): { readonly cellId?: string } {
  return cellId === undefined ? {} : { cellId };
}

function checkField(field: FieldDefinition, value: FieldInput, cells: CompletionValuesInput["cellsByPosition"]): FieldCheck {
  switch (field.kind) {
    case "number": {
      if (value.kind !== "number" || !unitAllowed(field, value.unit)) return { kind: "invalid-value" };
      const raw = value.raw.trim();
      if (!parseDecimal(raw).ok) return { kind: "invalid-number" };
      const cellId = field.cell === undefined ? undefined : cells[field.cell.position];
      return { kind: "ok", value: { kind: "number", raw, unit: value.unit, ...withCell(cellId) } };
    }
    case "choice":
      if (value.kind !== "choice") return { kind: "invalid-value" };
      if (!field.options.includes(value.option)) return { kind: "invalid-choice" };
      return { kind: "ok", value: { kind: "choice", option: value.option } };
    case "text":
      if (value.kind !== "text") return { kind: "invalid-value" };
      if (value.text.length > field.maxLength) return { kind: "text-too-long" };
      return { kind: "ok", value: { kind: "text", text: value.text } };
    case "toggle": {
      if (value.kind !== "toggle") return { kind: "invalid-value" };
      const cellId = field.cell === undefined ? undefined : cells[field.cell.position];
      return { kind: "ok", value: { kind: "toggle", on: value.on, ...withCell(cellId) } };
    }
  }
}

/**
 * Rules 5.4 and 5.5 (values part): the values a completion of this step would record, or why it
 * cannot. Numbers are stored trimmed and otherwise exactly as typed (rule 6.1). A blank input counts
 * as no value. A step not in the definition has no fields, so any value given for it is unexpected.
 */
export function valuesForCompletion(
  definition: ChecklistDefinition,
  state: RunState,
  input: CompletionValuesInput,
): Result<Readonly<Record<string, RecordedValue>>, ValueError> {
  const located = findStep(definition, input.stepId);
  const fields = located?.step.fields ?? [];
  const current: CurrentInput = { stepId: input.stepId, values: input.values };
  const visible = fields.filter((field) => fieldVisible(field, state, current));
  const recorded: Record<string, RecordedValue> = {};
  const missing: string[] = [];
  const invalidNumber: string[] = [];
  const invalidChoice: string[] = [];
  const textTooLong: string[] = [];
  const invalidValue: string[] = [];
  for (const field of visible) {
    const value = input.values[field.id];
    if (value === undefined || isBlank(value)) {
      if (field.required) missing.push(field.id);
      continue;
    }
    const check = checkField(field, value, input.cellsByPosition);
    if (check.kind === "ok") recorded[field.id] = check.value;
    else if (check.kind === "invalid-number") invalidNumber.push(field.id);
    else if (check.kind === "invalid-choice") invalidChoice.push(field.id);
    else if (check.kind === "text-too-long") textTooLong.push(field.id);
    else invalidValue.push(field.id);
  }
  const visibleIds = new Set(visible.map((field) => field.id));
  const unexpected = Object.keys(input.values)
    .filter((fieldId) => !visibleIds.has(fieldId) && !isBlank(input.values[fieldId]))
    .sort();
  if (missing.length > 0) return { ok: false, error: { code: "missing-value", fieldIds: missing } };
  if (invalidNumber.length > 0) return { ok: false, error: { code: "invalid-number", fieldIds: invalidNumber } };
  if (invalidChoice.length > 0) return { ok: false, error: { code: "invalid-choice", fieldIds: invalidChoice } };
  if (textTooLong.length > 0) return { ok: false, error: { code: "text-too-long", fieldIds: textTooLong } };
  if (invalidValue.length > 0) return { ok: false, error: { code: "invalid-value", fieldIds: invalidValue } };
  if (unexpected.length > 0) return { ok: false, error: { code: "unexpected-value", fieldIds: unexpected } };
  const invalidGas = analyzeGas(visible, recorded).filter((group) => group.errors.length > 0);
  if (invalidGas.length > 0) {
    return { ok: false, error: { code: "invalid-gas", fieldIds: invalidGas.flatMap((group) => group.fields.map((field) => field.id)) } };
  }
  return { ok: true, value: recorded };
}

export interface RangeFlag {
  readonly fieldId: string;
  /** The stored string, exactly as typed (rule 6.3). */
  readonly raw: string;
  readonly direction: "below" | "above";
  readonly range: ExpectedRange;
}

/**
 * Rule 5.9: number values outside their field's expected range. Bounds are inclusive. Values that
 * do not parse are not flagged here (they cannot be recorded), and pressure fields are skipped
 * because pressure has no fixed unit.
 */
export function rangeFlags(step: StepDefinition, values: Readonly<Record<string, RecordedValue>>): readonly RangeFlag[] {
  const flags: RangeFlag[] = [];
  for (const field of step.fields) {
    if (field.kind !== "number" || field.expected === undefined || field.quantity === "pressure") continue;
    const value = values[field.id];
    if (value === undefined || value.kind !== "number") continue;
    const parsed = parseDecimal(value.raw.trim());
    if (!parsed.ok) continue;
    const range = field.expected;
    if (range.min !== undefined && parsed.value < range.min) flags.push({ fieldId: field.id, raw: value.raw, direction: "below", range });
    else if (range.max !== undefined && parsed.value > range.max) flags.push({ fieldId: field.id, raw: value.raw, direction: "above", range });
  }
  return flags;
}

export type TimerStatus =
  | { readonly kind: "none" }
  | { readonly kind: "not-started"; readonly minimumSeconds: number }
  | {
      readonly kind: "running";
      readonly startedAt: Instant;
      readonly minimumSeconds: number;
      /** From the start to `now`. Across two devices' clocks (`startedElsewhere`) it is not a measurement. */
      readonly elapsedMs: number;
      /** Whole seconds until the minimum, rounded up; 0 once it has elapsed. The whole minimum when started elsewhere. */
      readonly remainingSeconds: number;
      /** Never true for a timer started elsewhere: two clocks cannot show that the minimum passed. */
      readonly minimumMet: boolean;
      /**
       * Rule 7.5: the start was read from another device's clock than the one asking. Present only
       * when true, and only when the caller names its device or says it does not know it.
       */
      readonly startedElsewhere?: true;
      /** Rule 7.5: the device asking does not know its own id, so it cannot tell whose clock gave the start. */
      readonly deviceUnknown?: true;
    }
  /** The start or `now` is not a valid instant, so elapsed time is unknown. */
  | { readonly kind: "unreadable"; readonly startedAt: Instant; readonly minimumSeconds: number }
  | {
      readonly kind: "recorded";
      readonly record: TimerRecord;
      /** Rule 7.6: this log does not show that one clock gave the start and the end. Present only when true. */
      readonly unmeasured?: true;
    };

/**
 * Rules 7.1 to 7.6: a timer's status at `now`, computed from its start; nothing ticks. With
 * `deviceId`, the device asking, a timer whose start was recorded on another device is reported
 * as `startedElsewhere`, and its minimum is never met: `now` and the start come from two clocks.
 * With `deviceId` null, a device that could not read its own id, no timer can be shown to be its
 * own, so every running one is reported that way (`deviceUnknown`).
 */
export function timerStatus(step: StepDefinition, stepState: StepState | undefined, now: Instant, deviceId?: string | null): TimerStatus {
  if (step.timer === undefined) return { kind: "none" };
  const minimumSeconds = step.timer.minimumSeconds;
  if (stepState?.status === "completed" && stepState.timer !== undefined) {
    return { kind: "recorded", record: stepState.timer, ...(stepState.timerUnmeasured === true ? { unmeasured: true } : {}) };
  }
  const startedAt = stepState?.timerStartedAt;
  if (startedAt === undefined) return { kind: "not-started", minimumSeconds };
  const start = instantMs(startedAt);
  const end = instantMs(now);
  if (start === undefined || end === undefined) return { kind: "unreadable", startedAt, minimumSeconds };
  // Rule 7.4: an elapsed time below zero counts as zero.
  const elapsedMs = Math.max(0, end - start);
  // Rule 7.5: the device whose clock the start was read from, when the state says.
  const startedOn = deviceOf(stepState?.timerStartedHlc);
  if (deviceId === null) {
    return { kind: "running", startedAt, minimumSeconds, elapsedMs, remainingSeconds: minimumSeconds, minimumMet: false, startedElsewhere: true, deviceUnknown: true };
  }
  if (deviceId !== undefined && startedOn !== undefined && startedOn !== deviceId) {
    return { kind: "running", startedAt, minimumSeconds, elapsedMs, remainingSeconds: minimumSeconds, minimumMet: false, startedElsewhere: true };
  }
  const remainingMs = minimumSeconds * 1000 - elapsedMs;
  return {
    kind: "running",
    startedAt,
    minimumSeconds,
    elapsedMs,
    remainingSeconds: Math.max(0, Math.ceil(remainingMs / 1000)),
    minimumMet: remainingMs <= 0,
  };
}

/**
 * Rule 7.6: whole seconds the recorded timer ran, from its start to its end. Undefined when the
 * step holds no timer record, when this log does not show that one clock gave both ends
 * (`timerUnmeasured`), and when either end cannot be read. Every screen that shows how long a
 * recorded timer ran asks here, so none subtracts two devices' clocks.
 */
export function timerRanSeconds(stepState: StepState | undefined): number | undefined {
  if (stepState?.timer === undefined || stepState.timerUnmeasured === true) return undefined;
  const start = instantMs(stepState.timer.startedAt);
  const end = instantMs(stepState.timer.endedAt);
  if (start === undefined || end === undefined) return undefined;
  return Math.max(0, Math.floor((end - start) / 1000));
}

/**
 * Rule 8.1: whole seconds from the last work on the run to `now`, for an active run, never negative.
 * Undefined for an ended run or an unreadable instant. A measure only while `gapUnknown` is false.
 */
export function idleGapSeconds(state: RunState, now: Instant): number | undefined {
  if (state.status !== "active") return undefined;
  const last = instantMs(state.lastWorkAt);
  const end = instantMs(now);
  if (last === undefined || end === undefined) return undefined;
  return Math.max(0, Math.floor((end - last) / 1000));
}

/** Rule 8.1: how far a device's clock may step back, as when it is set by the network, before the gap counts as unknown. */
export const CLOCK_SLACK_SECONDS = 60;

/**
 * Rule 8.1: true for an active run when no clock can tell how long it sat: the last work on it was
 * done on another device, whose clock may differ from this one by any amount, or this device's clock
 * now reads earlier than it did then. Such a gap is taken as one past any threshold (rule 8.2).
 */
export function gapUnknown(state: RunState, now: Instant, deviceId: string): boolean {
  if (state.status !== "active") return false;
  if (deviceOf(state.lastWorkHlc) !== deviceId) return true;
  const last = instantMs(state.lastWorkAt);
  const end = instantMs(now);
  return last !== undefined && end !== undefined && end < last - CLOCK_SLACK_SECONDS * 1000;
}

/** What rules 8.1 and 8.2 say of the time since the last work on a run. */
export interface ReturnGap {
  /** True when the return must be recorded before the run goes on. */
  readonly due: boolean;
  /** The time the run sat, in seconds. Absent when no clock can tell it, and for an ended run. */
  readonly gapSeconds?: number;
}

/**
 * Rule 8.2: whether a return is due. It is after a gap past the threshold or of unknown length, and
 * it stays due once it was seen to be: `returnDueHlc` is the stamp of the last work a return was
 * already found due after, so a clock that is corrected or set back cannot take the return away
 * again. The time is then not known either, unless the clock still shows a gap past the threshold.
 */
export function returnGap(state: RunState, now: Instant, deviceId: string, thresholdSeconds: number, returnDueHlc?: string): ReturnGap {
  if (state.status !== "active") return { due: false };
  if (gapUnknown(state, now, deviceId)) return { due: true };
  // An unreadable `lastWorkAt` gives no gap; storage validates instants when events are read.
  const gapSeconds = idleGapSeconds(state, now) ?? 0;
  if (gapSeconds > thresholdSeconds) return { due: true, gapSeconds };
  return returnDueHlc !== undefined && returnDueHlc === state.lastWorkHlc ? { due: true } : { due: false, gapSeconds };
}
