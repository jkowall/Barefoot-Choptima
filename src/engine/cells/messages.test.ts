/**
 * Tests for the cell wording. The fixtures are test vectors from documentation/cells.md, section 6.
 */
import { describe, expect, test } from "vitest";
import type { CellPosition } from "../../checklists/types";
import {
  cellLabel,
  checkReachBar,
  describeDateCodeSuggestion,
  describeExpiry,
  describeExpiryClock,
  describeLinearityFlag,
  describeLinearityResult,
  describeMissingDates,
  describeRatioBand,
  formatCalendarDate,
  formatDeviation,
  formatPercent,
  formatYearMonth,
  REPLACE_SUSPECT_CELL,
  SLOW_RESPONSE_NOTE,
  SURFACE_CHECK_NOTE,
  THRESHOLD_NOTES,
} from "./messages";
import type { CellMessage, ExpiryMessage, LinearityReport } from "./messages";
import type { CellExpiry, ExpiryClock, ExpiryLevel, LinearityFlag, LinearityFlagKind, LinearityResult } from "./types";

const EXPECTED_AT_100 = 1 / 0.2095;
const DEFAULTS = { betweenCells: 0.03, absolute: 0.05 };

function ratios(...values: readonly (readonly [CellPosition, number])[]): LinearityResult["ratios"] {
  return values.map(([position, ratio], index) => ({ cellId: `c${(index + 1).toString()}`, position, ratio }));
}

function result(overrides: Partial<LinearityResult>): LinearityResult {
  return {
    ratios: [],
    expectedRatio: EXPECTED_AT_100,
    oxygenFraction: { value: 1, origin: "default" },
    flags: [],
    betweenCellsChecked: false,
    ...overrides,
  };
}

/** L1: three cells, no flag. */
const NO_FLAG = result({
  ratios: ratios(["1", 4.776786], ["2", 4.771186], ["3C", 4.774194]),
  medianRatio: 4.774194,
  betweenCellsChecked: true,
});

/** L2: Cell 2 low against the others. */
const OUTLIER_LOW_FLAG: LinearityFlag = { kind: "ratio-outlier", cellIds: ["c2"], direction: "low", deviation: 0.048557, threshold: 0.03 };
const OUTLIER_LOW = result({
  ratios: ratios(["1", 4.776786], ["2", 4.542373], ["3C", 4.774194]),
  medianRatio: 4.774194,
  flags: [OUTLIER_LOW_FLAG],
  betweenCellsChecked: true,
});

/** L3: every cell low against expected. */
const ALL_LOW_FLAG: LinearityFlag = { kind: "all-cells-off-expected", cellIds: [], direction: "low", deviation: 0.068473, threshold: 0.05 };
const ALL_LOW = result({
  ratios: ratios(["1", 4.446429], ["2", 4.449153], ["3C", 4.443548]),
  medianRatio: 4.446429,
  flags: [ALL_LOW_FLAG],
  betweenCellsChecked: true,
});

/** L4: two cells that disagree. */
const DISAGREE_FLAG: LinearityFlag = { kind: "cells-disagree", cellIds: ["c1", "c2"], deviation: 0.050308, threshold: 0.03 };
const DISAGREE = result({
  ratios: ratios(["1", 4.776786], ["2", 4.542373]),
  medianRatio: 4.659579,
  flags: [DISAGREE_FLAG],
});

/** L8: every cell high, and Cell 3C an outlier among them. */
const ALL_HIGH_FLAG: LinearityFlag = { kind: "all-cells-off-expected", cellIds: [], direction: "high", deviation: 0.077716, threshold: 0.05 };
const OUTLIER_HIGH_FLAG: LinearityFlag = { kind: "ratio-outlier", cellIds: ["c3"], direction: "high", deviation: 0.058171, threshold: 0.03 };
const ALL_HIGH = result({
  ratios: ratios(["1", 5.144231], ["2", 5.118182], ["3C", 5.443478]),
  medianRatio: 5.144231,
  flags: [ALL_HIGH_FLAG, OUTLIER_HIGH_FLAG],
  betweenCellsChecked: true,
});

/** L11: a single cell, low against expected. */
const SINGLE_LOW_FLAG: LinearityFlag = { kind: "ratio-off-expected", cellIds: ["c1"], direction: "low", deviation: 0.064732, threshold: 0.05 };
const SINGLE_LOW = result({ ratios: ratios(["1", 4.464286]), flags: [SINGLE_LOW_FLAG] });

/** L7: Cell 2 low on both checks. */
const OFF_EXPECTED_LOW_FLAG: LinearityFlag = { kind: "ratio-off-expected", cellIds: ["c2"], direction: "low", deviation: 0.060801, threshold: 0.05 };
const BOTH_CHECKS = result({
  ratios: ratios(["1", 4.776786], ["2", 4.483051], ["3C", 4.774194]),
  medianRatio: 4.774194,
  flags: [{ ...OUTLIER_LOW_FLAG, deviation: 0.060983 }, OFF_EXPECTED_LOW_FLAG],
  betweenCellsChecked: true,
});

/** L20: 70% oxygen, no flag. */
const SEVENTY_PERCENT = result({
  ratios: ratios(["1", 3.348214], ["2", 3.338983], ["3C", 3.346774]),
  medianRatio: 3.346774,
  expectedRatio: 0.7 / 0.2095,
  oxygenFraction: { value: 0.7, origin: "analyzed" },
  betweenCellsChecked: true,
});

const KINDS: readonly LinearityFlagKind[] = ["ratio-outlier", "ratio-off-expected", "all-cells-off-expected", "cells-disagree"];
const DIRECTIONS: readonly ("low" | "high" | undefined)[] = ["low", "high", undefined];
const POSITIONS: readonly CellPosition[] = ["1", "2", "3C", "3H"];

/** Every flag message the functions can produce: each kind, each direction, 1 to 4 cells, both oxygen origins. */
function everyFlagMessage(): { readonly label: string; readonly message: CellMessage; readonly flag: LinearityFlag }[] {
  const all: { label: string; message: CellMessage; flag: LinearityFlag }[] = [];
  for (const kind of KINDS) {
    for (const direction of DIRECTIONS) {
      for (let measured = 1; measured <= 4; measured += 1) {
        for (const oxygenFraction of [
          { value: 1, origin: "default" },
          { value: 1, origin: "analyzed" },
          { value: 0.985, origin: "analyzed" },
        ] as const) {
          const cellIds = kind === "all-cells-off-expected" ? [] : kind === "cells-disagree" ? ["c1", "c2"] : ["c1"];
          const flag: LinearityFlag = {
            kind,
            cellIds,
            ...(direction === undefined ? {} : { direction }),
            deviation: 0.0612,
            threshold: kind === "ratio-outlier" || kind === "cells-disagree" ? 0.03 : 0.05,
          };
          const whole = result({
            ratios: ratios(...POSITIONS.slice(0, measured).map((position) => [position, 4.5] as const)),
            oxygenFraction,
            expectedRatio: oxygenFraction.value / 0.2095,
            flags: [flag],
          });
          all.push({
            label: `${kind} ${direction ?? "no direction"} ${measured.toString()} cells ${oxygenFraction.origin} ${oxygenFraction.value.toString()}`,
            message: describeLinearityFlag(flag, whole),
            flag,
          });
        }
      }
    }
  }
  return all;
}

const EXPIRY_LEVELS: readonly ExpiryLevel[] = ["none", "within-60-days", "within-30-days", "within-7-days", "expired", "unknown"];
const EXPIRY_CLOCKS: readonly ExpiryClock[] = ["unpackaged-12-months", "label-do-not-use-after", "manufacture-16-months"];

function everyExpiryMessage(): ExpiryMessage[] {
  const all: ExpiryMessage[] = [];
  for (const level of EXPIRY_LEVELS) {
    for (const clock of EXPIRY_CLOCKS) {
      all.push(
        describeExpiry(
          { expiresOn: "2026-03-10", clock, estimated: clock === "manufacture-16-months", missing: ["unpackagedOn", "doNotUseAfter", "manufactureMonth"] },
          level,
        ),
      );
    }
    all.push(describeExpiry({ estimated: false, missing: ["unpackagedOn", "doNotUseAfter", "manufactureMonth"] }, level));
  }
  return all;
}

function reportStrings(report: LinearityReport): string[] {
  return [
    report.headline,
    ...report.summary,
    ...report.notes,
    ...report.flags.flatMap((flag) => [flag.headline, flag.detail, flag.action, ...flag.causes]),
  ];
}

/** Every string this module can show, for the rules that apply to all of them. */
function everyString(): string[] {
  const reports = [NO_FLAG, OUTLIER_LOW, ALL_LOW, DISAGREE, ALL_HIGH, SINGLE_LOW, BOTH_CHECKS, SEVENTY_PERCENT, result({})].flatMap((value) => [
    describeLinearityResult(value),
    describeLinearityResult(value, { thresholds: DEFAULTS, notMeasured: ["3H"], resolution: 0.0574 }),
    describeLinearityResult(value, { resolution: Number.POSITIVE_INFINITY }),
  ]);
  return [
    ...reports.flatMap(reportStrings),
    ...everyFlagMessage().flatMap(({ message }) => [message.headline, message.detail, message.action, ...message.causes]),
    ...everyExpiryMessage().flatMap((message) => [message.headline, message.detail, message.basis, message.action, ...message.missing]),
    ...EXPIRY_CLOCKS.map(describeExpiryClock),
    describeDateCodeSuggestion("2026-12"),
    describeRatioBand(1, DEFAULTS),
    describeRatioBand(0.985, { betweenCells: 0.025, absolute: 0.04 }),
    REPLACE_SUSPECT_CELL,
    SLOW_RESPONSE_NOTE,
    SURFACE_CHECK_NOTE,
    THRESHOLD_NOTES.betweenCells,
    THRESHOLD_NOTES.absolute,
  ].filter((text) => text !== "");
}

describe("rules for every string", () => {
  const strings = everyString();

  test("the sweep covers a meaningful number of strings", () => {
    expect(strings.length).toBeGreaterThan(400);
    expect(new Set(strings).size).toBeGreaterThan(80);
  });

  test("nothing is called good, passed, OK, or safe, and no verdict word appears", () => {
    const banned = /\b(good|pass|passed|passes|ok|okay|safe|healthy|fine|normal|clean|ready|verified|fit to dive|safe to dive)\b/i;
    for (const text of strings) expect(text).not.toMatch(banned);
  });

  test("no dash characters and no exclamation marks", () => {
    for (const text of strings) expect(text).not.toMatch(/[\u2010-\u2015\u2212!]/);
  });

  test("every sentence line ends with a period, except headlines", () => {
    const headlines = new Set([...everyExpiryMessage().map((message) => message.headline), "Not checked"]);
    for (const text of strings) {
      if (headlines.has(text) || /^(Possible |No flag up to |[0-9]+ possible )/.test(text)) continue;
      expect({ text, endsWithPeriod: text.endsWith(".") }).toEqual({ text, endsWithPeriod: true });
    }
  });

  test("no leftover template text", () => {
    for (const text of strings) {
      expect(text).not.toMatch(/undefined|NaN|\$\{|null| {2}/);
      expect(text.trim()).toBe(text);
    }
  });
});

describe("linearity flags", () => {
  const messages = everyFlagMessage();

  test.each(messages)("$label: says possible, shows its threshold, lists causes, repeats the rule", ({ message, flag }) => {
    expect(message.headline.startsWith("Possible ")).toBe(true);
    expect(message.detail).toContain(`Threshold: ${formatPercent(flag.threshold)}.`);
    expect(message.detail).toContain(formatDeviation(flag.deviation));
    expect(message.causes.length).toBeGreaterThanOrEqual(2);
    expect(new Set(message.causes).size).toBe(message.causes.length);
    expect(message.action.endsWith(REPLACE_SUSPECT_CELL)).toBe(true);
  });

  test("an outlier that reads low names the cell first and the readings after", () => {
    expect(describeLinearityFlag(OUTLIER_LOW_FLAG, OUTLIER_LOW)).toEqual({
      headline: "Possible cell problem: Cell 2",
      detail:
        "Cell 2 rose less from air to oxygen than the other cells. Its oxygen-to-air ratio is 4.9% below the median. Threshold: 3%.",
      causes: [
        "The cell's output is limited in oxygen, from age or current limiting.",
        "A reading had not settled when you recorded it.",
        "Moisture on the cell face.",
        "A typing error in one of this cell's readings.",
      ],
      action: "Check the typed readings against the handset. Take both readings again. Replace a suspect cell before diving.",
    });
  });

  test("an outlier that reads high says the other cells may be the ones that are limited", () => {
    const message = describeLinearityFlag(OUTLIER_HIGH_FLAG, ALL_HIGH);
    expect(message.headline).toBe("Possible cell problem: Cell 3C");
    expect(message.detail).toBe(
      "Cell 3C rose more from air to oxygen than the other cells. Its oxygen-to-air ratio is 5.9% above the median. Threshold: 3%.",
    );
    expect(message.causes).toEqual([
      "This cell read low in air, from moisture on the cell face or a reading that had not settled.",
      "The other cells are limited in oxygen. Cells that fail together make the remaining cell stand out.",
      "A typing error in one of this cell's readings.",
    ]);
    expect(message.action).toContain("If the result repeats, suspect the other cells too.");
  });

  test("every cell low points at the flush and the gas first, then at the cells", () => {
    expect(describeLinearityFlag(ALL_LOW_FLAG, ALL_LOW)).toEqual({
      headline: "Possible flush, gas, or cell problem: all cells below expected",
      detail:
        "Every measured cell rose less from air to oxygen than 100% oxygen predicts. The median oxygen-to-air ratio is 6.9% below the expected ratio. Threshold: 5%.",
      causes: [
        "The oxygen flush was incomplete.",
        "The oxygen content is below the 100% the check assumed.",
        "The readings had not settled, or the temperature changed between them.",
        "Every cell's output is limited in oxygen. Cells of the same age can fail together.",
      ],
      action:
        "Flush with oxygen again until the readings stop moving. Check the oxygen analysis. Record the readings again. If the result repeats, treat every cell as suspect. Replace a suspect cell before diving.",
    });
  });

  test("every cell high points at humid air first", () => {
    const message = describeLinearityFlag(ALL_HIGH_FLAG, ALL_HIGH);
    expect(message.headline).toBe("Possible humidity, flush, or cell problem: all cells above expected");
    expect(message.causes[0]).toBe("Humid air lowered the air readings. Cylinder oxygen is dry.");
    expect(message.detail).toContain("is 7.8% above the expected ratio. Threshold: 5%.");
    expect(message.action).toContain("If the result repeats, treat every cell as suspect.");
  });

  test("the oxygen cause names the analyzed value, and offers the high side only when it can apply", () => {
    const analyzed = { ...ALL_LOW, oxygenFraction: { value: 0.985, origin: "analyzed" } as const };
    expect(describeLinearityFlag(ALL_LOW_FLAG, analyzed).causes[1]).toBe("The oxygen content is below the 98.5% recorded.");
    expect(describeLinearityFlag(ALL_LOW_FLAG, analyzed).detail).toContain("than 98.5% oxygen predicts");

    const high = { ...ALL_HIGH, oxygenFraction: { value: 0.985, origin: "analyzed" } as const };
    expect(describeLinearityFlag(ALL_HIGH_FLAG, high).causes[1]).toBe("The oxygen content is above the 98.5% recorded.");
    const full = { ...ALL_HIGH, oxygenFraction: { value: 1, origin: "analyzed" } as const };
    expect(describeLinearityFlag(ALL_HIGH_FLAG, full).causes.join(" ")).not.toContain("oxygen content");
    expect(describeLinearityFlag(ALL_HIGH_FLAG, ALL_HIGH).causes.join(" ")).not.toContain("oxygen content");
  });

  test("two cells that disagree are both named, and neither is singled out", () => {
    expect(describeLinearityFlag(DISAGREE_FLAG, DISAGREE)).toEqual({
      headline: "Possible cell problem: Cell 1 or Cell 2",
      detail: "Cell 1 and Cell 2 differ by 5.1% in their oxygen-to-air ratios. Threshold: 3%. Two cells cannot show which one is off.",
      causes: [
        "One cell's output is limited in oxygen, from age or current limiting.",
        "A reading had not settled when you recorded it.",
        "Moisture on a cell face.",
        "A typing error in one of the readings.",
      ],
      action:
        "Check the typed readings against the handset. Take both readings again. Treat both cells as suspect until a repeat settles it. Replace a suspect cell before diving.",
    });
  });

  test("a single measured cell cannot be told apart from the flush or the gas, and the message says so", () => {
    const message = describeLinearityFlag(SINGLE_LOW_FLAG, SINGLE_LOW);
    expect(message.headline).toBe("Possible cell, flush, or gas problem: Cell 1");
    expect(message.detail).toBe(
      "Cell 1 rose less from air to oxygen than 100% oxygen predicts. Its oxygen-to-air ratio is 6.5% below the expected ratio. Threshold: 5%. No other cell was measured, so the cell cannot be told apart from the flush or the gas.",
    );
    expect(message.causes.slice(0, 3)).toEqual([
      "The oxygen flush was incomplete.",
      "The oxygen content is below the 100% the check assumed.",
      "The cell's output is limited in oxygen, from age or current limiting.",
    ]);
  });

  test("a cell off expected among other cells is described as a cell problem", () => {
    const message = describeLinearityFlag(OFF_EXPECTED_LOW_FLAG, BOTH_CHECKS);
    expect(message.headline).toBe("Possible cell problem: Cell 2");
    expect(message.detail).toBe(
      "Cell 2 rose less from air to oxygen than 100% oxygen predicts. Its oxygen-to-air ratio is 6.1% below the expected ratio. Threshold: 5%.",
    );
    expect(message.causes[0]).toBe("The cell's output is limited in oxygen, from age or current limiting.");
  });

  test("a flag whose cell is not among the ratios still reads as a sentence", () => {
    const orphan: LinearityFlag = { ...OUTLIER_LOW_FLAG, cellIds: ["gone"] };
    expect(describeLinearityFlag(orphan, OUTLIER_LOW).headline).toBe("Possible cell problem: A cell");
    const pair: LinearityFlag = { ...DISAGREE_FLAG, cellIds: ["gone", "c1"] };
    const message = describeLinearityFlag(pair, DISAGREE);
    expect(message.headline).toBe("Possible cell problem: one of two cells");
    expect(message.detail.startsWith("The two cells differ by 5.1%")).toBe(true);
  });

  test("a flag with no direction does not claim one", () => {
    const flag: LinearityFlag = { kind: "ratio-outlier", cellIds: ["c2"], deviation: 0.05, threshold: 0.03 };
    expect(describeLinearityFlag(flag, OUTLIER_LOW).detail).toBe(
      "Cell 2 rose by a different amount from air to oxygen than the other cells. Its oxygen-to-air ratio is 5.0% away from the median. Threshold: 3%.",
    );
  });

  test("cells are named in position order whatever order the ids come in", () => {
    const flag: LinearityFlag = { ...DISAGREE_FLAG, cellIds: ["c2", "c1"] };
    expect(describeLinearityFlag(flag, DISAGREE).headline).toBe("Possible cell problem: Cell 1 or Cell 2");
  });
});

describe("linearity results", () => {
  test("no flag reads 'No flag up to 1.0 bar' and carries the standing note", () => {
    const report = describeLinearityResult(NO_FLAG, { thresholds: DEFAULTS });
    expect(report).toEqual({
      headline: "No flag up to 1.0 bar",
      summary: [
        "Cells measured: Cell 1, Cell 2, and Cell 3C.",
        "No oxygen analysis was recorded in this run. The check assumed 100% oxygen.",
        "Each cell was compared with the other cells and with the expected ratio.",
        "Thresholds: 3% between cells, 5% against the expected ratio.",
      ],
      flags: [],
      notes: [SURFACE_CHECK_NOTE],
    });
  });

  test("the standing note says what a surface check cannot show", () => {
    expect(SURFACE_CHECK_NOTE).toContain("Surface readings cannot rule out a current-limited cell.");
    expect(SURFACE_CHECK_NOTE).toContain("1.0 bar");
  });

  test.each([NO_FLAG, OUTLIER_LOW, ALL_LOW, DISAGREE, ALL_HIGH, SINGLE_LOW, BOTH_CHECKS, SEVENTY_PERCENT, result({})])(
    "every result ends with the standing note (%#)",
    (value) => {
      expect(describeLinearityResult(value).notes.at(-1)).toBe(SURFACE_CHECK_NOTE);
    },
  );

  test("nothing measured reads 'Not checked', never 'No flag'", () => {
    const report = describeLinearityResult(result({}), { notMeasured: ["2", "1"] });
    expect(report.headline).toBe("Not checked");
    expect(report.summary).toEqual([
      "No cell has both an air reading and an oxygen reading in this run.",
      "Not measured: Cell 1 and Cell 2. A cell needs an air reading and an oxygen reading, both above zero.",
    ]);
    expect(report.flags).toEqual([]);
    expect(reportStrings(report).join(" ")).not.toContain("No flag");
  });

  test("flags are counted in the headline and described in order", () => {
    const one = describeLinearityResult(OUTLIER_LOW);
    expect(one.headline).toBe("1 possible problem flagged");
    expect(one.flags).toEqual([describeLinearityFlag(OUTLIER_LOW_FLAG, OUTLIER_LOW)]);

    const two = describeLinearityResult(ALL_HIGH);
    expect(two.headline).toBe("2 possible problems flagged");
    expect(two.flags.map((flag) => flag.headline)).toEqual([
      "Possible humidity, flush, or cell problem: all cells above expected",
      "Possible cell problem: Cell 3C",
    ]);
    expect(reportStrings(two).join(" ")).not.toContain("No flag");
  });

  test("an analyzed oxygen value is shown, and the scope line matches the number of cells", () => {
    const analyzed = describeLinearityResult({ ...NO_FLAG, oxygenFraction: { value: 0.985, origin: "analyzed" } });
    expect(analyzed.headline).toBe("No flag up to 1.0 bar");
    expect(analyzed.summary[1]).toBe("Oxygen used for the check: 98.5%, as analyzed in this run.");

    expect(describeLinearityResult(DISAGREE).summary).toContain(
      "Two cells were measured. They were compared with each other and with the expected ratio. Two cells cannot show which one is off.",
    );
    expect(describeLinearityResult(SINGLE_LOW).summary).toContain("One cell was measured. It was compared with the expected ratio only.");
  });

  test("cells that could not be measured are listed, and a measured cell is never listed as not measured", () => {
    const report = describeLinearityResult(NO_FLAG, { notMeasured: ["3H", "1"] });
    expect(report.summary[1]).toBe("Not measured: Cell 3H. A cell needs an air reading and an oxygen reading, both above zero.");
  });

  test("the reach is never overstated when the oxygen is weak", () => {
    const report = describeLinearityResult(SEVENTY_PERCENT);
    expect(report.headline).toBe("No flag up to 0.7 bar");
    expect(report.notes).toEqual(["The oxygen was 70%, so this check reaches about 0.7 bar at sea level.", SURFACE_CHECK_NOTE]);
    expect(checkReachBar(1)).toBe("1.0");
    expect(checkReachBar(0.985)).toBe("1.0");
    expect(checkReachBar(0.95)).toBe("1.0");
    expect(checkReachBar(0.949)).toBe("0.9");
    expect(checkReachBar(0.9)).toBe("0.9");
    expect(checkReachBar(0.89)).toBe("0.8");
    expect(checkReachBar(0.7)).toBe("0.7");
  });

  test("coarse readings get a note only when they are coarser than the between-cell threshold", () => {
    const coarse = describeLinearityResult(NO_FLAG, { thresholds: DEFAULTS, resolution: 0.057319 });
    expect(coarse.notes).toEqual([
      "The readings as typed are coarse. Rounding alone can move a ratio by up to 5.8%, which is more than the 3% threshold. It can raise a flag or hide one. Record tenths of a millivolt if the handset shows them.",
      SURFACE_CHECK_NOTE,
    ]);
    expect(describeLinearityResult(NO_FLAG, { thresholds: DEFAULTS, resolution: 0.005423 }).notes).toEqual([SURFACE_CHECK_NOTE]);
    expect(describeLinearityResult(NO_FLAG, { thresholds: DEFAULTS, resolution: 0.03 }).notes).toEqual([SURFACE_CHECK_NOTE]);
    // With no thresholds given, the note uses the threshold on a between-cell flag, then the default.
    const wide = { ...OUTLIER_LOW, flags: [{ ...OUTLIER_LOW_FLAG, threshold: 0.06 }] };
    expect(describeLinearityResult(wide, { resolution: 0.057319 }).notes).toEqual([SURFACE_CHECK_NOTE]);
    expect(describeLinearityResult(NO_FLAG, { resolution: 0.057319 }).notes).toHaveLength(2);
    expect(describeLinearityResult(NO_FLAG, { resolution: Number.POSITIVE_INFINITY }).notes[0]).toContain("move a ratio by any amount");
  });

  test("the chart band caption shows the expected ratio and the threshold", () => {
    expect(describeRatioBand(1, DEFAULTS)).toBe(
      "Band: the expected oxygen-to-air ratio for 100% oxygen (4.77), plus or minus 5%. A point outside the band is a possible problem. A point inside it is not a verdict on the cell.",
    );
    expect(describeRatioBand(0.985, DEFAULTS)).toContain("for 98.5% oxygen (4.70)");
  });
});

describe("expiry", () => {
  const dated: CellExpiry = { expiresOn: "2026-03-10", clock: "unpackaged-12-months", estimated: false, missing: ["doNotUseAfter", "manufactureMonth"] };

  test("each level has its own headline and action", () => {
    expect(describeExpiry(dated, "none")).toEqual({
      headline: "Expires Mar 10, 2026",
      detail: "Expires on Mar 10, 2026.",
      basis: "Basis: 12 months from the day the cell left its packaging.",
      missing: ["Not entered: the do-not-use-after date on the cell label.", "Not entered: the manufacture month."],
      action: "",
    });
    expect(describeExpiry(dated, "within-60-days")).toMatchObject({ headline: "Expires within 60 days", action: "Plan the replacement." });
    expect(describeExpiry(dated, "within-30-days")).toMatchObject({ headline: "Expires within 30 days", action: "Order a replacement cell." });
    expect(describeExpiry(dated, "within-7-days")).toMatchObject({ headline: "Expires within 7 days", action: "Get the replacement cell now." });
    expect(describeExpiry(dated, "expired")).toMatchObject({
      headline: "Expired",
      detail: "Expired on Mar 10, 2026.",
      action: "Replace this cell before diving.",
    });
  });

  test("an estimated date is called an estimate", () => {
    const estimated: CellExpiry = { expiresOn: "2026-05-01", clock: "manufacture-16-months", estimated: true, missing: ["unpackagedOn", "doNotUseAfter"] };
    const message = describeExpiry(estimated, "within-30-days");
    expect(message.detail).toBe("Expires on May 1, 2026. This date is an estimate.");
    expect(message.basis).toBe(
      "Basis: 16 months from the manufacture month, counted from the first day of that month. This is an estimate. The label date was not entered.",
    );
    expect(message.missing).toEqual([
      "Not entered: the day the cell left its packaging. The 12 months of use count from that day.",
      "Not entered: the do-not-use-after date on the cell label.",
    ]);
  });

  test("the label clock has its own basis line", () => {
    expect(describeExpiryClock("label-do-not-use-after")).toBe("Basis: the do-not-use-after date on the cell label.");
  });

  test("no date is 'Expiry unknown' at every level, so a cell with no date never shows time left", () => {
    const none: CellExpiry = { estimated: false, missing: ["unpackagedOn", "doNotUseAfter", "manufactureMonth"] };
    for (const level of EXPIRY_LEVELS) {
      const message = describeExpiry(none, level);
      expect(message.headline).toBe("Expiry unknown");
      expect(message.detail).toBe("");
      expect(message.basis).toBe("");
      expect(message.missing).toHaveLength(3);
      expect(message.action).toBe("Enter the dates from the cell label and the day you opened the package.");
    }
    expect(describeExpiry(dated, "unknown").headline).toBe("Expiry unknown");
  });

  test("missing dates keep the order given", () => {
    expect(describeMissingDates([])).toEqual([]);
    expect(describeMissingDates(["manufactureMonth", "unpackagedOn"])).toEqual([
      "Not entered: the manufacture month.",
      "Not entered: the day the cell left its packaging. The 12 months of use count from that day.",
    ]);
  });

  test("a date code suggestion sends the diver to the label", () => {
    expect(describeDateCodeSuggestion("2026-12")).toBe(
      "The serial suggests a manufacture month of Dec 2026. Confirm it against the cell label. The label is the authority.",
    );
  });
});

describe("formatting", () => {
  test("dates read the American way and are never shifted by a time zone", () => {
    expect(formatCalendarDate("2026-03-10")).toBe("Mar 10, 2026");
    expect(formatCalendarDate("2026-01-01")).toBe("Jan 1, 2026");
    expect(formatCalendarDate("2026-12-31")).toBe("Dec 31, 2026");
    expect(formatCalendarDate("2026-13-01")).toBe("2026-13-01");
    expect(formatCalendarDate("March 2026")).toBe("March 2026");
    expect(formatYearMonth("2026-05")).toBe("May 2026");
    expect(formatYearMonth("2026-00")).toBe("2026-00");
    expect(formatYearMonth("soon")).toBe("soon");
  });

  test("percentages are not padded, and thresholds show as set", () => {
    expect(formatPercent(0.03)).toBe("3%");
    expect(formatPercent(0.05)).toBe("5%");
    expect(formatPercent(0.025)).toBe("2.5%");
    expect(formatPercent(0.985)).toBe("98.5%");
    expect(formatPercent(1)).toBe("100%");
    expect(formatPercent(0.7)).toBe("70%");
  });

  test("a flagged deviation rounds up, so it never displays at or below its threshold", () => {
    expect(formatDeviation(0.0301)).toBe("3.1%");
    expect(formatDeviation(0.030095)).toBe("3.1%");
    expect(formatDeviation(0.049)).toBe("4.9%");
    expect(formatDeviation(0.048557)).toBe("4.9%");
    expect(formatDeviation(0.05)).toBe("5.0%");
    expect(formatDeviation(0.0500001)).toBe("5.1%");
    expect(formatDeviation(0.14)).toBe("14.0%");
  });

  test("cell labels use the position names on the unit", () => {
    expect(POSITIONS.map(cellLabel)).toEqual(["Cell 1", "Cell 2", "Cell 3C", "Cell 3H"]);
  });
});
