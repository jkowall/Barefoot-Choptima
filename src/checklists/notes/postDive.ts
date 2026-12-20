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
      why: "At a dive setpoint the controller keeps firing the solenoid to hold the PPO2, and out of the water that oxygen is simply lost. The controller's manual restricts the 0.19 setpoint to bench setup and transport, and rules it out for breathing on the loop.",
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
      why: "A study of divers on a rebreather produced hypoxia by shutting off oxygen addition to the loop: each subject used up the oxygen already in it. The same paper lists an oxygen valve left unopened among the causes of a hypoxic loop that can kill. The manual gives no reason for its warning about when the valves are shut.",
      sources: [
        hypoxiaStudy('"Methods", "Experimental protocol", second paragraph; "Discussion", second paragraph'),
        manual(generation, POST_DIVE),
      ],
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
      why: "Mold and bacteria can grow in the loop after a dive. The manual has the loop taken apart and disinfected to prevent that, and says nothing protects against it better than letting every part dry completely.",
      sources: [manual(generation, LOOP_CLEANING)],
    },
    "wipe-head": {
      why: "The head holds the oxygen cells, and the cell maker says the scrubber's heat keeps producing condensation. Water on a cell's sensing face lowers its output. The manual gives no reason of its own for wiping the head.",
      sources: [
        manual(generation, ELECTRONICS_HEAD, HEAD_CLEANING),
        sensorMaker(generation, "Liquid/Moisture", "What We Have Learned . . . : Liquid"),
      ],
    },
    "flush-loop-parts": {
      why: "The manual keeps the electronics head, which holds the cells, their wiring, and the solenoid, out of the flush, and gives no reason. Elsewhere, about a supply hose taken off under water, it warns that water in the solenoid can damage it or stop it working. The cell maker says water on a cell's face lowers its output.",
      sources: [manual(generation, ELECTRONICS_HEAD, OXYGEN_SHUTOFF, LOOP_CLEANING), sensorMaker(generation, "Liquid/Moisture")],
    },
    "soak-loop-parts": {
      why: "The soak disinfects the parts of the loop the diver breathes through. The manual warns that too long in the solution can damage the mushroom valves and seals.",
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
