/**
 * Step notes for Survival: why each check matters. Original wording, keyed by step id. Every claim
 * is carried by a listed source; documentation/step-notes.md maps each claim to its place.
 *
 * The list is the same in both manuals and so are the notes. Only the pages cited differ.
 */
import type { StepNote, UnitGeneration } from "../types";
import {
  BATTERY_CANISTERS,
  BATTERY_REPLACEMENT,
  CALIBRATION,
  CARTRIDGE_BORE_PLUG,
  CARTRIDGE_OVERVIEW,
  CHECKLISTS_INTRO,
  DSV_OPERATION,
  DSV_VALVES,
  GAS_ANALYSIS,
  HEAD_INSTALL,
  PACKING_END,
  SENSOR_CARE,
  calibrationArticle,
  controllerManual,
  forumFour,
  manual,
  prebreatheStudy,
  sensorMaker,
  sensorValidationPaper,
} from "./sources";

export function survivalNotes(generation: UnitGeneration): Readonly<Record<string, StepNote>> {
  return {
    "scrubber-installed": {
      why: "The media is what removes CO2 from the loop gas. The bore plug guards against gas channeling past the media, and the premix tube O-ring seals the oxygen injection tube to the canister. In a controlled trial, most divers did not notice a partly failed scrubber at the surface.",
      sources: [
        prebreatheStudy('"Abstract" and "Introduction", page 16'),
        manual(generation, CARTRIDGE_OVERVIEW, CARTRIDGE_BORE_PLUG, PACKING_END, HEAD_INSTALL),
      ],
    },
    "cylinder-contents": {
      why: "Calibration assumes a known oxygen percentage, so an oxygen cylinder that holds something else can leave the displays out of step with the loop. The manual names oxygen toxicity and decompression errors as possible results.",
      sources: [manual(generation, GAS_ANALYSIS)],
    },
    "valves-and-pressure-checks": {
      why: "Two one-way mushroom valves keep loop gas moving one way, and the manual warns that a failing one can bring on hypercapnia, then serious injury or death. A paper on rebreather safety tests for leaks with a held negative pressure, and counts water leaking in among the failures most often found in rebreather deaths.",
      sources: [manual(generation, DSV_VALVES, DSV_OPERATION), sensorValidationPaper('"Rebreather safety", page 39; "Software", page 42')],
    },
    "voltages-and-cells-air": {
      why: "The external battery powers the oxygen injection electronics and the solenoid, and the controller measures it only while the solenoid fires. A cell's millivolt figure is its raw output: a cell that is used up or wet on its face puts out less. A cell can read in range and still fall short at higher oxygen pressures.",
      sources: [
        manual(generation, BATTERY_CANISTERS, SENSOR_CARE, BATTERY_REPLACEMENT),
        controllerManual('Section 4, "Info Screens": "Millivolts", page 19, and "External Battery (EXT V)", page 23'),
        sensorMaker(generation, "Normal Operation", "Liquid/Moisture"),
      ],
    },
    "oxygen-flush-and-calibration": {
      why: "Calibration took each cell's output in a known oxygen pressure as its baseline, and every PPO2 reading is worked out from it as a straight line. The manual has calibration confirmed before every dive and gives no reason for that. Surface readings cannot rule out a current-limited cell.",
      sources: [
        controllerManual('Section 10.2.2, "Calibration", page 53'),
        calibrationArticle('"Overview"; "How calibration is stored (Analog vs. DiveCAN)"'),
        sensorValidationPaper('"O2 sensors", page 39; "O2 sensor failures", page 40; "Oxygen sensor signal validation", page 41'),
        sensorMaker(generation, "Principles of the Galvanic Oxygen Sensor"),
        manual(generation, CALIBRATION, SENSOR_CARE),
      ],
    },
    "preflight-next": {
      why: "Preflight belongs to the last moments before entry, with the diver geared up: the manual gives it the job of catching a system that is off or not working. Rebreather Forum 4 called for a short checklist run immediately before entering the water, with the rebreather and the oxygen cylinder being on among its examples.",
      sources: [manual(generation, CHECKLISTS_INTRO), forumFour('"Pre-entry checklists", page 143')],
    },
  };
}
