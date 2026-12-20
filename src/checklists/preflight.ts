/**
 * Preflight: six unnumbered items, run once geared up, right before getting in the water.
 *
 * The first-generation manual (Rev D) and the second-generation manual carry the same six items,
 * so both generations share this structure. The standing reminders differ between the two
 * documents and live in the text pack.
 *
 * No typed fields and no timers: the official list states no values and no times, and this list
 * has to stay fast enough to run at the water on every entry.
 *
 * Every step is marked for re-verification. Preflight confirms the state of the unit at the moment
 * of entry, and none of that state carries across a gap.
 */
import { plainStep } from "./fields";
import { GEN1_MANUAL_REV_D, GEN2_MANUAL } from "./sources";
import type { ChecklistDefinition, SectionDefinition } from "./types";

const PREFLIGHT_SECTIONS: readonly SectionDefinition[] = [
  {
    // The whole official list, as one group. No pause point is added.
    id: "entry",
    origin: "manufacturer",
    steps: [
      plainStep("gas-on", null, true),
      plainStep("adv-and-mavs", null, true),
      plainStep("handsets-and-hud", null, true),
      plainStep("prebreathe", null, true),
      plainStep("bcd-and-drysuit", null, true),
      plainStep("bailout", null, true),
    ],
  },
];

export const PREFLIGHT_GEN1: ChecklistDefinition = {
  id: "preflight.gen1",
  kind: "preflight",
  generation: "gen1",
  structureVersion: 1,
  source: GEN1_MANUAL_REV_D,
  sections: PREFLIGHT_SECTIONS,
};

export const PREFLIGHT_GEN2: ChecklistDefinition = {
  id: "preflight.gen2",
  kind: "preflight",
  generation: "gen2",
  structureVersion: 1,
  source: GEN2_MANUAL,
  sections: PREFLIGHT_SECTIONS,
};
