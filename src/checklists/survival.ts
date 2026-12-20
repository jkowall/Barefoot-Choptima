/**
 * Survival: the manufacturer's short list of critical checks, six unnumbered items.
 *
 * The first-generation manual (Rev D) and the second-generation manual carry the same six items,
 * so both generations share this structure. The official list states no values and no times, and
 * no item has a blank. So every field here is added by this project and carries `origin: "app"`.
 * The voltage and cell fields carry the same bindings as Assembly, and the ranges the official
 * Assembly list prints for the same readings. The positive and negative checks carry no timer
 * because this list gives them no duration.
 */
import {
  cellMillivoltFields,
  cellSlowResponseFields,
  externalBatteryField,
  internalBatteryField,
  plainStep,
  SURVIVAL_EXTERNAL_BATTERY_VOLTS,
} from "./fields";
import { GEN1_MANUAL_REV_D, GEN2_MANUAL } from "./sources";
import type { ChecklistDefinition, SectionDefinition } from "./types";

const SURVIVAL_SECTIONS: readonly SectionDefinition[] = [
  {
    // The whole official list, as one group. No pause point is added.
    id: "checks",
    origin: "manufacturer",
    steps: [
      plainStep("scrubber-installed", null),
      // Cylinder pressure can fall while the unit sits.
      plainStep("cylinder-contents", null, true),
      // A loop that held at test time can stop holding once the unit is moved or opened.
      plainStep("valves-and-pressure-checks", null, true),
      {
        id: "voltages-and-cells-air",
        officialNumber: null,
        reverifyOnResume: false,
        // Internal first: the order the official item names them in.
        fields: [
          internalBatteryField(true, true),
          externalBatteryField(true, SURVIVAL_EXTERNAL_BATTERY_VOLTS, true),
          ...cellMillivoltFields("air", false),
        ],
      },
      {
        id: "oxygen-flush-and-calibration",
        officialNumber: null,
        // Calibration drifts with time and temperature. The readings and the calibration check show
        // what held when they were done, so after a gap the step is redone, never confirmed.
        reverifyOnResume: true,
        reverifyRequiresRedo: true,
        fields: [...cellMillivoltFields("oxygen", false), ...cellSlowResponseFields()],
      },
      plainStep("preflight-next", null),
    ],
  },
];

export const SURVIVAL_GEN1: ChecklistDefinition = {
  id: "survival.gen1",
  kind: "survival",
  generation: "gen1",
  structureVersion: 4,
  source: GEN1_MANUAL_REV_D,
  sections: SURVIVAL_SECTIONS,
};

export const SURVIVAL_GEN2: ChecklistDefinition = {
  id: "survival.gen2",
  kind: "survival",
  generation: "gen2",
  structureVersion: 4,
  source: GEN2_MANUAL,
  sections: SURVIVAL_SECTIONS,
};
