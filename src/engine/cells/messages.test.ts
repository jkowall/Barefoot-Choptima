/**
 * Tests for the cell wording. The fixtures are test vectors from documentation/cells.md, section 6.
 */
import { describe, expect, test } from "vitest";
import type { CellPosition } from "../../checklists/types";
import {
  CAUSES_TITLE,
  cellLabel,
  checkReachBar,
  describeCellCheck,
  describeDateCodeSuggestion,
  describeExpiry,
  describeLinearityFlag,
  describeLinearityResult,
  describeRatioBand,
  formatCalendarDate,
  formatDeviation,
  formatPercent,
  formatPercentBelowFull,
  formatYearMonth,
  MESSAGE_SEVERITIES,
  POSITION_NOT_CHECKED,
  REPLACEMENT_RULE_NOTE,
  SLOW_RESPONSE_NOTE,
  SURFACE_CHECK_NOTE,
  SUSPECT_CELL_NOTE,
  THRESHOLD_NOTES,
} from "./messages";
import { oxygenFraction } from "./linearity";
import type { CellMessage, ExpiryMessage, LinearityReport, MessageSeverity, Notice } from "./messages";
import type {
  CellExpiry,
  CellStatus,
  ExpiryClock,
  ExpiryLevel,
  LinearityFlag,
  LinearityFlagKind,
  LinearityResult,
} from "./types";

const EXPECTED_AT_100 = 1 / 0.2095;
const DEFAULTS = { betweenCells: 0.03, absolute: 0.05 };
const REPLACE_SUSPECT_CELL = "Replace a suspect cell before diving.";
/** Said once, where the flush or the gas is among the candidates. It gives no procedure. */
const CALIBRATION_NOTE =
  "If calibration was done on this flush or with this gas, that calibration can be affected as well; if calibration was only confirmed from an earlier run, its inputs are not recorded here.";
const CAUSES_TITLE_TEXT = "Possible causes, in order to check";
const CHECK_TYPED_CONTROLLER = "Check the typed readings against the controller handset.";

/** Ratios for registered cells: ids c1 to c4 at positions 1, 2, 3C, 3H. */
function ratios(...values: readonly (readonly [CellPosition, number])[]): LinearityResult["ratios"] {
  const ids: Readonly<Record<CellPosition, string>> = { "1": "c1", "2": "c2", "3C": "c3", "3H": "c4" };
  return values.map(([position, ratio]) => ({ cellId: ids[position], position, ratio }));
}

function result(overrides: Partial<LinearityResult>): LinearityResult {
  return {
    ratios: [],
    notMeasured: [],
    thresholds: DEFAULTS,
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
  resolution: 0.005423,
  medianRatio: 4.774194,
  betweenCellsChecked: true,
});

/** L2: Cell 2 low against the others. */
const OUTLIER_LOW_FLAG: LinearityFlag = { kind: "ratio-outlier", positions: ["2"], direction: "low", deviation: 0.048557, threshold: 0.03 };
const OUTLIER_LOW = result({
  ratios: ratios(["1", 4.776786], ["2", 4.542373], ["3C", 4.774194]),
  resolution: 0.005423,
  medianRatio: 4.774194,
  flags: [OUTLIER_LOW_FLAG],
  betweenCellsChecked: true,
});

/** L3: every cell low against expected. */
const ALL_LOW_FLAG: LinearityFlag = { kind: "all-cells-off-expected", positions: [], direction: "low", deviation: 0.068473, threshold: 0.05 };
const ALL_LOW = result({
  ratios: ratios(["1", 4.446429], ["2", 4.449153], ["3C", 4.443548]),
  resolution: 0.005493,
  medianRatio: 4.446429,
  flags: [ALL_LOW_FLAG],
  betweenCellsChecked: true,
});

/** L4: two cells that disagree. */
const DISAGREE_FLAG: LinearityFlag = { kind: "cells-disagree", positions: ["1", "2"], deviation: 0.050308, threshold: 0.03 };
const DISAGREE = result({
  ratios: ratios(["1", 4.776786], ["2", 4.542373]),
  resolution: 0.005423,
  medianRatio: 4.659579,
  flags: [DISAGREE_FLAG],
});

/** L8: every cell high, and Cell 3C an outlier among them. */
const ALL_HIGH_FLAG: LinearityFlag = { kind: "all-cells-off-expected", positions: [], direction: "high", deviation: 0.077716, threshold: 0.05 };
const OUTLIER_HIGH_FLAG: LinearityFlag = { kind: "ratio-outlier", positions: ["3C"], direction: "high", deviation: 0.058171, threshold: 0.03 };
const ALL_HIGH = result({
  ratios: ratios(["1", 5.144231], ["2", 5.118182], ["3C", 5.443478]),
  resolution: 0.00577,
  medianRatio: 5.144231,
  flags: [ALL_HIGH_FLAG, OUTLIER_HIGH_FLAG],
  betweenCellsChecked: true,
});

/** L11: a single cell, low against expected. */
const SINGLE_LOW_FLAG: LinearityFlag = { kind: "ratio-off-expected", positions: ["1"], direction: "low", deviation: 0.064732, threshold: 0.05 };
const SINGLE_LOW = result({ ratios: ratios(["1", 4.464286]), resolution: 0.005489, flags: [SINGLE_LOW_FLAG] });

/** L7: Cell 2 low on both checks. */
const OFF_EXPECTED_LOW_FLAG: LinearityFlag = { kind: "ratio-off-expected", positions: ["2"], direction: "low", deviation: 0.060801, threshold: 0.05 };
const BOTH_CHECKS = result({
  ratios: ratios(["1", 4.776786], ["2", 4.483051], ["3C", 4.774194]),
  resolution: 0.005423,
  medianRatio: 4.774194,
  flags: [{ ...OUTLIER_LOW_FLAG, deviation: 0.060983 }, OFF_EXPECTED_LOW_FLAG],
  betweenCellsChecked: true,
});

/** L16: whole millivolts. The flag comes from rounding alone. */
const WHOLE_MILLIVOLTS = result({
  ratios: ratios(["1", 4.909091], ["2", 4.666667], ["3C", 4.916667]),
  resolution: 0.057319,
  medianRatio: 4.909091,
  flags: [{ kind: "ratio-outlier", positions: ["2"], direction: "low", deviation: 0.049383, threshold: 0.03 }],
  betweenCellsChecked: true,
});

/** L20: 70% oxygen, no flag. */
const SEVENTY_PERCENT = result({
  ratios: ratios(["1", 3.348214], ["2", 3.338983], ["3C", 3.346774]),
  resolution: 0.005824,
  medianRatio: 3.346774,
  expectedRatio: 0.7 / 0.2095,
  oxygenFraction: { value: 0.7, origin: "analyzed" },
  betweenCellsChecked: true,
});

/** Weaker oxygen that rounds the reach down: 98.5% (a note), 95% (a note), and 94.9% (a caution). No flag. */
const NINETY_EIGHT_AND_A_HALF = { ...NO_FLAG, expectedRatio: 0.985 / 0.2095, oxygenFraction: { value: 0.985, origin: "analyzed" } } as const;
const NINETY_FIVE = { ...NO_FLAG, expectedRatio: 0.95 / 0.2095, oxygenFraction: { value: 0.95, origin: "analyzed" } } as const;
const JUST_UNDER_NINETY_FIVE = { ...NO_FLAG, expectedRatio: 0.949 / 0.2095, oxygenFraction: { value: 0.949, origin: "analyzed" } } as const;

/** L24: no cell is registered, so no ratio carries a cell id. Same readings as L2. */
const UNREGISTERED = result({
  ratios: [
    { position: "1", ratio: 4.776786 },
    { position: "2", ratio: 4.542373 },
    { position: "3C", ratio: 4.774194 },
  ],
  resolution: 0.005423,
  medianRatio: 4.774194,
  flags: [OUTLIER_LOW_FLAG],
  betweenCellsChecked: true,
});

/** L25: a cell was registered in position 2 between the two readings, so position 2 is not measured. */
const REGISTERED_BETWEEN = result({
  ratios: ratios(["1", 4.776786], ["3C", 4.774194]),
  notMeasured: ["2"],
  resolution: 0.005423,
  medianRatio: 4.77549,
});

const NOTHING_MEASURED = result({});

const EVERY_RESULT: readonly LinearityResult[] = [
  NO_FLAG,
  OUTLIER_LOW,
  ALL_LOW,
  DISAGREE,
  ALL_HIGH,
  SINGLE_LOW,
  BOTH_CHECKS,
  WHOLE_MILLIVOLTS,
  SEVENTY_PERCENT,
  NINETY_EIGHT_AND_A_HALF,
  NINETY_FIVE,
  JUST_UNDER_NINETY_FIVE,
  UNREGISTERED,
  REGISTERED_BETWEEN,
  NOTHING_MEASURED,
];

const KINDS: readonly LinearityFlagKind[] = ["ratio-outlier", "ratio-off-expected", "all-cells-off-expected", "cells-disagree"];
const DIRECTIONS: readonly ("low" | "high" | undefined)[] = ["low", "high", undefined];
const POSITIONS: readonly CellPosition[] = ["1", "2", "3C", "3H"];

/** Every flag message the functions can produce: each kind, each direction, 1 to 4 cells, both oxygen origins. */
function everyFlagMessage(): { readonly label: string; readonly message: CellMessage; readonly flag: LinearityFlag; readonly measured: number }[] {
  const all: { label: string; message: CellMessage; flag: LinearityFlag; measured: number }[] = [];
  for (const kind of KINDS) {
    for (const direction of DIRECTIONS) {
      for (let measured = 1; measured <= 4; measured += 1) {
        for (const oxygenFraction of [
          { value: 1, origin: "default" },
          { value: 1, origin: "analyzed" },
          { value: 0.985, origin: "analyzed" },
        ] as const) {
          const positions: CellPosition[] = kind === "all-cells-off-expected" ? [] : kind === "cells-disagree" ? ["1", "2"] : ["1"];
          const flag: LinearityFlag = {
            kind,
            positions,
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
            measured,
          });
        }
      }
    }
  }
  return all;
}

const EXPIRY_LEVELS: readonly ExpiryLevel[] = ["none", "within-60-days", "within-30-days", "within-7-days", "expired", "unknown"];
const EXPIRY_CLOCKS: readonly ExpiryClock[] = ["unpackaged-12-months", "label-do-not-use-after", "manufacture-16-months"];

const CELL_STATUSES: readonly CellStatus[] = ["in-service", "spare", "retired"];

function everyExpiryMessage(): ExpiryMessage[] {
  const all: ExpiryMessage[] = [];
  for (const level of EXPIRY_LEVELS) {
    for (const status of CELL_STATUSES) {
      for (const clock of EXPIRY_CLOCKS) {
        all.push(
          describeExpiry(
            { expiresOn: "2026-03-10", clock, estimated: clock === "manufacture-16-months", missing: ["unpackagedOn", "doNotUseAfter", "manufactureMonth"] },
            level,
            status,
          ),
        );
      }
      all.push(describeExpiry({ estimated: false, missing: ["unpackagedOn", "doNotUseAfter", "manufactureMonth"] }, level, status));
    }
  }
  return all;
}

function reportStrings(report: LinearityReport): string[] {
  return [
    report.headline,
    ...report.summary,
    ...report.notes.map((note) => note.text),
    ...report.flags.flatMap((flag) => [flag.headline, flag.detail, flag.action, flag.causesTitle, ...flag.causes]),
  ];
}

function everyReport(): LinearityReport[] {
  return EVERY_RESULT.flatMap((value) => [
    describeLinearityResult(value),
    describeLinearityResult({ ...value, notMeasured: ["3H"], resolution: 0.0574 }),
    describeLinearityResult({ ...value, resolution: Number.POSITIVE_INFINITY }),
  ]);
}

/** Every standing line a screen can show as its own message. */
function everyNotice(): Notice[] {
  return [
    REPLACEMENT_RULE_NOTE,
    SLOW_RESPONSE_NOTE,
    SUSPECT_CELL_NOTE,
    SURFACE_CHECK_NOTE,
    THRESHOLD_NOTES.betweenCells,
    THRESHOLD_NOTES.absolute,
    describeDateCodeSuggestion("2026-12"),
    describeRatioBand(1, DEFAULTS),
    describeRatioBand(0.985, { betweenCells: 0.025, absolute: 0.04 }),
    ...everyReport().flatMap((report) => report.notes),
    ...EVERY_RESULT.flatMap((value) =>
      POSITIONS.flatMap((position) => {
        const line = describeCellCheck(value, position);
        return line.kind === "flags" ? [] : [line.notice];
      }),
    ),
  ];
}

/** Every string this module can show, for the rules that apply to all of them. */
function everyString(): string[] {
  return [
    ...everyReport().flatMap(reportStrings),
    ...everyFlagMessage().flatMap(({ message }) => [message.headline, message.detail, message.action, message.causesTitle, ...message.causes]),
    ...everyExpiryMessage().flatMap((message) => [message.headline, message.detail, message.basis, message.action, ...message.missing]),
    ...everyNotice().map((notice) => notice.text),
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
    const headlines = new Set([...everyExpiryMessage().map((message) => message.headline), "Not checked", CAUSES_TITLE]);
    for (const text of strings) {
      if (headlines.has(text) || /^(Possible |No flag up to |No flag for Cell \S+ up to |[0-9]+ possible )/.test(text)) continue;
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

describe("severity", () => {
  test("the type has exactly three values, and none means good, confirmed, or passed", () => {
    // Fails to compile when a value is added to or removed from the type.
    const exhaustive: Readonly<Record<MessageSeverity, true>> = { alert: true, caution: true, note: true };
    expect(Object.keys(exhaustive).sort()).toEqual(["alert", "caution", "note"]);
    expect(MESSAGE_SEVERITIES).toEqual(["alert", "caution", "note"]);
  });

  test("every message this module returns carries one of the three", () => {
    const severities = [
      ...everyFlagMessage().map(({ message }) => message.severity),
      ...everyExpiryMessage().map((message) => message.severity),
      ...everyReport().flatMap((report) => [report.severity, ...report.flags.map((flag) => flag.severity)]),
      ...everyNotice().map((notice) => notice.severity),
    ];
    expect(severities.length).toBeGreaterThan(300);
    for (const severity of severities) expect(MESSAGE_SEVERITIES).toContain(severity);
  });

  test.each(everyFlagMessage())("$label is an alert", ({ message }) => {
    expect(message.severity).toBe("alert");
  });

  test("a result with a flag is an alert, and each flag in it is an alert", () => {
    for (const value of [OUTLIER_LOW, ALL_LOW, DISAGREE, ALL_HIGH, SINGLE_LOW, BOTH_CHECKS, WHOLE_MILLIVOLTS, UNREGISTERED]) {
      const report = describeLinearityResult(value);
      expect(report.severity).toBe("alert");
      expect(report.flags.map((flag) => flag.severity)).toEqual(report.flags.map(() => "alert"));
    }
  });

  test("a result with no flag is a note", () => {
    expect(describeLinearityResult(NO_FLAG).severity).toBe("note");
    expect(describeLinearityResult(SEVENTY_PERCENT).severity).toBe("note");
  });

  test("a recorded reading that could not be measured makes an unflagged result a caution", () => {
    expect(describeLinearityResult({ ...NOTHING_MEASURED, notMeasured: ["1", "2"] })).toMatchObject({
      severity: "caution",
      headline: "Not checked",
    });
    expect(describeLinearityResult(REGISTERED_BETWEEN)).toMatchObject({
      severity: "caution",
      headline: "No flag up to 1.0 bar (100% oxygen assumed)",
    });
    // No cell reading in the run at all: nothing went unchecked.
    expect(describeLinearityResult(NOTHING_MEASURED)).toMatchObject({ severity: "note", headline: "Not checked" });
    // A flag outranks it.
    expect(describeLinearityResult({ ...OUTLIER_LOW, notMeasured: ["3H"] }).severity).toBe("alert");
  });

  test("the coarse-readings note and the short-reach note are cautions, and the standing note is a note", () => {
    expect(describeLinearityResult(WHOLE_MILLIVOLTS).notes.map((note) => note.severity)).toEqual(["caution", "note"]);
    expect(describeLinearityResult(SEVENTY_PERCENT).notes.map((note) => note.severity)).toEqual(["caution", "note"]);
    expect(describeLinearityResult(NO_FLAG).notes).toEqual([SURFACE_CHECK_NOTE]);
    expect(SURFACE_CHECK_NOTE.severity).toBe("note");
  });

  test("each expiry level has its severity", () => {
    const dated: CellExpiry = { expiresOn: "2026-03-10", clock: "label-do-not-use-after", estimated: false, missing: [] };
    const expected: Readonly<Record<ExpiryLevel, MessageSeverity>> = {
      expired: "alert",
      "within-7-days": "caution",
      "within-30-days": "caution",
      "within-60-days": "caution",
      none: "note",
      unknown: "caution",
    };
    for (const level of EXPIRY_LEVELS) expect({ level, severity: describeExpiry(dated, level).severity }).toEqual({ level, severity: expected[level] });
    // A spare with a known date reads as a cell in service does, because a spare can be installed.
    for (const level of EXPIRY_LEVELS.filter((value) => value !== "unknown")) {
      expect(describeExpiry(dated, level, "in-service").severity).toBe(expected[level]);
      expect(describeExpiry(dated, level, "spare").severity).toBe(expected[level]);
    }
    expect(describeExpiry(dated, "expired", "spare").severity).toBe("alert");
  });

  test("a retired cell's expiry is a note with no action line, and status changes nothing else", () => {
    const dated: CellExpiry = { expiresOn: "2026-03-10", clock: "label-do-not-use-after", estimated: false, missing: ["unpackagedOn"] };
    const none: CellExpiry = { estimated: false, missing: ["unpackagedOn", "doNotUseAfter", "manufactureMonth"] };
    for (const expiry of [dated, none]) {
      for (const level of EXPIRY_LEVELS) {
        const inService = describeExpiry(expiry, level, "in-service");
        // A spare differs from a cell in service by its severity at most. Every word is the same.
        expect({ ...describeExpiry(expiry, level, "spare"), severity: inService.severity }).toEqual(inService);
        // A retired cell differs by its severity and its action line, and by nothing else: the
        // headline, the date, the basis, and the missing-date lines are the same.
        const retired = describeExpiry(expiry, level, "retired");
        expect({ level, severity: retired.severity, action: retired.action }).toEqual({ level, severity: "note", action: "" });
        expect({ ...retired, severity: inService.severity, action: inService.action }).toEqual(inService);
      }
    }
    // The action lines a retired cell does not get are still there for a cell that can be dived.
    expect(describeExpiry(dated, "expired", "in-service").action).toBe("Replace this cell before diving.");
    expect(describeExpiry(dated, "expired", "spare").action).toBe("Replace this cell before diving.");
    expect(describeExpiry(none, "unknown", "spare").action).toBe("Enter the dates from the cell label and the day you opened the package.");
    expect(describeExpiry(dated, "expired", "retired")).toEqual({
      severity: "note",
      headline: "Expired",
      detail: "Expired on Mar 10, 2026.",
      basis: "Basis: the do-not-use-after date on the cell label (a month-only label is due on the first day of that month).",
      missing: ["Not entered: the day the cell left its packaging. The 12 months of use count from that day."],
      action: "",
    });
    expect(describeExpiry(dated, "within-7-days", "retired")).toMatchObject({ severity: "note", headline: "Expires within 7 days", detail: "Expires on Mar 10, 2026.", action: "" });
    expect(describeExpiry(none, "unknown", "retired")).toMatchObject({ severity: "note", headline: "Expiry unknown", detail: "", basis: "", action: "" });
    expect(describeExpiry(none, "unknown", "retired").missing).toHaveLength(3);
  });

  test("an unknown expiry is a caution for a cell in service and a note for one that is not", () => {
    const none: CellExpiry = { estimated: false, missing: ["unpackagedOn", "doNotUseAfter", "manufactureMonth"] };
    for (const level of EXPIRY_LEVELS) {
      expect(describeExpiry(none, level).severity).toBe("caution");
      expect(describeExpiry(none, level, "in-service").severity).toBe("caution");
      expect(describeExpiry(none, level, "spare").severity).toBe("note");
      expect(describeExpiry(none, level, "retired").severity).toBe("note");
    }
  });

  test("a cell the diver marked suspect is an alert and repeats the rule", () => {
    expect(SUSPECT_CELL_NOTE).toEqual({
      severity: "alert",
      text: "This cell is marked suspect. Replace a suspect cell before diving.",
    });
  });

  test("a slow mark relays the diver's mark and the manual's rule, and gives no verdict of its own", () => {
    expect(SLOW_RESPONSE_NOTE).toEqual({
      severity: "alert",
      text: "You marked a cell slow to respond. The manufacturer's manual says to replace a cell that responds to PPO2 changes more slowly than the other cells.",
    });
    const [mark, rule, ...rest] = SLOW_RESPONSE_NOTE.text.split(/(?<=\.) /);
    expect(rest).toEqual([]);
    // The first sentence is the diver's own observation, and the second is the manual's rule in
    // the manual's scope: slow to respond to PPO2 changes, compared with the other cells.
    expect(mark).toMatch(/^You marked /);
    expect(rule).toMatch(/^The manufacturer's manual says /);
    expect(rule).toContain("PPO2 changes");
    expect(rule).toContain("than the other cells");
    // No verdict: the cell is not called suspect, failed, or bad, and the "before diving" of the
    // rule for a suspect cell is not attached to it.
    expect(SLOW_RESPONSE_NOTE.text).not.toMatch(/\b(suspect|fail(?:ed|ing|s)?|bad|faulty|worn|unfit|before diving|do not dive)\b/i);
    expect(SLOW_RESPONSE_NOTE.text).not.toContain(REPLACE_SUSPECT_CELL);
  });

  test("the rule on its own is a caution, and the suggestion, the thresholds, and the chart caption are notes", () => {
    expect(REPLACEMENT_RULE_NOTE).toEqual({ severity: "caution", text: REPLACE_SUSPECT_CELL });
    expect(describeDateCodeSuggestion("2026-12").severity).toBe("note");
    expect(THRESHOLD_NOTES.betweenCells.severity).toBe("note");
    expect(THRESHOLD_NOTES.absolute.severity).toBe("note");
    expect(describeRatioBand(1, DEFAULTS).severity).toBe("note");
  });
});

describe("linearity flags", () => {
  const messages = everyFlagMessage();

  test.each(messages)("$label: says possible, shows its threshold, lists causes, repeats the rule", ({ message, flag }) => {
    expect(message.headline.startsWith("Possible ")).toBe(true);
    expect(message.causesTitle).toBe(CAUSES_TITLE_TEXT);
    expect(message.causesTitle).toBe(CAUSES_TITLE);
    expect(message.detail).toContain(`Threshold: ${formatPercent(flag.threshold)}.`);
    expect(message.detail).toContain(formatDeviation(flag.deviation));
    expect(message.causes.length).toBeGreaterThanOrEqual(2);
    expect(new Set(message.causes).size).toBe(message.causes.length);
    expect(message.action.endsWith(REPLACE_SUSPECT_CELL)).toBe(true);
  });

  test.each(messages)("$label: no cause read alone states a condition as fact", ({ message }) => {
    for (const cause of message.causes) {
      const [phrase, ...general] = cause.split(/(?<=\.) /);
      if (phrase === undefined) throw new Error("an empty cause");
      // The cause is a noun phrase: it opens with an article or a bare noun, never with a
      // subject such as "The cell" or "This cell" that a verb then makes a finding about.
      expect({ cause, opening: /^(A|An|Moisture|Humid air|Oxygen content|Readings recorded) /.test(phrase) }).toEqual({ cause, opening: true });
      // No finite verb about the diver's cell, gas, or readings in the phrase itself. The one
      // allowed past form sits inside a relative clause that describes a reading.
      const withoutClause = phrase.replace(/ (before|that) (it|they) had(?: not)? settled| that had not settled/g, "");
      expect({ cause, verb: /\b(is|are|was|were|has|have|had|read|reads|lowered|built|changed|failed)\b/.test(withoutClause) }).toEqual({ cause, verb: false });
      // A second sentence is a general statement, never about this cell or this run.
      for (const sentence of general) {
        expect({ cause, sentence: /\b(this|your|you|the cell's)\b/i.test(sentence) }).toEqual({ cause, sentence: false });
      }
    }
  });

  test.each(messages)("$label: the action prescribes no corrective procedure, and says calibration can be affected only where the flush or gas is a candidate", ({ message, flag, measured }) => {
    // The action sends the diver to the training and the manual, and names no step to perform.
    expect(message.action).not.toMatch(/\b(Flush with oxygen again|Calibrate again|Take both readings again|Record the oxygen readings? again|Take the air readings again|treat every cell as suspect)\b/);
    expect(message.action).toContain("using your training and the manufacturer's manual");
    // The calibration sentence belongs to the flags whose candidates include the flush or the gas.
    // The flush and the gas are candidates for a flag on the whole set, and for one cell with no other to compare with.
    const flushOrGasIsACandidate = flag.kind === "all-cells-off-expected" || (flag.kind === "ratio-off-expected" && measured === 1);
    expect({ flag: flag.kind, measured, said: message.action.includes(CALIBRATION_NOTE) }).toEqual({ flag: flag.kind, measured, said: flushOrGasIsACandidate });
    expect({ flag: flag.kind, measured, candidate: message.causes.some((cause) => cause === "An incomplete oxygen flush.") }).toEqual({
      flag: flag.kind,
      measured,
      candidate: flushOrGasIsACandidate && flag.direction !== "high",
    });
  });

  test("an outlier that reads low names the cell first and the readings after", () => {
    expect(describeLinearityFlag(OUTLIER_LOW_FLAG, OUTLIER_LOW)).toEqual({
      severity: "alert",
      headline: "Possible cell problem: Cell 2",
      detail:
        "Cell 2 has an oxygen-to-air ratio lower than the median of the measured cells (4.9% below the median). Threshold: 3%.",
      causesTitle: "Possible causes, in order to check",
      causes: [
        "A limit on the cell's output in oxygen, from age or current limiting.",
        "A reading recorded before it had settled.",
        "Moisture on the cell face.",
        "A typing error in one of this cell's readings.",
      ],
      action:
        "Check the typed readings against the controller handset. Assess the discrepancy using your training and the manufacturer's manual. Replace a suspect cell before diving.",
    });
  });

  test("the wording is the same with no registered cells, because flags name positions", () => {
    expect(describeLinearityFlag(OUTLIER_LOW_FLAG, UNREGISTERED)).toEqual(describeLinearityFlag(OUTLIER_LOW_FLAG, OUTLIER_LOW));
    expect(describeLinearityResult(UNREGISTERED)).toEqual(describeLinearityResult(OUTLIER_LOW));
  });

  test("an outlier that reads high says the other measured cells may be the ones that are limited", () => {
    const message = describeLinearityFlag(OUTLIER_HIGH_FLAG, ALL_HIGH);
    expect(message.headline).toBe("Possible cell problem: Cell 3C");
    expect(message.detail).toBe(
      "Cell 3C has an oxygen-to-air ratio higher than the median of the measured cells (5.9% above the median). Threshold: 3%.",
    );
    expect(message.causes).toEqual([
      "A low reading from this cell in air, from moisture on the cell face or a reading that had not settled.",
      "A limit on the other measured cells' output in oxygen. When most measured cells fall by a similar amount together, an unaffected cell can stand out above the median.",
      "A typing error in one of this cell's readings.",
    ]);
    expect(message.action).toBe(
      "Check the typed readings against the controller handset. Assess the discrepancy using your training and the manufacturer's manual, including the other measured cells. Replace a suspect cell before diving.",
    );
  });

  test("every cell low points at the flush and the gas first, then at the cells, and says calibration can be affected without prescribing a procedure", () => {
    expect(describeLinearityFlag(ALL_LOW_FLAG, ALL_LOW)).toEqual({
      severity: "alert",
      headline: "Possible flush, gas, or cell problem: all measured cells below expected",
      detail:
        "Every measured cell has an oxygen-to-air ratio lower than the expected ratio for the assumed 100% oxygen fraction. The median oxygen-to-air ratio is 6.9% below the expected ratio. Threshold: 5%.",
      causesTitle: "Possible causes, in order to check",
      causes: [
        "An incomplete oxygen flush.",
        "Oxygen content below the 100% assumed by the check.",
        "Readings recorded before they had settled, or a change of temperature between them.",
        "A limit on every measured cell's output in oxygen. Cells of the same age can fail together.",
      ],
      action: `${CHECK_TYPED_CONTROLLER} Review the oxygen analysis. ${CALIBRATION_NOTE} Assess the measured cells, flush, and gas using your training and the manufacturer's manual. Replace a suspect cell before diving.`,
    });
  });

  test("every cell high points at humid air first, and says calibration can be affected without prescribing a procedure", () => {
    const message = describeLinearityFlag(ALL_HIGH_FLAG, ALL_HIGH);
    expect(message.headline).toBe("Possible humidity, flush, or cell problem: all measured cells above expected");
    expect(message.causes[0]).toBe(
      "Humid air during the air readings. Water vapor lowers readings in air compared with drier gas during the oxygen readings (cylinder oxygen is dry, though residual moisture can remain in the canister or loop).",
    );
    expect(message.detail).toContain("is 7.8% above the expected ratio. Threshold: 5%.");
    expect(message.causes).toEqual([
      "Humid air during the air readings. Water vapor lowers readings in air compared with drier gas during the oxygen readings (cylinder oxygen is dry, though residual moisture can remain in the canister or loop).",
      "Moisture on the cell faces during the air readings.",
      "A build-up of pressure in the head during the oxygen flush.",
      "Readings recorded before they had settled, or a change of temperature between them.",
    ]);
    // No analyzed value below 100%, so there is no analysis to review.
    expect(message.action).toBe(
      `${CHECK_TYPED_CONTROLLER} ${CALIBRATION_NOTE} Assess the measured cells, flush, and gas using your training and the manufacturer's manual. Replace a suspect cell before diving.`,
    );
  });

  test("the oxygen cause names the analyzed value, and offers the high side only when it can apply", () => {
    const analyzed = { ...ALL_LOW, oxygenFraction: { value: 0.985, origin: "analyzed" } as const };
    expect(describeLinearityFlag(ALL_LOW_FLAG, analyzed).causes[1]).toBe("Oxygen content below the 98.5% used by the check from the run's analysis.");
    expect(describeLinearityFlag(ALL_LOW_FLAG, analyzed).detail).toContain("than the expected ratio for the 98.5% oxygen fraction used for the check");
    expect(describeLinearityFlag(ALL_LOW_FLAG, analyzed).action).toContain("Review the oxygen analysis.");
    // An analyzed 100% is labeled as analyzed. The assumed 100% says it was assumed.
    const analyzedFull = { ...ALL_LOW, oxygenFraction: { value: 1, origin: "analyzed" } as const };
    expect(describeLinearityFlag(ALL_LOW_FLAG, analyzedFull).causes[1]).toBe("Oxygen content below the 100% used by the check (from the run's analysis).");
    expect(describeLinearityFlag(ALL_LOW_FLAG, ALL_LOW).causes[1]).toBe("Oxygen content below the 100% assumed by the check.");

    const high = { ...ALL_HIGH, oxygenFraction: { value: 0.985, origin: "analyzed" } as const };
    expect(describeLinearityFlag(ALL_HIGH_FLAG, high).causes[1]).toBe("Oxygen content above the 98.5% used by the check from the run's analysis.");
    expect(describeLinearityFlag(ALL_HIGH_FLAG, high).action).toContain("Review the oxygen analysis.");
    const full = { ...ALL_HIGH, oxygenFraction: { value: 1, origin: "analyzed" } as const };
    expect(describeLinearityFlag(ALL_HIGH_FLAG, full).causes.join(" ")).not.toContain("Oxygen content");
    expect(describeLinearityFlag(ALL_HIGH_FLAG, ALL_HIGH).causes.join(" ")).not.toContain("Oxygen content");
    // With nothing to review on the high side at 100%, the action does not send the diver to the analysis.
    expect(describeLinearityFlag(ALL_HIGH_FLAG, full).action).not.toContain("Review the oxygen analysis.");
  });

  test("two cells that disagree are both named, and neither is singled out", () => {
    expect(describeLinearityFlag(DISAGREE_FLAG, DISAGREE)).toEqual({
      severity: "alert",
      headline: "Possible cell problem: Cell 1 or Cell 2",
      detail: "Cell 1 and Cell 2 differ by 5.1% in their oxygen-to-air ratios. Threshold: 3%. Two cells cannot show which one is off.",
      causesTitle: "Possible causes, in order to check",
      causes: [
        "A limit on one cell's output in oxygen, from age or current limiting.",
        "A reading recorded before it had settled.",
        "Moisture on a cell face.",
        "A typing error in one of the readings.",
      ],
      action: `${CHECK_TYPED_CONTROLLER} Two cells cannot identify which cell is off; treat both measured cells as suspect and assess the discrepancy using your training and the manufacturer's manual. Replace a suspect cell before diving.`,
    });
  });

  test("a single measured cell cannot be told apart from the flush or the gas, and the message says so", () => {
    const message = describeLinearityFlag(SINGLE_LOW_FLAG, SINGLE_LOW);
    expect(message.headline).toBe("Possible cell, flush, or gas problem: Cell 1");
    expect(message.detail).toBe(
      "Cell 1 has an oxygen-to-air ratio lower than the expected ratio for the assumed 100% oxygen fraction (6.5% below the expected ratio). Threshold: 5%. No other cell was measured, so the cell cannot be told apart from the flush or the gas.",
    );
    expect(message.causes.slice(0, 3)).toEqual([
      "An incomplete oxygen flush.",
      "Oxygen content below the 100% assumed by the check.",
      "A limit on the cell's output in oxygen, from age or current limiting.",
    ]);
    expect(message.action).toBe(
      `${CHECK_TYPED_CONTROLLER} Review the oxygen analysis. ${CALIBRATION_NOTE} Assess the reading, flush, and gas using your training and the manufacturer's manual. Replace a suspect cell before diving.`,
    );
  });

  test("a cell off expected among other cells is described as a cell problem", () => {
    const message = describeLinearityFlag(OFF_EXPECTED_LOW_FLAG, BOTH_CHECKS);
    expect(message.headline).toBe("Possible cell problem: Cell 2");
    expect(message.detail).toBe(
      "Cell 2 has an oxygen-to-air ratio lower than the expected ratio for the assumed 100% oxygen fraction (6.1% below the expected ratio). Threshold: 5%.",
    );
    expect(message.causes[0]).toBe("A limit on the cell's output in oxygen, from age or current limiting.");
    // Other cells were measured, so the flush and the gas are not candidates and calibration is not mentioned.
    expect(message.action).not.toContain("calibration");
  });

  test("a flag that names no position, or one of a pair, still reads as a sentence", () => {
    const orphan: LinearityFlag = { ...OUTLIER_LOW_FLAG, positions: [] };
    expect(describeLinearityFlag(orphan, OUTLIER_LOW).headline).toBe("Possible cell problem: A cell");
    const pair: LinearityFlag = { ...DISAGREE_FLAG, positions: ["1"] };
    const message = describeLinearityFlag(pair, DISAGREE);
    expect(message.headline).toBe("Possible cell problem: one of two cells");
    expect(message.detail.startsWith("The two cells differ by 5.1%")).toBe(true);
  });

  test("a flag with no direction does not claim one, and no flag detail claims a pair rose", () => {
    const flag: LinearityFlag = { kind: "ratio-outlier", positions: ["2"], deviation: 0.05, threshold: 0.03 };
    expect(describeLinearityFlag(flag, OUTLIER_LOW).detail).toBe(
      "Cell 2 has an oxygen-to-air ratio different from the median of the measured cells (5.0% away from the median). Threshold: 3%.",
    );
    for (const { message } of messages) {
      expect(message.detail).not.toMatch(/\brose\b/i);
    }
  });

  test("cells are named in position order whatever order the positions come in", () => {
    const flag: LinearityFlag = { ...DISAGREE_FLAG, positions: ["2", "1"] };
    expect(describeLinearityFlag(flag, DISAGREE).headline).toBe("Possible cell problem: Cell 1 or Cell 2");
  });
});

describe("linearity results", () => {
  test("no flag reads 'No flag up to 1.0 bar (100% oxygen assumed)' when assumed, shows the thresholds, and carries the standing note", () => {
    expect(describeLinearityResult(NO_FLAG)).toEqual({
      severity: "note",
      headline: "No flag up to 1.0 bar (100% oxygen assumed)",
      summary: [
        "Cells measured: Cell 1, Cell 2, and Cell 3C.",
        "No oxygen analysis was recorded in this run. The check assumed 100% oxygen.",
        "Each measured cell was compared with the median of the measured cells and with the expected ratio.",
        "Thresholds: 3% between cells, 5% against the expected ratio.",
      ],
      flags: [],
      notes: [SURFACE_CHECK_NOTE],
    });
  });

  test("the thresholds shown are the ones the check ran with", () => {
    const report = describeLinearityResult({ ...NO_FLAG, thresholds: { betweenCells: 0.025, absolute: 0.04 } });
    expect(report.summary.at(-1)).toBe("Thresholds: 2.5% between cells, 4% against the expected ratio.");
  });

  test("the standing note says what a surface check cannot show", () => {
    expect(SURFACE_CHECK_NOTE.text).toContain("Surface readings cannot rule out a current-limited cell.");
    expect(SURFACE_CHECK_NOTE.text).toContain("1.0 bar");
  });

  test.each(EVERY_RESULT)("every result ends with the standing note (%#)", (value) => {
    expect(describeLinearityResult(value).notes.at(-1)).toBe(SURFACE_CHECK_NOTE);
  });

  test("nothing measured reads 'Not checked', never 'No flag'", () => {
    const report = describeLinearityResult({ ...NOTHING_MEASURED, notMeasured: ["2", "1"] });
    expect(report.headline).toBe("Not checked");
    expect(report.summary).toEqual([
      "No cell position has a usable, comparable air and oxygen reading pair in this run.",
      "Not measured: Cell 1 and Cell 2. A cell needs an air reading and an oxygen reading, both above zero and both from the same cell.",
    ]);
    expect(report.flags).toEqual([]);
    expect(reportStrings(report).join(" ")).not.toContain("No flag");
    expect(describeLinearityResult(NOTHING_MEASURED).summary).toEqual(["No cell position has a usable, comparable air and oxygen reading pair in this run."]);
  });

  test("flags are counted in the headline and described in order", () => {
    const one = describeLinearityResult(OUTLIER_LOW);
    expect(one.headline).toBe("1 possible problem flagged");
    expect(one.flags).toEqual([describeLinearityFlag(OUTLIER_LOW_FLAG, OUTLIER_LOW)]);

    const two = describeLinearityResult(ALL_HIGH);
    expect(two.headline).toBe("2 possible problems flagged");
    expect(two.flags.map((flag) => flag.headline)).toEqual([
      "Possible humidity, flush, or cell problem: all measured cells above expected",
      "Possible cell problem: Cell 3C",
    ]);
    expect(reportStrings(two).join(" ")).not.toContain("No flag");
  });

  test("an analyzed oxygen value is shown, and the scope line matches the number of cells", () => {
    const analyzed = describeLinearityResult({ ...NO_FLAG, oxygenFraction: { value: 0.985, origin: "analyzed" } });
    // 98.5% oxygen reaches 0.985 bar at most. The headline rounds down to a tenth, so it never reads 1.0.
    expect(analyzed.headline).toBe("No flag up to 0.9 bar");
    expect(analyzed.summary[1]).toBe("Oxygen fraction used for the check: 98.5%, from the run's analysis.");
    const analyzedFull = describeLinearityResult({ ...NO_FLAG, oxygenFraction: { value: 1, origin: "analyzed" } });
    expect(analyzedFull.headline).toBe("No flag up to 1.0 bar");
    expect(analyzedFull.summary[1]).toBe("Oxygen fraction used for the check: 100%, from the run's analysis.");

    expect(describeLinearityResult(DISAGREE).summary).toContain(
      "Two cells were measured. They were compared with each other and with the expected ratio. Two cells cannot show which one is off.",
    );
    expect(describeLinearityResult(SINGLE_LOW).summary).toContain("One cell was measured. It was compared with the expected ratio only.");
  });

  test("a position that could not be measured is listed, and a measured one never is", () => {
    const report = describeLinearityResult(REGISTERED_BETWEEN);
    expect(report.headline).toBe("No flag up to 1.0 bar (100% oxygen assumed)");
    expect(report.summary.slice(0, 2)).toEqual([
      "Cells measured: Cell 1 and Cell 3C.",
      "Not measured: Cell 2. A cell needs an air reading and an oxygen reading, both above zero and both from the same cell.",
    ]);
    const overlapping = describeLinearityResult({ ...NO_FLAG, notMeasured: ["3H", "1"] });
    expect(overlapping.summary[1]).toBe(
      "Not measured: Cell 3H. A cell needs an air reading and an oxygen reading, both above zero and both from the same cell.",
    );
  });

  test("the reach is never overstated when the oxygen is weak", () => {
    const report = describeLinearityResult(SEVENTY_PERCENT);
    expect(report.headline).toBe("No flag up to 0.7 bar");
    expect(report.notes).toEqual([
      {
        severity: "caution",
        text: "The check used 70% oxygen (below 95%), so its nominal sea-level figure is shown rounded down to 0.7 bar. The actual oxygen pressure at the cells depends on the air pressure and is lower at altitude.",
      },
      SURFACE_CHECK_NOTE,
    ]);
  });

  // Changed on purpose in the second wording pass (owner's decision, 20 December 2026): the reach
  // rounds down to a tenth of a bar. It used to round to the nearest tenth, so 98.5% read "1.0".
  test("the reach rounds down to a tenth of a bar, and reads 1.0 only at 100% oxygen", () => {
    expect(checkReachBar(1)).toBe("1.0");
    expect(checkReachBar(0.999)).toBe("0.9");
    expect(checkReachBar(0.985)).toBe("0.9");
    expect(checkReachBar(0.95)).toBe("0.9");
    expect(checkReachBar(0.949)).toBe("0.9");
    expect(checkReachBar(0.9)).toBe("0.9");
    expect(checkReachBar(0.89)).toBe("0.8");
    expect(checkReachBar(0.7)).toBe("0.7");
    // A fraction typed in tenths is not pushed down a step by floating-point error.
    for (const tenth of [1, 2, 3, 4, 5, 6, 7, 8, 9]) expect(checkReachBar(tenth / 10)).toBe((tenth / 10).toFixed(1));
    // Outside 0 to 1 is held to the ends.
    expect(checkReachBar(1.2)).toBe("1.0");
    expect(checkReachBar(-0.1)).toBe("0.0");
  });

  test("the reach is never overstated: the figure never exceeds the oxygen fraction, and the headline reads 1.0 only at 100%", () => {
    for (let thousandths = 0; thousandths <= 1000; thousandths += 1) {
      const fraction = thousandths / 1000;
      expect({ fraction, ok: Number(checkReachBar(fraction)) <= fraction + 1e-9 }).toEqual({ fraction, ok: true });
      // It is the largest tenth that does not exceed the fraction.
      expect({ fraction, ok: fraction - Number(checkReachBar(fraction)) < 0.1 + 1e-9 }).toEqual({ fraction, ok: true });
    }
    for (const fraction of [0.999, 0.985, 0.97, 0.95, 0.949, 0.9, 0.7]) {
      const report = describeLinearityResult({ ...NO_FLAG, oxygenFraction: { value: fraction, origin: "analyzed" } });
      expect(report.headline).toBe(`No flag up to ${checkReachBar(fraction)} bar`);
      expect(report.headline).not.toBe("No flag up to 1.0 bar");
    }
    expect(describeLinearityResult({ ...NO_FLAG, oxygenFraction: { value: 1, origin: "analyzed" } }).headline).toBe("No flag up to 1.0 bar");
    expect(describeLinearityResult({ ...NO_FLAG, oxygenFraction: { value: 1, origin: "default" } }).headline).toBe(
      "No flag up to 1.0 bar (100% oxygen assumed)",
    );
  });

  test("between 95% and 100% oxygen a note explains the rounding, and below 95% a caution explains the rounding and altitude", () => {
    const withOxygen = (value: number) => describeLinearityResult({ ...NO_FLAG, oxygenFraction: { value, origin: "analyzed" } });
    // 100%: nothing to explain.
    expect(withOxygen(1).notes).toEqual([SURFACE_CHECK_NOTE]);
    // 95% up to, not including, 100%: a note. The headline is lower than the oxygen fraction suggests.
    expect(withOxygen(0.985).notes).toEqual([
      {
        severity: "note",
        text: "The check used 98.5% oxygen, so its nominal sea-level figure is shown rounded down to 0.9 bar. The actual oxygen pressure at the cells depends on the air pressure and is lower at altitude.",
      },
      SURFACE_CHECK_NOTE,
    ]);
    expect(withOxygen(0.95).notes[0]).toEqual({
      severity: "note",
      text: "The check used 95% oxygen, so its nominal sea-level figure is shown rounded down to 0.9 bar. The actual oxygen pressure at the cells depends on the air pressure and is lower at altitude.",
    });
    // Below 95%: a caution, stating downward rounding rather than "at most" the floored figure.
    expect(withOxygen(0.949).notes[0]).toEqual({
      severity: "caution",
      text: "The check used 94.9% oxygen (below 95%), so its nominal sea-level figure is shown rounded down to 0.9 bar. The actual oxygen pressure at the cells depends on the air pressure and is lower at altitude.",
    });
    expect(withOxygen(0.94).notes[0]?.text).not.toContain("at most");
    expect(withOxygen(0.9).notes[0]?.severity).toBe("caution");
    expect(withOxygen(0.7).notes[0]?.severity).toBe("caution");
    // Neither changes the severity of a result with no flag: it stays a note.
    for (const value of [1, 0.985, 0.95, 0.949, 0.7]) expect(withOxygen(value).severity).toBe("note");
  });

  test("coarse readings get a note when rounding alone could raise a flag", () => {
    expect(describeLinearityResult(WHOLE_MILLIVOLTS).notes).toEqual([
      {
        severity: "caution",
        text: "The readings as typed are coarse. Rounding alone can move a cell's ratio by up to 5.8%, and the gap between two cells by twice that. At these thresholds that can raise a flag or hide one. Type the decimal when the display shows one. Where the controller's millivolt screen shows decimals and its calibration screen shows whole millivolts, read the millivolt screen; cell 3H is read on the HUD side when a millivolt display is fitted.",
      },
      SURFACE_CHECK_NOTE,
    ]);
    // Tenths of a millivolt: 0.005423. Twice that is far below 3%.
    expect(describeLinearityResult(NO_FLAG).notes).toEqual([SURFACE_CHECK_NOTE]);
  });

  test("the note compares twice the resolution with the between-cell threshold", () => {
    // Air in tenths with oxygen in whole millivolts (11.2 and 54): 0.013785. Twice that is 0.02757, below 3%.
    expect(describeLinearityResult({ ...NO_FLAG, resolution: 0.013785 }).notes).toEqual([SURFACE_CHECK_NOTE]);
    // The same precision at the low end of both ranges (10.0 and 50): 0.015075. Twice that is above 3%.
    expect(describeLinearityResult({ ...NO_FLAG, resolution: 0.015075 }).notes[0]?.text).toContain(
      "Rounding alone can move a cell's ratio by up to 1.6%, and the gap between two cells by twice that.",
    );
    // Exactly half the threshold is not above it.
    expect(describeLinearityResult({ ...NO_FLAG, resolution: 0.015 }).notes).toEqual([SURFACE_CHECK_NOTE]);
    // A tighter between-cell setting brings the mixed case over the line.
    const tight = { ...NO_FLAG, resolution: 0.013785, thresholds: { betweenCells: 0.025, absolute: 0.05 } };
    expect(describeLinearityResult(tight).notes).toHaveLength(2);
  });

  test("the note also appears when the resolution is above the absolute threshold", () => {
    const wide = { betweenCells: 0.1, absolute: 0.04 };
    // Twice 0.045 is 0.09, under the 0.1 between-cell setting. 0.045 alone is above the 0.04 absolute setting.
    expect(describeLinearityResult({ ...NO_FLAG, resolution: 0.045, thresholds: wide }).notes).toHaveLength(2);
    expect(describeLinearityResult({ ...NO_FLAG, resolution: 0.04, thresholds: wide }).notes).toEqual([SURFACE_CHECK_NOTE]);
    // With both settings wide, whole millivolts raise no note.
    expect(describeLinearityResult({ ...WHOLE_MILLIVOLTS, thresholds: { betweenCells: 0.12, absolute: 0.06 } }).notes).toEqual([
      SURFACE_CHECK_NOTE,
    ]);
  });

  test("a resolution with no bound, or none at all, reads as a sentence", () => {
    const unbounded = describeLinearityResult({ ...NO_FLAG, resolution: Number.POSITIVE_INFINITY }).notes[0];
    expect(unbounded).toEqual({
      severity: "caution",
      text: "The readings as typed are coarse. Rounding alone can move a cell's ratio by any amount. At these thresholds that can raise a flag or hide one. Type the decimal when the display shows one. Where the controller's millivolt screen shows decimals and its calibration screen shows whole millivolts, read the millivolt screen; cell 3H is read on the HUD side when a millivolt display is fitted.",
    });
    const { resolution: _unset, ...withoutResolution } = NO_FLAG;
    expect(_unset).toBe(0.005423);
    expect(describeLinearityResult(withoutResolution).notes).toEqual([SURFACE_CHECK_NOTE]);
  });

  test("the chart band caption shows the expected ratio and the threshold", () => {
    expect(describeRatioBand(1, DEFAULTS).text).toBe(
      "The reference line and band are drawn for 100% oxygen: expected ratio 4.77, plus or minus 5%. A run on weaker oxygen is expected lower (its own caption shows how much lower its expected ratio sits), and whether it leaves the band depends on how much weaker the oxygen was. An invalid oxygen analysis leaves the expected ratio unavailable. A point inside the band is not a verdict on the cell.",
    );
    expect(describeRatioBand(0.985, DEFAULTS).text).toContain(
      "The reference line and band are drawn for 98.5% oxygen: expected ratio 4.70, plus or minus 5%.",
    );
  });
});

describe("expiry", () => {
  const dated: CellExpiry = { expiresOn: "2026-03-10", clock: "unpackaged-12-months", estimated: false, missing: ["doNotUseAfter", "manufactureMonth"] };

  test("each level has its own headline and action", () => {
    expect(describeExpiry(dated, "none")).toEqual({
      severity: "note",
      headline: "Expires Mar 10, 2026",
      // The headline is the date, so the detail does not state it again.
      detail: "",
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

  test("more than 60 days out the headline is the date, and the detail carries only what the headline does not", () => {
    const estimated: CellExpiry = { expiresOn: "2026-05-01", clock: "manufacture-16-months", estimated: true, missing: ["unpackagedOn", "doNotUseAfter"] };
    for (const status of ["in-service", "spare", "retired"] as const) {
      // Not an estimate: nothing to add, so no line. An estimate: the estimate sentence alone.
      expect(describeExpiry(dated, "none", status)).toMatchObject({ headline: "Expires Mar 10, 2026", detail: "" });
      expect(describeExpiry(estimated, "none", status)).toMatchObject({ headline: "Expires May 1, 2026", detail: "This date is an estimate." });
    }
    // The date is on the page once: in the headline, and in no other line of the message.
    for (const expiry of [dated, estimated]) {
      const message = describeExpiry(expiry, "none");
      const date = message.headline.replace("Expires ", "");
      const lines = [message.detail, message.basis, ...message.missing, message.action];
      expect(lines.filter((line) => line.includes(date))).toEqual([]);
    }
  });

  test("at every closer level the headline names the level and the detail keeps the date", () => {
    const estimated: CellExpiry = { ...dated, clock: "manufacture-16-months", estimated: true };
    const closer: readonly (readonly [ExpiryLevel, string])[] = [
      ["within-60-days", "Expires on Mar 10, 2026."],
      ["within-30-days", "Expires on Mar 10, 2026."],
      ["within-7-days", "Expires on Mar 10, 2026."],
      ["expired", "Expired on Mar 10, 2026."],
    ];
    for (const [level, detail] of closer) {
      expect({ level, detail: describeExpiry(dated, level).detail }).toEqual({ level, detail });
      expect({ level, detail: describeExpiry(estimated, level).detail }).toEqual({ level, detail: `${detail} This date is an estimate.` });
      expect(describeExpiry(dated, level).headline).not.toContain("Mar 10, 2026");
    }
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

  test("each clock has its own basis line", () => {
    const basis = (clock: ExpiryClock): string => describeExpiry({ expiresOn: "2026-03-10", clock, estimated: false, missing: [] }, "none").basis;
    expect(basis("label-do-not-use-after")).toBe(
      "Basis: the do-not-use-after date on the cell label (a month-only label is due on the first day of that month).",
    );
    expect(basis("unpackaged-12-months")).toBe("Basis: 12 months from the day the cell left its packaging.");
    expect(new Set(EXPIRY_CLOCKS.map(basis)).size).toBe(3);
    expect(describeExpiry({ expiresOn: "2026-03-10", estimated: false, missing: [] }, "none").basis).toBe("");
  });

  // The fourth argument is the label as the diver typed it. Added in the second wording pass.
  test("a label date as typed is quoted in the basis of the label clock, and in no other basis", () => {
    const labeled: CellExpiry = { expiresOn: "2026-03-10", clock: "label-do-not-use-after", estimated: false, missing: [] };
    expect(describeExpiry(labeled, "none", "in-service", "Mar 2026").basis).toBe(
      "Basis: the do-not-use-after date on the cell label (label as typed: Mar 2026; a month-only label is due on the first day of that month).",
    );
    // The typed label is trimmed, and a blank one is left out.
    expect(describeExpiry(labeled, "none", "in-service", "  03/2026  ").basis).toContain("(label as typed: 03/2026; a month-only");
    expect(describeExpiry(labeled, "none", "in-service", "   ").basis).toBe(describeExpiry(labeled, "none").basis);
    expect(describeExpiry(labeled, "none", "in-service", "").basis).toBe(describeExpiry(labeled, "none").basis);
    // Only the label clock quotes it: the other clocks did not come from the label, and with no
    // date there is no basis at all.
    for (const clock of ["unpackaged-12-months", "manufacture-16-months"] as const) {
      expect(describeExpiry({ ...labeled, clock }, "none", "in-service", "Mar 2026").basis).toBe(describeExpiry({ ...labeled, clock }, "none").basis);
    }
    expect(describeExpiry({ estimated: false, missing: [] }, "unknown", "in-service", "Mar 2026").basis).toBe("");
    // The rest of the message does not change, and the label is shown as typed, not reformatted.
    const { basis: _typed, ...typed } = describeExpiry(labeled, "expired", "in-service", "Mar 2026");
    const { basis: _plain, ...plain } = describeExpiry(labeled, "expired");
    expect(_typed).not.toBe(_plain);
    expect(typed).toEqual(plain);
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
    const missingLines = (missing: CellExpiry["missing"]): readonly string[] => describeExpiry({ ...dated, missing }, "none").missing;
    expect(missingLines([])).toEqual([]);
    expect(missingLines(["manufactureMonth", "unpackagedOn"])).toEqual([
      "Not entered: the manufacture month.",
      "Not entered: the day the cell left its packaging. The 12 months of use count from that day.",
    ]);
  });

  test("a date code suggestion sends the diver to the label", () => {
    expect(describeDateCodeSuggestion("2026-12")).toEqual({
      severity: "note",
      text: "The serial suggests a manufacture month of Dec 2026. Confirm it against the cell label. The label is the authority.",
    });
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

describe("describeCellCheck: one cell's line on its own page", () => {
  test("a position the check did not measure reads Not checked, never a clean line", () => {
    expect(describeCellCheck(NO_FLAG, "3H")).toEqual({ kind: "not-checked", notice: POSITION_NOT_CHECKED });
  });

  test("a measured cell no flag concerns names itself and the reach, noting assumed oxygen when default", () => {
    expect(describeCellCheck(NO_FLAG, "1")).toEqual({ kind: "no-flag", notice: { severity: "note", text: "No flag for Cell 1 up to 1.0 bar (100% oxygen assumed)" } });
    const analyzedFull = result({ ...NO_FLAG, oxygenFraction: { value: 1, origin: "analyzed" } });
    expect(describeCellCheck(analyzedFull, "1")).toEqual({ kind: "no-flag", notice: { severity: "note", text: "No flag for Cell 1 up to 1.0 bar" } });
  });

  test("a flag on another cell never shows on this cell's line", () => {
    for (const position of ["1", "3C"] as const) {
      expect(describeCellCheck(OUTLIER_LOW, position)).toEqual({
        kind: "no-flag",
        notice: { severity: "note", text: `No flag for Cell ${position} up to 1.0 bar (100% oxygen assumed)` },
      });
    }
  });

  test("the flagged cell shows its flag in full: headline, threshold, causes, and action with the replacement rule", () => {
    const flag = describeLinearityFlag(OUTLIER_LOW_FLAG, OUTLIER_LOW);
    expect(flag.severity).toBe("alert");
    expect(describeCellCheck(OUTLIER_LOW, "2")).toEqual({ kind: "flags", flags: [flag] });
    expect(flag.detail).toContain("Threshold: 3%.");
    expect(flag.causes.length).toBeGreaterThan(0);
    expect(flag.action.endsWith("Replace a suspect cell before diving.")).toBe(true);
  });

  test("a flag about the whole set concerns every measured cell", () => {
    const flag = describeLinearityResult(ALL_LOW).flags[0];
    for (const { position } of ALL_LOW.ratios) {
      expect(describeCellCheck(ALL_LOW, position)).toEqual({ kind: "flags", flags: [flag] });
    }
  });

  test("two flags on one cell with the same headline stay two, each with its own threshold", () => {
    const both = result({
      ...OUTLIER_LOW,
      flags: [OUTLIER_LOW_FLAG, { kind: "ratio-off-expected", positions: ["2"], direction: "low", deviation: 0.06, threshold: 0.05 }],
    });
    expect(new Set(describeLinearityResult(both).flags.map((flag) => flag.headline)).size).toBe(1);
    const line = describeCellCheck(both, "2");
    expect(line.kind).toBe("flags");
    const flags = line.kind === "flags" ? line.flags : [];
    expect(flags).toHaveLength(2);
    expect(flags.map((flag) => flag.detail.match(/Threshold: [0-9.]+%/)?.[0])).toEqual(["Threshold: 3%", "Threshold: 5%"]);
  });

  test("the reach on weaker oxygen rounds down, never up", () => {
    const weaker = result({ ...NO_FLAG, oxygenFraction: { value: 0.985, origin: "analyzed" } });
    expect(describeCellCheck(weaker, "1")).toEqual({ kind: "no-flag", notice: { severity: "note", text: "No flag for Cell 1 up to 0.9 bar" } });
  });

  test("an unmeasured reading elsewhere in the run leaves a measured cell's line a note", () => {
    const partial = result({ ...NO_FLAG, notMeasured: ["3H"] });
    expect(describeLinearityResult(partial).severity).toBe("caution");
    expect(describeCellCheck(partial, "1")).toEqual({ kind: "no-flag", notice: { severity: "note", text: "No flag for Cell 1 up to 1.0 bar (100% oxygen assumed)" } });
    expect(describeCellCheck(partial, "3H")).toEqual({ kind: "not-checked", notice: POSITION_NOT_CHECKED });
  });
});

/** The next double above a positive finite number. */
function nextUp(value: number): number {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, value);
  view.setBigUint64(0, view.getBigUint64(0) + 1n);
  return view.getFloat64(0);
}

const shown = (text: string): number => Number(text.replace(/%$/, ""));

describe("display boundaries (cells.md section 3.7): what is shown keeps the side of a boundary the comparison sees", () => {
  test("formatPercent rounds down from the written digits", () => {
    expect(formatPercent(0.99999)).toBe("99.99%");
    expect(formatPercent(0.94999)).toBe("94.99%");
    expect(formatPercent(0.0145)).toBe("1.45%");
    expect(formatPercent(0.12345)).toBe("12.34%");
    expect(formatPercent(0.95)).toBe("95%");
    expect(formatPercent(0.985)).toBe("98.5%");
    expect(formatPercent(0.03)).toBe("3%");
    expect(formatPercent(1)).toBe("100%");
  });

  test("an oxygen analysis typed just below 95% or 100% never displays at the boundary, and its reach stays below 1.0", () => {
    for (const typed of ["94.9", "94.99", "94.999", "94.9999", "94.99999", "99.9", "99.99", "99.999", "99.9999", "99.999999995"]) {
      const fraction = Number(typed) / 100;
      const boundary = typed.startsWith("94") ? 95 : 100;
      expect(shown(formatPercent(fraction))).toBeLessThan(boundary);
      expect(checkReachBar(fraction)).toBe("0.9");
    }
  });

  test("an oxygen analysis shows exactly as typed, for every value from 0.01% to 100% in hundredths", () => {
    for (let hundredths = 1; hundredths <= 10000; hundredths += 1) {
      const typed = (hundredths / 100).toFixed(2);
      const fraction = oxygenFraction(typed).value;
      if (fraction === undefined) throw new Error(typed);
      expect(formatPercent(fraction)).toBe(`${String(Number(typed))}%`);
      expect(fraction < 0.95).toBe(hundredths < 9500);
      expect(checkReachBar(fraction)).toBe((Math.floor(hundredths / 1000) / 10).toFixed(1));
    }
  });

  test("an oxygen analysis is divided by 100 in decimal, not in binary", () => {
    expect(oxygenFraction("94.99").value).toBe(0.9499);
    expect(oxygenFraction("0.35").value).toBe(0.0035);
    expect(oxygenFraction("98,5")).toEqual({ value: 0.985, origin: "analyzed" });
    expect(oxygenFraction("120")).toEqual({ value: undefined, origin: "invalid" });
  });

  test("formatPercentBelowFull works out the gap below 100% exactly and never shows 0% for a gap", () => {
    expect(1 - 0.9).not.toBe(0.1);
    expect(formatPercentBelowFull(0.9)).toBe("10%");
    expect(formatPercentBelowFull(0.95)).toBe("5%");
    expect(formatPercentBelowFull(0.985)).toBe("1.5%");
    expect(formatPercentBelowFull(0.21)).toBe("79%");
    expect(formatPercentBelowFull(0.99999)).toBe("0.01%");
    expect(formatPercentBelowFull(1)).toBe("0%");
    for (let hundredths = 1; hundredths < 10000; hundredths += 1) {
      const fraction = oxygenFraction((hundredths / 100).toFixed(2)).value;
      if (fraction === undefined) throw new Error(String(hundredths));
      expect(Number(formatPercent(fraction).replace("%", "")) + Number(formatPercentBelowFull(fraction).replace("%", ""))).toBeCloseTo(100, 9);
    }
  });

  test("checkReachBar never promotes a fraction below 1 to 1.0", () => {
    expect(checkReachBar(0.99999999995)).toBe("0.9");
    expect(checkReachBar(nextUp(0.9999999999999998))).toBe("0.9");
    expect(checkReachBar(1)).toBe("1.0");
    expect(checkReachBar(0)).toBe("0.0");
    expect(checkReachBar(Number.NaN)).toBe("0.0");
    expect(checkReachBar(-0.2)).toBe("0.0");
    expect(checkReachBar(Infinity)).toBe("1.0");
  });

  test("formatDeviation rounds up from the written digits", () => {
    expect(formatDeviation(0.03)).toBe("3.0%");
    expect(formatDeviation(nextUp(0.03))).toBe("3.1%");
    expect(formatDeviation(0.0300000001)).toBe("3.1%");
    expect(formatDeviation(0.0301)).toBe("3.1%");
    expect(formatDeviation(0.05)).toBe("5.0%");
    expect(formatDeviation(0.143925)).toBe("14.4%");
    expect(formatDeviation(1e-7)).toBe("0.1%");
    expect(formatDeviation(4.7e21)).toBe("470000000000000000000000.0%");
  });

  test("for every threshold Settings accepts, the smallest flagged deviation displays above the threshold", () => {
    for (let hundredths = 100; hundredths <= 1000; hundredths += 1) {
      // Settings stores a threshold typed with at most two decimals this way (Settings.tsx).
      const threshold = Number((hundredths / 100 / 100).toFixed(4));
      const flagged = nextUp(threshold);
      expect(flagged > threshold).toBe(true);
      expect(shown(formatDeviation(flagged))).toBeGreaterThan(shown(formatPercent(threshold)));
      expect(shown(formatDeviation(threshold))).toBeGreaterThanOrEqual(shown(formatPercent(threshold)));
    }
  });
});
