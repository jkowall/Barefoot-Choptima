/**
 * Step notes: why a step matters, for every checklist. A third content layer, outside every text
 * pack, that no run records. See documentation/step-notes.md for each note's claims and sources.
 *
 * The notes are frozen on load, so nothing can change a note or a source at run time.
 */
import type { ChecklistNotes, StepNote } from "../types";
import { assemblyNotes } from "./assembly";
import { postDiveNotes } from "./postDive";
import { preflightNotes } from "./preflight";
import { survivalNotes } from "./survival";

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

/**
 * The version every set of notes is at. A change to any note or source raises the version of
 * each set it touches by one and appends an entry to ./manifest.ts. All eight sets changed
 * together in the wording review of 19 December 2026, so they share one number today; a later
 * change to one list gives that list its own.
 */
const NOTES_VERSION = 3;

const notes = (checklistId: string, steps: Readonly<Record<string, StepNote>>, notesVersion = NOTES_VERSION): ChecklistNotes => ({
  checklistId,
  notesVersion,
  steps,
});

/** The notes of every checklist, in dive-day order, first generation before second. */
export const CHECKLIST_NOTES: readonly ChecklistNotes[] = deepFreeze([
  notes("assembly.gen1", assemblyNotes("gen1")),
  notes("assembly.gen2", assemblyNotes("gen2")),
  notes("survival.gen1", survivalNotes("gen1")),
  notes("survival.gen2", survivalNotes("gen2")),
  notes("preflight.gen1", preflightNotes("gen1")),
  notes("preflight.gen2", preflightNotes("gen2")),
  notes("postDive.gen1", postDiveNotes("gen1")),
  notes("postDive.gen2", postDiveNotes("gen2")),
]);

export { NOTES_MANIFEST } from "./manifest";
export { STEP_NOTE_WORDS } from "./words";
