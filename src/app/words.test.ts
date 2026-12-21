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

  it("4.13 name every reason the fold sets an event aside", () => {
    expect(Object.keys(words.SUMMARY.anomalyWords).sort()).toEqual(
      ["after-run-ended", "before-run-started", "conflicting-id", "duplicate-start", "reset-missing", "reset-not-seen", "reset-unknown"],
    );
    expect(words.SUMMARY.anomalyWords["reset-missing"]).toContain("applies once that reopening arrives");
    expect(words.SUMMARY.anomalyWords["reset-unknown"]).toContain("was not applied");
  });

  it("5.17 and 7.5 name a clash and a timer from another device as what they are, with what to do", () => {
    // Every refusal a merged log can bring has its own line; any other falls back to a general one.
    for (const code of ["already-completed", "not-pending", "reverification-outstanding", "not-awaiting-reverification", "earlier-step-pending", "step-not-applicable", "timer-started-elsewhere", "timer-minimum-not-met", "timer-not-started", "steps-outstanding", "steps-stale", "run-ended"]) {
      expect(words.conflictText({ eventId: "e", kind: "refused", code } as Parameters<typeof words.conflictText>[0])).toBe(words.CONFLICT.refused[code]);
    }
    expect(words.conflictText({ eventId: "e", kind: "refused", code: "invalid-input" })).toBe(words.CONFLICT.refusedOther);
    expect(words.conflictText({ eventId: "e", kind: "anomaly", reason: "reset-not-seen" })).toBe(words.SUMMARY.anomalyWords["reset-not-seen"]);
    expect(words.conflictText({ eventId: "e", kind: "differs" })).toBe(words.CONFLICT.differs);
    expect(words.CONFLICT.body).toContain("does not count as a finished list");
    expect(words.CONFLICT.runnerBody).toContain("Abandon it and start the list again");
    expect(words.RUNNER.timerElsewhereBody).toContain("none of its time counts toward the minimum here");
    expect(words.RUNNER.overrideElsewhere("3:00")).toContain("writes an override, with your reason, to the run log");
    expect(words.commandErrorText({ code: "timer-started-elsewhere" })).toContain("started on another device");
  });

  it("7.6 say that an unmeasured timer's time is not known, with the minimum, and never that it was met", () => {
    const lines = [`${words.RUNNER.timerUnmeasuredTitle}. ${words.RUNNER.timerUnmeasuredBody("0:30")}`, words.SUMMARY.ranUnmeasured("0:30"), words.SHEET.timerRanUnmeasured("0:30")];
    for (const line of lines) {
      expect(line).toMatch(/not known/);
      expect(line).toMatch(/minimum (is )?0:30/i);
      expect(line).not.toMatch(/\b(ran 0|done|met|reached|passed|ok|good)\b/i);
    }
  });

  it("4.13 name what an entry refused for a reset it had not seen was, and that it was not applied", () => {
    const line = words.SUMMARY.anomalyWords["reset-not-seen"];
    expect(line).toContain("had not yet received a reopening of the calibration steps");
    expect(line).toContain("was not applied");
  });
});
