/**
 * Preflight wording, original pack. Written fresh for this project; it is not the manufacturer's
 * text. The six items are the same in both manuals. The first-generation manual prints two
 * standing reminders under the list; the second-generation manual, as read for this project,
 * prints none, so its reminder list is empty. That difference is an open question for the owner
 * in documentation/checklist-content.md.
 */
import type { ChecklistText, StepText, UnitGeneration } from "../types";

const PREFLIGHT_STEPS: Readonly<Record<string, StepText>> = {
  "gas-on": {
    action: "Turn on the gas and verify it.",
    detail: "Cylinders on. Inline shutoffs on. Pressures verified.",
  },
  "adv-and-mavs": {
    action: "Confirm the ADV works and check the manual add valves.",
  },
  "handsets-and-hud": {
    action: "Check each handset and the HUD.",
  },
  prebreathe: {
    action: "Prebreathe the loop.",
    detail: "Setpoint verified. PO2 confirmed. This is an oxygen-control check.",
  },
  "bcd-and-drysuit": {
    action: "Test that the BCD and dry suit work.",
  },
  bailout: {
    action: "Don the bailout and verify it works.",
    detail: "Check the bailout pressures.",
  },
};

const REMINDERS: Readonly<Record<UnitGeneration, readonly string[]>> = {
  gen1: ["Do a bubble check on every dive.", "Know your PO2 at all times."],
  gen2: [],
};

function preflightText(generation: UnitGeneration): ChecklistText {
  return {
    checklistId: `preflight.${generation}`,
    textVersion: 1,
    title: "Preflight",
    purpose: "Geared up and about to enter the water. Run it before every dive.",
    sections: { entry: { title: "Before entry" } },
    steps: PREFLIGHT_STEPS,
    reminders: REMINDERS[generation],
  };
}

export const PREFLIGHT_GEN1_TEXT: ChecklistText = preflightText("gen1");
export const PREFLIGHT_GEN2_TEXT: ChecklistText = preflightText("gen2");
