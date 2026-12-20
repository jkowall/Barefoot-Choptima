/**
 * Manifest tests: the shipped content must match the newest manifest entry, hash for hash.
 *
 * When one of these fails, content changed. Before the first public release, pin version 1 again
 * with the hash printed below and keep every version at 1. From the first public release on, do
 * not edit an existing manifest entry: raise the version by one (`structureVersion` in the
 * definition, or `textVersion` in the text pack) and append a new `{ version, hash }` entry to
 * src/checklists/manifest.ts. Either way, send the change for the owner's proofread.
 */
import { describe, expect, test } from "vitest";
import { contentHash } from "./canonical";
import { CHECKLISTS, CONTENT_MANIFEST, getChecklistText, TEXT_PACKS } from "./index";
import type { ManifestEntry } from "./manifest";
import type { ChecklistDefinition, TextPackId } from "./types";

const HASH_PATTERN = /^[0-9a-f]{64}$/;
const ALL: readonly (readonly [string, ChecklistDefinition])[] = CHECKLISTS.map((checklist) => [checklist.id, checklist]);
const PACK_IDS = Object.keys(TEXT_PACKS) as TextPackId[];

const expectAppendOnlyHistory = (history: readonly ManifestEntry[]): void => {
  expect(history.length).toBeGreaterThan(0);
  expect(history[0]?.version).toBe(1);
  history.forEach((entry, index) => {
    expect(Number.isInteger(entry.version)).toBe(true);
    expect(entry.hash).toMatch(HASH_PATTERN);
    // Versions rise by exactly one, so none can be skipped or reused.
    if (index > 0) expect(entry.version).toBe((history[index - 1]?.version ?? 0) + 1);
  });
  // A new version always has new content.
  expect(new Set(history.map((entry) => entry.hash)).size).toBe(history.length);
};

describe("content manifest", () => {
  test("has an entry for every checklist and for nothing else", () => {
    expect(Object.keys(CONTENT_MANIFEST).sort()).toEqual(CHECKLISTS.map((checklist) => checklist.id).sort());
  });

  test.each(ALL)("%s: structure versions rise by one and the newest entry is the shipped structure", async (id, checklist) => {
    const history = CONTENT_MANIFEST[id]?.structure ?? [];
    expectAppendOnlyHistory(history);
    const newest = history.at(-1);
    expect(newest?.version).toBe(checklist.structureVersion);
    // If this fails: the structure changed. See the note at the top of this file.
    expect({ id, structureHash: await contentHash(checklist) }).toEqual({ id, structureHash: newest?.hash });
  });

  test.each(ALL)("%s: text versions rise by one and the newest entry is the shipped wording", async (id) => {
    expect(Object.keys(CONTENT_MANIFEST[id]?.text ?? {}).sort()).toEqual([...PACK_IDS].sort());
    for (const packId of PACK_IDS) {
      const text = getChecklistText(id, packId);
      const history = CONTENT_MANIFEST[id]?.text[packId] ?? [];
      expectAppendOnlyHistory(history);
      const newest = history.at(-1);
      expect(newest?.version).toBe(text?.textVersion);
      // If this fails: the wording changed. See the note at the top of this file.
      expect({ id, packId, textHash: await contentHash(text) }).toEqual({ id, packId, textHash: newest?.hash });
    }
  });

  test("a change to a value, a timer, or a word changes the hash", async () => {
    const [, checklist] = ALL[0] ?? [];
    if (checklist === undefined) throw new Error("no checklist");
    const base = await contentHash(checklist);

    const copy = JSON.parse(JSON.stringify(checklist)) as { sections: { steps: { timer?: { minimumSeconds: number } }[] }[] };
    const timed = copy.sections.flatMap((section) => section.steps).find((step) => step.timer !== undefined);
    if (timed?.timer === undefined) throw new Error("no timed step");
    timed.timer.minimumSeconds -= 1;
    expect(await contentHash(copy)).not.toBe(base);

    const text = getChecklistText(checklist.id, "original");
    const reworded = { ...text, title: `${text?.title ?? ""} ` };
    expect(await contentHash(reworded)).not.toBe(await contentHash(text));
  });

  test("the hash does not depend on the order keys were written in", async () => {
    const [, checklist] = ALL[0] ?? [];
    const reversed = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.map(reversed);
      if (typeof value === "object" && value !== null) {
        return Object.fromEntries(
          Object.entries(value)
            .reverse()
            .map(([key, child]) => [key, reversed(child)]),
        );
      }
      return value;
    };
    expect(await contentHash(reversed(checklist))).toBe(await contentHash(checklist));
  });
});
