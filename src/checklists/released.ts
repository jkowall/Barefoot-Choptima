/**
 * Every content version a released app has started runs with, and the content of the ones since
 * replaced. A diver can have a run on any of them, in progress or in History, so this app must be
 * able to open each one.
 *
 * A push to `main` is live at once, so a change to a list or its words does all of this together:
 *
 * 1. raises the version and appends to the manifest (`manifest.ts`);
 * 2. adds the new version to `RELEASED_CONTENT`, and removes nothing from it;
 * 3. keeps what it replaced, exactly as it was, in `REPLACED_CHECKLISTS` or `REPLACED_TEXTS`.
 *
 * `released.test.ts` fails until all three are done.
 */
import { ASSEMBLY_GEN1, ASSEMBLY_GEN2 } from "./assembly";
import { cellSlowResponseFields } from "./fields";
import { SURVIVAL_GEN1, SURVIVAL_GEN2 } from "./survival";
import { ASSEMBLY_GEN1_TEXT_7, ASSEMBLY_GEN2_TEXT_7 } from "./text/originalAssembly7";
import { SURVIVAL_GEN1_TEXT, SURVIVAL_GEN2_TEXT } from "./text/originalSurvival";
import { CELL_SLOW_RESPONSE_TEXT } from "./text/sharedText";
import type { ChecklistDefinition, ChecklistText, ContentRef, TextPackId } from "./types";

/** Append-only. The first eight are version 0.1.0's. */
export const RELEASED_CONTENT: readonly ContentRef[] = [
  { checklistId: "assembly.gen1", structureVersion: 6, textPackId: "original", textVersion: 6 },
  { checklistId: "assembly.gen2", structureVersion: 6, textPackId: "original", textVersion: 6 },
  { checklistId: "survival.gen1", structureVersion: 4, textPackId: "original", textVersion: 4 },
  { checklistId: "survival.gen2", structureVersion: 4, textPackId: "original", textVersion: 4 },
  { checklistId: "preflight.gen1", structureVersion: 1, textPackId: "original", textVersion: 3 },
  { checklistId: "preflight.gen2", structureVersion: 1, textPackId: "original", textVersion: 3 },
  { checklistId: "postDive.gen1", structureVersion: 2, textPackId: "original", textVersion: 3 },
  { checklistId: "postDive.gen2", structureVersion: 2, textPackId: "original", textVersion: 3 },
  { checklistId: "assembly.gen1", structureVersion: 7, textPackId: "original", textVersion: 7 },
  { checklistId: "assembly.gen2", structureVersion: 7, textPackId: "original", textVersion: 7 },
  { checklistId: "survival.gen1", structureVersion: 5, textPackId: "original", textVersion: 5 },
  { checklistId: "survival.gen2", structureVersion: 5, textPackId: "original", textVersion: 5 },
  { checklistId: "assembly.gen1", structureVersion: 7, textPackId: "original", textVersion: 8 },
  { checklistId: "assembly.gen2", structureVersion: 7, textPackId: "original", textVersion: 8 },
];

/*
 * Version 0.1.0's Assembly and Survival differ from the ones that first replaced them only by the four
 * "slow to respond" marks on the oxygen step, so they are built from those by putting the marks
 * back. The manifest's hashes pin the result. A later change to either list breaks that: write these
 * versions out in full then.
 */

function withSlowMarks(list: ChecklistDefinition, stepId: string, structureVersion: number): ChecklistDefinition {
  return {
    ...list,
    structureVersion,
    sections: list.sections.map((section) => ({
      ...section,
      steps: section.steps.map((step) => (step.id === stepId ? { ...step, fields: [...step.fields, ...cellSlowResponseFields()] } : step)),
    })),
  };
}

function withSlowMarkText(text: ChecklistText, stepId: string, textVersion: number): ChecklistText {
  const step = text.steps[stepId];
  if (step === undefined) throw new Error(`No step ${stepId} in ${text.checklistId}`);
  return { ...text, textVersion, steps: { ...text.steps, [stepId]: { ...step, fields: { ...step.fields, ...CELL_SLOW_RESPONSE_TEXT } } } };
}

const ASSEMBLY_STEP = "cells-in-oxygen";
const SURVIVAL_STEP = "oxygen-flush-and-calibration";

/** Released lists that a newer structure version replaced. */
export const REPLACED_CHECKLISTS: readonly ChecklistDefinition[] = [
  withSlowMarks(ASSEMBLY_GEN1, ASSEMBLY_STEP, 6),
  withSlowMarks(ASSEMBLY_GEN2, ASSEMBLY_STEP, 6),
  withSlowMarks(SURVIVAL_GEN1, SURVIVAL_STEP, 4),
  withSlowMarks(SURVIVAL_GEN2, SURVIVAL_STEP, 4),
];

/** Released wording that a newer text version replaced. */
export const REPLACED_TEXTS: readonly { readonly packId: TextPackId; readonly text: ChecklistText }[] = [
  { packId: "original", text: withSlowMarkText(ASSEMBLY_GEN1_TEXT_7, ASSEMBLY_STEP, 6) },
  { packId: "original", text: withSlowMarkText(ASSEMBLY_GEN2_TEXT_7, ASSEMBLY_STEP, 6) },
  { packId: "original", text: ASSEMBLY_GEN1_TEXT_7 },
  { packId: "original", text: ASSEMBLY_GEN2_TEXT_7 },
  { packId: "original", text: withSlowMarkText(SURVIVAL_GEN1_TEXT, SURVIVAL_STEP, 4) },
  { packId: "original", text: withSlowMarkText(SURVIVAL_GEN2_TEXT, SURVIVAL_STEP, 4) },
];
