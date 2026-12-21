/**
 * Several devices with their own clocks, each holding its own copy of one run, for the rule 4.13
 * and rule 5.17 property tests. Devices issue commands against their own copy and send each other
 * any part of their copy, in any order, as sync pages, a held change, or an older export would.
 * Not real content, and never imported by application code.
 */
import type { ChecklistDefinition } from "../../checklists/types";
import type { RunEvent, RunState } from "../types";
import type { CommandContext, CommandResult, CompleteStepInput } from "../commands";
import { cancelTimer, completeRun, completeStep, reopenStep, resumeRun, reverifyStep, skipStep, startRun, startTimer } from "../commands";
import { foldRun } from "../fold";
import { nextHlc } from "../hlc";
import type { FieldInput } from "../values";
import { reverificationKind, stepsToReverify } from "../views";
import { THRESHOLDS, checklistText, definition, testId, textPack } from "./fixtures";

/**
 * The fixture with a redo sequence in the middle: `cells` comes before the sequence, so no reset
 * reaches it; `pressure` and `scrubber` are the sequence; `packing` (radial only), `prebreathe`
 * (timed), `battery`, and `loop` come after it and are reopened with it.
 */
export const middleDefinition: ChecklistDefinition = { ...definition, redoSequence: ["pressure", "scrubber"], redoReopensLaterSteps: true };
export const middleContent = { definition: middleDefinition, text: checklistText } as const;

export const DEVICE_STEP_IDS = ["cells", "pressure", "scrubber", "packing", "prebreathe", "battery", "loop"] as const;
export const DEVICE_IDS = ["devicea", "deviceb", "devicec"] as const;
export const DEVICE_RUN_ID = testId(9999);
const CELLS = { "1": "cell-A", "2": "cell-B" } as const;
const BASE = Date.UTC(2026, 11, 19, 12, 0, 0);

const num = (raw: string, unit: "mV" | "V" | "min" | "bar"): FieldInput => ({ kind: "number", raw, unit });
const choice = (option: string): FieldInput => ({ kind: "choice", option });

function valuesFor(stepId: string, radial: boolean): CompleteStepInput["values"] {
  switch (stepId) {
    case "cells":
      return { c1: num("10.5", "mV"), c2: num("11", "mV") };
    case "pressure":
      return { o2: num("200", "bar") };
    case "scrubber":
      return radial ? { kind: choice("radial"), sorb: choice("granular"), minutes: num("30", "min") } : { kind: choice("axial"), sorb: choice("granular") };
    case "battery":
      return { volts: num("1.6", "V") };
    default:
      return {};
  }
}

export interface DeviceOp {
  readonly device: number;
  /**
   * 0 complete (with an override reason, used only when the timer is short), 1 skip, 2 reopen,
   * 3 start the timer, 4 confirm, 5 resume, 6 complete the run, 7 cancel the timer, 8 complete
   * without an override reason, 9 send events to another device.
   */
  readonly action: number;
  readonly step: number;
  readonly radial: boolean;
  /** For a send: the device that receives. */
  readonly to: number;
  /** For a send: event `i` of the sender's copy goes when bit `i % 31` is set; -1 sends every event. */
  readonly mask: number;
  /** For a send: the receiver takes the events in reverse order. Order must never matter. */
  readonly reverse: boolean;
  /** True seconds that pass before the operation. */
  readonly advance: number;
}

export interface Simulation {
  /** Each device's copy, in the order it took the events in. */
  readonly logs: readonly (readonly RunEvent[])[];
  /** Every event any device made, once each. */
  readonly union: readonly RunEvent[];
  /** For each event a device made, the ids of the events its copy held then. */
  readonly known: ReadonlyMap<string, ReadonlySet<string>>;
  /** For each event, the index of the device that made it. */
  readonly madeBy: ReadonlyMap<string, number>;
}

/**
 * Plays the operations. Device 0 starts the run. Each device stamps with `nextHlc` on its own copy
 * and its own wall clock, which runs `offsets[device]` milliseconds from true time, so a device
 * whose clock is behind still stamps after everything it holds (rule 5.13). A device whose copy
 * holds no start yet issues nothing. A refused command records nothing. `record` changes what a
 * device writes for an event it issues, for a device running an older build (`as010`), and
 * `is010` says which devices those are: they know no gap of unknown length (rule 8.1). Any other
 * device that takes a run over does what the app asks of the diver first: it records the return,
 * and confirms each listed step that can be confirmed.
 */
export function simulateDevices(offsets: readonly number[], ops: readonly DeviceOp[], record: (event: RunEvent, device: number) => RunEvent = (event) => event, is010: (device: number) => boolean = () => false): Simulation {
  const count = offsets.length;
  const logs: RunEvent[][] = Array.from({ length: count }, () => []);
  const known = new Map<string, ReadonlySet<string>>();
  const madeBy = new Map<string, number>();
  let tick = 0;
  let trueMs = BASE;
  type Command = (state: RunState | null, context: CommandContext) => CommandResult;
  const takeOver = (device: number) => {
    issue(device, (state, c) => resumeRun(middleDefinition, state as RunState, {}, c));
    const listed = stepsToReverify(middleDefinition, foldRun(logs[device] ?? []) as RunState);
    for (const stepId of listed) if (reverificationKind(middleDefinition, stepId) === "confirm") issue(device, (state, c) => reverifyStep(middleDefinition, state as RunState, { stepId }, c));
  };
  const issue = (device: number, command: Command): void => {
    tick += 1;
    const log = logs[device] ?? [];
    const state = foldRun(log);
    const ms = trueMs + (offsets[device] ?? 0);
    const hlc = nextHlc(state?.lastHlc, ms, DEVICE_IDS[device] ?? "devicex");
    if (!hlc.ok) throw new Error("hlc");
    const now = new Date(ms).toISOString();
    const result = command(state !== null && is010(device) ? { ...state, lastWorkAt: now, lastWorkHlc: hlc.value } : state, { now, hlc: hlc.value, newId: testId(tick), idleGapThresholdSeconds: 1e9 });
    if (!result.ok && result.error.code === "idle-gap") {
      takeOver(device);
      issue(device, command);
      return;
    }
    if (!result.ok) return;
    known.set(result.value.id, new Set(log.map((event) => event.id)));
    madeBy.set(result.value.id, device);
    log.push(record(result.value, device));
  };
  issue(0, (state, c) => startRun(middleDefinition, state, { runId: DEVICE_RUN_ID, textPack }, c));
  for (const op of ops) {
    trueMs += op.advance * 1000;
    const device = op.device % count;
    if (op.action >= 9) {
      const to = op.to % count;
      if (to === device) continue;
      const from = logs[device] ?? [];
      const target = logs[to] ?? [];
      const held = new Set(target.map((event) => event.id));
      const sent = from.filter((event, index) => !held.has(event.id) && (op.mask === -1 || ((op.mask >>> (index % 31)) & 1) === 1));
      target.push(...(op.reverse ? [...sent].reverse() : sent));
      continue;
    }
    const stepId = DEVICE_STEP_IDS[op.step % DEVICE_STEP_IDS.length] ?? "cells";
    issue(device, (state, c) => {
      if (state === null) return { ok: false, error: { code: "run-ended" } };
      switch (op.action) {
        case 0:
        case 8:
          return completeStep(middleDefinition, state, { stepId, values: valuesFor(stepId, op.radial), cellsByPosition: CELLS, ...(op.action === 0 ? { overrideReason: "test run" } : {}) }, c);
        case 1:
          return skipStep(middleDefinition, state, { stepId, reason: "not today" }, c);
        case 2:
          return reopenStep(middleDefinition, state, { stepId }, c);
        case 3:
          return startTimer(middleDefinition, state, { stepId }, c);
        case 4:
          return reverifyStep(middleDefinition, state, { stepId }, c);
        case 5:
          return resumeRun(middleDefinition, state, {}, c);
        case 6:
          return completeRun(middleDefinition, state, { text: checklistText, linearityThresholds: THRESHOLDS }, c);
        default:
          return cancelTimer(middleDefinition, state, { stepId }, c);
      }
    });
  }
  const union = [...new Map(logs.flat().map((event) => [event.id, event])).values()];
  return { logs, union, known, madeBy };
}

/** The ops that walk device 0 through every step once and send its whole copy to every other device. */
export function preludeOps(devices: number): readonly DeviceOp[] {
  const op = (action: number, step: number, advance = 5): DeviceOp => ({ device: 0, action, step, radial: false, to: 0, mask: -1, reverse: false, advance });
  return [
    op(0, 0),
    op(0, 1),
    op(0, 2),
    op(3, 4),
    op(0, 4, 200),
    op(0, 5),
    op(0, 6),
    ...Array.from({ length: devices - 1 }, (_, index): DeviceOp => ({ ...op(9, 0), to: index + 1 })),
  ];
}
