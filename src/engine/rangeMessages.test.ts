/**
 * Tests for the range flag wording. The words state a fact, a range, where the range comes from,
 * and that the value is recorded as typed. They judge nothing and tell the diver to do nothing.
 *
 * documentation/checklist-content.md, section 7.1, is what the owner proofreads. If a line the
 * content can raise is missing from it, or it shows a line the code does not produce, the
 * document is stale and must be corrected and proofread again.
 */
import { describe, expect, test } from "vitest";
import contentDocument from "../../documentation/checklist-content.md?raw";
import { CHECKLISTS, getChecklistText } from "../checklists/index";
import type { ExpectedRange, NumberField, Quantity, StepDefinition } from "../checklists/types";
import { MESSAGE_SEVERITIES } from "./cells/messages";
import { describeRange, describeRangeFlag } from "./rangeMessages";
import type { RangeFlagMessage } from "./rangeMessages";
import moduleSource from "./rangeMessages.ts?raw";
import testSource from "./rangeMessages.test.ts?raw";
import type { NumberUnit } from "./types";
import { rangeFlags } from "./views";
import type { RangeFlag } from "./views";

const MANUFACTURER = "from the manufacturer's checklist";
const APP = "set by this app, not by the manufacturer";
const RECORDED = "The value is recorded as typed.";

/** The unit each quantity is recorded in. Pressure has no fixed unit and no range. */
const UNITS: Readonly<Record<Exclude<Quantity, "pressure">, NumberUnit>> = { millivolts: "mV", volts: "V", percent: "%", minutes: "min" };
const ALL_UNITS: readonly NumberUnit[] = ["mV", "V", "%", "min", "bar", "psi"];
const DIRECTIONS: readonly RangeFlag["direction"][] = ["below", "above"];
const ORIGINS: readonly ExpectedRange["origin"][] = ["manufacturer", "app"];

function flag(direction: RangeFlag["direction"], range: ExpectedRange, raw = "1"): RangeFlag {
  return { fieldId: "field", raw, direction, range };
}

/** A message for every direction, origin, shape of range, and unit. */
function everyMessage(): RangeFlagMessage[] {
  const all: RangeFlagMessage[] = [];
  for (const direction of DIRECTIONS) {
    for (const origin of ORIGINS) {
      for (const unit of ALL_UNITS) {
        for (const bounds of [{ min: 10, max: 14 }, { min: 7.6 }, { max: 62 }]) all.push(describeRangeFlag(flag(direction, { ...bounds, origin }), unit));
      }
    }
  }
  return all;
}

interface RangedField {
  readonly checklistId: string;
  readonly step: StepDefinition;
  readonly field: NumberField;
  readonly range: ExpectedRange;
  readonly unit: NumberUnit;
  readonly hint: string;
}

/** Every field in the real content that has an expected range. */
function rangedFields(): RangedField[] {
  const found: RangedField[] = [];
  for (const checklist of CHECKLISTS) {
    const text = getChecklistText(checklist.id, "original");
    for (const step of checklist.sections.flatMap((section) => section.steps)) {
      for (const field of step.fields) {
        if (field.kind !== "number" || field.expected === undefined) continue;
        if (field.quantity === "pressure") throw new Error(`${checklist.id} ${step.id} ${field.id}: a pressure field has a range`);
        found.push({
          checklistId: checklist.id,
          step,
          field,
          range: field.expected,
          unit: UNITS[field.quantity],
          hint: text?.steps[step.id]?.fields?.[field.id]?.hint ?? "",
        });
      }
    }
  }
  return found;
}

/** The directions in which the engine can raise a flag against a range: one for each bound it has. */
function possibleDirections(range: ExpectedRange): RangeFlag["direction"][] {
  return [...(range.min === undefined ? [] : (["below"] as const)), ...(range.max === undefined ? [] : (["above"] as const))];
}

/** Every line the real content can raise today, as "full | short". */
function linesOfTheContent(): string[] {
  const lines = new Set<string>();
  for (const { range, unit } of rangedFields()) {
    for (const direction of possibleDirections(range)) {
      const message = describeRangeFlag(flag(direction, range), unit);
      lines.add(`${message.full} | ${message.short}`);
    }
  }
  return [...lines].sort();
}

/** Forms no content uses today. The numbers are made up and belong to no step. */
const UPPER_BOUND_ONLY = describeRangeFlag(flag("above", { max: 20, origin: "manufacturer" }), "min");
const CHOSEN_BY_THE_APP = describeRangeFlag(flag("below", { min: 1, max: 2, origin: "app" }), "V");

describe("the range alone", () => {
  test("a range with two bounds, a minimum, and a maximum each have their form", () => {
    expect(describeRange({ min: 10, max: 14, origin: "manufacturer" }, "mV")).toBe("10 to 14 mV");
    expect(describeRange({ min: 7.6, origin: "manufacturer" }, "V")).toBe("at least 7.6 V");
    expect(describeRange({ max: 62, origin: "manufacturer" }, "mV")).toBe("at most 62 mV");
  });

  test("the numbers are written as the content holds them, with no rounding and no padding", () => {
    expect(describeRange({ min: 7.6, max: 9, origin: "manufacturer" }, "V")).toBe("7.6 to 9 V");
    expect(describeRange({ min: 1.25, origin: "app" }, "V")).toBe("at least 1.25 V");
    expect(describeRange({ min: 0, max: 100, origin: "app" }, "%")).toBe("0 to 100 %");
    expect(describeRange({ max: 180, origin: "app" }, "min")).toBe("at most 180 min");
  });

  test("the origin is not part of the range alone", () => {
    for (const unit of ALL_UNITS) {
      expect(describeRange({ min: 10, max: 14, origin: "app" }, unit)).toBe(describeRange({ min: 10, max: 14, origin: "manufacturer" }, unit));
      expect(describeRange({ min: 10, max: 14, origin: "app" }, unit)).toBe(`10 to 14 ${unit}`);
    }
  });

  test("a range with no bound has nothing to state", () => {
    expect(describeRange({ origin: "manufacturer" }, "mV")).toBe("");
    expect(describeRange({ origin: "app" }, "V")).toBe("");
  });
});

describe("a range flag", () => {
  test("the full line states the fact, the range, where the range comes from, and that the value is recorded as typed", () => {
    expect(describeRangeFlag(flag("below", { min: 10, max: 14, origin: "manufacturer" }), "mV")).toEqual({
      severity: "alert",
      full: "Below the expected range: 10 to 14 mV, from the manufacturer's checklist. The value is recorded as typed.",
      short: "Below the expected range (10 to 14 mV)",
    });
    expect(describeRangeFlag(flag("above", { min: 50, max: 62, origin: "manufacturer" }), "mV")).toEqual({
      severity: "alert",
      full: "Above the expected range: 50 to 62 mV, from the manufacturer's checklist. The value is recorded as typed.",
      short: "Above the expected range (50 to 62 mV)",
    });
    expect(describeRangeFlag(flag("below", { min: 7.6, origin: "manufacturer" }), "V")).toEqual({
      severity: "alert",
      full: "Below the expected range: at least 7.6 V, from the manufacturer's checklist. The value is recorded as typed.",
      short: "Below the expected range (at least 7.6 V)",
    });
  });

  test("the forms no content uses today: an upper bound only, and a range this app chose", () => {
    expect(UPPER_BOUND_ONLY).toEqual({
      severity: "alert",
      full: "Above the expected range: at most 20 min, from the manufacturer's checklist. The value is recorded as typed.",
      short: "Above the expected range (at most 20 min)",
    });
    expect(CHOSEN_BY_THE_APP).toEqual({
      severity: "alert",
      full: "Below the expected range: 1 to 2 V, set by this app, not by the manufacturer. The value is recorded as typed.",
      short: "Below the expected range (1 to 2 V)",
    });
  });

  test("every flag is an alert, whatever its direction, its origin, its range, or its unit", () => {
    expect(MESSAGE_SEVERITIES).toContain("alert");
    const all = everyMessage();
    expect(all).toHaveLength(72);
    expect(new Set(all.map((message) => message.severity))).toEqual(new Set(["alert"]));
  });

  test("both lines are built from the same fact and the same range, and the origin is in the full line only", () => {
    for (const direction of DIRECTIONS) {
      for (const origin of ORIGINS) {
        for (const unit of ALL_UNITS) {
          for (const bounds of [{ min: 10, max: 14 }, { min: 7.6 }, { max: 62 }]) {
            const range: ExpectedRange = { ...bounds, origin };
            const stated = describeRange(range, unit);
            const fact = `${direction === "below" ? "Below" : "Above"} the expected range`;
            const message = describeRangeFlag(flag(direction, range), unit);
            expect(message.full).toBe(`${fact}: ${stated}, ${origin === "manufacturer" ? MANUFACTURER : APP}. ${RECORDED}`);
            expect(message.short).toBe(`${fact} (${stated})`);
          }
        }
      }
    }
  });

  test("a range this app chose is never credited to the manufacturer, and the reverse", () => {
    for (const message of everyMessage()) {
      const fromTheApp = message.full.includes(APP);
      expect(message.full.includes(MANUFACTURER)).toBe(!fromTheApp);
      expect(message.full.includes("this app")).toBe(fromTheApp);
    }
    expect(describeRangeFlag(flag("below", { min: 1, origin: "app" }), "V").full).toContain("not by the manufacturer");
    expect(describeRangeFlag(flag("below", { min: 1, origin: "manufacturer" }), "V").full).not.toContain("app");
  });

  test("the short line reads after a label and a colon: no colon of its own and no closing period", () => {
    for (const message of everyMessage()) {
      expect(message.short).not.toContain(":");
      expect(message.short).not.toMatch(/\.$/);
      expect(message.short).toMatch(/^(Below|Above) the expected range \(.+\)$/);
      expect(message.short.length).toBeLessThan(message.full.length);
      expect(message.full).toMatch(/\.$/);
    }
  });

  test("the typed value is not repeated and never changes a word", () => {
    const range: ExpectedRange = { min: 10, max: 14, origin: "manufacturer" };
    const first = describeRangeFlag(flag("below", range, "9,87"), "mV");
    expect(first).toEqual(describeRangeFlag(flag("below", range, "0009.870"), "mV"));
    expect(first.full).not.toContain("9,87");
    expect(first.short).not.toContain("9,87");
  });

  test("no line gives a verdict, names a consequence, or tells the diver to do anything", () => {
    const VERDICT =
      /\b(fail(?:ed|s|ure)?|pass(?:ed|es)?|good|bad|ok(?:ay)?|safe|unsafe|fine|fit|unfit|ready|fault(?:y)?|wrong|error|danger(?:ous)?|warning|problem|normal|abnormal|acceptable|unacceptable|suspect|possible)\b/i;
    const INSTRUCTION =
      /\b(replace|check|recheck|retest|test|calibrate|recalibrate|flush|charge|must|should|needs?|stop|abort|do not|don't|never|dive|diving|try|enter|measure|change|contact|see|you|your)\b/i;
    const strings = [...everyMessage().flatMap((message) => [message.full, message.short]), describeRangeFlag(flag("below", { origin: "app" }), "V").full];
    for (const text of strings) {
      expect(text).not.toMatch(VERDICT);
      expect(text).not.toMatch(INSTRUCTION);
      expect(text).not.toMatch(/[!?]/);
    }
  });

  test("a range with no bound, which the engine never flags, gives the fact alone", () => {
    expect(describeRangeFlag(flag("below", { origin: "manufacturer" }), "mV")).toEqual({
      severity: "alert",
      full: "Below the expected range. The value is recorded as typed.",
      short: "Below the expected range",
    });
    expect(describeRangeFlag(flag("above", { origin: "app" }), "V").short).toBe("Above the expected range");
  });
});

describe("the ranges of the real content", () => {
  const fields = rangedFields();

  test("every range has a bound, and a minimum is never above its maximum", () => {
    expect(fields.length).toBeGreaterThanOrEqual(36);
    for (const { checklistId, step, field, range } of fields) {
      const where = `${checklistId} ${step.id} ${field.id}`;
      expect({ where, bounds: possibleDirections(range).length }).not.toEqual({ where, bounds: 0 });
      if (range.min !== undefined && range.max !== undefined) expect({ where, ordered: range.min <= range.max }).toEqual({ where, ordered: true });
    }
  });

  test("the content holds three ranges, all the manufacturer's. A new one needs its lines in section 7.1", () => {
    const stated = new Set(fields.map(({ range, unit }) => `${describeRange(range, unit)} (${range.origin})`));
    expect([...stated].sort()).toEqual(["10 to 14 mV (manufacturer)", "50 to 62 mV (manufacturer)", "at least 7.6 V (manufacturer)"]);
  });

  test("the numbers read as the content's own hint writes them", () => {
    for (const { checklistId, step, field, range, unit, hint } of fields) {
      const where = `${checklistId} ${step.id} ${field.id}`;
      const stated = describeRange(range, unit);
      // The hint under the box writes a two-sided range in the same words, and a single bound as the
      // same number and unit.
      const inTheHint = range.min !== undefined && range.max !== undefined ? stated : `${String(range.min ?? range.max)} ${unit}`;
      expect({ where, hint: hint.includes(inTheHint) }).toEqual({ where, hint: true });
      expect({ where, stated: stated.endsWith(inTheHint) }).toEqual({ where, stated: true });
    }
  });

  test("a flag the engine raises takes its words here, and a value on a bound raises none", () => {
    const lines = linesOfTheContent();
    for (const { step, field, range, unit } of fields) {
      const typed = (value: number) => rangeFlags(step, { [field.id]: { kind: "number", raw: String(value), unit } });
      for (const bound of [range.min, range.max]) {
        if (bound !== undefined) expect(typed(bound)).toEqual([]);
      }
      const outside = [...(range.min === undefined ? [] : [range.min - 1]), ...(range.max === undefined ? [] : [range.max + 1])];
      for (const value of outside) {
        const raised = typed(value);
        expect(raised).toHaveLength(1);
        const [first] = raised;
        if (first === undefined) throw new Error("no flag");
        expect(first.raw).toBe(String(value));
        const message = describeRangeFlag(first, unit);
        expect(message.severity).toBe("alert");
        expect(lines).toContain(`${message.full} | ${message.short}`);
        expect(message.full).toContain(describeRange(range, unit));
      }
    }
  });

  test("the content can raise five lines today", () => {
    expect(linesOfTheContent()).toEqual([
      "Above the expected range: 10 to 14 mV, from the manufacturer's checklist. The value is recorded as typed. | Above the expected range (10 to 14 mV)",
      "Above the expected range: 50 to 62 mV, from the manufacturer's checklist. The value is recorded as typed. | Above the expected range (50 to 62 mV)",
      "Below the expected range: 10 to 14 mV, from the manufacturer's checklist. The value is recorded as typed. | Below the expected range (10 to 14 mV)",
      "Below the expected range: 50 to 62 mV, from the manufacturer's checklist. The value is recorded as typed. | Below the expected range (50 to 62 mV)",
      "Below the expected range: at least 7.6 V, from the manufacturer's checklist. The value is recorded as typed. | Below the expected range (at least 7.6 V)",
    ]);
  });
});

describe("documentation/checklist-content.md, section 7.1", () => {
  const examples = [UPPER_BOUND_ONLY, CHOSEN_BY_THE_APP].map((message) => `${message.full} | ${message.short}`);
  const start = contentDocument.indexOf("### 7.1 Words for a value outside its expected range");
  const section = contentDocument.slice(start, contentDocument.indexOf("\n## 8. ", start));

  test("the section exists and names the module", () => {
    expect(start).toBeGreaterThan(0);
    expect(section.length).toBeGreaterThan(1000);
    expect(section).toContain("`src/engine/rangeMessages.ts`");
    expect(section).toContain("`alert`");
  });

  test("it shows every line the content can raise, and the forms no content uses", () => {
    const missing = [...linesOfTheContent(), ...examples].filter((line) => !section.includes(`| ${line} |`));
    expect(missing).toEqual([]);
  });

  test("it shows every range alone", () => {
    const ranges = new Set(rangedFields().map(({ range, unit }) => describeRange(range, unit)));
    expect([...ranges].filter((range) => !section.includes(`"${range}"`))).toEqual([]);
  });

  test("it shows no line in a table that the code does not produce", () => {
    const produced = new Set([...linesOfTheContent(), ...examples].flatMap((line) => line.split(" | ")));
    const shown = section
      .split("\n")
      .filter((line) => line.startsWith("|"))
      .flatMap((line) => line.split("|").map((cell) => cell.trim()))
      .filter((cell) => /^(Below|Above) the expected range/.test(cell));
    expect(shown.length).toBe(produced.size);
    expect(shown.filter((cell) => !produced.has(cell))).toEqual([]);
  });
});

describe("no em dashes or en dashes in the range wording", () => {
  // U+2012 to U+2015: figure dash, en dash, em dash, horizontal bar.
  const DASHES = /[\u2012-\u2015]/;

  test.each([
    ["src/engine/rangeMessages.ts", moduleSource],
    ["src/engine/rangeMessages.test.ts", testSource],
  ])("%s", (_name, source) => {
    expect(source.length).toBeGreaterThan(500);
    expect(source.split("\n").filter((line) => DASHES.test(line))).toEqual([]);
  });

  test("no line a diver reads has one", () => {
    for (const message of everyMessage()) {
      expect(message.full).not.toMatch(DASHES);
      expect(message.short).not.toMatch(DASHES);
    }
  });
});
