/**
 * Post Dive wording, original pack. Written fresh for this project; it is not the manufacturer's
 * text. The end-of-day items are the same in both manuals. The after-dive items differ: see
 * src/checklists/postDive.ts and the open questions in documentation/checklist-content.md.
 */
import type { ChecklistText, StepText, UnitGeneration } from "../types";

const AFTER_DIVE_SHARED: Readonly<Record<string, StepText>> = {
  "close-dsv": {
    action: "Shut the DSV.",
  },
  "setpoint-low": {
    action: "Lower the setpoint to 0.19 PO2.",
  },
  "battery-voltages": {
    action: "Read the battery voltages.",
    fields: {
      "external-volts": { label: "External battery" },
      "internal-volts": { label: "Internal battery" },
    },
  },
  "oxygen-and-dive-time": {
    action: "Record the oxygen pressure remaining and the total dive time.",
    detail: "Use both to work out scrubber usage.",
    fields: {
      "oxygen-pressure": { label: "Oxygen pressure remaining" },
      "dive-time": { label: "Total dive time" },
    },
  },
  "close-valves": {
    action: "Shut the cylinder valves, then bleed down the system.",
    detail:
      "Wait until you have left the water and taken the unit off. Never before. Bleed down through the manual add valves.",
  },
};

/** First generation only: the last after-dive item in the Rev D list. */
const AFTER_DIVE_GEN1_ONLY: Readonly<Record<string, StepText>> = {
  "power-off": {
    action: "Power down the HUD and the controller.",
    detail: "Dry the HUD electrical contacts first.",
  },
};

/** Second generation only: the item printed on the same line as the first one. */
const AFTER_DIVE_GEN2_ONLY: Readonly<Record<string, StepText>> = {
  "cylinder-contents": {
    action: "Confirm the gas and the pressure in the diluent and oxygen cylinders.",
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
    action: "Discard the scrubber media, or take out the EAC.",
    detail: "Planning to reuse it: record the scrubber usage and seal it airtight.",
  },
  "disassemble-loop": {
    action: "Take the loop apart.",
    detail: "Parts to remove: DSV, loop hoses, counterlungs, scrubber end cap, scrubber canister.",
  },
  "wipe-head": {
    action: "Dry the inside of the electronics head.",
    detail: "Wipe it with a clean towel. Then leave it to air dry.",
  },
  "flush-loop-parts": {
    action: "Flush the inside of every loop part under warm running water.",
    detail: "Not the electronics head.",
  },
  "soak-loop-parts": {
    action: "Soak the loop parts in Steramine solution.",
    detail: "Loop hoses. DSV. Scrubber canister. Scrubber end cap and water trap assembly.",
  },
  "sanitize-counterlungs": {
    action: "Disinfect the inside of the counterlungs.",
    detail: "Pour in Steramine solution. Shake. Drain.",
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
    textVersion: 1,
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
