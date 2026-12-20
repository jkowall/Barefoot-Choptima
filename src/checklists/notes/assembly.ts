/**
 * Step notes for Assembly: why each step matters. Original wording, keyed by step id. Every claim
 * is carried by a listed source; documentation/step-notes.md maps each claim to its place.
 *
 * The two generations share every note but one. Step 25 differs because the overpressure valve
 * does: adjustable on the first generation, a pull dump on the second. Three steps have no note
 * (`cover-and-cylinder`, `oxygen-on`, `leak-down`); the proofread sheet says why.
 */
import type { StepNote, UnitGeneration } from "../types";
import {
  ADV,
  BATTERY_CANISTERS,
  BATTERY_REPLACEMENT,
  BREATHING_LOOP,
  CABLE_ROUTING,
  CALIBRATION,
  CALIBRATION_GAS,
  CANISTER_CONNECTORS,
  CANISTER_PRESSURE_TEST,
  CARTRIDGE_BORE_PLUG,
  CARTRIDGE_INSTALL,
  CARTRIDGE_OVERVIEW,
  COUNTERLUNGS,
  DESIGN,
  DILUENT_INJECTION,
  DSV_DIRECTION,
  DSV_OPERATION,
  DSV_VALVES,
  ELECTRONIC_MANUAL,
  ELECTRONICS_HEAD,
  END_CAP,
  GAS_ANALYSIS,
  HEAD_INSTALL,
  HOSE_FITTINGS,
  HUD,
  LOOP_CLEANING,
  ON_THE_LOOP,
  OPV,
  OXYGEN_REGULATOR,
  OXYGEN_SENSORS,
  OXYGEN_SHUTOFF,
  PACKING_END,
  PACKING_START,
  POST_DIVE,
  SAFETY,
  SCRUBBER_CANISTER,
  SENSOR_CARE,
  WATER_TRAP_TUBES,
  calibrationArticle,
  calibrationGasArticle,
  controllerManual,
  manual,
  prebreatheStudy,
  sensorMaker,
  sensorValidationPaper,
} from "./sources";

const POSITIVE_TEST: Readonly<Record<UnitGeneration, string>> = {
  gen1: "A loop that will not hold a positive pressure is letting gas out somewhere. The overpressure valve on the exhale counterlung is adjustable and normally runs open, so that it vents as loop pressure rises. Left open, it can vent the pressure this test puts in.",
  gen2: "A loop that will not hold a positive pressure is letting gas out somewhere. The overpressure valve on the exhale counterlung is a pull dump that vents on its own as loop pressure rises, and pressure is what this test puts in.",
};

export function assemblyNotes(generation: UnitGeneration): Readonly<Record<string, StepNote>> {
  return {
    "disinfect-loop": {
      why: "Mold and bacteria can grow in a breathing loop after a dive. The manual gives disinfecting the loop parts, and then drying them completely, as the defense against that growth.",
      sources: [manual(generation, LOOP_CLEANING)],
    },
    "fill-cylinders": {
      why: "The oxygen cylinder supplies the oxygen the unit adds to the loop. The manual warns that a failure of any part is possible at any moment, and that the bailout has to be able to end the dive and reach the surface from any point in it.",
      sources: [manual(generation, SAFETY, ELECTRONICS_HEAD, OXYGEN_REGULATOR)],
    },
    "analyze-gas": {
      why: "Calibration assumes a known oxygen percentage: the controller uses the figure it is given, and the LED HUD assumes pure oxygen. If the cylinder holds something else, the calibration is wrong and the displays stop matching the loop. The manual names oxygen toxicity and decompression errors as possible results.",
      sources: [
        manual(generation, GAS_ANALYSIS, CALIBRATION_GAS),
        calibrationArticle('"How calibration is stored (Analog vs. DiveCAN)"'),
      ],
    },
    "cells-in-air": {
      why: "The millivolt figure is a cell's raw output, before calibration turns it into a PPO2. A cell that is used up or wet on its face puts out less, and a damaged one can put out less or more. A reading inside the range says nothing about how the cell behaves at higher oxygen pressures.",
      sources: [
        controllerManual('Section 4, "Info Screens": "Millivolts", page 19; section 10.2.2, "Calibration", page 53'),
        sensorMaker(generation, "Normal Operation", "Shock", "Higher than Expected Oxygen Readings", "Liquid/Moisture"),
        manual(generation, SENSOR_CARE),
      ],
    },
    "battery-voltages": {
      why: "The external battery powers the electronics that inject oxygen, and the solenoid itself. The controller measures that battery only while the solenoid fires, so until then its voltage is unknown. The handset runs on its own internal battery.",
      sources: [
        manual(generation, BATTERY_CANISTERS, BATTERY_REPLACEMENT),
        controllerManual('Section 4, "Info Screens": "External Battery (EXT V)", page 23'),
      ],
    },
    "hud-check": {
      why: "The HUD shows the PPO2 of cells 1, 2, and 3H as coded LED flashes, one column of LEDs for each cell. It is the only display of cell 3H, which the controller does not read, and that gives the diver an independent check on the controller's voting between its cells.",
      sources: [manual(generation, OXYGEN_SENSORS, HUD)],
    },
    "inspect-canister": {
      why: "Damage or contamination on the canister, the head, the lid, or their seals can let water into the breathing loop. The manual says there is no recovering from a major flood under water: the diver has to bail out.",
      sources: [manual(generation, CARTRIDGE_INSTALL, PACKING_START, DSV_OPERATION)],
    },
    "scrubber-record": {
      why: "Scrubber media has a finite capacity for CO2, and not replacing it in time is a known error that can let CO2 into the gas the diver inhales. The manual has dive time noted after each dive to work out scrubber usage, and rules out using granular absorbent a second time.",
      sources: [prebreatheStudy('"Introduction", page 16'), manual(generation, PACKING_START, POST_DIVE)],
    },
    "load-scrubber": {
      why: "If loose absorbent can shift, gas can channel past it and CO2 breaks through early. A cartridge taken out and put back the other way round can also let CO2 through early. In a controlled trial, most divers did not notice a partly failed scrubber during a five-minute prebreathe.",
      sources: [manual(generation, CARTRIDGE_INSTALL, PACKING_END), prebreatheStudy('"Abstract", page 16')],
    },
    "bore-plug": {
      why: "The plug is reversible and does a different job with each kind of media. With a cartridge its tapered end seals the cartridge's center bore, and the manual says the plug is what prevents CO2 channeling. With loose absorbent it keeps the pressure on the plate over the packed bed even.",
      sources: [manual(generation, SCRUBBER_CANISTER, CARTRIDGE_OVERVIEW, CARTRIDGE_BORE_PLUG, PACKING_END)],
    },
    "install-head": {
      why: "Injected oxygen does not go straight to the cells: the premix tube delivers it on the exhale side of the scrubber, so it is mixed into the loop gas before the cells read it. The tube's O-ring seals it to the canister's center tube. The head's own seals are part of what keeps water out of the loop.",
      sources: [manual(generation, ELECTRONICS_HEAD, CARTRIDGE_INSTALL, HEAD_INSTALL)],
    },
    "install-lid": {
      why: "The lid holds a cone-shaped water trap, shaped to keep water from running into the canister in whatever position the diver is in. The cone also helps blend exhaled gas with the added oxygen. Wet absorbent dust can form a caustic solution inside the breathing loop.",
      sources: [manual(generation, END_CAP, PACKING_END)],
    },
    "oxygen-flush": {
      why: "Calibration takes whatever gas is at the cells to be the calibration gas. Air still mixed in makes that false, and the error then goes into every reading that follows. Readings that are still climbing mean the gas at the cells is still changing.",
      sources: [
        controllerManual('Section 10.2.2, "Calibration", page 53; section 10.2.3, "Calibration Problems", page 54'),
        calibrationArticle('"Overview"; "How calibration is stored (Analog vs. DiveCAN)"'),
        manual(generation, CALIBRATION),
      ],
    },
    calibrate: {
      why: "Calibration takes each cell's millivolt output in a known oxygen pressure as its baseline. Every PPO2 reading afterwards is worked out from that baseline as a straight line. A cell whose output has changed since reads wrong by as much, and the manual has calibration confirmed before every dive.",
      sources: [
        controllerManual('Section 10.2.2, "Calibration", page 53'),
        calibrationArticle('"Overview"; "How calibration is stored (Analog vs. DiveCAN)"'),
        sensorValidationPaper('"O2 sensors", page 39; "O2 sensor failures", page 40; "Oxygen sensor signal validation", page 41'),
        calibrationGasArticle("The list of reasons for calibrating in oxygen, first item"),
        sensorMaker(generation, "Principles of the Galvanic Oxygen Sensor"),
        manual(generation, CALIBRATION, ELECTRONIC_MANUAL),
      ],
    },
    "cells-in-oxygen": {
      why: "A cell's output should rise in proportion to the oxygen pressure, so the oxygen reading set against the air reading shows whether it still does up to here. An ageing cell also responds more slowly. Surface readings cannot rule out a current-limited cell, which falls short at higher pressures.",
      sources: [
        sensorMaker(generation, "Principles of the Galvanic Oxygen Sensor"),
        calibrationGasArticle('The paragraph that begins "It is worth expanding upon"'),
        manual(generation, SENSOR_CARE),
        sensorValidationPaper('"O2 sensor failures", page 40'),
      ],
    },
    "water-trap-tubes": {
      why: "The trap tubes, with the O-ring in each fitting, hold water that gets into the loop inside the counterlungs, where it can be cleared. The manual counts the water traps among the things that make a caustic cocktail less likely.",
      sources: [manual(generation, DESIGN, COUNTERLUNGS, WATER_TRAP_TUBES)],
    },
    "mount-canister": {
      why: "The canister sits in the gas path between the two counterlungs. Exhaled gas meets the injected oxygen at the end cap, passes through the scrubber, and reaches the cells in the head last, already mixed.",
      sources: [manual(generation, BREATHING_LOOP, END_CAP, ELECTRONICS_HEAD)],
    },
    "inspect-loop-parts": {
      why: "Two one-way mushroom valves in the DSV keep gas moving in one direction round the loop. The manual names hypercapnia, with severe injury or death, as what a faulty mushroom valve can cause. The O-rings at the hose fittings are what seal the loop there.",
      sources: [manual(generation, HOSE_FITTINGS, DSV_VALVES, DSV_OPERATION)],
    },
    "dsv-stereo-check": {
      why: "The DSV's two one-way valves set the direction gas travels round the loop. Fitted the wrong way round, the DSV sends gas the wrong way, and the manual says the unit cannot work correctly like that.",
      sources: [manual(generation, DSV_DIRECTION, DSV_OPERATION)],
    },
    "connect-loop-hoses": {
      why: "Each hose fitting seals to its counterlung with a double O-ring, which the manual says is there for loop integrity. A major flood, it says, cannot be put right under water and ends in a bailout.",
      sources: [manual(generation, HOSE_FITTINGS, DSV_OPERATION)],
    },
    "route-cables": {
      why: "The cables link the electronics in the two canisters to the controller and the HUD. The controller's manual names an unplugged or damaged cable or connector as a cause of every cell failing calibration.",
      sources: [
        manual(generation, CANISTER_CONNECTORS, CABLE_ROUTING),
        controllerManual('Section 10.2.3, "Calibration Problems", page 54'),
      ],
    },
    "oxygen-supply": {
      why: "Oxygen reaches the loop two ways: through the solenoid, which the controller fires, and through the manual add valve, which the diver can press if the solenoid or the electronics fail. The manual gives the lock clip one job: to keep the oxygen shutoff from being closed by accident.",
      sources: [manual(generation, ELECTRONICS_HEAD, OXYGEN_SHUTOFF, ELECTRONIC_MANUAL)],
    },
    "negative-test": {
      why: "A loop that will not hold a negative pressure is letting gas in somewhere, and under water that path lets water in. The ADV is a demand valve that opens on negative loop pressure, so left on it would itself feed gas into the loop during this test.",
      sources: [manual(generation, ADV, CARTRIDGE_INSTALL, CANISTER_PRESSURE_TEST, DILUENT_INJECTION)],
    },
    "positive-test": {
      why: POSITIVE_TEST[generation],
      sources: [manual(generation, OPV, CANISTER_PRESSURE_TEST)],
    },
    prebreathe: {
      why: "The prebreathe is an oxygen-control check: as the diver uses oxygen, the controller has to fire the solenoid to hold the PPO2 at the setpoint. A prebreathe does not reliably reveal a scrubber fault. In a controlled trial, most divers did not notice a partly failed scrubber in five minutes of prebreathing.",
      sources: [
        prebreatheStudy('"Abstract" and "Introduction", page 16; "Conclusions", pages 23 to 24'),
        manual(generation, ELECTRONIC_MANUAL),
      ],
    },
    "computer-gases": {
      why: "A computer works out decompression from the gases it is told about. The controller's manual says its figures take every gas that is switched on to be one the diver has and will breathe, and that no gas switches itself off. The mode sets whether it calculates for the loop or for open-circuit bailout.",
      sources: [
        controllerManual(
          'Section 9.1, "Decompression information accuracy", page 50; section 10.2.6, "Radio Station Gases", page 56; section 10.2.8, "Switch to CC/BO", page 58',
        ),
      ],
    },
    "bailout-regulators": {
      why: "The manual warns that a failure of any part is possible at any moment, however carefully the unit was assembled and tested. The bailout is the independent way to breathe when that happens: the manual's answer to a major flood, and to a PPO2 that cannot be read or trusted.",
      sources: [manual(generation, SAFETY, DSV_OPERATION, ON_THE_LOOP)],
    },
  };
}
