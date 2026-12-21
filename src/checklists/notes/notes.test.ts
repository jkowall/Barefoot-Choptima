/**
 * Step note tests. They hold the rules in documentation/briefs and AGENTS.md that a machine can
 * hold: where a note may sit, its length, the words it may not use, what its sources look like,
 * and that nothing changes without a version, a new hash, and a new line in the proofread sheet.
 *
 * What no test can hold is whether a note is true and whether its sources carry it. That is the
 * owner's proofread, against documentation/step-notes.md.
 *
 * When the hash test fails, a note or a source changed. Raise `notesVersion` by one for each set
 * the change touches and append an entry to ./manifest.ts, in the same change. Then update
 * documentation/step-notes.md and send the change for the owner's proofread.
 */
import { describe, expect, test } from "vitest";
import sheet from "../../../documentation/step-notes.md?raw";
import { contentHash } from "../canonical";
import { CHECKLISTS, getChecklistNotes, STEP_NOTE_WORDS } from "../index";
import { GEN1_MANUAL_REV_D, GEN2_MANUAL } from "../sources";
import type { ChecklistDefinition, ChecklistNotes, StepNote } from "../types";
import { CHECKLIST_NOTES, NOTES_MANIFEST } from "./index";

const ALL: readonly (readonly [string, ChecklistDefinition])[] = CHECKLISTS.map((checklist) => [checklist.id, checklist]);

const notesOf = (id: string): ChecklistNotes => {
  const notes = getChecklistNotes(id);
  if (notes === undefined) throw new Error(`no notes for ${id}`);
  return notes;
};

const stepIdsOf = (checklist: ChecklistDefinition): string[] =>
  checklist.sections.flatMap((section) => section.steps.map((step) => step.id));

/** Every note with where it sits, for the tests that run over all of them. */
const EVERY_NOTE: readonly (readonly [string, StepNote])[] = CHECKLIST_NOTES.flatMap((notes) =>
  Object.entries(notes.steps).map(([stepId, note]) => [`${notes.checklistId} ${stepId}`, note] as const),
);

/** A sentence ends at a full stop, a question mark, or an exclamation mark followed by a space. */
const sentencesOf = (text: string): string[] => text.split(/(?<=[.!?])\s+/).filter((sentence) => sentence.length > 0);

const MAX_SENTENCES = 3;
const MAX_CHARACTERS = 320;

/** Rule 5: a note never reassures. These words say a thing is fine, and no note may use them. */
const REASSURING = /\b(safe|safely|good|ensure[sd]?|ensuring|guarantee[sd]?|guaranteeing|ready|fine|ok|okay|passed|healthy)\b/i;

/** The prebreathe is an oxygen-control check. No note may call anything a CO2 or scrubber test. */
const SCRUBBER_TEST = /\b(CO2|carbon dioxide|scrubber|absorbent)\s+(test|check)\b/i;

/**
 * Rule 1: a note says why, never how. A sentence that opens with an instruction, or speaks to the
 * diver as "you", could be followed as a procedure.
 */
const INSTRUCTION_OPENING =
  /^(Always|Never|Do not|Don't|Make sure|Be sure|Remember|Check|Confirm|Verify|Turn|Switch|Open|Close|Shut|Press|Push|Pull|Install|Fit|Remove|Record|Note|Use|Hold|Wait|Flush|Calibrate|Replace|Rinse|Dry|Wipe|Soak|Inspect|Test|Keep|Set|Lower|Raise|Analyze|Fill|Pack|Lubricate|Tighten|Connect|Disconnect|Route|Mount|Store|Seal|Breathe|Bail out)\b/;
const SECOND_PERSON = /\b(you|your|yours)\b/i;

/** U+2012 to U+2015: figure dash, en dash, em dash, horizontal bar. */
const DASHES = /[\u2012-\u2015]/;

/**
 * Rule 2: a note adds no number of its own. Once the names that carry a digit are set aside, the
 * only figure a note may show is one its step carries or a listed source states. Today that is the
 * 0.19 setpoint alone.
 */
const NAMES_WITH_DIGITS = /\b(CO2|PPO2|O2|3H|3C|cells 1, 2, and 3H|Petrel 3|Rebreather Forum 4)\b/g;
const ALLOWED_FIGURES: readonly string[] = ["0.19"];

/** The documents that were opened and read. A note may cite these and no other address. */
const DOCUMENTS_READ: readonly string[] = [
  GEN1_MANUAL_REV_D.url,
  GEN2_MANUAL.url,
  "https://diverite.com/wp-content/uploads/2025/01/Petrel-3-Manual.pdf",
  "https://shearwater.com/blogs/community/rebreather-calibration",
  "https://shearwater.com/blogs/community/why-do-you-calibrate-a-ccr-with-pure-oxygen",
  "https://shearwater.com/blogs/community/rebreather-troubleshooting-tip-unit-keeps-turning-on",
  "https://www.dhmjournal.com/images/IndividArticles/45March/Deng_dhm.45.1.16-24.pdf",
  "https://www.dhmjournal.com/images/IndividArticles/53June/Mitchell_RF4-Statements.pdf",
  "https://www.dhmjournal.com/images/IndividArticles/39March/Sieber_dhm.39.1.38-45.pdf",
  "https://pmc.ncbi.nlm.nih.gov/articles/PMC9767826/",
];

/**
 * The steps with no note, pinned. A step has no note when no source that was read gives a reason
 * for it. Adding a note here, or losing one, is a content change the owner proofreads.
 */
const STEPS_WITHOUT_A_NOTE: Readonly<Record<string, readonly string[]>> = {
  "assembly.gen1": ["cover-and-cylinder", "oxygen-on", "leak-down"],
  "assembly.gen2": ["cover-and-cylinder", "oxygen-on", "leak-down"],
  "survival.gen1": [],
  "survival.gen2": [],
  "preflight.gen1": [],
  "preflight.gen2": [],
  "postDive.gen1": ["rinse-unit", "remove-electronics", "rinse-loop-parts"],
  "postDive.gen2": ["cylinder-contents", "rinse-unit", "remove-electronics", "rinse-loop-parts"],
};

describe("the notes registry", () => {
  test("has one set of notes for every checklist, in the same order, and for nothing else", () => {
    expect(CHECKLIST_NOTES.map((notes) => notes.checklistId)).toEqual(CHECKLISTS.map((checklist) => checklist.id));
    for (const [id] of ALL) expect(getChecklistNotes(id)?.checklistId).toBe(id);
    expect(getChecklistNotes("assembly")).toBeUndefined();
    expect(getChecklistNotes("assembly.gen3")).toBeUndefined();
    expect(getChecklistNotes("")).toBeUndefined();
  });

  test.each(ALL)("%s: every note is keyed by a step of this checklist", (id, checklist) => {
    const stepIds = stepIdsOf(checklist);
    expect(Object.keys(notesOf(id).steps).filter((stepId) => !stepIds.includes(stepId))).toEqual([]);
  });

  test.each(ALL)("%s: the steps with no note are the pinned ones", (id, checklist) => {
    const noted = Object.keys(notesOf(id).steps);
    expect(stepIdsOf(checklist).filter((stepId) => !noted.includes(stepId))).toEqual(STEPS_WITHOUT_A_NOTE[id]);
  });

  test("a step this app added carries a note like any other", () => {
    const added = CHECKLISTS.flatMap((checklist) =>
      checklist.sections.flatMap((section) => section.steps.filter((step) => step.origin === "app").map((step) => [checklist.id, step.id] as const)),
    );
    expect(added).toEqual([["postDive.gen2", "power-off"]]);
    expect(notesOf("postDive.gen2").steps["power-off"]?.why).toBe(notesOf("postDive.gen1").steps["power-off"]?.why);
  });

  test("notes are frozen all the way down", () => {
    expect(Object.isFrozen(CHECKLIST_NOTES)).toBe(true);
    for (const notes of CHECKLIST_NOTES) {
      expect(Object.isFrozen(notes)).toBe(true);
      expect(Object.isFrozen(notes.steps)).toBe(true);
      for (const note of Object.values(notes.steps)) {
        expect(Object.isFrozen(note)).toBe(true);
        expect(Object.isFrozen(note.sources)).toBe(true);
        for (const source of note.sources) expect(Object.isFrozen(source)).toBe(true);
      }
    }
    const first = CHECKLIST_NOTES[0]?.steps["calibrate"];
    expect(() => {
      (first as { why: string }).why = "changed";
    }).toThrow(TypeError);
  });
});

describe("what a note may say", () => {
  test("there are notes to test", () => {
    expect(EVERY_NOTE.length).toBeGreaterThanOrEqual(100);
  });

  test.each(EVERY_NOTE)("%s: at most three sentences and 320 characters, in plain prose", (_where, note) => {
    expect(note.why.length).toBeGreaterThan(0);
    expect(note.why.length).toBeLessThanOrEqual(MAX_CHARACTERS);
    expect(sentencesOf(note.why).length).toBeLessThanOrEqual(MAX_SENTENCES);
    expect(note.why).toBe(note.why.trim());
    expect(note.why).toMatch(/\.$/);
    expect(note.why).not.toMatch(/\s{2,}|\n/);
    expect(note.why).not.toMatch(DASHES);
    // A question or an exclamation is not how a reason is stated.
    expect(note.why).not.toMatch(/[?!]/);
  });

  test.each(EVERY_NOTE)("%s: never reassures, never instructs, never calls anything a scrubber test", (_where, note) => {
    expect(note.why).not.toMatch(REASSURING);
    expect(note.why).not.toMatch(SCRUBBER_TEST);
    expect(note.why).not.toMatch(SECOND_PERSON);
    expect(sentencesOf(note.why).filter((sentence) => INSTRUCTION_OPENING.test(sentence))).toEqual([]);
  });

  test.each(EVERY_NOTE)("%s: adds no figure of its own", (_where, note) => {
    const figures = note.why.replace(NAMES_WITH_DIGITS, " ").match(/\d+(?:\.\d+)?/g) ?? [];
    expect(figures.filter((figure) => !ALLOWED_FIGURES.includes(figure))).toEqual([]);
    // No unit follows a figure: a note carries no voltage, pressure, time, or percentage.
    expect(note.why).not.toMatch(/\d\s*(mV|V|bar|psi|%|percent|minutes?|seconds?|hours?|months?|days?)\b/i);
  });

  test("the prebreathe notes call it an oxygen-control check and say what it cannot reveal", () => {
    const prebreathe = EVERY_NOTE.filter(([where]) => where.endsWith(" prebreathe"));
    expect(prebreathe.map(([where]) => where)).toEqual([
      "assembly.gen1 prebreathe",
      "assembly.gen2 prebreathe",
      "preflight.gen1 prebreathe",
      "preflight.gen2 prebreathe",
    ]);
    for (const [, note] of prebreathe) {
      expect(note.why).toContain("oxygen-control check");
      expect(note.why).toContain("A prebreathe does not reliably reveal a scrubber fault.");
    }
  });

  test("the reassurance guard catches what it is there for", () => {
    for (const text of ["The loop is safe.", "A good cell.", "This ensures a seal.", "The unit is ready.", "It guarantees flow."]) {
      expect(text).toMatch(REASSURING);
    }
    expect("A prebreathe does not reliably reveal a scrubber fault.").not.toMatch(REASSURING);
    expect("The prebreathe is a scrubber test.").toMatch(SCRUBBER_TEST);
    expect("It doubles as a CO2 check.").toMatch(SCRUBBER_TEST);
    expect(INSTRUCTION_OPENING.test("Check the seal before diving.")).toBe(true);
    expect(INSTRUCTION_OPENING.test("Calibration takes each cell's output as its baseline.")).toBe(false);
  });
});

describe("what a note cites", () => {
  test.each(EVERY_NOTE)("%s: at least one source, each with a title, a place, and the address of a document that was read", (_where, note) => {
    expect(note.sources.length).toBeGreaterThan(0);
    for (const source of note.sources) {
      expect(source.title.trim().length).toBeGreaterThan(10);
      expect(source.url.startsWith("https://")).toBe(true);
      // The document itself: no query string, so never a search result.
      const address = new URL(source.url);
      expect(address.search).toBe("");
      expect(address.hash).toBe("");
      expect(DOCUMENTS_READ).toContain(source.url);
      expect((source.where ?? "").trim().length).toBeGreaterThan(0);
      expect(`${source.title} ${source.where ?? ""}`).not.toMatch(DASHES);
    }
    // One entry for each document: its places are gathered in `where`.
    const cited = note.sources.map((source) => `${source.title} ${source.url}`);
    expect(new Set(cited).size).toBe(cited.length);
  });

  test.each(ALL)("%s: a note cites the manual of its own generation and never the other one", (id, checklist) => {
    const other = checklist.generation === "gen1" ? GEN2_MANUAL.url : GEN1_MANUAL_REV_D.url;
    const cited = Object.values(notesOf(id).steps).flatMap((note) => note.sources.map((source) => source.url));
    expect(cited.filter((url) => url === other)).toEqual([]);
    expect(cited).toContain(checklist.generation === "gen1" ? GEN1_MANUAL_REV_D.url : GEN2_MANUAL.url);
  });

  test("every document that was read is cited at least once, so the list holds nothing unused", () => {
    const cited = new Set(EVERY_NOTE.flatMap(([, note]) => note.sources.map((source) => source.url)));
    expect(DOCUMENTS_READ.filter((url) => !cited.has(url))).toEqual([]);
  });
});

describe("notes by generation", () => {
  const KINDS = ["assembly", "survival", "preflight", "postDive"] as const;

  test.each(KINDS)("%s: both generations share every note except where the hardware differs", (kind) => {
    const first = notesOf(`${kind}.gen1`).steps;
    const second = notesOf(`${kind}.gen2`).steps;
    expect(Object.keys(second)).toEqual(Object.keys(first));
    const differing = Object.keys(first).filter((stepId) => first[stepId]?.why !== second[stepId]?.why);
    // The overpressure valve is adjustable on the first generation and a pull dump on the second.
    expect(differing).toEqual(kind === "assembly" ? ["positive-test"] : []);
  });
});

describe("notes manifest", () => {
  const HASH_PATTERN = /^[0-9a-f]{64}$/;

  test("has an entry for every checklist and for nothing else", () => {
    expect(Object.keys(NOTES_MANIFEST).sort()).toEqual(CHECKLISTS.map((checklist) => checklist.id).sort());
  });

  test.each(ALL)("%s: versions rise by one and the newest entry is the shipped notes", async (id) => {
    const history = NOTES_MANIFEST[id] ?? [];
    expect(history.length).toBeGreaterThan(0);
    expect(history[0]?.version).toBe(1);
    history.forEach((entry, index) => {
      expect(Number.isInteger(entry.version)).toBe(true);
      expect(entry.hash).toMatch(HASH_PATTERN);
      if (index > 0) expect(entry.version).toBe((history[index - 1]?.version ?? 0) + 1);
    });
    expect(new Set(history.map((entry) => entry.hash)).size).toBe(history.length);
    const newest = history.at(-1);
    expect(newest?.version).toBe(notesOf(id).notesVersion);
    // If this fails: a note or a source changed. See the comment at the top of this file.
    expect({ id, notesHash: await contentHash(notesOf(id)) }).toEqual({ id, notesHash: newest?.hash });
  });

  test("a change to a word, a source, or a place changes the hash", async () => {
    const notes = notesOf("assembly.gen2");
    const base = await contentHash(notes);
    interface MutableNotes {
      steps: Record<string, { why: string; sources: { title: string; url: string; where?: string }[] }>;
    }
    const copy = (): MutableNotes => JSON.parse(JSON.stringify(notes)) as MutableNotes;

    const reworded = copy();
    const calibrate = reworded.steps["calibrate"];
    if (calibrate === undefined) throw new Error("no calibrate note");
    calibrate.why = calibrate.why.replace("baseline", "base line");
    expect(await contentHash(reworded)).not.toBe(base);

    const moved = copy();
    const source = moved.steps["calibrate"]?.sources[0];
    if (source === undefined) throw new Error("no source");
    source.where = `${source.where ?? ""} `;
    expect(await contentHash(moved)).not.toBe(base);

    const dropped = copy();
    dropped.steps["calibrate"]?.sources.pop();
    expect(await contentHash(dropped)).not.toBe(base);
  });
});

describe("the words around a note", () => {
  test("are the pinned ones: a change needs the owner's proofread", () => {
    expect(STEP_NOTE_WORDS).toEqual({
      control: "Why",
      heading: "Why this matters",
      provenance:
        "This note is this app's explanation, not the manufacturer's text. It says why the step matters, not how to do it. Refer to your training and the manufacturer's current manual and checklist, which are authoritative.",
      sources: "Sources",
      newTab: "opens in a new tab",
    });
    expect(Object.isFrozen(STEP_NOTE_WORDS)).toBe(true);
  });

  test("never reassure and hold no dash", () => {
    for (const text of Object.values(STEP_NOTE_WORDS)) {
      expect(text).not.toMatch(REASSURING);
      expect(text).not.toMatch(DASHES);
    }
  });
});

describe("documentation/step-notes.md, the owner's proofread sheet", () => {
  test.each(ALL)("%s: the sheet shows every note, every source place, the version, and the hash", (id) => {
    const notes = notesOf(id);
    const newest = NOTES_MANIFEST[id]?.at(-1);
    const required: string[] = [`\`${id}\``, (newest?.hash ?? "missing notes hash").slice(0, 12)];
    for (const [stepId, note] of Object.entries(notes.steps)) {
      required.push(`\`${stepId}\``, note.why);
      for (const source of note.sources) required.push(source.url, source.where ?? "missing place");
    }
    expect(required.filter((text) => !sheet.includes(text))).toEqual([]);
  });

  test("the sheet shows no note that the data does not hold", () => {
    const held = new Set(EVERY_NOTE.map(([, note]) => note.why));
    const shown = [...sheet.matchAll(/^> (.+)$/gm)].map((match) => match[1] ?? "");
    expect(shown.length).toBeGreaterThanOrEqual(held.size);
    expect(shown.filter((text) => !held.has(text))).toEqual([]);
  });

  test("the sheet lists each step with no note, the words around a note, and every document read", () => {
    for (const stepId of new Set(Object.values(STEPS_WITHOUT_A_NOTE).flat())) expect(sheet).toContain(`\`${stepId}\``);
    for (const text of Object.values(STEP_NOTE_WORDS)) expect(sheet).toContain(text);
    for (const url of DOCUMENTS_READ) expect(sheet).toContain(url);
    expect(sheet).toContain("19 December 2026");
  });

  test("the sheet holds no dash", () => {
    const offending = sheet
      .split("\n")
      .map((text, index) => ({ line: index + 1, text }))
      .filter(({ text }) => DASHES.test(text));
    expect(offending).toEqual([]);
  });
});
