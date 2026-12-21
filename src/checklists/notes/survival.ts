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
      why: "Scrubber media removes CO2; the premix tube O-ring seals the oxygen path to the canister. The reversible plug seals an ExtendAir bore against channeling, or with the wave spring holds even plate pressure on loose media where movement can cause channeling. In a trial, most divers missed a partly failed scrubber.",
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
      why: "Two one-way mushroom valves keep gas moving one way, and the manual warns a failing valve can cause hypercapnia, injury, or death. The manual gives no reason for the pressure checks. Separately, a paper on another eCCR uses held negative pressure for leak checks and notes water leakage in rebreather deaths.",
      sources: [manual(generation, DSV_VALVES, DSV_OPERATION), sensorValidationPaper('"Rebreather safety", page 39; "Software", page 42')],
    },
    "voltages-and-cells-air": {
      why: "The external battery powers oxygen injection and the solenoid, sampled only when firing. Millivolts are raw cell output: depletion lowers it; in the sensor maker's example, full face moisture lowered output while the partial-coverage case showed no change. A cell in range in air can still limit at higher PPO2.",
      sources: [
        manual(generation, BATTERY_CANISTERS, SENSOR_CARE, BATTERY_REPLACEMENT),
        controllerManual('Section 4, "Info Screens": "Millivolts", page 19, and "External Battery (EXT V)", page 23'),
        sensorMaker(generation, "Normal Operation", "Liquid/Moisture"),
      ],
    },
    "oxygen-flush-and-calibration": {
      why: "An accepted calibration uses an ideal linear model; later sensitivity changes shift readings in proportion. Output is broadly stable over most of expected life, yet ageing can cause nonlinearity at higher PPO2. The manual has calibration confirmed without stating why; surface readings cannot rule out current limiting.",
      sources: [
        controllerManual('Section 10.2.2, "Calibration", page 53; section 10.2.3, "Calibration Problems", page 54'),
        calibrationArticle('"Overview"; "How calibration is stored (Analog vs. DiveCAN)"'),
        sensorValidationPaper('"O2 sensors", page 39; "O2 sensor failures", page 40; "Oxygen sensor signal validation", page 41'),
        sensorMaker(generation, "Principles of the Galvanic Oxygen Sensor", "Normal Operation"),
        manual(generation, CALIBRATION, SENSOR_CARE),
      ],
    },
    "preflight-next": {
      why: "Preflight belongs to the last moments before entry, with the diver geared up: the manual gives it the job of catching a system that is off or not working. Rebreather Forum 4 called for a short checklist run immediately before entering the water, with the rebreather and the oxygen cylinder being on among its examples.",
      sources: [manual(generation, CHECKLISTS_INTRO), forumFour('"Pre-entry checklists", page 143')],
    },
  };
}
