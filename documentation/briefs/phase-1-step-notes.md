# Brief: step notes ("why this matters")

Role: security and safety design (`.claude/agents/safety-designer.md`). Starts after the content follow-up in `phase-1-content.md` has landed, because both write under `src/checklists/`.

## Goal

Each step of the four lists, for both generations, gets a short note that says why the step matters, wherever a public source carries the reason. The diver opens it from the step with a "Why" control. The owner asked for this: a diver who knows what a step protects against is less likely to tick it without looking.

The owner's example is calibration. The note says that calibration takes each cell's output in a known oxygen pressure as its baseline, that every PO2 reading afterwards is worked out from that baseline as a straight line, and what follows for a cell whose output has changed since. The owner also observes that a stale calibration is a common cause of unexplained errors. That is experience, not a public source: leave it out of the note, and list it in the proofread sheet as an open item for the owner.

## Context

- `AGENTS.md`, "Safety and content rules", above all "Step notes and added steps". Those rules bind every note.
- `src/checklists/types.ts`: `StepNote`, `NoteSource`, `ChecklistNotes`, `StepNoteWords`. Notes are a layer of their own, outside every text pack, and no run records them.
- `documentation/checklist-content.md` for every step id and what each step does.
- Sources, in this order of preference: the three Dive Rite documents in `src/checklists/sources.ts`, the oxygen sensor maker's appendix in those manuals, the Shearwater Petrel 3 DiveCAN manual, then published research and consensus statements. No forum posts, no marketing pages, no anecdote.

## Rules for every note

1. **Why, never how.** What the step protects against, what goes wrong without it, how the mechanism works. No instruction, sequence, or technique. If a sentence could be followed as a procedure, cut it.
2. **No new numbers.** A note may repeat a value the step already carries or that a listed source states. It adds no threshold, interval, or limit of its own.
3. **Sourced, claim by claim.** At least one source per note, and every claim in the note is carried by a listed source. A reason you cannot source is not written.
4. **Original words.** No sentence from a manual, and no paraphrase that tracks one. The fact, not its wording.
5. **No reassurance.** Never "safe", "good", "ensures", "guarantees", or a statement that the unit is ready. Say what the step checks and, where a source says so, what it cannot rule out. The prebreathe note says it is an oxygen-control check and that a prebreathe does not reliably reveal a scrubber fault.
6. **No statistic or support experience** attributed to Dive Rite or anyone else without a public source.
7. **Short.** At most three sentences and 320 characters. Plain words, readable in ten seconds on a boat.
8. **By generation.** Where the hardware differs, the notes differ. Where it does not, both generations share one note.
9. **Independent of the step wording.** A note never quotes a step's text and is keyed by step id.

A step may have no note. Do not fill a gap with a guess.

## Deliverables

- `src/checklists/notes/`: the notes for all eight checklists, frozen, with a `notesVersion` each.
- The words around a note, exported from the same module so no screen writes them, as one `StepNoteWords` value named `STEP_NOTE_WORDS`: the control's label, the panel's heading, the line saying a note is this app's explanation and not the manufacturer's text, the label over the sources, and the words read out after a source link that opens in a new tab.
- A lookup exported from `src/checklists/index.ts` beside the existing ones: `getChecklistNotes(id: string): ChecklistNotes | undefined`. `STEP_NOTE_WORDS` is exported from the same file.
- Land the module, the words, and the lookup first, with an empty set of notes for each checklist, and get the type check clean. The screens are built against those two names while the notes are written.
- Tests: every key is a step id of its checklist; every note has at least one source with a title and an `https` address; the sentence and character limits; no banned word from rule 5; a pinned hash per checklist, so a changed note without a version bump fails; a pinned list of steps with no note, so adding or dropping one is deliberate.
- `documentation/step-notes.md`: the owner's proofread sheet. Per note: the step, the note, each claim with the source and the place in it that carries the claim, and the date the source was read. Then the steps with no note and why, and open items for the owner.

## Owned paths

- `src/checklists/notes/**`
- The notes lookup and its exports in `src/checklists/index.ts`, and nothing else in that file
- `documentation/step-notes.md`, and one pointer line to it in `documentation/checklist-content.md`

## Do not touch

- Step structure, step wording, and the text packs
- `src/checklists/types.ts`; report a contract that cannot express a note instead of changing it
- `src/engine/**`, `src/storage/**`, `src/ui/**`, `src/gallery/**`, `src/styles/**`
- `private/`

## Acceptance commands

```bash
npx tsc --noEmit
npx vitest run src/checklists
npx eslint src/checklists
git diff --check
```

Also search the owned files for em dashes and en dashes. Report what was verified, which sources were read and when, and anything that failed outside the owned paths without fixing it.

## Out of scope

- How-to text of any kind
- Notes on fields, sections, or whole lists
- Translations
- Any screen: the control and the panel are built under `phase-1-design-system.md` and `phase-1-app.md`
