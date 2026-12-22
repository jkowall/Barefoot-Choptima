/**
 * A run opens only while the app holds the list and the words it started with. These tests fail when
 * a change to a list would leave a diver's run with nothing to open it: see released.ts.
 */
import { describe, expect, test } from "vitest";
import { contentHash } from "./canonical";
import { CHECKLISTS, CONTENT_MANIFEST, getContentRef, getContentVersion, RELEASED_CONTENT } from "./index";

describe("released content", () => {
  test.each(CHECKLISTS.map((checklist) => checklist.id))("%s: the version new runs start with is listed as released", (id) => {
    expect(RELEASED_CONTENT).toContainEqual(getContentRef(id, "original"));
  });

  test.each(RELEASED_CONTENT.map((ref) => [`${ref.checklistId} ${String(ref.structureVersion)}.${String(ref.textVersion)}`, ref] as const))("%s: still opens, exactly as it was released", async (_name, ref) => {
    const held = getContentVersion(ref);
    const pinned = CONTENT_MANIFEST[ref.checklistId];
    expect(held).toBeDefined();
    expect(await contentHash(held?.definition)).toBe(pinned?.structure.find((entry) => entry.version === ref.structureVersion)?.hash);
    expect(await contentHash(held?.text)).toBe(pinned?.text[ref.textPackId]?.find((entry) => entry.version === ref.textVersion)?.hash);
  });

  test("0.1.0's versions stay listed", () => {
    expect(RELEASED_CONTENT.slice(0, 8).map((ref) => `${ref.checklistId} ${String(ref.structureVersion)}.${String(ref.textVersion)}`)).toEqual([
      "assembly.gen1 6.6", "assembly.gen2 6.6", "survival.gen1 4.4", "survival.gen2 4.4",
      "preflight.gen1 1.3", "preflight.gen2 1.3", "postDive.gen1 2.3", "postDive.gen2 2.3",
    ]);
  });

  test("a version that was never released does not open", () => {
    expect(getContentVersion({ checklistId: "assembly.gen2", structureVersion: 3, textPackId: "original", textVersion: 3 })).toBeUndefined();
  });
});
