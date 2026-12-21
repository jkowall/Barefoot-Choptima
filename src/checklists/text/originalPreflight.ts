/**
 * Preflight wording, original pack. Written fresh for this project; it is not the manufacturer's
 * text. The six items are the same in both manuals. The first-generation manual prints two
 * standing reminders directly under the list. The second-generation manual's Preflight page prints
 * none, so its reminder list is empty.
 *
 * Every step is re-verified after an idle gap, and each `reverify` text tells the diver to do the
 * check again: Preflight confirms the unit at the moment of entry, and none of that carries
 * across a gap.
 */
import type { ChecklistText, StepText, UnitGeneration } from "../types";

const PREFLIGHT_STEPS: Readonly<Record<string, StepText>> = {
  "gas-on": {
    action: "Turn on the gas and verify it.",
    detail: "Cylinders on. Inline shutoffs on. Pressures verified.",
    reverify: "Check the gas again now. Cylinders on. Inline shutoffs on. Pressures verified. Confirm only when all three hold.",
  },
  "adv-and-mavs": {
    action: "Confirm the ADV works and check the manual add valves.",
    reverify: "Test the ADV and the manual add valves again now. Confirm only if each one works.",
  },
  "handsets-and-hud": {
    action: "Confirm each handset and the HUD are on and operating.",
    reverify: "Check each handset and the HUD again now. Confirm only if each one is on and operating.",
  },
  prebreathe: {
    action: "Prebreathe the loop.",
    detail: "Setpoint verified. PO2 confirmed. This is an oxygen-control check.",
    reverify: "Prebreathe the loop again now. Verify the setpoint. Confirm the PO2. Then confirm this step.",
  },
  "bcd-and-drysuit": {
    action: "Test each BCD or dry suit system you wear and confirm its functions work.",
    reverify: "Test each BCD or dry suit system you wear again now. Confirm only if its functions work.",
  },
  bailout: {
    action: "Don the bailout and verify it works.",
    detail: "Check the bailout pressures.",
    reverify: "Check the bailout again now: donned, working, pressures checked. Confirm only when all three hold.",
  },
};

const REMINDERS: Readonly<Record<UnitGeneration, readonly string[]>> = {
  gen1: ["Do a bubble check on every dive.", "Know your PO2 at all times."],
  gen2: [],
};

function preflightText(generation: UnitGeneration): ChecklistText {
  return {
    checklistId: `preflight.${generation}`,
    textVersion: 3,
    title: "Preflight",
    purpose: "Geared up and about to enter the water. Run it before every dive.",
    sections: { entry: { title: "Before entry" } },
    steps: PREFLIGHT_STEPS,
    reminders: REMINDERS[generation],
  };
}

export const PREFLIGHT_GEN1_TEXT: ChecklistText = preflightText("gen1");
export const PREFLIGHT_GEN2_TEXT: ChecklistText = preflightText("gen2");
