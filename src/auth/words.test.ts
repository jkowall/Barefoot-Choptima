import { describe, expect, it } from "vitest";
import * as words from "./words";
import { ACCOUNT_OUTCOMES } from "./types";

/** Every string in the Account group's words, functions called with a sample argument. */
function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "function") return strings((value as (...args: unknown[]) => unknown)("web"));
  if (Array.isArray(value)) return value.flatMap(strings);
  if (typeof value === "object" && value !== null) return Object.values(value).flatMap(strings);
  return [];
}

describe("the Account group's words", () => {
  const all = strings(words);

  it("hold no em dash or en dash, and no verdict word", () => {
    expect(all.filter((text) => /[\u2013\u2014]/.test(text))).toEqual([]);
    expect(all.filter((text) => /\b(safe|ready|pass(ed)?|good|all clear)\b/i.test(text))).toEqual([]);
  });

  it("never say that signing in backs up or syncs a record", () => {
    // Sync and backup are named only to say signing in does not do them, and beside the delete button
    // and in its confirmation, for copies on the server, which the Worker deletes.
    const mentions = all.filter((text) => /\b(sync|synced|syncs|back(s)? up|backup)\b/i.test(text));
    expect(mentions).toEqual([words.ACCOUNT.recordsStay, words.ACCOUNT.deleteIntro, words.ACCOUNT.confirmBody[1]]);
    expect(words.ACCOUNT.recordsStay).toMatch(/^Signing in does not copy, back up, or sync/);
  });

  it("say in the delete confirmation that it covers all three apps, and that records on the devices stay", () => {
    expect(words.ACCOUNT.confirmTitle).toContain("all three apps");
    for (const app of ["Barefoot Choptima", "Barefoot Blender", "Barefoot Planner"]) expect(words.ACCOUNT.confirmBody.join(" ")).toContain(app);
    expect(words.ACCOUNT.confirmBody.join(" ")).toContain("Records on your devices stay");
    expect(words.ACCOUNT.confirmBody.join(" ")).toContain("deleted from the server");
  });

  it("have one message for every outcome the Worker sends, none of them green", () => {
    for (const outcome of ACCOUNT_OUTCOMES) expect(words.OUTCOME_MESSAGES[outcome].tone).toMatch(/^(info|caution)$/);
  });

  it("names a session in another Barefoot app by that app, and one with no app by where it runs", () => {
    expect(["blender", "planner", "choptima", null, "new-app"].map((app) => words.ACCOUNT.client("web", app))).toEqual(["Barefoot Blender", "Barefoot Planner", "Web browser", "Web browser", "Other app"]);
  });
});
