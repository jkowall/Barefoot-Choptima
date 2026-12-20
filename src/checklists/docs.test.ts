/**
 * Keeps the owner's proofread document in step with the data, and keeps dash characters out of
 * every file this content work owns.
 *
 * documentation/checklist-content.md is what the owner proofreads. If a step's wording, a field
 * label, a hint, a timer, a timer label, a re-verification text, the mark and origin note of an
 * added step, the mark of an added field, or a content hash in the data is missing from it, the
 * document is stale and must be regenerated and proofread again.
 */
import { describe, expect, test } from "vitest";
import cellsDocument from "../../documentation/cells.md?raw";
import contentDocument from "../../documentation/checklist-content.md?raw";
import messagesSource from "../engine/cells/messages.ts?raw";
import messagesTestSource from "../engine/cells/messages.test.ts?raw";
import rangeMessagesSource from "../engine/rangeMessages.ts?raw";
import rangeMessagesTestSource from "../engine/rangeMessages.test.ts?raw";
import statsMessagesSource from "../engine/stats/messages.ts?raw";
import statsMessagesTestSource from "../engine/stats/messages.test.ts?raw";
import {
  ADDED_FIELD_MARK,
  ADDED_FIELD_NOTE,
  ADDED_STEP_MARK,
  ALL_FIELDS_ADDED_NOTE,
  allFieldsAdded,
  CHECKLISTS,
  CONTENT_MANIFEST,
  getChecklistText,
  isAddedField,
} from "./index";
import type { ChecklistDefinition, ChecklistKind, UnitGeneration } from "./types";

const checklistSources = import.meta.glob<string>("./**/*.ts", { query: "?raw", import: "default", eager: true });

const ALL: readonly (readonly [string, ChecklistDefinition])[] = CHECKLISTS.map((checklist) => [checklist.id, checklist]);

/** Every string the proofread document must show for one checklist. */
function requiredStrings(checklist: ChecklistDefinition): string[] {
  const text = getChecklistText(checklist.id, "original");
  if (text === undefined) throw new Error(`no text for ${checklist.id}`);
  const manifest = CONTENT_MANIFEST[checklist.id];
  const required: string[] = [
    `\`${checklist.id}\``,
    checklist.source.url,
    `${checklist.source.title}, ${checklist.source.revision}`,
    text.title,
    text.purpose,
    ...text.reminders,
    (manifest?.structure.at(-1)?.hash ?? "missing structure hash").slice(0, 12),
    (manifest?.text.original?.at(-1)?.hash ?? "missing text hash").slice(0, 12),
  ];
  for (const section of checklist.sections) {
    required.push(`\`${section.id}\``, text.sections[section.id]?.title ?? "missing section title");
    for (const step of section.steps) {
      const wording = text.steps[step.id];
      if (wording === undefined) throw new Error(`no wording for ${checklist.id} ${step.id}`);
      required.push(`\`${step.id}\``, wording.action);
      if (step.origin === "app") required.push(`**${ADDED_STEP_MARK}.** ${wording.originNote ?? "missing origin note"}`);
      if (wording.detail !== undefined) required.push(wording.detail);
      for (const variant of wording.variants ?? []) {
        required.push(variant.action);
        if (variant.detail !== undefined) required.push(variant.detail);
      }
      if (step.timer !== undefined) required.push(`${step.timer.minimumSeconds.toString()} s`);
      if (wording.timerLabel !== undefined) required.push(`Timer label: **${wording.timerLabel}**`);
      if (wording.reverify !== undefined) required.push(`After an idle gap: ${wording.reverify}`);
      if (step.reverifyUntil !== undefined) required.push(`until \`${step.reverifyUntil}\` is no longer pending`);
      for (const field of step.fields) {
        const fieldText = wording.fields?.[field.id];
        required.push(`\`${field.id}\``, `**${fieldText?.label ?? "missing label"}**`);
        // The mark of an added field follows its id. Which fields carry it is checked row by row below.
        required.push(`**${fieldText?.label ?? "missing label"}** (\`${field.id}\`)${isAddedField(field) ? `, marked "${ADDED_FIELD_MARK}"` : ""}:`);
        if (fieldText?.hint !== undefined) required.push(fieldText.hint);
        if (field.kind === "choice") {
          for (const option of field.options) required.push(`${fieldText?.options?.[option] ?? "missing option"} (\`${option}\`)`);
        }
        if (field.kind === "number" && field.expected !== undefined) {
          const { min, max } = field.expected;
          required.push(min !== undefined && max !== undefined ? `expected ${min.toString()} to ${max.toString()}` : `expected at least ${(min ?? 0).toString()}`);
        }
      }
    }
  }
  return required;
}

const LIST_HEADINGS: Readonly<Record<ChecklistKind, string>> = {
  assembly: "### Assembly",
  survival: "### Survival",
  preflight: "### Preflight",
  postDive: "### Post Dive",
};
const GENERATION_NAMES: Readonly<Record<UnitGeneration, string>> = { gen1: "Gen 1", gen2: "Gen 2" };

/** The first position at or after `from` where any of the markers starts, or the end of the text. */
function firstOf(text: string, markers: readonly string[], from: number): number {
  const found = markers.map((marker) => text.indexOf(marker, from)).filter((index) => index >= 0);
  return found.length === 0 ? text.length : Math.min(...found);
}

/**
 * The "Fields and values" cell of every step row the document shows for one checklist, by step id.
 * A list's tables sit under its heading in section 3, one table per section, and a table is for
 * both generations or for one.
 */
function fieldCells(checklist: ChecklistDefinition): Map<string, string> {
  const heading = `\n${LIST_HEADINGS[checklist.kind]}\n`;
  const start = contentDocument.indexOf(heading);
  if (start < 0) throw new Error(`no heading for ${checklist.kind}`);
  const list = contentDocument.slice(start, firstOf(contentDocument, ["\n### ", "\n## "], start + heading.length));
  const cells = new Map<string, string>();
  for (const table of list.split("\n#### ").slice(1)) {
    const title = table.slice(0, table.indexOf("\n"));
    const forBoth = title.endsWith(", Gen 1 and Gen 2");
    if (!forBoth && !title.endsWith(`, ${GENERATION_NAMES[checklist.generation]} only`)) continue;
    for (const line of table.split("\n")) {
      const row = /^\| [^|]+ \| `([a-z0-9-]+)` \| /.exec(line);
      if (row === null) continue;
      const columns = line.split("|").map((cell) => cell.trim());
      // Columns: an empty lead, place, step id, wording, fields, timer, re-verification, an empty tail.
      if (columns.length !== 8) throw new Error(`${checklist.id} ${row[1] ?? ""}: a row with ${columns.length.toString()} columns`);
      cells.set(row[1] ?? "", columns[4] ?? "");
    }
  }
  return cells;
}

describe("documentation/checklist-content.md", () => {
  test.each(ALL)("%s: the document shows every step, field, value, and timer in the data", (_id, checklist) => {
    const missing = requiredStrings(checklist).filter((text) => !contentDocument.includes(text));
    expect(missing).toEqual([]);
  });

  test("the document shows no re-verification text and no timer label that the data does not hold", () => {
    const wordings = CHECKLISTS.flatMap((checklist) => Object.values(getChecklistText(checklist.id, "original")?.steps ?? {}));
    const reverifyTexts = new Set(wordings.flatMap((wording) => (wording.reverify === undefined ? [] : [wording.reverify])));
    const timerLabels = new Set(wordings.flatMap((wording) => (wording.timerLabel === undefined ? [] : [wording.timerLabel])));
    expect(reverifyTexts.size).toBeGreaterThanOrEqual(18);
    expect(timerLabels.size).toBe(3);

    const shownTexts = [...contentDocument.matchAll(/After an idle gap: (.+?) \|/g)].map((match) => match[1] ?? "");
    const shownLabels = [...contentDocument.matchAll(/Timer label: \*\*(.+?)\*\*/g)].map((match) => match[1] ?? "");
    expect(shownTexts.length).toBeGreaterThanOrEqual(reverifyTexts.size);
    expect(shownLabels.length).toBeGreaterThanOrEqual(timerLabels.size);
    expect(shownTexts.filter((text) => !reverifyTexts.has(text))).toEqual([]);
    expect(shownLabels.filter((label) => !timerLabels.has(label))).toEqual([]);
  });

  test("the document marks a step as added exactly where the data does", () => {
    const addedSteps = CHECKLISTS.flatMap((checklist) => checklist.sections.flatMap((section) => section.steps)).filter(
      (step) => step.origin === "app",
    );
    expect(addedSteps.map((step) => step.id)).toEqual(["power-off"]);
    const marks = contentDocument.split(`**${ADDED_STEP_MARK}.**`).length - 1;
    expect(marks).toBe(addedSteps.length);
    expect(contentDocument).toMatch(/^\| 7 \(added\) \| `power-off` \| /m);
  });

  test.each(ALL)("%s: the document marks a field as added exactly where the data does", (_id, checklist) => {
    const cells = fieldCells(checklist);
    const steps = checklist.sections.flatMap((section) => section.steps);
    // Every step of the checklist has a row, and no row is for a step the checklist does not have.
    expect([...cells.keys()]).toEqual(steps.map((step) => step.id));
    for (const step of steps) {
      const cell = cells.get(step.id) ?? "";
      const shown = [...cell.matchAll(/\*\*[^*]+\*\* \(`([a-z0-9-]+)`\)(, marked "([^"]*)")?:/g)].map((match) => ({
        field: match[1],
        mark: match[3] ?? null,
      }));
      const held = step.fields.map((field) => ({ field: field.id, mark: isAddedField(field) ? ADDED_FIELD_MARK : null }));
      expect({ step: step.id, fields: shown }).toEqual({ step: step.id, fields: held });
      // The sentence for a whole step opens the cell exactly when every field in the step is added.
      const opens = cell.startsWith(`*${ALL_FIELDS_ADDED_NOTE}*<br>`);
      expect({ step: step.id, sentence: opens }).toEqual({ step: step.id, sentence: allFieldsAdded(step) });
      expect({ step: step.id, sentences: cell.split(ALL_FIELDS_ADDED_NOTE).length - 1 }).toEqual({ step: step.id, sentences: opens ? 1 : 0 });
    }
  });

  test("the document shows the words for an added field, and uses no other mark", () => {
    const marks = [...contentDocument.matchAll(/, marked "([^"]*)":/g)].map((match) => match[1]);
    expect(marks.length).toBeGreaterThanOrEqual(20);
    expect(new Set(marks)).toEqual(new Set([ADDED_FIELD_MARK]));
    // Section 7 shows the three strings a screen can show, for the proofread.
    const additions = contentDocument.slice(contentDocument.indexOf("\n## 7. App additions"), contentDocument.indexOf("\n### 7.1 "));
    for (const words of [ADDED_FIELD_MARK, ADDED_FIELD_NOTE, ALL_FIELDS_ADDED_NOTE]) expect(additions).toContain(`"${words}"`);
  });

  test("the document states the version each list is at", () => {
    for (const checklist of CHECKLISTS) {
      const text = getChecklistText(checklist.id, "original");
      const manifest = CONTENT_MANIFEST[checklist.id];
      const structureHash = manifest?.structure.at(-1)?.hash.slice(0, 12) ?? "missing";
      const textHash = manifest?.text.original?.at(-1)?.hash.slice(0, 12) ?? "missing";
      expect(contentDocument).toContain(
        `(\`${checklist.id}\`): tracks [${checklist.source.title}, ${checklist.source.revision}](${checklist.source.url}). Structure version ${checklist.structureVersion.toString()} (\`${structureHash}\`), text version ${(text?.textVersion ?? 0).toString()} (\`${textHash}\`).`,
      );
    }
  });

  test("the document shows every official step number of Assembly", () => {
    for (let number = 1; number <= 30; number += 1) {
      expect(contentDocument).toMatch(new RegExp(`^\\| ${number.toString()} \\| \``, "m"));
    }
  });

  test("the documents link the manufacturer's documents and say who is authoritative", () => {
    expect(contentDocument).toContain("The manufacturer's current checklist and manual are authoritative.");
    expect(cellsDocument).toContain("Those documents are authoritative.");
  });
});

describe("no em dashes or en dashes in any file this work owns", () => {
  // U+2012 to U+2015: figure dash, en dash, em dash, horizontal bar.
  const DASHES = /[\u2012-\u2015]/;
  const files: Record<string, string> = {
    ...checklistSources,
    "documentation/checklist-content.md": contentDocument,
    "documentation/cells.md": cellsDocument,
    "src/engine/cells/messages.ts": messagesSource,
    "src/engine/cells/messages.test.ts": messagesTestSource,
    "src/engine/rangeMessages.ts": rangeMessagesSource,
    "src/engine/rangeMessages.test.ts": rangeMessagesTestSource,
    "src/engine/stats/messages.ts": statsMessagesSource,
    "src/engine/stats/messages.test.ts": statsMessagesTestSource,
  };

  test("the sweep sees the files", () => {
    expect(Object.keys(checklistSources).length).toBeGreaterThanOrEqual(18);
    expect(Object.keys(checklistSources)).toContain("./text/originalAssembly.ts");
  });

  test.each(Object.keys(files).sort())("%s", (name) => {
    const lines = (files[name] ?? "").split("\n");
    const offending = lines.map((line, index) => ({ line: index + 1, text: line })).filter(({ text }) => DASHES.test(text));
    expect(offending).toEqual([]);
  });
});
