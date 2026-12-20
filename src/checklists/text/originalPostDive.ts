/**
 * Post Dive wording, original pack. Written fresh for this project; it is not the manufacturer's
 * text. The end-of-day items are the same in both manuals. The after-dive items differ: see
 * src/checklists/postDive.ts and the decisions and questions in
 * documentation/checklist-content.md.
 */
import type { ChecklistText, StepText, UnitGeneration } from "../types";

const AFTER_DIVE_SHARED: Readonly<Record<string, StepText>> = {
  "close-dsv": {
    action: "Shut the DSV.",
    reverify: "Look at the DSV now. Confirm only if it is still shut. If it was opened, reopen this step and shut it again.",
  },
  "setpoint-low": {
    action: "Lower the setpoint to 0.19 PO2.",
  },
  "battery-voltages": {
    action: "Check the battery voltages.",
    detail: "Recording the readings here is optional.",
    fields: {
      "external-volts": { label: "External battery" },
      "internal-volts": { label: "Internal battery" },
    },
  },
  "oxygen-and-dive-time": {
    action: "Record the oxygen pressure remaining and the total dive time.",
    detail: "This record is for working out scrubber usage.",
    fields: {
      "oxygen-pressure": { label: "Oxygen pressure remaining" },
      "dive-time": { label: "Total dive time" },
    },
  },
  "close-valves": {
    action: "Once out of the water with the unit removed, shut the cylinder valves and bleed down.",
    detail:
      "Never close the cylinder valves while in the water or wearing the unit. Bleed down through the manual add valves.",
    reverify:
      "Check every cylinder valve now. Confirm only if each one is still shut. If one was opened, reopen this step and do it again.",
  },
};

/** First generation only: the last after-dive item in the Rev D list. */
const AFTER_DIVE_GEN1_ONLY: Readonly<Record<string, StepText>> = {
  "power-off": {
    action: "Dry the HUD electrical contacts, then power down the HUD and controller.",
    reverify:
      "Look at the HUD and the controller now. Wet contacts can switch the electronics back on. Confirm only if both are still off. If either is on, reopen this step and do it again.",
  },
};

/**
 * Second generation only: the item printed on the same line as the first one, and the power-down
 * step this project added.
 *
 * The power-down wording is its own, not the first generation step's. The first generation list
 * has the diver dry the HUD contacts and then switch off. The second generation manual has no list
 * item; its post-dive section has the diver switch off the controller and the HUD and see that the
 * wet switch does not bring them back on, and it does not mention drying the contacts. So this
 * step does not either.
 */
const AFTER_DIVE_GEN2_ONLY: Readonly<Record<string, StepText>> = {
  "cylinder-contents": {
    action: "Confirm the gas and the pressure in the diluent and oxygen cylinders.",
  },
  "power-off": {
    action: "Switch off the controller and the HUD.",
    detail: "Wet contacts can switch them back on. Check that both stay off.",
    reverify:
      "Look at the controller and the HUD now. Wet contacts can switch the electronics back on. Confirm only if both are still off. If either is on, reopen this step and do it again.",
    originNote:
      "The printed Gen 2 list has no such item, but the post-dive section of the same manual describes it and the Gen 1 list has it.",
  },
};

const END_OF_DAY: Readonly<Record<string, StepText>> = {
  "rinse-unit": {
    action: "Rinse the whole unit in fresh water, soak it, or both.",
  },
  "remove-electronics": {
    action: "Disconnect the HUD and the controller and take them off the unit.",
  },
  "scrubber-out": {
    action: "Discard granular scrubber media, or remove the EAC.",
    detail:
      "Planning to reuse an EAC cartridge: record the scrubber usage and seal the cartridge airtight. Granular absorbent is not reused.",
  },
  "disassemble-loop": {
    action: "Break down the breathing loop into its removable parts.",
    detail: "Separate the DSV, loop hoses, counterlungs, scrubber end cap, and scrubber canister from the unit.",
  },
  "wipe-head": {
    action: "Dry the inside of the electronics head.",
    detail: "Wipe it with a clean towel. Then leave it to air dry.",
  },
  "flush-loop-parts": {
    action: "Flush the inside of every loop part except the electronics head with warm water.",
    detail: "Use running warm water. Keep the electronics head out of the flush.",
  },
  "soak-loop-parts": {
    action: "Soak the loop parts, except the electronics head and counterlungs, in Steramine.",
    detail:
      "Place the loop hoses, the DSV, the scrubber canister, and the scrubber end cap with its water trap assembly into Steramine solution.",
  },
  "sanitize-counterlungs": {
    action: "Sanitize the interior of each counterlung with Steramine.",
    detail: "Add Steramine solution to each counterlung, agitate to coat the inside, and empty it out.",
  },
  "rinse-loop-parts": {
    action: "Rinse every loop part thoroughly with fresh water.",
    detail: "Counterlungs too, on the inside. Then shake or blow out the water left behind.",
  },
  "hang-to-dry": {
    action: "Dry the hoses and counterlungs hanging upside down.",
  },
  "dry-before-storage": {
    action: "Store nothing until it is completely dry.",
  },
  "long-term-storage": {
    action: "For long-term storage, take out the batteries.",
    detail: "Once dry, seal every part in a plastic bag or a bin.",
  },
};

function postDiveText(generation: UnitGeneration): ChecklistText {
  return {
    checklistId: `postDive.${generation}`,
    textVersion: 2,
    title: "Post Dive",
    purpose: "After every dive, once you are out of the water. Then once more at the end of the diving day.",
    sections: {
      "after-dive": { title: "Right after the dive" },
      "end-of-day": { title: "End of the day" },
    },
    steps: {
      ...AFTER_DIVE_SHARED,
      ...(generation === "gen1" ? AFTER_DIVE_GEN1_ONLY : AFTER_DIVE_GEN2_ONLY),
      ...END_OF_DAY,
    },
    reminders: [],
  };
}

export const POST_DIVE_GEN1_TEXT: ChecklistText = postDiveText("gen1");
export const POST_DIVE_GEN2_TEXT: ChecklistText = postDiveText("gen2");
