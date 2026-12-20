/**
 * Synthetic checklist content and a deterministic command driver for engine tests. This is not
 * real checklist content and is never imported by application code.
 */
import type { ChecklistDefinition, ChecklistText, TextPack } from "../../checklists/types";
import type { RunEvent, RunState } from "../types";
import type { CommandContext, CommandResult } from "../commands";
import { foldRun } from "../fold";
import { formatHlc } from "../hlc";
import { uuidv7 } from "../ids";

export const SECTION_PREP = "prep";
export const SECTION_CHECKS = "checks";

/**
 * Steps:
 * - `cells`: two cell-bound millivolt readings with a manufacturer range, an optional cell-bound
 *   toggle, re-verified on resume.
 * - `pressure`: an oxygen cylinder pressure (no fixed unit, no range), re-verified on resume only
 *   while `prebreathe` applies and is pending.
 * - `scrubber`: choice `kind` (axial or radial), choice `sorb`, and `minutes`, visible and required
 *   only while `kind` is radial, with an app range; an optional text note.
 * - `packing`: applies only while scrubber `kind` is radial; wording varies with scrubber `sorb`.
 * - `prebreathe`: a timed step, 180 seconds minimum.
 * - `battery`: volts with a minimum, re-verified on resume.
 * - `loop`: an optional text field visible while scrubber `kind` is axial.
 */
export const definition: ChecklistDefinition = {
  id: "assembly.gen2",
  kind: "assembly",
  generation: "gen2",
  structureVersion: 1,
  source: { title: "Synthetic test checklist", revision: "Test", url: "https://example.invalid/checklist" },
  sections: [
    {
      id: SECTION_PREP,
      origin: "manufacturer",
      steps: [
        {
          id: "cells",
          officialNumber: 1,
          reverifyOnResume: true,
          fields: [
            {
              id: "c1",
              kind: "number",
              quantity: "millivolts",
              role: "cell-mv",
              required: true,
              cell: { position: "1", gas: "air" },
              expected: { min: 9, max: 13, origin: "manufacturer" },
            },
            {
              id: "c2",
              kind: "number",
              quantity: "millivolts",
              role: "cell-mv",
              required: true,
              cell: { position: "2", gas: "air" },
              expected: { min: 9, max: 13, origin: "manufacturer" },
            },
            { id: "slow1", kind: "toggle", role: "cell-slow-response", required: false, cell: { position: "1", gas: "air" } },
          ],
        },
        {
          id: "pressure",
          officialNumber: 2,
          reverifyOnResume: true,
          reverifyUntil: "prebreathe",
          fields: [{ id: "o2", kind: "number", quantity: "pressure", role: "oxygen-cylinder-pressure", required: true }],
        },
        {
          id: "scrubber",
          officialNumber: 3,
          reverifyOnResume: false,
          fields: [
            { id: "kind", kind: "choice", role: "scrubber-kind", required: true, options: ["axial", "radial"] },
            { id: "sorb", kind: "choice", role: "scrubber-sorb-type", required: true, options: ["granular", "cartridge"] },
            {
              id: "minutes",
              kind: "number",
              quantity: "minutes",
              role: "scrubber-minutes-used",
              required: true,
              visibleWhen: { stepId: "scrubber", fieldId: "kind", equals: "radial" },
              expected: { max: 180, origin: "app" },
            },
            { id: "note", kind: "text", required: false, maxLength: 20 },
          ],
        },
      ],
    },
    {
      id: SECTION_CHECKS,
      origin: "app",
      steps: [
        {
          id: "packing",
          officialNumber: 4,
          reverifyOnResume: false,
          appliesWhen: { stepId: "scrubber", fieldId: "kind", equals: "radial" },
          fields: [],
        },
        { id: "prebreathe", officialNumber: 5, reverifyOnResume: false, timer: { minimumSeconds: 180 }, fields: [] },
        {
          id: "battery",
          officialNumber: 6,
          reverifyOnResume: true,
          fields: [
            {
              id: "volts",
              kind: "number",
              quantity: "volts",
              role: "battery-external-volts",
              required: true,
              expected: { min: 1.5, origin: "manufacturer" },
            },
          ],
        },
        {
          id: "loop",
          officialNumber: null,
          reverifyOnResume: false,
          fields: [
            {
              id: "remark",
              kind: "text",
              required: false,
              maxLength: 40,
              visibleWhen: { stepId: "scrubber", fieldId: "kind", equals: "axial" },
            },
          ],
        },
      ],
    },
  ],
};

export const checklistText: ChecklistText = {
  checklistId: "assembly.gen2",
  textVersion: 3,
  title: "Synthetic assembly",
  purpose: "Test fixture.",
  sections: { [SECTION_PREP]: { title: "Prep" }, [SECTION_CHECKS]: { title: "Checks" } },
  steps: {
    cells: {
      action: "Read the cells in air.",
      reverify: "Cells still read in air.",
      fields: { c1: { label: "Cell 1" }, c2: { label: "Cell 2" }, slow1: { label: "Cell 1 slow" } },
    },
    pressure: { action: "Read the oxygen pressure.", reverify: "Oxygen valve still open.", fields: { o2: { label: "Oxygen" } } },
    scrubber: {
      action: "Record the scrubber.",
      fields: {
        kind: { label: "Kind", options: { axial: "Axial", radial: "Radial" } },
        sorb: { label: "Sorb", options: { granular: "Granular", cartridge: "Cartridge" } },
        minutes: { label: "Minutes used" },
        note: { label: "Note" },
      },
    },
    packing: {
      action: "Check the granular packing.",
      detail: "Granular detail.",
      variants: [{ when: { stepId: "scrubber", fieldId: "sorb", equals: "cartridge" }, action: "Seat the cartridge." }],
    },
    prebreathe: { action: "Run the oxygen-control check.", timerLabel: "Oxygen-control check" },
    battery: { action: "Read the battery.", reverify: "Battery still reads.", fields: { volts: { label: "Volts" } } },
    loop: { action: "Inspect the loop.", fields: { remark: { label: "Remark" } } },
  },
  reminders: [],
};

export const textPack: TextPack = { id: "original", checklists: { "assembly.gen2": checklistText } };

const DEVICE = "testdevice1";
const BASE_MS = Date.UTC(2026, 11, 19, 12, 0, 0);

/** A deterministic UUIDv7 for test sequence number `n`. */
export function testId(n: number): string {
  const random = new Uint8Array(10);
  random[8] = Math.floor(n / 256) % 256;
  random[9] = n % 256;
  const result = uuidv7(BASE_MS + n, random);
  if (!result.ok) throw new Error("test id");
  return result.value;
}

export function testHlc(ms: number, counter = 0, device = DEVICE): string {
  const result = formatHlc({ ms, counter, deviceId: device });
  if (!result.ok) throw new Error("test hlc");
  return result.value;
}

export function instantAt(secondsAfterBase: number): string {
  return new Date(BASE_MS + secondsAfterBase * 1000).toISOString();
}

/**
 * Drives commands with a clock that advances one second per command unless told otherwise, and
 * folds the log after each accepted event.
 */
export interface Driver {
  readonly events: () => readonly RunEvent[];
  readonly state: () => RunState;
  readonly now: () => number;
  /** Advances the clock without issuing a command. */
  readonly wait: (seconds: number) => void;
  /** A context for a command issued outside `run`, stamped after every event so far. */
  readonly context: () => CommandContext;
  /** Sets the idle-gap threshold passed in every context. */
  readonly setThreshold: (seconds: number) => void;
  /** Runs a command; appends its event when accepted. */
  readonly run: (command: (context: CommandContext) => CommandResult) => CommandResult;
}

export function createDriver(startSeconds = 0): Driver {
  const log: RunEvent[] = [];
  let seconds = startSeconds;
  let sequence = 0;
  let threshold = 3600;
  const contextFor = (n: number): CommandContext => ({
    now: instantAt(seconds),
    hlc: testHlc(BASE_MS + seconds * 1000, n % 0x10000),
    newId: testId(n),
    idleGapThresholdSeconds: threshold,
  });
  // A context outside `run` stamps after the last event: same millisecond, a higher counter.
  const context = (): CommandContext => contextFor(sequence + 1);
  return {
    events: () => log,
    state: () => {
      const state = foldRun(log);
      if (state === null) throw new Error("no run started");
      return state;
    },
    now: () => seconds,
    wait: (more) => {
      seconds += more;
    },
    context,
    setThreshold: (value) => {
      threshold = value;
    },
    run: (command) => {
      seconds += 1;
      sequence += 1;
      const result = command(contextFor(sequence));
      if (result.ok) log.push(result.value);
      return result;
    },
  };
}

/** The default cell check thresholds (documentation/cells.md section 4), for ending runs in tests. */
export const THRESHOLDS = { betweenCells: 0.03, absolute: 0.05 } as const;
