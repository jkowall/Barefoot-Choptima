/**
 * Keeps the owner's proofread document in step with the data, and keeps dash characters out of
 * every file this content work owns.
 *
 * documentation/checklist-content.md is what the owner proofreads. If a step's wording, a field
 * label, a hint, a timer, a timer label, a re-verification text, the mark and origin note of an
 * added step, or a content hash in the data is missing from it, the document is stale and must be
 * regenerated and proofread again.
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
import { ADDED_STEP_MARK, CHECKLISTS, CONTENT_MANIFEST, getChecklistText } from "./index";
import type { ChecklistDefinition } from "./types";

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
