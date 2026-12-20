/**
 * Post Dive: one checklist per generation, in the manufacturer's two groups. The app runs the
 * after-dive section after each dive and the end-of-day section once, as separate scoped runs.
 *
 * The after-dive group differs between the two manuals, so each generation has its own:
 *
 * - First generation (Rev D): six items, ending with the step that powers the electronics down.
 * - Second generation: six items as printed. One line of that list holds two items run together;
 *   each is kept as its own step. The list has no item for powering the electronics down, so
 *   this structure has none either. Both points are open questions for the owner in
 *   documentation/checklist-content.md.
 *
 * The end-of-day group is the same twelve items in both manuals and is shared.
 *
 * Marked for re-verification: the after-dive steps that leave a valve or the electronics in a
 * position that can change while the unit sits (DSV closed, cylinder valves closed, electronics
 * off). No end-of-day step is marked.
 */
import { externalBatteryField, internalBatteryField, plainStep } from "./fields";
import { GEN1_MANUAL_REV_D, GEN2_MANUAL } from "./sources";
import type { ChecklistDefinition, SectionDefinition, StepDefinition } from "./types";

// A closed DSV can be opened again while the unit sits.
const closeDsv = plainStep("close-dsv", null, true);
const setpointLow = plainStep("setpoint-low", null);

/** Optional readings, and no range: the official Post Dive list states no minimum. */
const batteryVoltages: StepDefinition = {
  id: "battery-voltages",
  officialNumber: null,
  reverifyOnResume: false,
  fields: [externalBatteryField(false), internalBatteryField(false)],
};

const oxygenAndDiveTime: StepDefinition = {
  id: "oxygen-and-dive-time",
  officialNumber: null,
  reverifyOnResume: false,
  fields: [
    { id: "oxygen-pressure", kind: "number", quantity: "pressure", role: "oxygen-pressure-remaining", required: true },
    { id: "dive-time", kind: "number", quantity: "minutes", role: "dive-time-minutes", required: true },
  ],
};

// Gas off is a valve state that can change while the unit sits.
const closeValves = plainStep("close-valves", null, true);

// First generation only. The HUD has wet contacts that can switch it back on.
const powerOff = plainStep("power-off", null, true);

const END_OF_DAY: SectionDefinition = {
  id: "end-of-day",
  origin: "manufacturer",
  steps: [
    plainStep("rinse-unit", null),
    plainStep("remove-electronics", null),
    plainStep("scrubber-out", null),
    plainStep("disassemble-loop", null),
    plainStep("wipe-head", null),
    plainStep("flush-loop-parts", null),
    plainStep("soak-loop-parts", null),
    plainStep("sanitize-counterlungs", null),
    plainStep("rinse-loop-parts", null),
    plainStep("hang-to-dry", null),
    plainStep("dry-before-storage", null),
    plainStep("long-term-storage", null),
  ],
};

export const POST_DIVE_GEN1: ChecklistDefinition = {
  id: "postDive.gen1",
  kind: "postDive",
  generation: "gen1",
  structureVersion: 1,
  source: GEN1_MANUAL_REV_D,
  sections: [
    {
      id: "after-dive",
      origin: "manufacturer",
      steps: [closeDsv, setpointLow, batteryVoltages, oxygenAndDiveTime, closeValves, powerOff],
    },
    END_OF_DAY,
  ],
};

export const POST_DIVE_GEN2: ChecklistDefinition = {
  id: "postDive.gen2",
  kind: "postDive",
  generation: "gen2",
  structureVersion: 1,
  source: GEN2_MANUAL,
  sections: [
    {
      id: "after-dive",
      origin: "manufacturer",
      steps: [closeDsv, plainStep("cylinder-contents", null), setpointLow, batteryVoltages, oxygenAndDiveTime, closeValves],
    },
    END_OF_DAY,
  ],
};
