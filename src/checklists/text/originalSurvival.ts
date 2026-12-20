/**
 * Survival wording, original pack. Written fresh for this project; it is not the manufacturer's
 * text. The official list is the same in both manuals, so both generations share these words.
 * The ranges in the field hints are the ones the official Assembly list states.
 *
 * After an idle gap the cylinder check and the loop checks are done again and then confirmed, as
 * every Preflight step is. Their texts state no condition about what happened to the unit in
 * between: no text of this app lets an earlier loop check stand on the diver's account of the
 * gap. The official list gives these checks no duration, so they have no timer, and the engine
 * confirms them like any other marked step.
 */
import type { ChecklistText, StepText, UnitGeneration } from "../types";
import {
  CELL_SLOW_RESPONSE_TEXT,
  cellMillivoltText,
  EXTERNAL_BATTERY_TEXT,
  INTERNAL_BATTERY_TEXT,
} from "./sharedText";

const SURVIVAL_STEPS: Readonly<Record<string, StepText>> = {
  "scrubber-installed": {
    action: "Confirm the scrubber parts are installed correctly.",
    detail: "Scrubber media. Bore plug. Premix tube O-ring.",
  },
  "cylinder-contents": {
    action: "Confirm the gas and the pressure in the diluent and oxygen cylinders.",
    reverify: "Check the gas and the pressure in the diluent and oxygen cylinders again now. Then confirm this step.",
  },
  "valves-and-pressure-checks": {
    action: "Check the DSV mushroom valves, then test the loop both ways.",
    detail: "A positive check. A negative check.",
    reverify: "Check the DSV mushroom valves and test the loop both ways again now. Then confirm this step.",
  },
  "voltages-and-cells-air": {
    action: "Record both battery voltages and each cell in air.",
    fields: {
      "internal-volts": INTERNAL_BATTERY_TEXT,
      "external-volts": EXTERNAL_BATTERY_TEXT,
      ...cellMillivoltText("air"),
    },
  },
  "oxygen-flush-and-calibration": {
    action: "Flush with oxygen, record each cell, and confirm calibration.",
    detail: "Calibration is confirmed on the HUD and on the controller.",
    fields: { ...cellMillivoltText("oxygen"), ...CELL_SLOW_RESPONSE_TEXT },
    reverify:
      "Check the PPO2 on the HUD and on the controller with oxygen in the loop. Confirm only if both read the PPO2 you expect for that oxygen. Confirming keeps the cell readings already recorded. If either is off, or to record the cells again, reopen this step and do it again.",
  },
  "preflight-next": {
    action: "Before you dive, run Preflight.",
  },
};

function survivalText(generation: UnitGeneration): ChecklistText {
  return {
    checklistId: `survival.${generation}`,
    textVersion: 2,
    title: "Survival",
    purpose:
      "The short list of critical checks before every dive, for a diver current on the unit. Repeat it before each dive of the day.",
    sections: { checks: { title: "Critical checks" } },
    steps: SURVIVAL_STEPS,
    reminders: [],
  };
}

export const SURVIVAL_GEN1_TEXT: ChecklistText = survivalText("gen1");
export const SURVIVAL_GEN2_TEXT: ChecklistText = survivalText("gen2");
