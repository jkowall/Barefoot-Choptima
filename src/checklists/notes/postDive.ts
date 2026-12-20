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
  OXYGEN_SHUTOFF,
  PACKING_START,
  POST_DIVE,
  STORAGE,
  controllerManual,
  hypoxiaStudy,
  manual,
  prebreatheStudy,
  sensorMaker,
  turningOnArticle,
} from "./sources";

const SETPOINT_019 = 'Section 10.2.10, "Setpoint -> .19", page 59';

export function postDiveNotes(generation: UnitGeneration): Readonly<Record<string, StepNote>> {
  return {
    "close-dsv": {
      why: "The manual has the DSV shut when the diver is not breathing on the loop, and the reason it gives is to stop water getting into the loop.",
      sources: [manual(generation, DSV, DSV_OPERATION)],
    },
    "setpoint-low": {
      why: "At a dive setpoint, the controller fires the solenoid whenever measured PPO2 sits below setpoint, wasting oxygen while the unit is not in use. The controller's manual restricts the 0.19 setpoint to bench setup and transport, and rules it out for breathing on the loop.",
      sources: [manual(generation, ELECTRONIC_MANUAL, POST_DIVE), controllerManual(SETPOINT_019)],
    },
    "battery-voltages": {
      why: "The manual gives one reason for reading the voltages after a dive: it shows whether a battery has to be replaced ahead of the next one. The external battery powers the oxygen injection electronics and the solenoid, and the handset runs on its own internal battery.",
      sources: [manual(generation, BATTERY_CANISTERS, POST_DIVE)],
    },
    "oxygen-and-dive-time": {
      why: "Scrubber media has a finite capacity for CO2, and the manual has these figures noted so that scrubber usage can be worked out. Not replacing the media in time is a known error that can let CO2 into the gas the diver inhales.",
      sources: [prebreatheStudy('"Introduction", page 16'), manual(generation, POST_DIVE)],
    },
    "close-valves": {
      why: "The manual gives no reason for its rule on when cylinder valves are shut. Separately, a rebreather hypoxia study produced hypoxic loop gas by isolating oxygen addition as subjects consumed loop oxygen until stopping criteria were met, and notes an unopened pre-dive oxygen valve among causes of fatal loop hypoxia.",
      sources: [
        hypoxiaStudy('"Methods", "Experimental protocol", second paragraph; "Discussion", second paragraph'),
        manual(generation, POST_DIVE),
      ],
    },
    "power-off": {
      why: "Leaving electronics powered on depletes their batteries. Moisture can wake both devices after shutdown because the HUD uses wet-switch contacts and the Petrel 3 senses water through its buttons.",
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
      why: "Mold and bacteria can grow in the loop after a dive. The manual has the loop taken apart and disinfected to prevent that, and says nothing protects against it better than letting every part dry completely.",
      sources: [manual(generation, LOOP_CLEANING)],
    },
    "wipe-head": {
      why: "The manual gives no reason of its own for wiping the inside of the electronics head. The head holds the oxygen cells, their wiring, and the solenoid, and the sensor maker notes that scrubber heat produces continual condensation inside the rig.",
      sources: [
        manual(generation, ELECTRONICS_HEAD, HEAD_CLEANING),
        sensorMaker(generation, "What We Have Learned . . . : Liquid"),
      ],
    },
    "flush-loop-parts": {
      why: "The manual excludes the electronics head (cells, wiring, solenoid) from flushing without stating a reason. Elsewhere, for an underwater hose disconnection, it warns water in the solenoid can damage or disable it. The sensor maker notes full wetness on a cell face lowers output, while partial wetness does not.",
      sources: [manual(generation, ELECTRONICS_HEAD, OXYGEN_SHUTOFF, LOOP_CLEANING), sensorMaker(generation, "Liquid/Moisture")],
    },
    "soak-loop-parts": {
      why: "Submerging the breathing-circuit parts disinfects surfaces the diver breathes across. The manual cautions that prolonged chemical exposure can degrade the seals and mushroom valves.",
      sources: [manual(generation, DISINFECTING)],
    },
    "sanitize-counterlungs": {
      why: "The counterlungs are part of the breathing loop, and the exhale counterlung holds a water trap. The manual has the loop disinfected to keep mold and bacteria from growing in it, and says nothing protects against them better than complete drying.",
      sources: [manual(generation, BREATHING_LOOP, COUNTERLUNGS, LOOP_CLEANING)],
    },
    "hang-to-dry": {
      why: "The manual says nothing protects the parts against mold and bacteria better than letting them dry completely.",
      sources: [manual(generation, DISINFECTING)],
    },
    "dry-before-storage": {
      why: "The manual rates thorough drying above every other protection against mold and bacteria, and has the loop taken apart and dried right through before it goes into storage.",
      sources: [manual(generation, DISINFECTING, STORAGE)],
    },
    "long-term-storage": {
      why: "Switched off, the electronics still draw a small current, and the manual notes that a fully discharged alkaline battery is prone to leaking. It has the dry parts sealed away to keep insects out of them.",
      sources: [manual(generation, STORAGE)],
    },
  };
}
