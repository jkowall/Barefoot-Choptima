/**
 * Test helper: drives a run of the real shipped content through the engine commands, one step at a
 * time, with plausible default values that a plan can override. Used by the real-content tests and
 * the statistics tests. Never imported by application code.
 */
import { getChecklist, getChecklistText, getTextPack } from "../../checklists";
import type { CellPosition, ChecklistDefinition, ChecklistKind, FieldDefinition, UnitGeneration } from "../../checklists/types";
import { abandonRun, completeRun, completeStep, resumeRun, skipStep, startRun, startTimer } from "../commands";
import type { CommandContext, CommandResult } from "../commands";
import { allSteps } from "../content";
import { foldRun } from "../fold";
import { formatHlc, parseHlc } from "../hlc";
import { uuidv7 } from "../ids";
import type { LinearityThresholds, RunEvent, RunState } from "../types";
import { fieldVisible, stepApplies } from "../values";
import type { FieldInput } from "../values";

const BASE_MS = Date.UTC(2026, 0, 1, 8, 0, 0);
/** The idle-gap threshold every driven command carries. */
const IDLE_GAP_THRESHOLD_SECONDS = 7200;
export const DEFAULT_THRESHOLDS: LinearityThresholds = { betweenCells: 0.03, absolute: 0.05 };

/** Default millivolts by position, air then oxygen: vector L1 of documentation/cells.md. */
const MILLIVOLTS: Readonly<Record<CellPosition, readonly [string, string]>> = {
  "1": ["11.2", "53.5"],
  "2": ["11.8", "56.3"],
  "3C": ["12.4", "59.2"],
  "3H": ["10.9", "52.0"],
};

export interface RunPlan {
  readonly kind: ChecklistKind;
  readonly generation: UnitGeneration;
  /** A small number that makes the run id and event ids unique across a test. */
  readonly seed: number;
  /** When the run starts, in seconds after a fixed base instant. */
  readonly startSeconds: number;
  /** Values by step id, then field id. They replace defaults and add optional fields. */
  readonly values?: Readonly<Record<string, Readonly<Record<string, FieldInput>>>>;
  readonly cellsByPosition?: Readonly<Partial<Record<CellPosition, string>>>;
  /** Steps to skip, with the reason. */
  readonly skip?: Readonly<Record<string, string>>;
  /** Timed steps to finish early, with the override reason. */
  readonly earlyFinish?: Readonly<Record<string, string>>;
  /** Abandon the run when this step is reached, before doing it. */
  readonly abandonAt?: string;
  /**
   * When this step is reached, before doing it: wait past the idle-gap threshold, record the
   * return (`resumeRun`), and stop with the run active.
   */
  readonly pauseBefore?: string;
  /** When this step is reached, before doing it: stop with the run active, with no gap. */
  readonly stopBefore?: string;
  /** How the run ends; "complete" by default. */
  readonly end?: "complete" | "abandon" | "none";
  readonly thresholds?: LinearityThresholds;
}

export interface DrivenRun {
  readonly definition: ChecklistDefinition;
  readonly events: readonly RunEvent[];
  readonly state: RunState;
  /** The commands of the run that were issued, by name, in order. */
  readonly commands: readonly string[];
}

function defaultValue(field: FieldDefinition): FieldInput | undefined {
  switch (field.kind) {
    case "number":
      switch (field.quantity) {
        case "millivolts": {
          const pair = field.cell === undefined ? MILLIVOLTS["1"] : MILLIVOLTS[field.cell.position];
          return { kind: "number", raw: field.cell?.gas === "oxygen" ? pair[1] : pair[0], unit: "mV" };
        }
        case "volts":
          return { kind: "number", raw: "8.1", unit: "V" };
        case "percent":
          return { kind: "number", raw: field.role === "oxygen-o2-percent" ? "99.5" : "21", unit: "%" };
        case "pressure":
          return { kind: "number", raw: "200", unit: "bar" };
        case "minutes":
          return { kind: "number", raw: "60", unit: "min" };
      }
      return undefined;
    case "choice":
      return field.options[0] === undefined ? undefined : { kind: "choice", option: field.options[0] };
    case "text":
      return { kind: "text", text: "test" };
    case "toggle":
      return { kind: "toggle", on: false };
  }
}

export function testRunId(seed: number): string {
  const result = uuidv7(BASE_MS, Uint8Array.from([0, 0, 0, 0, 0, 0, 0, 0, seed % 256, 0]));
  if (!result.ok) throw new Error("run id");
  return result.value;
}

/** Drives a run of the real content as the plan says, and throws on any rejected command. */
export function driveRun(plan: RunPlan): DrivenRun {
  const definition = getChecklist(plan.kind, plan.generation);
  const text = getChecklistText(definition.id, "original");
  const textPack = getTextPack("original");
  if (text === undefined || textPack === undefined) throw new Error("text missing");
  const events: RunEvent[] = [];
  const commands: string[] = [];
  let seconds = plan.startSeconds;
  let sequence = 0;
  const state = (): RunState => {
    const folded = foldRun(events);
    if (folded === null) throw new Error("no run");
    return folded;
  };
  const issue = (name: string, command: (context: CommandContext) => CommandResult): void => {
    seconds += 5;
    sequence += 1;
    const ms = BASE_MS + seconds * 1000;
    const hlc = formatHlc({ ms, counter: 0, deviceId: "device1" });
    const id = uuidv7(ms, Uint8Array.from([0, 0, 0, 0, 0, 0, 0, plan.seed % 256, Math.floor(sequence / 256), sequence % 256]));
    if (!hlc.ok || !id.ok) throw new Error("context");
    const result = command({ now: new Date(ms).toISOString(), hlc: hlc.value, newId: id.value, idleGapThresholdSeconds: IDLE_GAP_THRESHOLD_SECONDS });
    if (!result.ok) throw new Error(`${name} rejected: ${JSON.stringify(result.error)}`);
    events.push(result.value);
    commands.push(name);
  };
  const thresholds = plan.thresholds ?? DEFAULT_THRESHOLDS;

  issue("startRun", (c) => startRun(definition, null, { runId: testRunId(plan.seed), textPack }, c));
  for (const { step } of allSteps(definition)) {
    if (plan.abandonAt === step.id) {
      issue("abandonRun", (c) => abandonRun(definition, state(), { reason: "abandoned in test", linearityThresholds: thresholds }, c));
      return { definition, events, state: state(), commands };
    }
    if (plan.stopBefore === step.id) return { definition, events, state: state(), commands };
    if (plan.pauseBefore === step.id) {
      seconds += IDLE_GAP_THRESHOLD_SECONDS;
      issue("resumeRun", (c) => resumeRun(definition, state(), {}, c));
      return { definition, events, state: state(), commands };
    }
    if (!stepApplies(definition, step, state())) continue;
    const reason = plan.skip?.[step.id];
    if (reason !== undefined) {
      issue("skipStep", (c) => skipStep(definition, state(), { stepId: step.id, reason }, c));
      continue;
    }
    const given = plan.values?.[step.id] ?? {};
    const candidate: Record<string, FieldInput> = {};
    for (const field of step.fields) {
      const value = given[field.id] ?? (field.required ? defaultValue(field) : undefined);
      if (value !== undefined) candidate[field.id] = value;
    }
    const values: Record<string, FieldInput> = {};
    for (const field of step.fields) {
      const value = candidate[field.id];
      if (value !== undefined && fieldVisible(field, state(), { stepId: step.id, values: candidate })) values[field.id] = value;
    }
    const early = plan.earlyFinish?.[step.id];
    if (step.timer !== undefined) {
      issue("startTimer", (c) => startTimer(definition, state(), { stepId: step.id }, c));
      if (early === undefined) seconds += step.timer.minimumSeconds;
    }
    issue("completeStep", (c) =>
      completeStep(definition, state(), { stepId: step.id, text, values, cellsByPosition: plan.cellsByPosition ?? {}, ...(early === undefined ? {} : { overrideReason: early }) }, c),
    );
  }
  if (plan.end === "abandon") issue("abandonRun", (c) => abandonRun(definition, state(), { linearityThresholds: thresholds }, c));
  else if (plan.end !== "none") issue("completeRun", (c) => completeRun(definition, state(), { text, linearityThresholds: thresholds }, c));
  return { definition, events, state: state(), commands };
}

export interface RunContinuation {
  readonly definition: ChecklistDefinition;
  readonly events: () => readonly RunEvent[];
  readonly state: () => RunState;
  /** A context five seconds after the last command, stamped after every event so far. */
  readonly context: () => CommandContext;
  /** Runs a command; appends its event when accepted, and returns the result either way. */
  readonly run: (command: (context: CommandContext) => CommandResult) => CommandResult;
  /** The values a default completion of this step would give, as `driveRun` gives them. */
  readonly defaults: (stepId: string) => Readonly<Record<string, FieldInput>>;
}

/**
 * Continues a driven run one command at a time, on the same device and clock, so a test can issue
 * commands that `driveRun` does not, and see the ones the engine refuses.
 */
export function continueRun(run: DrivenRun, seed: number): RunContinuation {
  const events: RunEvent[] = [...run.events];
  const definition = run.definition;
  let sequence = 0;
  const state = (): RunState => {
    const folded = foldRun(events);
    if (folded === null) throw new Error("no run");
    return folded;
  };
  const lastMs = (): number => {
    const parsed = parseHlc(state().lastHlc);
    if (!parsed.ok) throw new Error("stamp");
    return parsed.value.ms;
  };
  const context = (): CommandContext => {
    const ms = lastMs() + 5000;
    const hlc = formatHlc({ ms, counter: 0, deviceId: "device1" });
    const id = uuidv7(ms, Uint8Array.from([0, 0, 0, 0, 0, 1, seed % 256, 0, Math.floor(sequence / 256) % 256, sequence % 256]));
    if (!hlc.ok || !id.ok) throw new Error("context");
    return { now: new Date(ms).toISOString(), hlc: hlc.value, newId: id.value, idleGapThresholdSeconds: IDLE_GAP_THRESHOLD_SECONDS };
  };
  return {
    definition,
    events: () => events,
    state,
    context,
    run: (command) => {
      sequence += 1;
      const result = command(context());
      if (result.ok) events.push(result.value);
      return result;
    },
    defaults: (stepId) => {
      const step = allSteps(definition).find((located) => located.step.id === stepId)?.step;
      if (step === undefined) throw new Error(`no step ${stepId}`);
      const values: Record<string, FieldInput> = {};
      for (const field of step.fields) {
        const value = field.required ? defaultValue(field) : undefined;
        if (value !== undefined) values[field.id] = value;
      }
      return values;
    },
  };
}
