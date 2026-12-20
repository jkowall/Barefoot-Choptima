/**
 * Step notes for Preflight: why each check matters at the moment of entry. Original wording, keyed
 * by step id. Every claim is carried by a listed source; documentation/step-notes.md maps each
 * claim to its place.
 *
 * The six items are the same in both manuals and so are the notes. Only the pages cited differ.
 */
import type { StepNote, UnitGeneration } from "../types";
import {
  ADV,
  DILUENT_INJECTION,
  DSV_OPERATION,
  ELECTRONIC_MANUAL,
  ELECTRONICS_HEAD,
  ON_THE_LOOP,
  OXYGEN_REGULATOR,
  OXYGEN_SENSORS,
  SAFETY,
  controllerManual,
  forumFour,
  manual,
  prebreatheStudy,
} from "./sources";

const PRE_ENTRY = '"Pre-entry checklists", page 143';

export function preflightNotes(generation: UnitGeneration): Readonly<Record<string, StepNote>> {
  return {
    "gas-on": {
      why: "With the oxygen supply shut, neither the solenoid nor the manual add valve has oxygen to add. With the diluent shutoff closed, the ADV is disabled and so is the diluent manual add. Rebreather Forum 4 listed both cylinders being on among the critical items for a check made immediately before entry.",
      sources: [manual(generation, ADV, ELECTRONICS_HEAD, OXYGEN_REGULATOR, ELECTRONIC_MANUAL), forumFour(PRE_ENTRY)],
    },
    "adv-and-mavs": {
      why: "On descent the loop volume shrinks, and the ADV adds diluent when the counterlungs collapse, so that a full breath is still there. The oxygen manual add valve is how the diver adds oxygen if the solenoid or part of the electronics fails.",
      sources: [manual(generation, ELECTRONIC_MANUAL, DILUENT_INJECTION)],
    },
    "handsets-and-hud": {
      why: "The controller and the HUD are how the diver knows the PPO2. They read different third cells, so comparing the two can show up a cell that reads wrong. Rebreather Forum 4 listed the rebreather being switched on among the critical items for a check made immediately before entry.",
      sources: [manual(generation, OXYGEN_SENSORS, ON_THE_LOOP), forumFour(PRE_ENTRY)],
    },
    prebreathe: {
      why: "This is an oxygen-control check: it looks at whether the unit holds the PPO2 at the setpoint while the diver uses oxygen. A prebreathe does not reliably reveal a scrubber fault. The controller's manual restricts the 0.19 setpoint to bench setup and transport, and rules it out for breathing on the loop.",
      sources: [
        prebreatheStudy('"Abstract" and "Introduction", page 16; "Conclusions", pages 23 to 24'),
        manual(generation, ELECTRONIC_MANUAL),
        controllerManual('Section 10.2.10, "Setpoint -> .19", page 59'),
      ],
    },
    "bcd-and-drysuit": {
      why: "Rebreather Forum 4 listed connected, working inflation for the buoyancy device and the dry suit among the critical items for a short check made immediately before entry.",
      sources: [forumFour(PRE_ENTRY)],
    },
    bailout: {
      why: "The manual expects the unit to break down at some point whatever care is taken, and requires separate bailout that can get the diver out of the dive from wherever that happens. It sends the diver to the bailout after a major flood, and when the PPO2 cannot be read or trusted.",
      sources: [manual(generation, SAFETY, DSV_OPERATION, ON_THE_LOOP)],
    },
  };
}
