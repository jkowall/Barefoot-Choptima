/**
 * Step notes for Post Dive: why each step matters. Original wording, keyed by step id. Every claim
 * is carried by a listed source; documentation/step-notes.md maps each claim to its place.
 *
 * Both generations share these notes, the power-down step included: this app added that step to
 * the second generation list, and the reason for it is the same on both units. Steps with no
 * sourced reason have no entry: `rinse-unit`, `remove-electronics`, `rinse-loop-parts`, and the
 * second generation's `cylinder-contents`. The proofread sheet says why for each.
 */
import type { StepNote, UnitGeneration } from "../types";
import {
  BATTERY_CANISTERS,
  BREATHING_LOOP,
  CARTRIDGE_INSTALL,
  COUNTERLUNGS,
  DISINFECTING,
  DSV,
  DSV_OPERATION,
  ELECTRONIC_MANUAL,
  ELECTRONICS_HEAD,
  HEAD_CLEANING,
  HUD,
  LOOP_CLEANING,
  OXYGEN_REGULATOR,
  OXYGEN_SHUTOFF,
  PACKING_START,
  POST_DIVE,
  STORAGE,
  controllerManual,
  manual,
  prebreatheStudy,
  sensorMaker,
  turningOnArticle,
} from "./sources";

const SETPOINT_019 = 'Section 10.2.10, "Setpoint -> .19", page 59';

export function postDiveNotes(generation: UnitGeneration): Readonly<Record<string, StepNote>> {
  return {
    "close-dsv": {
      why: "An open DSV is an open path into the loop. A shut one keeps water out of the loop whenever the diver is not breathing from it.",
      sources: [manual(generation, DSV, DSV_OPERATION)],
    },
    "setpoint-low": {
      why: "At a dive setpoint the controller keeps firing the solenoid to hold the PPO2, and out of the water that oxygen is simply lost. The controller's manual restricts the 0.19 setpoint to bench setup and transport, and rules it out for breathing on the loop.",
      sources: [manual(generation, ELECTRONIC_MANUAL, POST_DIVE), controllerManual(SETPOINT_019)],
    },
    "battery-voltages": {
      why: "This reading is how the diver learns that a battery will need changing before the next dive. The external battery powers the oxygen injection electronics and the solenoid, and the handset runs on its own internal battery.",
      sources: [manual(generation, BATTERY_CANISTERS, POST_DIVE)],
    },
    "oxygen-and-dive-time": {
      why: "Scrubber media has a finite capacity for CO2, and the manual has these figures noted so that scrubber usage can be worked out. Not replacing the media in time is a known error that can let CO2 into the gas the diver inhales.",
      sources: [prebreatheStudy('"Introduction", page 16'), manual(generation, POST_DIVE)],
    },
    "close-valves": {
      why: "With the oxygen valve shut, the unit has no oxygen to add, whether the solenoid fires or the diver presses the manual add valve. The controller's manual ranks hypoxia among the main causes of rebreather deaths, and says it kills at the surface as readily as under water.",
      sources: [manual(generation, ELECTRONICS_HEAD, OXYGEN_REGULATOR, ELECTRONIC_MANUAL), controllerManual(SETPOINT_019)],
    },
    "power-off": {
      why: "Electronics left on drain their batteries. The HUD has wet contacts that switch it on when wet, and a Petrel 3 controller's buttons act as wet contacts too, so either can come back on while it is still wet.",
      sources: [
        manual(generation, HUD, POST_DIVE),
        controllerManual('Section 2.1, "Turning On", page 10'),
        turningOnArticle("The paragraph on firmware behavior and wet contacts"),
      ],
    },
    "scrubber-out": {
      why: "Scrubber media has a finite capacity for CO2, and the manual rules out using granular absorbent a second time. A cartridge put back the other way round can let CO2 break through early.",
      sources: [prebreatheStudy('"Introduction", page 16'), manual(generation, CARTRIDGE_INSTALL, PACKING_START)],
    },
    "disassemble-loop": {
      why: "Mold and bacteria can grow in the loop after a dive. The loop comes apart so that each part can be disinfected and then dried completely, and the manual calls complete drying the best defense against that growth.",
      sources: [manual(generation, LOOP_CLEANING, STORAGE)],
    },
    "wipe-head": {
      why: "The head holds the oxygen cells, and the cell maker says the scrubber's heat keeps producing condensation. Water on a cell's sensing face lowers its output. The maker also names pressing on that face to remove water as a common cause of holes and tears in it, which make a cell read high.",
      sources: [
        manual(generation, ELECTRONICS_HEAD, HEAD_CLEANING),
        sensorMaker(generation, "Higher than Expected Oxygen Readings", "Liquid/Moisture", "What We Have Learned . . . : Liquid"),
      ],
    },
    "flush-loop-parts": {
      why: "The one part kept out of the flush is the electronics head, which holds the cells, their wiring, and the solenoid. The manual warns elsewhere that water in the solenoid can damage it or stop it working, and the cell maker says water on a cell's face lowers its output.",
      sources: [manual(generation, ELECTRONICS_HEAD, OXYGEN_SHUTOFF, LOOP_CLEANING), sensorMaker(generation, "Liquid/Moisture")],
    },
    "soak-loop-parts": {
      why: "The soak disinfects the parts of the loop the diver breathes through. The manual warns that too long in the solution can damage the mushroom valves and seals.",
      sources: [manual(generation, DISINFECTING)],
    },
    "sanitize-counterlungs": {
      why: "The counterlungs are part of the breathing loop, and the exhale counterlung holds a water trap. The manual gives disinfection, followed by complete drying, as the defense against mold and bacteria growing in the loop.",
      sources: [manual(generation, BREATHING_LOOP, COUNTERLUNGS, LOOP_CLEANING)],
    },
    "hang-to-dry": {
      why: "The manual calls drying the parts completely the best defense against mold and bacteria growing in them.",
      sources: [manual(generation, DISINFECTING)],
    },
    "dry-before-storage": {
      why: "The manual calls complete drying the best defense against mold and bacteria, and has the loop dried completely, in pieces, before it is stored.",
      sources: [manual(generation, DISINFECTING, STORAGE)],
    },
    "long-term-storage": {
      why: "Switched off, the electronics still draw a small current, and the manual notes that a fully discharged alkaline battery is prone to leaking. Sealing the dry parts away keeps insects out of them.",
      sources: [manual(generation, STORAGE)],
    },
  };
}
