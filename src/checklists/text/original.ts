/**
 * The "original" text pack: this project's own wording for every checklist. It is not the
 * manufacturer's text. Any change to these words needs a text version bump, a new manifest entry,
 * and the owner's proofread.
 */
import type { ChecklistText, TextPack } from "../types";
import { ASSEMBLY_GEN1_TEXT, ASSEMBLY_GEN2_TEXT } from "./originalAssembly";
import { POST_DIVE_GEN1_TEXT, POST_DIVE_GEN2_TEXT } from "./originalPostDive";
import { PREFLIGHT_GEN1_TEXT, PREFLIGHT_GEN2_TEXT } from "./originalPreflight";
import { SURVIVAL_GEN1_TEXT, SURVIVAL_GEN2_TEXT } from "./originalSurvival";

const TEXTS: readonly ChecklistText[] = [
  ASSEMBLY_GEN1_TEXT,
  ASSEMBLY_GEN2_TEXT,
  SURVIVAL_GEN1_TEXT,
  SURVIVAL_GEN2_TEXT,
  PREFLIGHT_GEN1_TEXT,
  PREFLIGHT_GEN2_TEXT,
  POST_DIVE_GEN1_TEXT,
  POST_DIVE_GEN2_TEXT,
];

export const ORIGINAL_TEXT_PACK: TextPack = {
  id: "original",
  checklists: Object.fromEntries(TEXTS.map((text) => [text.checklistId, text])),
};
