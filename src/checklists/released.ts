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
];

/** Released lists that a newer structure version replaced. None yet. */
export const REPLACED_CHECKLISTS: readonly ChecklistDefinition[] = [];

/** Released wording that a newer text version replaced. None yet. */
export const REPLACED_TEXTS: readonly { readonly packId: TextPackId; readonly text: ChecklistText }[] = [];
