/**
 * Post Dive: one checklist per generation, in the manufacturer's two groups. The app runs the
 * after-dive section after each dive and the end-of-day section once, as separate scoped runs.
 *
 * The after-dive group differs between the two manuals, so each generation has its own:
 *
 * - First generation (Rev D): six items, ending with the step that powers the electronics down.
 * - Second generation: six items as printed, then one step this project added. The first line of
 *   the printed list prints two checkbox items; each is its own step. The printed list has no
 *   item for powering the electronics down. Both were checked on the manual's page. The owner
 *   decided on 19 December 2026 that a second generation unit carries the power-down step as a
 *   marked addition, last in the group, where the first generation list has it. What the second
 *   item on the first line is there for is still a question for the owner in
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

/**
 * Optional readings, and no range: the official Post Dive list states no minimum. Both fields are
 * added by this project: the official item has the diver check the voltages and has no blank.
 */
const batteryVoltages: StepDefinition = {
  id: "battery-voltages",
  officialNumber: null,
  reverifyOnResume: false,
  fields: [externalBatteryField(false, undefined, true), internalBatteryField(false, true)],
};

/**
 * Both fields are added by this project. The official item has the diver note the two values and
 * prints no blank for either, and a field's origin goes by the printed blank. The fields are
 * required all the same, because the official item is the one that asks for the values.
 */
const oxygenAndDiveTime: StepDefinition = {
  id: "oxygen-and-dive-time",
  officialNumber: null,
  reverifyOnResume: false,
  fields: [
    { id: "oxygen-pressure", kind: "number", quantity: "pressure", role: "oxygen-pressure-remaining", required: true, origin: "app" },
    { id: "dive-time", kind: "number", quantity: "minutes", role: "dive-time-minutes", required: true, origin: "app" },
  ],
};

// Gas off is a valve state that can change while the unit sits.
const closeValves = plainStep("close-valves", null, true);

// The last after-dive item in the first generation list. The HUD has wet contacts that can switch it back on.
const powerOff = plainStep("power-off", null, true);

/**
 * The same step on a second generation unit, added by this project on the owner's decision. The
 * printed second generation list has no such item. The post-dive section of the same manual
 * describes it, and that manual's HUD has the same wet contacts. An added step carries no official
 * number, and its text carries an origin note.
 */
const powerOffAdded: StepDefinition = { ...powerOff, origin: "app" };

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
  structureVersion: 2,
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
  structureVersion: 2,
  source: GEN2_MANUAL,
  sections: [
    {
      id: "after-dive",
      origin: "manufacturer",
      // The six printed items in their printed order, then the added step.
      steps: [
        closeDsv,
        plainStep("cylinder-contents", null),
        setpointLow,
        batteryVoltages,
        oxygenAndDiveTime,
        closeValves,
        powerOffAdded,
      ],
    },
    END_OF_DAY,
  ],
};
