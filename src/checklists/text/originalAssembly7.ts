/**
 * Assembly wording, text version 7, exactly as released and replaced (`released.ts`). Never edited.
 *
 * Assembly wording, original pack. Written fresh for this project; it is not the manufacturer's
 * text. Every value matches the official list. The two generations differ in one word of step 21.
 */
import type { ChecklistText, StepText, UnitGeneration } from "../types";
import {
  cellMillivoltText,
  EXTERNAL_BATTERY_TEXT,
  INTERNAL_BATTERY_TEXT,
} from "./sharedText";

/**
 * After an idle gap, a pressure test that is rechecked is run again: steps 24 and 25, while step
 * 26 is pending (assembly.ts). Its text says what the test showed when it was run, says that this
 * shows nothing about the unit now, and has the step reopened. It states no condition under which
 * the earlier test still counts, and it does not offer a confirmation: it is written to stand
 * beside a reopen action alone. The prebreathe is not rechecked, so it has no such text.
 */
const SHOWS_NOTHING_NOW = "It shows nothing about the unit now.";

/** Step 21: the first-generation lists name pockets; the second-generation list names one pocket. */
const CABLE_STOWAGE: Readonly<Record<UnitGeneration, string>> = {
  gen1: "Tuck the spare length into the counterlung pockets.",
  gen2: "Tuck the spare length into the counterlung pocket.",
};

function assemblySteps(generation: UnitGeneration): Readonly<Record<string, StepText>> {
  return {
    "disinfect-loop": {
      action: "Sanitize and rinse the breathing loop components if skipped before storage.",
      detail: "Use Steramine on the canister and its lid, along with the DSV, loop hoses, and counterlungs, then rinse each piece and wait for it to dry.",
    },
    "fill-cylinders": {
      action: "Fill any cylinder that needs it.",
      detail: "Oxygen. Bailout and diluent.",
    },
    "analyze-gas": {
      action: "Analyze the oxygen, diluent, and bailout gases, and record the results.",
      detail:
        "Analyze the oxygen, diluent, and any bailout gases carried. The record holds O2 for the oxygen cylinder, and O2 and He for diluent and a second bailout gas. A carbon monoxide check is also recommended.",
      fields: {
        "oxygen-o2": { label: "Oxygen cylinder: O2 %" },
        "diluent-o2": { label: "Bailout 1 (diluent): O2 %" },
        "diluent-he": { label: "Bailout 1 (diluent): He %" },
        "bailout2-o2": { label: "Bailout 2: O2 %" },
        "bailout2-he": { label: "Bailout 2: He %" },
      },
    },
    "cells-in-air": {
      action: "Turn on the handset, check each cell in air, and record the readings.",
      detail:
        "Check the oxygen cell display with the cells in ambient air. Expected for Analytical Industries cells: 10 to 14 mV.",
      fields: cellMillivoltText("air"),
    },
    "battery-voltages": {
      action: "Fire the solenoid, check both battery voltages, and record them.",
      detail:
        "Switch to the low setpoint so the oxygen solenoid fires. External minimum: 7.6 V. Internal minimum: depends on the battery type. Then return the setpoint to 0.19.",
      fields: { "external-volts": EXTERNAL_BATTERY_TEXT, "internal-volts": INTERNAL_BATTERY_TEXT },
    },
    "hud-check": {
      action: "Turn on the HUD and check it.",
      detail: "It operates. Every LED works. The orientation is correct.",
    },
    "inspect-canister": {
      action: "Examine the canister, head, and lid.",
      detail: "No damage. No debris.",
    },
    "scrubber-record": {
      action: "Record the scrubber.",
      detail: "EAC or sorb, and the sorb type. New or used, and the minutes already used.",
      fields: {
        kind: { label: "Scrubber", options: { eac: "EAC", sorb: "Sorb" } },
        "sorb-type": { label: "Sorb type" },
        condition: { label: "Condition", options: { new: "New", used: "Used" } },
        "minutes-used": { label: "Minutes used" },
      },
    },
    "load-scrubber": {
      action: "Load the scrubber canister.",
      detail: "Sorb: pack the canister. EAC: check the cartridge for damage, mark or note its direction, then install it.",
      variants: [
        {
          when: { stepId: "scrubber-record", fieldId: "kind", equals: "eac" },
          action: "Check the EAC, mark or note its direction, and install it.",
          detail: "Look for damage on the cartridge. Mark or note which way it goes in.",
        },
        {
          when: { stepId: "scrubber-record", fieldId: "kind", equals: "sorb" },
          action: "Pack the canister with sorb.",
        },
      ],
    },
    "bore-plug": {
      action: "Inspect the bore plug.",
      detail: "It is installed. It faces the correct way.",
    },
    "install-head": {
      action: "Prepare the head seals, then install the head on the canister.",
      detail: "Where they need it, lubricate the flat seal and the O-rings on the head. Confirm the premix tube has its O-ring.",
    },
    "install-lid": {
      action: "Prepare the lid, then install it on the canister.",
      detail: "The water trap is fitted in the lid. Where they need it, lubricate the flat seal and the O-rings on the lid.",
    },
    "oxygen-flush": {
      action: "Set up for calibration, then flush with oxygen.",
      detail:
        "Setup: calibration caps fitted, oxygen hose connected, controller on. Keep flushing until the PPO2 readings stop moving.",
      reverify:
        "Flush with oxygen again until the PPO2 readings stop moving. Confirm once they are steady with the calibration caps still fitted. To record a new flush, reopen step 13; reopening step 13 or step 14 returns steps 13 to 15 and any finished step after step 15 to pending.",
    },
    calibrate: {
      action: "Run the calibration on the controller and on the HUD.",
      reverify:
        "Check the PPO2 on the controller and on the HUD with oxygen at the cells. Confirm only if each reads the PPO2 expected for that device and gas; confirming step 14 keeps the calibration made before the gap and reopens nothing. Otherwise, or if you cannot check now, reopen step 13 for a new flush or reopen step 14; reopening step 13 or step 14 returns steps 13 to 15 and any finished step after step 15 to pending.",
    },
    "cells-in-oxygen": {
      action: "Check and record each cell in oxygen.",
      detail:
        "Read the millivolts while the canister is full of oxygen. Expected for Analytical Industries cells: 50 to 62 mV. Check that the readings hold steady.",
      fields: cellMillivoltText("oxygen"),
    },
    "water-trap-tubes": {
      action: "Fit a water trap tube into each counterlung.",
      detail: "Exhale side: the black machined tube.",
    },
    "mount-canister": {
      action: "Put the assembled canister in position, then fasten it to the counterlungs.",
    },
    "inspect-loop-parts": {
      action: "Examine the breathing loop components before assembling the loop.",
      detail: "Check the loop hoses along with their fittings and O-rings, as well as the DSV, its mouthpiece, and the mushroom valves.",
    },
    "dsv-stereo-check": {
      action: "Join the DSV and the loop hoses, then do a stereo check.",
      detail: "The check confirms which way the gas flows.",
    },
    "connect-loop-hoses": {
      action: "Attach the loop hoses to the counterlungs, then recheck the fittings.",
      detail: "Every loop fitting is tight.",
    },
    "route-cables": {
      action: "Run the controller and HUD cables to the electronics canisters.",
      detail: `Plug each one in. ${CABLE_STOWAGE[generation]}`,
    },
    "oxygen-supply": {
      action: "Connect the oxygen supply to the head and the oxygen MAV.",
      detail:
        "Solenoid supply hose: onto the fitting on the head. Manual add feed: onto the oxygen MAV. Inline shutoff: on, and locked open with the lock clip.",
      reverify:
        "Look at the oxygen supply now. Solenoid supply hose: on the fitting on the head. Manual add feed: on the oxygen MAV. Inline shutoff: on, with the lock clip in place. Confirm only if all three hold. If anything has changed, reopen this step and do it again.",
    },
    "cover-and-cylinder": {
      action: "Close the canister cover, then mount the oxygen cylinder.",
      detail: "Cover: clipped and tight. Cylinder: mounted, regulator attached, oxygen hose on the Y block.",
    },
    "negative-test": {
      action: "Run a negative pressure test with the ADV turned off.",
      detail: "Hold the test for at least 30 seconds.",
      reverify: `The negative pressure test showed whether the loop held when it was run. ${SHOWS_NOTHING_NOW} Reopen this step and run the test again.`,
      timerLabel: "Negative pressure test",
    },
    "positive-test": {
      action: "Run a positive pressure test with the counterlung exhaust valve closed.",
      detail: "Hold the test for at least 2 minutes.",
      reverify: `The positive pressure test showed whether the loop held when it was run. ${SHOWS_NOTHING_NOW} Reopen this step and run the test again.`,
      timerLabel: "Positive pressure test",
    },
    "oxygen-on": {
      action: "Open the oxygen cylinder and record its pressure.",
      fields: {
        "oxygen-pressure": {
          label: "Oxygen cylinder pressure",
          hint: "The manufacturer's Assembly checklist prints bar for this blank. This app records the pressure in the unit chosen in Settings, exactly as typed.",
        },
      },
    },
    "leak-down": {
      action: "Close the oxygen cylinder, then do a leak-down check.",
      fields: {
        "start-pressure": { label: "Pressure at start" },
        "end-pressure": { label: "Pressure at end" },
      },
    },
    prebreathe: {
      action: "Set up, then prebreathe for 5 minutes.",
      detail:
        "First: oxygen cylinder open again, counterlung exhaust valve open, setpoint 0.5. During the prebreathe, confirm the solenoid operates correctly. This is an oxygen-control check.",
      timerLabel: "Prebreathe: oxygen-control check",
    },
    "computer-gases": {
      action: "Check the gases and the mode in each computer.",
      detail: "Each computer has the right onboard gas and bailout gases set up and selected. Each computer is in CC mode.",
    },
    "bailout-regulators": {
      action: "Check the bailout regulators, then install them.",
      detail: "Hoses. Mouthpieces. Hose fittings tight.",
    },
  };
}

function assemblyText(generation: UnitGeneration): ChecklistText {
  return {
    checklistId: `assembly.${generation}`,
    textVersion: 7,
    title: "Assembly",
    purpose:
      "The full build, start to finish. For training, for a return after time away, or for every build if you prefer the long list.",
    sections: {
      preparation: { title: "Preparation" },
      scrubber: { title: "Scrubber canister" },
      calibration: { title: "Oxygen calibration" },
      loop: { title: "Loop and oxygen supply" },
      tests: { title: "Tests and final checks" },
    },
    steps: assemblySteps(generation),
    reminders: ["Run Preflight before every dive, without exception."],
  };
}

export const ASSEMBLY_GEN1_TEXT_7: ChecklistText = assemblyText("gen1");
export const ASSEMBLY_GEN2_TEXT_7: ChecklistText = assemblyText("gen2");
