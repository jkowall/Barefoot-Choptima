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

  it("keep resume, expiry, number, pressure, suspect, and refusal wording aligned with engine and manual rules", () => {
    expect(words.RESUME.body).not.toContain("Nothing can be recorded");
    expect(words.RESUME.body).toContain("abandon the run");
    expect(words.RESUME.body).toContain("Survival's oxygen flush and calibration");
    expect(words.commandErrorText({ code: "not-awaiting-reverification" })).toBe(
      "This step is not waiting to be confirmed again. The screen shows its current state.",
    );
    expect(words.ACKNOWLEDGE.expiredBody).toContain("has reached its expiry date");
    expect(words.ACKNOWLEDGE.expiredBody).not.toContain("past its expiry date");
    expect(words.RUNNER.invalidNumber).toContain("at most one decimal point or comma");
    expect(words.FIRST_RUN.pressureHint).toContain("open runs included");
    expect(words.SETTINGS.pressureHint).toContain("open runs included");
    expect(words.CELLS.suspectDescription).toContain("this app applies the replace-before-diving rule to every suspect cell");
    expect(words.CELLS.suspectDescription).not.toContain("The manufacturer's rule is to replace a suspect cell before diving");
    expect(words.CELLS.suspectDescription).toContain("Clearing the mark changes only this record");
  });

  it("4.13 name what an entry refused for a reset it had not seen was, and that it was not applied", () => {
    const line = words.SUMMARY.anomalyWords["reset-not-seen"];
    expect(line).toContain("had not yet received a reopening of the calibration steps");
    expect(line).toContain("was not applied");
  });
});
