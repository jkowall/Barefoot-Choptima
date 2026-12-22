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

const MANUFACTURER = "from the manufacturer's Assembly checklist";
const APP = "applied to this reading by this app, not by the manufacturer";
const APPLIED = "from the manufacturer's Assembly checklist and applied to this Quick check reading by this app";
const SHORT_MANUFACTURER = "manufacturer's Assembly checklist";
const SHORT_APP = "applied by this app, not the manufacturer";
const SHORT_APPLIED = "manufacturer's Assembly checklist, applied to the Quick check by this app";
const RECORDED = "Typed values are kept as written, without rounding or conversion.";
const CELL_CONDITION = "for Analytical Industries cells";

/** The unit each quantity is recorded in. Pressure has no fixed unit and no range. */
const UNITS: Readonly<Record<Exclude<Quantity, "pressure">, NumberUnit>> = { millivolts: "mV", volts: "V", percent: "%", minutes: "min" };
const ALL_UNITS: readonly NumberUnit[] = ["mV", "V", "%", "min", "bar", "psi"];
const DIRECTIONS: readonly RangeFlag["direction"][] = ["below", "above"];

/**
 * The three marks a range can carry, and the words each one takes. A Survival range is the app's
 * (`origin: "app"`) and says it is applied from the Assembly checklist (`appliedFromAssembly`).
 */
interface Mark {
  readonly name: string;
  readonly mark: Pick<ExpectedRange, "origin" | "appliedFromAssembly">;
  readonly phrase: string;
  readonly shortPhrase: string;
}
const MARKS: readonly Mark[] = [
  { name: "manufacturer", mark: { origin: "manufacturer" }, phrase: MANUFACTURER, shortPhrase: SHORT_MANUFACTURER },
  { name: "app, applied from Assembly", mark: { origin: "app", appliedFromAssembly: true }, phrase: APPLIED, shortPhrase: SHORT_APPLIED },
  { name: "app", mark: { origin: "app" }, phrase: APP, shortPhrase: SHORT_APP },
];

function flag(direction: RangeFlag["direction"], range: ExpectedRange, raw = "1"): RangeFlag {
  return { fieldId: "field", raw, direction, range };
}

/** A message for every direction, origin, shape of range, and unit. */
function everyMessage(): RangeFlagMessage[] {
  const all: RangeFlagMessage[] = [];
  for (const direction of DIRECTIONS) {
    for (const { mark } of MARKS) {
      for (const unit of ALL_UNITS) {
        for (const bounds of [{ min: 10, max: 14 }, { min: 7.6 }, { max: 62 }]) all.push(describeRangeFlag(flag(direction, { ...bounds, ...mark }), unit));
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

/** The form no content uses today. The number is made up and belongs to no step. */
const UPPER_BOUND_ONLY = describeRangeFlag(flag("above", { max: 20, origin: "manufacturer" }), "min");

/**
 * What the manufacturer's Assembly checklist prints a range for, in both generations: three cell
 * readings in air (item 4), the same three in oxygen (item 15), and the external battery
 * (item 5). It prints no blank and no range for a fourth cell, and the Survival, Preflight, and
 * Post Dive lists print no numbers at all. This table is written out here, apart from the
 * content, so that a range marked "manufacturer" on any other reading fails a test.
 */
const PRINTED_CELLS: readonly string[] = ["1", "2", "3C"];
function printedByTheAssemblyList(field: NumberField): { readonly min?: number; readonly max?: number } | undefined {
  if (field.role === "battery-external-volts") return { min: 7.6 };
  if (field.role !== "cell-mv" || field.cell === undefined || !PRINTED_CELLS.includes(field.cell.position)) return undefined;
  return field.cell.gas === "air" ? { min: 10, max: 14 } : { min: 50, max: 62 };
}

/** One reading, whichever list records it: the external battery, or one cell in one gas. */
function readingKey(field: NumberField): string {
  return field.cell === undefined ? String(field.role) : `${String(field.role)}:${field.cell.position}:${field.cell.gas}`;
}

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
  test("the full and short lines state the fact, the range, and where the range comes from", () => {
    expect(describeRangeFlag(flag("below", { min: 10, max: 14, origin: "manufacturer" }), "mV")).toEqual({
      severity: "alert",
      full: "Below the expected range: 10 to 14 mV, from the manufacturer's Assembly checklist. Typed values are kept as written, without rounding or conversion.",
      short: "Below the expected range (10 to 14 mV; manufacturer's Assembly checklist)",
    });
    expect(describeRangeFlag(flag("above", { min: 50, max: 62, origin: "manufacturer" }), "mV")).toEqual({
      severity: "alert",
      full: "Above the expected range: 50 to 62 mV, from the manufacturer's Assembly checklist. Typed values are kept as written, without rounding or conversion.",
      short: "Above the expected range (50 to 62 mV; manufacturer's Assembly checklist)",
    });
    expect(describeRangeFlag(flag("below", { min: 7.6, origin: "manufacturer" }), "V")).toEqual({
      severity: "alert",
      full: "Below the expected range: at least 7.6 V, from the manufacturer's Assembly checklist. Typed values are kept as written, without rounding or conversion.",
      short: "Below the expected range (at least 7.6 V; manufacturer's Assembly checklist)",
    });
  });

  test("a range this app applies says so, and names no checklist", () => {
    expect(describeRangeFlag(flag("below", { min: 10, max: 14, origin: "app" }), "mV")).toEqual({
      severity: "alert",
      full: "Below the expected range: 10 to 14 mV, applied to this reading by this app, not by the manufacturer. Typed values are kept as written, without rounding or conversion.",
      short: "Below the expected range (10 to 14 mV; applied by this app, not the manufacturer)",
    });
    // Made-up numbers: the words are also true of a range whose numbers this project chose.
    expect(describeRangeFlag(flag("above", { min: 1, max: 2, origin: "app" }), "V")).toEqual({
      severity: "alert",
      full: "Above the expected range: 1 to 2 V, applied to this reading by this app, not by the manufacturer. Typed values are kept as written, without rounding or conversion.",
      short: "Above the expected range (1 to 2 V; applied by this app, not the manufacturer)",
    });
  });

  test("a range this app applies from the Assembly checklist names that list, and says this app applies it", () => {
    expect(describeRangeFlag(flag("below", { min: 10, max: 14, origin: "app", appliedFromAssembly: true }), "mV")).toEqual({
      severity: "alert",
      full: "Below the expected range: 10 to 14 mV, from the manufacturer's Assembly checklist and applied to this Quick check reading by this app. Typed values are kept as written, without rounding or conversion.",
      short: "Below the expected range (10 to 14 mV; manufacturer's Assembly checklist, applied to the Quick check by this app)",
    });
    // `appliedFromAssembly: false` is the same as leaving it out: no list is named.
    expect(describeRangeFlag(flag("above", { max: 14, origin: "app", appliedFromAssembly: false }), "mV").full).toContain(APP);
    expect(describeRangeFlag(flag("above", { max: 14, origin: "app", appliedFromAssembly: false }), "mV").short).toContain(SHORT_APP);
  });

  test("a range with a condition states it beside the range in both the full and short lines", () => {
    expect(describeRangeFlag(flag("below", { min: 10, max: 14, origin: "manufacturer", condition: CELL_CONDITION }), "mV")).toEqual({
      severity: "alert",
      full: "Below the expected range: 10 to 14 mV (for Analytical Industries cells), from the manufacturer's Assembly checklist. Typed values are kept as written, without rounding or conversion.",
      short: "Below the expected range (10 to 14 mV; for Analytical Industries cells; manufacturer's Assembly checklist)",
    });
    expect(describeRangeFlag(flag("below", { min: 7.6, origin: "manufacturer", condition: "while the solenoid fires at Assembly step 5" }), "V")).toEqual({
      severity: "alert",
      full: "Below the expected range: at least 7.6 V (while the solenoid fires at Assembly step 5), from the manufacturer's Assembly checklist. Typed values are kept as written, without rounding or conversion.",
      short: "Below the expected range (at least 7.6 V; while the solenoid fires at Assembly step 5; manufacturer's Assembly checklist)",
    });
    expect(describeRangeFlag(flag("above", { min: 10, max: 14, origin: "app", appliedFromAssembly: true, condition: CELL_CONDITION }), "mV")).toEqual({
      severity: "alert",
      full: `Above the expected range: 10 to 14 mV (${CELL_CONDITION}), ${APPLIED}. ${RECORDED}`,
      short: `Above the expected range (10 to 14 mV; ${CELL_CONDITION}; ${SHORT_APPLIED})`,
    });
    expect(describeRangeFlag(flag("above", { min: 10, max: 14, origin: "app", condition: CELL_CONDITION }), "mV")).toEqual({
      severity: "alert",
      full: `Above the expected range: 10 to 14 mV (${CELL_CONDITION}), ${APP}. ${RECORDED}`,
      short: `Above the expected range (10 to 14 mV; ${CELL_CONDITION}; ${SHORT_APP})`,
    });
    // A range with no bound states no condition in either line.
    expect(describeRangeFlag(flag("below", { origin: "manufacturer", condition: CELL_CONDITION }), "mV").full).not.toContain("Analytical");
    expect(describeRangeFlag(flag("below", { origin: "manufacturer", condition: CELL_CONDITION }), "mV").short).not.toContain("Analytical");
  });

  test("the form no content uses today: an upper bound only", () => {
    expect(UPPER_BOUND_ONLY).toEqual({
      severity: "alert",
      full: "Above the expected range: at most 20 min, from the manufacturer's Assembly checklist. Typed values are kept as written, without rounding or conversion.",
      short: "Above the expected range (at most 20 min; manufacturer's Assembly checklist)",
    });
  });

  test("every flag is an alert, whatever its direction, its origin, its range, or its unit", () => {
    expect(MESSAGE_SEVERITIES).toContain("alert");
    const all = everyMessage();
    expect(all).toHaveLength(108);
    expect(new Set(all.map((message) => message.severity))).toEqual(new Set(["alert"]));
  });

  test("both lines are built from the same fact, the same range, and the same origin", () => {
    for (const direction of DIRECTIONS) {
      for (const { mark, phrase, shortPhrase } of MARKS) {
        for (const unit of ALL_UNITS) {
          for (const bounds of [{ min: 10, max: 14 }, { min: 7.6 }, { max: 62 }]) {
            const range: ExpectedRange = { ...bounds, ...mark };
            const stated = describeRange(range, unit);
            const fact = `${direction === "below" ? "Below" : "Above"} the expected range`;
            const message = describeRangeFlag(flag(direction, range), unit);
            expect(message.full).toBe(`${fact}: ${stated}, ${phrase}. ${RECORDED}`);
            expect(message.short).toBe(`${fact} (${stated}; ${shortPhrase})`);
          }
        }
      }
    }
  });

  test("a range this app chose is never credited to the manufacturer, a range the app applies from Assembly says so, and the reverse", () => {
    for (const message of everyMessage()) {
      const fromTheApp = message.full.includes(APP);
      const applied = message.full.includes(APPLIED);
      expect(fromTheApp && applied).toBe(false);
      // The manufacturer is credited exactly where its Assembly checklist prints the range.
      expect(message.full.includes(MANUFACTURER)).toBe(!fromTheApp);
      expect(message.short.includes(SHORT_MANUFACTURER)).toBe(!fromTheApp);
      // This app is named wherever it chose or applied the range, and nowhere else.
      expect(message.full.includes("this app")).toBe(fromTheApp || applied);
      expect(message.short.includes("this app")).toBe(fromTheApp || applied);
    }
    expect(describeRangeFlag(flag("below", { min: 1, origin: "app" }), "V").full).toContain("not by the manufacturer");
    expect(describeRangeFlag(flag("below", { min: 1, origin: "app" }), "V").short).toContain("not the manufacturer");
    expect(describeRangeFlag(flag("below", { min: 1, origin: "app", appliedFromAssembly: true }), "V").full).not.toContain("not by the manufacturer");
    expect(describeRangeFlag(flag("below", { min: 1, origin: "manufacturer" }), "V").full).not.toContain("app");
    expect(describeRangeFlag(flag("below", { min: 1, origin: "manufacturer" }), "V").short).not.toContain("app");
  });

  test("the manufacturer's range names the Assembly list that prints it, this app's own range names no list, and an applied range names the Quick check it is applied to", () => {
    for (const message of everyMessage()) {
      const fromTheApp = message.full.includes(APP);
      const applied = message.full.includes(APPLIED);
      expect(message.full.includes("the manufacturer's Assembly checklist")).toBe(!fromTheApp);
      expect(message.short.includes("manufacturer's Assembly checklist")).toBe(!fromTheApp);
      expect(/checklist/i.test(message.full)).toBe(!fromTheApp);
      expect(/checklist/i.test(message.short)).toBe(!fromTheApp);
      // The Quick check is named only by the applied range, and no line says "the checklist" or names Preflight or Post Dive.
      expect(message.full.includes("Quick check")).toBe(applied);
      expect(message.short.includes("Quick check")).toBe(applied);
      expect(message.full).not.toMatch(/Preflight|Post Dive|this checklist|the checklist/);
      expect(message.short).not.toMatch(/Preflight|Post Dive|this checklist|the checklist/);
    }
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
    const conditioned = linesOfTheContent();
    expect(conditioned.some((line) => line.includes("(for Analytical Industries cells)"))).toBe(true);
    const strings = [
      ...everyMessage().flatMap((message) => [message.full, message.short]),
      ...conditioned,
      describeRangeFlag(flag("below", { origin: "app" }), "V").full,
    ];
    for (const text of strings) {
      expect(text).not.toMatch(VERDICT);
      // "Quick check" is a list's name, not something to do.
      expect(text.replaceAll("Quick check", "")).not.toMatch(INSTRUCTION);
      expect(text).not.toMatch(/[!?]/);
    }
  });

  test("a range with no bound, which the engine never flags, gives the fact alone", () => {
    expect(describeRangeFlag(flag("below", { origin: "manufacturer" }), "mV")).toEqual({
      severity: "alert",
      full: "Below the expected range. Typed values are kept as written, without rounding or conversion.",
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

  test("the content holds eight combinations of a range and where it comes from. A new one needs its lines in section 7.1", () => {
    const stated = new Set(
      fields.map(({ range, unit }) => `${describeRange(range, unit)} (${range.origin}${range.appliedFromAssembly === true ? ", from Assembly" : ""})`),
    );
    expect([...stated].sort()).toEqual([
      "10 to 14 mV (app)",
      "10 to 14 mV (app, from Assembly)",
      "10 to 14 mV (manufacturer)",
      "50 to 62 mV (app)",
      "50 to 62 mV (app, from Assembly)",
      "50 to 62 mV (manufacturer)",
      "at least 7.6 V (app, from Assembly)",
      "at least 7.6 V (manufacturer)",
    ]);
  });

  test("every range states its condition, and the flag shows it beside the range", () => {
    for (const { checklistId, step, field, range, unit } of fields) {
      const where = `${checklistId} ${step.id} ${field.id}`;
      const condition = field.role === "battery-external-volts" ? "while the solenoid fires at Assembly step 5" : CELL_CONDITION;
      expect({ where, condition: range.condition }).toEqual({ where, condition });
      for (const direction of possibleDirections(range)) {
        const message = describeRangeFlag(flag(direction, range), unit);
        expect(message.full).toContain(`: ${describeRange(range, unit)} (${condition}), `);
        expect(message.short).toContain(`(${describeRange(range, unit)}; ${condition}; `);
      }
    }
  });

  test("no line credits a range to a list that does not print it", () => {
    // Holds for every range in the content, on every list and in both generations.
    for (const { checklistId, step, field, range, unit } of fields) {
      const where = `${checklistId} ${step.id} ${field.id}`;
      const printed = printedByTheAssemblyList(field);
      const inAssembly = checklistId.startsWith("assembly.");
      // The content says "manufacturer" exactly where the governing list is the Assembly list and
      // it prints a range for the reading. The same range on any other list is the app's, applied
      // from Assembly. A reading the Assembly list does not print has the app's own range.
      expect({ where, origin: range.origin }).toEqual({ where, origin: printed !== undefined && inAssembly ? "manufacturer" : "app" });
      expect({ where, applied: range.appliedFromAssembly === true }).toEqual({ where, applied: printed !== undefined && !inAssembly });
      for (const direction of possibleDirections(range)) {
        const { full } = describeRangeFlag(flag(direction, range), unit);
        if (printed === undefined) {
          // A range on any other reading names this app, and credits no list and no manufacturer.
          expect({ where, full }).toEqual({ where, full: expect.stringContaining(APP) as unknown });
          expect(full).not.toMatch(/checklist|from the manufacturer/i);
        } else if (inAssembly) {
          // The line names the Assembly list, and its numbers are the ones that list prints.
          expect({ where, full }).toEqual({ where, full: expect.stringContaining(`, ${MANUFACTURER}. `) as unknown });
          expect(full).not.toContain("this app");
          expect({ where, min: range.min, max: range.max }).toEqual({ where, min: printed.min, max: printed.max });
        } else {
          // Another list prints no range. The line names the Assembly list, which prints these
          // numbers, and says this app applies them.
          expect({ where, full }).toEqual({ where, full: expect.stringContaining(`, ${APPLIED}. `) as unknown });
          expect({ where, min: range.min, max: range.max }).toEqual({ where, min: printed.min, max: printed.max });
        }
      }
    }
  });

  test("the Assembly content carries every range the Assembly list prints, and another list only repeats it as applied by this app", () => {
    for (const generation of ["gen1", "gen2"]) {
      const ofGeneration = fields.filter(({ checklistId }) => checklistId.endsWith(`.${generation}`));
      const inAssembly = new Map(
        ofGeneration
          .filter(({ checklistId, range }) => checklistId.startsWith("assembly.") && range.origin === "manufacturer")
          .map(({ field, range }) => [readingKey(field), range]),
      );
      expect([...inAssembly.keys()].sort()).toEqual([
        "battery-external-volts",
        "cell-mv:1:air",
        "cell-mv:1:oxygen",
        "cell-mv:2:air",
        "cell-mv:2:oxygen",
        "cell-mv:3C:air",
        "cell-mv:3C:oxygen",
      ]);
      // No other list is marked "manufacturer". A range marked as applied from Assembly on another
      // list has the Assembly content's own numbers and condition for the same reading, and the
      // app as its origin.
      expect(ofGeneration.filter(({ checklistId, range }) => !checklistId.startsWith("assembly.") && range.origin === "manufacturer")).toEqual([]);
      const elsewhere = ofGeneration.filter(({ checklistId, range }) => !checklistId.startsWith("assembly.") && range.appliedFromAssembly === true);
      expect(elsewhere.length).toBeGreaterThan(0);
      for (const { checklistId, step, field, range } of elsewhere) {
        const where = `${checklistId} ${step.id} ${field.id}`;
        const printed = inAssembly.get(readingKey(field));
        expect({ where, range }).toEqual({ where, range: { ...printed, origin: "app", appliedFromAssembly: true } });
      }
    }
  });

  test("a Survival run names the Assembly checklist, the list that prints the number, and says this app applies it", () => {
    const survival = fields.filter(({ checklistId, range }) => checklistId.startsWith("survival.") && range.appliedFromAssembly === true);
    expect(survival.length).toBeGreaterThanOrEqual(14);
    for (const { range, unit } of survival) {
      expect(range.origin).toBe("app");
      for (const direction of possibleDirections(range)) {
        expect(describeRangeFlag(flag(direction, range), unit).full).toContain(`, ${APPLIED}. `);
      }
    }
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

  test("the content can raise fourteen lines today", () => {
    expect(linesOfTheContent()).toEqual([
      "Above the expected range: 10 to 14 mV (for Analytical Industries cells), applied to this reading by this app, not by the manufacturer. Typed values are kept as written, without rounding or conversion. | Above the expected range (10 to 14 mV; for Analytical Industries cells; applied by this app, not the manufacturer)",
      "Above the expected range: 10 to 14 mV (for Analytical Industries cells), from the manufacturer's Assembly checklist and applied to this Quick check reading by this app. Typed values are kept as written, without rounding or conversion. | Above the expected range (10 to 14 mV; for Analytical Industries cells; manufacturer's Assembly checklist, applied to the Quick check by this app)",
      "Above the expected range: 10 to 14 mV (for Analytical Industries cells), from the manufacturer's Assembly checklist. Typed values are kept as written, without rounding or conversion. | Above the expected range (10 to 14 mV; for Analytical Industries cells; manufacturer's Assembly checklist)",
      "Above the expected range: 50 to 62 mV (for Analytical Industries cells), applied to this reading by this app, not by the manufacturer. Typed values are kept as written, without rounding or conversion. | Above the expected range (50 to 62 mV; for Analytical Industries cells; applied by this app, not the manufacturer)",
      "Above the expected range: 50 to 62 mV (for Analytical Industries cells), from the manufacturer's Assembly checklist and applied to this Quick check reading by this app. Typed values are kept as written, without rounding or conversion. | Above the expected range (50 to 62 mV; for Analytical Industries cells; manufacturer's Assembly checklist, applied to the Quick check by this app)",
      "Above the expected range: 50 to 62 mV (for Analytical Industries cells), from the manufacturer's Assembly checklist. Typed values are kept as written, without rounding or conversion. | Above the expected range (50 to 62 mV; for Analytical Industries cells; manufacturer's Assembly checklist)",
      "Below the expected range: 10 to 14 mV (for Analytical Industries cells), applied to this reading by this app, not by the manufacturer. Typed values are kept as written, without rounding or conversion. | Below the expected range (10 to 14 mV; for Analytical Industries cells; applied by this app, not the manufacturer)",
      "Below the expected range: 10 to 14 mV (for Analytical Industries cells), from the manufacturer's Assembly checklist and applied to this Quick check reading by this app. Typed values are kept as written, without rounding or conversion. | Below the expected range (10 to 14 mV; for Analytical Industries cells; manufacturer's Assembly checklist, applied to the Quick check by this app)",
      "Below the expected range: 10 to 14 mV (for Analytical Industries cells), from the manufacturer's Assembly checklist. Typed values are kept as written, without rounding or conversion. | Below the expected range (10 to 14 mV; for Analytical Industries cells; manufacturer's Assembly checklist)",
      "Below the expected range: 50 to 62 mV (for Analytical Industries cells), applied to this reading by this app, not by the manufacturer. Typed values are kept as written, without rounding or conversion. | Below the expected range (50 to 62 mV; for Analytical Industries cells; applied by this app, not the manufacturer)",
      "Below the expected range: 50 to 62 mV (for Analytical Industries cells), from the manufacturer's Assembly checklist and applied to this Quick check reading by this app. Typed values are kept as written, without rounding or conversion. | Below the expected range (50 to 62 mV; for Analytical Industries cells; manufacturer's Assembly checklist, applied to the Quick check by this app)",
      "Below the expected range: 50 to 62 mV (for Analytical Industries cells), from the manufacturer's Assembly checklist. Typed values are kept as written, without rounding or conversion. | Below the expected range (50 to 62 mV; for Analytical Industries cells; manufacturer's Assembly checklist)",
      "Below the expected range: at least 7.6 V (while the solenoid fires at Assembly step 5), from the manufacturer's Assembly checklist and applied to this Quick check reading by this app. Typed values are kept as written, without rounding or conversion. | Below the expected range (at least 7.6 V; while the solenoid fires at Assembly step 5; manufacturer's Assembly checklist, applied to the Quick check by this app)",
      "Below the expected range: at least 7.6 V (while the solenoid fires at Assembly step 5), from the manufacturer's Assembly checklist. Typed values are kept as written, without rounding or conversion. | Below the expected range (at least 7.6 V; while the solenoid fires at Assembly step 5; manufacturer's Assembly checklist)",
    ]);
  });
});

describe("documentation/checklist-content.md, section 7.1", () => {
  const examples = [UPPER_BOUND_ONLY].map((message) => `${message.full} | ${message.short}`);
  const start = contentDocument.indexOf("### 7.1 Words for a value outside its expected range");
  const section = contentDocument.slice(start, contentDocument.indexOf("\n## 8. ", start));

  test("the section exists and names the module", () => {
    expect(start).toBeGreaterThan(0);
    expect(section.length).toBeGreaterThan(1000);
    expect(section).toContain("`src/engine/rangeMessages.ts`");
    expect(section).toContain("`alert`");
  });

  test("it shows every line the content can raise, and the form no content uses", () => {
    const missing = [...linesOfTheContent(), ...examples].filter((line) => !section.includes(`| ${line} |`));
    expect(missing).toEqual([]);
  });

  test("it shows every range alone", () => {
    const ranges = new Set(rangedFields().map(({ range, unit }) => describeRange(range, unit)));
    expect([...ranges].filter((range) => !section.includes(`"${range}"`))).toEqual([]);
  });

  test("its tables show each line once, as a full line beside its short line, and no line the code does not produce", () => {
    // A row of a table of lines ends with the full line and then the short line.
    const shown = section
      .split("\n")
      .filter((line) => line.startsWith("|"))
      .map((line) => line.split("|").map((cell) => cell.trim()).filter((cell) => cell !== ""))
      .filter((cells) => cells.some((cell) => /^(Below|Above) the expected range/.test(cell)))
      .map((cells) => cells.slice(-2).join(" | "));
    expect([...shown].sort()).toEqual([...linesOfTheContent(), ...examples].sort());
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
