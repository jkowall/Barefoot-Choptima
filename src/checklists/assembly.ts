/**
 * Assembly: the full build, official steps 1 to 30 in order.
 *
 * The first-generation manual (Rev D), the standalone August 2024 list, and the second-generation
 * manual carry the same 30 steps with the same values, so both generations share this structure.
 * The one difference between the lists is a word in step 21, which lives in the text pack.
 * documentation/checklist-content.md has the step-by-step comparison and the reason for every
 * `reverifyOnResume` mark, and for the steps left unmarked.
 *
 * Sections are pause points this project added. The official list has no groups.
 *
 * Fields. The official list has a blank for every value recorded here except these, which carry
 * `origin: "app"`: cell 3H in steps 4 and 15, the slow-response marks in step 15, and the two
 * pressures of step 27. The four fields of step 8 each stand for a blank the official item prints:
 * the two tick marks for the kind, the type, the two tick marks for the condition, and the minutes.
 */
import {
  cellMillivoltFields,
  cellSlowResponseFields,
  EXTERNAL_BATTERY_VOLTS,
  externalBatteryField,
  internalBatteryField,
  plainStep,
} from "./fields";
import { ASSEMBLY_CHECKLIST_2024, GEN2_MANUAL } from "./sources";
import type { ChecklistDefinition, SectionDefinition } from "./types";

const ASSEMBLY_SECTIONS: readonly SectionDefinition[] = [
  {
    id: "preparation",
    origin: "app",
    steps: [
      plainStep("disinfect-loop", 1),
      plainStep("fill-cylinders", 2),
      {
        id: "analyze-gas",
        officialNumber: 3,
        reverifyOnResume: false,
        fields: [
          { id: "oxygen-o2", kind: "number", quantity: "percent", role: "oxygen-o2-percent", required: true },
          { id: "diluent-o2", kind: "number", quantity: "percent", role: "diluent-o2-percent", required: true },
          // Helium applies only to a mix that contains it, so it is optional.
          { id: "diluent-he", kind: "number", quantity: "percent", role: "diluent-he-percent", required: false },
          // A second bailout gas applies only to some configurations.
          { id: "bailout2-o2", kind: "number", quantity: "percent", role: "bailout2-o2-percent", required: false },
          { id: "bailout2-he", kind: "number", quantity: "percent", role: "bailout2-he-percent", required: false },
        ],
      },
      { id: "cells-in-air", officialNumber: 4, reverifyOnResume: false, fields: cellMillivoltFields("air") },
      {
        id: "battery-voltages",
        officialNumber: 5,
        reverifyOnResume: false,
        fields: [externalBatteryField(true, EXTERNAL_BATTERY_VOLTS), internalBatteryField(true)],
      },
      plainStep("hud-check", 6),
    ],
  },
  {
    id: "scrubber",
    origin: "app",
    steps: [
      plainStep("inspect-canister", 7),
      {
        id: "scrubber-record",
        officialNumber: 8,
        reverifyOnResume: false,
        fields: [
          { id: "kind", kind: "choice", role: "scrubber-kind", required: true, options: ["eac", "sorb"] },
          {
            id: "sorb-type",
            kind: "text",
            role: "scrubber-sorb-type",
            required: true,
            maxLength: 60,
            visibleWhen: { stepId: "scrubber-record", fieldId: "kind", equals: "sorb" },
          },
          { id: "condition", kind: "choice", role: "scrubber-condition", required: true, options: ["new", "used"] },
          {
            id: "minutes-used",
            kind: "number",
            quantity: "minutes",
            role: "scrubber-minutes-used",
            required: true,
            visibleWhen: { stepId: "scrubber-record", fieldId: "condition", equals: "used" },
          },
        ],
      },
      plainStep("load-scrubber", 9),
      plainStep("bore-plug", 10),
      plainStep("install-head", 11),
      plainStep("install-lid", 12),
    ],
  },
  {
    id: "calibration",
    origin: "app",
    steps: [
      // The canister holds its oxygen only for a while. The flush matters until the oxygen readings
      // of step 15 are recorded, and not after: the loop is opened to build it up.
      { id: "oxygen-flush", officialNumber: 13, fields: [], reverifyOnResume: true, reverifyUntil: "cells-in-oxygen" },
      // Calibration drifts with time and temperature.
      plainStep("calibrate", 14, true),
      {
        id: "cells-in-oxygen",
        officialNumber: 15,
        reverifyOnResume: false,
        fields: [...cellMillivoltFields("oxygen"), ...cellSlowResponseFields()],
      },
    ],
  },
  {
    id: "loop",
    origin: "app",
    steps: [
      plainStep("water-trap-tubes", 16),
      plainStep("mount-canister", 17),
      plainStep("inspect-loop-parts", 18),
      plainStep("dsv-stereo-check", 19),
      plainStep("connect-loop-hoses", 20),
      plainStep("route-cables", 21),
      // Leaves the inline shutoff on and locked open. The prebreathe and the dive rely on it.
      plainStep("oxygen-supply", 22, true),
      plainStep("cover-and-cylinder", 23),
    ],
  },
  {
    id: "tests",
    origin: "app",
    steps: [
      // A loop that held at test time can stop holding once the unit is moved or opened. Rechecked
      // only while step 26 is pending: the official order runs both tests before the oxygen is
      // turned on, and no manufacturer list repeats them once it is on. Later dives repeat the loop
      // checks in Survival (owner's decision, 20 December 2026).
      { id: "negative-test", officialNumber: 24, fields: [], timer: { minimumSeconds: 30 }, reverifyOnResume: true, reverifyUntil: "oxygen-on" },
      { id: "positive-test", officialNumber: 25, fields: [], timer: { minimumSeconds: 120 }, reverifyOnResume: true, reverifyUntil: "oxygen-on" },
      {
        id: "oxygen-on",
        officialNumber: 26,
        // Not marked: step 27 closes this valve on purpose, and its leak-down check is the check
        // of the pressure recorded here. Nothing relies on the state in between.
        reverifyOnResume: false,
        fields: [{ id: "oxygen-pressure", kind: "number", quantity: "pressure", role: "oxygen-cylinder-pressure", required: true }],
      },
      {
        id: "leak-down",
        officialNumber: 27,
        // Not marked: it leaves the oxygen off, and step 28 turns it back on. A prompt after step 28
        // would describe the wrong valve position, and a diver who ran the check again there would
        // close the oxygen after the step that opens it for the dive. Preflight checks the gas and
        // its pressure before every entry.
        reverifyOnResume: false,
        fields: [
          // Added by this project: the official item has no blank on this step.
          { id: "start-pressure", kind: "number", quantity: "pressure", role: "leakdown-start-pressure", required: false, origin: "app" },
          { id: "end-pressure", kind: "number", quantity: "pressure", role: "leakdown-end-pressure", required: false, origin: "app" },
        ],
      },
      // Leaves the oxygen on, the exhaust valve open, and the controller holding a setpoint. Not
      // rechecked after a gap: the Preflight list has a prebreathe before every entry (owner's
      // decision, 20 December 2026).
      { id: "prebreathe", officialNumber: 28, fields: [], timer: { minimumSeconds: 300 }, reverifyOnResume: false },
      plainStep("computer-gases", 29),
      plainStep("bailout-regulators", 30),
    ],
  },
];

/**
 * Steps 13, 14, and 15 are one sequence: calibration needs a fresh oxygen flush before it and fresh
 * oxygen readings after it. Reopening the flush or the calibration reopens all three, and none can
 * be completed before the one ahead of it (documentation/engine.md, rule 8.7). Step 13 sets the
 * canister up with the calibration caps, and step 17 fastens it to the counterlungs, so reopening
 * the flush or the calibration also returns every later step that is done to pending
 * (`redoReopensLaterSteps`; owner's decision, 20 December 2026).
 */
const ASSEMBLY_REDO_SEQUENCE: readonly string[] = ["oxygen-flush", "calibrate", "cells-in-oxygen"];

/** The standalone August 2024 list is the newest document that holds the first-generation steps. */
export const ASSEMBLY_GEN1: ChecklistDefinition = {
  id: "assembly.gen1",
  kind: "assembly",
  generation: "gen1",
  structureVersion: 6,
  source: ASSEMBLY_CHECKLIST_2024,
  sections: ASSEMBLY_SECTIONS,
  redoSequence: ASSEMBLY_REDO_SEQUENCE,
  redoReopensLaterSteps: true,
};

export const ASSEMBLY_GEN2: ChecklistDefinition = {
  id: "assembly.gen2",
  kind: "assembly",
  generation: "gen2",
  structureVersion: 6,
  source: GEN2_MANUAL,
  sections: ASSEMBLY_SECTIONS,
  redoSequence: ASSEMBLY_REDO_SEQUENCE,
  redoReopensLaterSteps: true,
};
