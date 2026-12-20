/**
 * Keeps the owner's proofread document in step with the data, and keeps dash characters out of
 * every file this content work owns.
 *
 * documentation/checklist-content.md is what the owner proofreads. If a step's wording, a field
 * label, a hint, a timer, or a content hash in the data is missing from it, the document is stale
 * and must be regenerated and proofread again.
 */
import { describe, expect, test } from "vitest";
import cellsDocument from "../../documentation/cells.md?raw";
import contentDocument from "../../documentation/checklist-content.md?raw";
import messagesSource from "../engine/cells/messages.ts?raw";
import messagesTestSource from "../engine/cells/messages.test.ts?raw";
import { CHECKLISTS, CONTENT_MANIFEST, getChecklistText } from "./index";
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
      if (wording.detail !== undefined) required.push(wording.detail);
      for (const variant of wording.variants ?? []) {
        required.push(variant.action);
        if (variant.detail !== undefined) required.push(variant.detail);
      }
      if (step.timer !== undefined) required.push(`${step.timer.minimumSeconds.toString()} s`);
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
