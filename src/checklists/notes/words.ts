/**
 * The words around a step note. One set for every checklist and every text pack, because they are
 * this project's statement about its own notes. A screen takes them from here and never writes its
 * own. A change to any of them needs the owner's proofread, like a change to a note.
 */
import type { StepNoteWords } from "../types";

export const STEP_NOTE_WORDS: StepNoteWords = Object.freeze({
  control: "Why",
  heading: "Why this matters",
  provenance:
    "This note is this app's explanation, not the manufacturer's text. It says why the step matters, not how to do it. Refer to your training and the manufacturer's current manual and checklist, which are authoritative.",
  sources: "Sources",
  newTab: "opens in a new tab",
});
