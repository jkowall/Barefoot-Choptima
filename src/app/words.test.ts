import { describe, expect, it } from "vitest";
import * as words from "./words";

/** Every string in the app's words, functions called with sample arguments. */
function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "number") return [];
  if (typeof value === "function") return strings((value as (...args: unknown[]) => unknown)("X", "Y", "Z"));
  if (Array.isArray(value)) return value.flatMap(strings);
  if (typeof value === "object" && value !== null) return Object.values(value).flatMap(strings);
  return [];
}

describe("the app's own words", () => {
  const all = strings(words);

  it("hold no em dash or en dash", () => {
    expect(all.filter((text) => /[\u2013\u2014]/.test(text))).toEqual([]);
  });

  it("hold no verdict word", () => {
    // "safe" appears only in the notice point that says the app never calls a unit safe to dive.
    const verdicts = /\b(ready|pass(ed)?|good|all clear|ok to dive|cleared to dive)\b/i;
    expect(all.filter((text) => verdicts.test(text))).toEqual([]);
    expect(all.filter((text) => /\bsafe\b/i.test(text))).toEqual(["The app records what you did and what you typed. It never says a unit is safe to dive."]);
  });

  it("never say nothing leaves the device: the claim is about the diver's choices and records", () => {
    expect(all.filter((text) => /nothing leaves/i.test(text))).toEqual([]);
  });
});
