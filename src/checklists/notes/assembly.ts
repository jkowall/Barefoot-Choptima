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

/**
 * The manual gives no reason for the positive test, and the paper that lists a held overpressure
 * among its checks states a purpose only for the negative one. So the note says what each source
 * says and says that the manual is silent.
 */
const HELD_OVERPRESSURE =
  "The manual states no purpose for this test. Separately, a paper on another eCCR prototype includes a held overpressure in its pre-dive sequence, though it states a leak-test purpose only for its negative test.";

const PRESSURE_CHECKS = '"Rebreather safety", page 39; "Software", page 42';

const POSITIVE_TEST: Readonly<Record<UnitGeneration, string>> = {
  gen1: `${HELD_OVERPRESSURE} On this unit, the exhale counterlung OPV is adjustable and normally runs open.`,
  gen2: `${HELD_OVERPRESSURE} On this unit, the exhale counterlung OPV is a pull dump that vents expanding gas.`,
};

export function assemblyNotes(generation: UnitGeneration): Readonly<Record<string, StepNote>> {
  return {
    "disinfect-loop": {
      why: "Mold and bacteria can grow in a breathing loop after a dive. The manual has the loop parts disinfected to prevent that, and says nothing protects against it better than letting them dry completely.",
      sources: [manual(generation, LOOP_CLEANING)],
    },
    "fill-cylinders": {
      why: "The oxygen cylinder is the source of the oxygen the unit adds to the loop. The manual expects the unit to break down at some point whatever care is taken, and requires bailout that can bring the diver to the surface from wherever in the dive that happens.",
      sources: [manual(generation, SAFETY, ELECTRONICS_HEAD, OXYGEN_REGULATOR)],
    },
    "analyze-gas": {
      why: "Calibration assumes a known oxygen percentage: the controller uses the figure it is given, and the LED HUD assumes pure oxygen. If the cylinder holds something else, the calibration can be wrong and the displays can stop matching the loop. The manual names oxygen toxicity and decompression errors as possible results.",
      sources: [
        manual(generation, GAS_ANALYSIS, CALIBRATION_GAS),
        calibrationArticle('"How calibration is stored (Analog vs. DiveCAN)"'),
      ],
    },
    "cells-in-air": {
      why: "Millivolts are raw cell output before calibration maps them to PPO2. Depletion lowers output and damage can lower or raise it; in the sensor maker's moisture example, full face coverage lowered output while the partial-coverage case showed no change. A cell in range in air can still limit at higher PPO2.",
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
      why: "If loose absorbent can shift, gas can channel past it and CO2 can break through early. A cartridge taken out and put back the other way round can also let CO2 through early. In a controlled trial, most divers did not notice a partly failed scrubber during a five-minute prebreathe.",
      sources: [manual(generation, CARTRIDGE_INSTALL, PACKING_END), prebreatheStudy('"Abstract", page 16')],
    },
    "bore-plug": {
      why: "The bore plug nut is reversible, one way for each kind of scrubber media. With an ExtendAir cartridge, its tapered end seals the center bore, which the manual says prevents CO2 channeling. With loose absorbent, the nut and wave spring together hold even pressure on the top plate; movement can cause channeling.",
      sources: [manual(generation, SCRUBBER_CANISTER, CARTRIDGE_OVERVIEW, CARTRIDGE_BORE_PLUG, PACKING_END)],
    },
    "install-head": {
      why: "Injected oxygen does not go straight to the cells: the premix tube delivers it on the exhale side of the scrubber, so it is mixed into the loop gas before the cells read it. The tube's O-ring seals it to the canister's center tube. The head's own seals are part of what keeps water out of the loop.",
      sources: [manual(generation, ELECTRONICS_HEAD, CARTRIDGE_INSTALL, HEAD_INSTALL)],
    },
    "install-lid": {
      why: "The lid holds a cone-shaped water trap to limit excess water reaching the canister across diver positions and help blend exhaled gas and added oxygen. The manual states that the end-cap and counterlung water traps, combined with an ExtendAir cartridge, reduce caustic-cocktail risk.",
      sources: [manual(generation, DESIGN, END_CAP)],
    },
    "oxygen-flush": {
      why: "Calibration treats whatever gas is at the cells as the calibration gas, unless the controller rejects an out-of-range reading. Air left in the canister skews an accepted calibration, and that input error carries into dives made on it.",
      sources: [
        controllerManual('Section 10.2.2, "Calibration", page 53; section 10.2.3, "Calibration Problems", page 54'),
        calibrationArticle('"Overview"; "How calibration is stored (Analog vs. DiveCAN)"'),
      ],
    },
    calibrate: {
      why: "An accepted calibration sets a baseline on an ideal linear model; input errors or later sensitivity changes shift readings proportionally. Output is broadly stable over most of expected life, while ageing can cause nonlinearity at higher PPO2. The manual has calibration confirmed before each dive without stating why.",
      sources: [
        controllerManual('Section 10.2.2, "Calibration", page 53; section 10.2.3, "Calibration Problems", page 54'),
        calibrationArticle('"Overview"; "How calibration is stored (Analog vs. DiveCAN)"'),
        sensorValidationPaper('"O2 sensors", page 39; "O2 sensor failures", page 40; "Oxygen sensor signal validation", page 41'),
        calibrationGasArticle("The list of reasons for calibrating in oxygen, first item"),
        sensorMaker(generation, "Principles of the Galvanic Oxygen Sensor", "Normal Operation"),
        manual(generation, CALIBRATION, SENSOR_CARE),
      ],
    },
    "cells-in-oxygen": {
      why: "An ideal cell's output rises proportionally with oxygen pressure, so comparing air and oxygen readings is only a two-point surface plausibility check, not proof of linearity across the range. Ageing cells can also respond more slowly. Surface readings cannot rule out current limiting at higher pressures.",
      sources: [
        sensorMaker(generation, "Principles of the Galvanic Oxygen Sensor"),
        calibrationGasArticle('The paragraph that begins "It is worth expanding upon"'),
        manual(generation, SENSOR_CARE),
        sensorValidationPaper('"O2 sensor failures", page 40'),
      ],
    },
    "water-trap-tubes": {
      why: "The trap tubes, sealed with O-rings, retain water that enters the loop inside the counterlungs where it can be cleared. The manual states that the counterlung and end-cap water traps, combined with an ExtendAir cartridge, reduce caustic-cocktail risk.",
      sources: [manual(generation, DESIGN, COUNTERLUNGS, WATER_TRAP_TUBES)],
    },
    "mount-canister": {
      why: "The canister sits in the gas path between the two counterlungs. Exhaled gas meets the injected oxygen at the end cap, passes through the scrubber, and reaches the cells in the head last, already mixed.",
      sources: [manual(generation, BREATHING_LOOP, END_CAP, ELECTRONICS_HEAD)],
    },
    "inspect-loop-parts": {
      why: "Two one-way mushroom valves in the DSV keep gas moving in one direction round the loop. The manual warns that a failing one can bring on hypercapnia, then serious injury or death. The O-rings at the hose fittings are what seal the loop there.",
      sources: [manual(generation, HOSE_FITTINGS, DSV_VALVES, DSV_OPERATION)],
    },
    "dsv-stereo-check": {
      why: "The DSV's two one-way valves set the direction gas travels round the loop, so which way round the DSV sits decides that direction. The manual says a reversed DSV keeps the unit from working as it is meant to.",
      sources: [manual(generation, DSV_DIRECTION, DSV_OPERATION)],
    },
    "connect-loop-hoses": {
      why: "Each hose fitting seals to its counterlung with a double O-ring, which the manual says is there for loop integrity.",
      sources: [manual(generation, HOSE_FITTINGS)],
    },
    "route-cables": {
      why: "The cables link the two electronics canisters to the controller and the HUD, which reads cell 3H independently. The controller's manual names an unplugged or damaged cable or connector as a cause of all of the controller's cells failing calibration.",
      sources: [
        manual(generation, OXYGEN_SENSORS, CANISTER_CONNECTORS, CABLE_ROUTING),
        controllerManual('Section 10.2.3, "Calibration Problems", page 54'),
      ],
    },
    "oxygen-supply": {
      why: "Oxygen enters the loop either automatically through the controller-driven solenoid or manually through the oxygen manual add valve for monitored manual PPO2 control. The manual's stated purpose for the lock clip is to keep the oxygen shutoff from being closed by accident.",
      sources: [manual(generation, ELECTRONICS_HEAD, OXYGEN_SHUTOFF, ELECTRONIC_MANUAL)],
    },
    "negative-test": {
      why: "The manual states no reason for this test; it describes the ADV as a demand valve that opens on negative loop pressure to add diluent. Separately, a paper on another eCCR prototype uses a held negative pressure to check its circuit for leaks, and lists water leakage among common failures in rebreather deaths.",
      sources: [sensorValidationPaper(PRESSURE_CHECKS), manual(generation, ADV, DILUENT_INJECTION)],
    },
    "positive-test": {
      why: POSITIVE_TEST[generation],
      sources: [sensorValidationPaper('"Software", page 42'), manual(generation, OPV)],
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
      why: "The manual expects the unit to break down at some point, whatever care went into building and testing it. The bailout is the separate way to breathe when that happens: the manual sends the diver to it after a major flood, and when the PPO2 cannot be read or trusted.",
      sources: [manual(generation, SAFETY, DSV_OPERATION, ON_THE_LOOP)],
    },
  };
}
