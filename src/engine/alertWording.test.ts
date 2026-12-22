/**
 * The alert wording pin (src/engine/alertWording.ts): every string the cell messages, the range
 * flag words, the Status dashboard notes, and the added-step and added-field marks can produce
 * must hash to the newest entry of `ALERT_WORDING_MANIFEST`.
 *
 * When the pin test fails, alert wording changed. Do not edit an existing entry: raise
 * `ALERT_WORDING_VERSION` by one and append a new `{ version, hash }` entry with the hash the
 * failure shows, in the same change. Then send the change for the owner's proofread.
 *
 * How the corpus is built: one key per export of src/engine/cells/messages.ts,
 * src/engine/rangeMessages.ts, src/engine/stats/messages.ts, and
 * src/engine/cells/divergenceMessages.ts, plus the four marks and the alert for used granular
 * absorbent (`USED_SORB_ALERT`). A constant is taken as it is. A function is
 * called over a fixed set of inputs that reaches every branch: every expiry level, cell status,
 * clock, estimated or not, with and without missing dates, and (the fourth argument) with the
 * label date as typed, blank, or absent; every linearity flag kind and
 * direction (and none), for one to four measured cells, on oxygen analyzed or assumed, at full
 * and reduced fractions; results with nothing measured, cells not measured, no flag, one flag,
 * two flags, and coarse or fine readings, with one cell's line for each position; every range direction, origin (with and without
 * `appliedFromAssembly`), condition (none, and the two the content carries), unit, and shape; for
 * the Status notes, oxygen fractions on both sides of each bound of the lower-oxygen caption
 * (with values that are not usable fractions), the battery minimum the content carries and two
 * others, and the ratio chart notes at full and reduced oxygen with two sets of thresholds. Each
 * output is listed with the input that produced it.
 *
 * Nothing new escapes the pin: a test fails when a module gains an export the corpus does not
 * cover, and another fails when a union the inputs enumerate (a level, status, clock, missing
 * date, flag kind, flag direction, oxygen origin, cell position, range direction, range origin,
 * or unit) gains a member the enumeration does not list. The second test reads the declarations
 * themselves, and a type check (`everyMemberListed`) holds the same at compile time.
 */
import { describe, expect, test } from "vitest";
import { contentHash } from "../checklists/canonical";
import { ADDED_FIELD_MARK, ADDED_FIELD_NOTE, ADDED_STEP_MARK, ALL_FIELDS_ADDED_NOTE, USED_SORB_ALERT } from "../checklists/text/sharedText";
import type { CellPosition, ExpectedRange } from "../checklists/types";
import checklistTypesSource from "../checklists/types.ts?raw";
import { ALERT_WORDING_MANIFEST, ALERT_WORDING_VERSION } from "./alertWording";
import * as cellMessages from "./cells/messages";
import type { CellExpiry, CellStatus, ExpiryClock, ExpiryLevel, LinearityFlag, LinearityFlagKind, LinearityResult } from "./cells/types";
import cellTypesSource from "./cells/types.ts?raw";
import * as gasMessages from "./gasMessages";
import type { GasAnalysis } from "./gas";
import * as rangeMessages from "./rangeMessages";
import * as statsMessages from "./stats/messages";
import * as divergenceMessages from "./cells/divergenceMessages";
import * as driftMessages from "./cells/driftMessages";
import type { DriftEstimate, DriftPoint } from "./cells/drift";
import * as reminderMessages from "./reminders/messages";
import type { ReminderStatus } from "./reminders/types";
import type { DivergenceResult, DivergenceStretch } from "./cells/divergence";
import { EXTERNAL_BATTERY_VOLTS } from "../checklists/fields";
import type { LinearityThresholds, NumberUnit } from "./types";
import engineTypesSource from "./types.ts?raw";
import type { RangeFlag } from "./views";
import viewsSource from "./views.ts?raw";

// The enumeration. Each list names every member of its union, in a fixed order.

const LEVELS = ["none", "within-60-days", "within-30-days", "within-7-days", "expired", "unknown"] as const satisfies readonly ExpiryLevel[];
const STATUSES = ["in-service", "spare", "retired"] as const satisfies readonly CellStatus[];
const CLOCKS = ["unpackaged-12-months", "label-do-not-use-after", "manufacture-16-months"] as const satisfies readonly ExpiryClock[];
const MISSING = ["unpackagedOn", "doNotUseAfter", "manufactureMonth"] as const satisfies CellExpiry["missing"];
const FLAG_KINDS = ["ratio-outlier", "ratio-off-expected", "all-cells-off-expected", "cells-disagree"] as const satisfies readonly LinearityFlagKind[];
const FLAG_DIRECTIONS = ["low", "high"] as const satisfies readonly NonNullable<LinearityFlag["direction"]>[];
const OXYGEN_ORIGINS = ["analyzed", "default", "invalid"] as const satisfies readonly LinearityResult["oxygenFraction"]["origin"][];
const POSITIONS = ["1", "2", "3C", "3H"] as const satisfies readonly CellPosition[];
const RANGE_DIRECTIONS = ["below", "above"] as const satisfies readonly RangeFlag["direction"][];
const RANGE_ORIGINS = ["manufacturer", "app"] as const satisfies readonly ExpectedRange["origin"][];
const UNITS = ["mV", "V", "%", "min", "bar", "psi"] as const satisfies readonly NumberUnit[];

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

/** Fails the type check when a union gains a member that its list above does not name. */
const everyMemberListed: {
  readonly levels: Same<(typeof LEVELS)[number], ExpiryLevel>;
  readonly statuses: Same<(typeof STATUSES)[number], CellStatus>;
  readonly clocks: Same<(typeof CLOCKS)[number], ExpiryClock>;
  readonly missing: Same<(typeof MISSING)[number], CellExpiry["missing"][number]>;
  readonly flagKinds: Same<(typeof FLAG_KINDS)[number], LinearityFlagKind>;
  readonly flagDirections: Same<(typeof FLAG_DIRECTIONS)[number], NonNullable<LinearityFlag["direction"]>>;
  readonly oxygenOrigins: Same<(typeof OXYGEN_ORIGINS)[number], LinearityResult["oxygenFraction"]["origin"]>;
  readonly positions: Same<(typeof POSITIONS)[number], CellPosition>;
  readonly rangeDirections: Same<(typeof RANGE_DIRECTIONS)[number], RangeFlag["direction"]>;
  readonly rangeOrigins: Same<(typeof RANGE_ORIGINS)[number], ExpectedRange["origin"]>;
  readonly units: Same<(typeof UNITS)[number], NumberUnit>;
} = {
  levels: true,
  statuses: true,
  clocks: true,
  missing: true,
  flagKinds: true,
  flagDirections: true,
  oxygenOrigins: true,
  positions: true,
  rangeDirections: true,
  rangeOrigins: true,
  units: true,
};

const THRESHOLDS: LinearityThresholds = { betweenCells: 0.03, absolute: 0.05 };
const OTHER_THRESHOLDS: LinearityThresholds = { betweenCells: 0.025, absolute: 0.075 };

/** Oxygen as analyzed at full, near-full, and reduced fractions, and as assumed. */
const OXYGENS: readonly LinearityResult["oxygenFraction"][] = [
  { value: 1, origin: "analyzed" }, { value: 0.985, origin: "analyzed" }, { value: 0.6, origin: "analyzed" },
  { value: 1, origin: "default" }, { value: undefined, origin: "invalid" },
];

const FLAG_POSITIONS: readonly (readonly CellPosition[])[] = [[], ["1"], ["2", "1"], ["3C", "3H"], POSITIONS];

function linearityResult(
  measured: number,
  oxygen: LinearityResult["oxygenFraction"],
  flags: readonly LinearityFlag[],
  notMeasured: readonly CellPosition[] = [],
  resolution?: number,
): LinearityResult {
  return {
    ratios: POSITIONS.slice(0, measured).map((position) => ({ position, ratio: 4.7 })),
    notMeasured,
    thresholds: THRESHOLDS,
    ...(resolution === undefined ? {} : { resolution }),
    ...(measured >= 2 ? { medianRatio: 4.7 } : {}),
    expectedRatio: oxygen.value === undefined ? undefined : oxygen.value / 0.2095,
    oxygenFraction: oxygen,
    flags,
    betweenCellsChecked: measured >= 3,
  };
}

function everyFlag(): LinearityFlag[] {
  return FLAG_KINDS.flatMap((kind) =>
    [...FLAG_DIRECTIONS, undefined].flatMap((direction) =>
      FLAG_POSITIONS.map((positions) => ({ kind, positions, ...(direction === undefined ? {} : { direction }), deviation: 0.0301, threshold: 0.03 })),
    ),
  );
}

function everyExpiry(): CellExpiry[] {
  const dated = [undefined, ...CLOCKS].flatMap((clock) =>
    [false, true].flatMap((estimated) =>
      [[], MISSING].map((missing) => ({ expiresOn: "2026-03-10", ...(clock === undefined ? {} : { clock }), estimated, missing })),
    ),
  );
  return [{ estimated: false, missing: [] }, { estimated: false, missing: MISSING }, ...dated];
}

const OUTLIER_LOW: LinearityFlag = { kind: "ratio-outlier", positions: ["2"], direction: "low", deviation: 0.0412, threshold: 0.03 };
const WHOLE_SET_HIGH: LinearityFlag = { kind: "all-cells-off-expected", positions: [], direction: "high", deviation: 0.061, threshold: 0.05 };

/** The corpus the hash is taken over: one key per export, and the marks. */
function buildCorpus() {
  const gasInputs: GasAnalysis[] = [
    { fields: [], cylinder: "oxygen", oxygen: "0", errors: ["oxygen-percent"] },
    { fields: [], cylinder: "oxygen", oxygen: "55", errors: [], caution: "below-calibration" },
    { fields: [], cylinder: "oxygen", oxygen: "98", errors: [], caution: "calibration" },
    { fields: [], cylinder: "diluent", oxygen: "-1", errors: ["oxygen-percent"] },
    { fields: [], cylinder: "diluent", helium: "101", errors: ["helium-percent"] },
    { fields: [], cylinder: "diluent", oxygen: "20", helium: "81", errors: ["total"] },
    { fields: [], cylinder: "diluent", oxygen: "12", helium: "65", balance: "23", errors: [], caution: "hypoxic" },
    { fields: [], cylinder: "bailout2", helium: "45", errors: ["missing-oxygen"] },
    { fields: [], cylinder: "bailout2", oxygen: "0", errors: [], caution: "anoxic" },
    { fields: [], cylinder: "bailout2", oxygen: "17", errors: [], caution: "low" },
    { fields: [], cylinder: "bailout2", oxygen: "50", errors: [], caution: "enriched" },
  ];
  const gas = {
    GAS_SCOPE: gasMessages.GAS_SCOPE,
    GAS_ENTRY_ERROR: gasMessages.GAS_ENTRY_ERROR,
    describeGas: gasInputs.map((input) => ({ input, output: gasMessages.describeGas(input) })),
  };
  const cells = {
    INVALID_OXYGEN_NOTE: cellMessages.INVALID_OXYGEN_NOTE,
    CAUSES_TITLE: cellMessages.CAUSES_TITLE,
    MESSAGE_SEVERITIES: cellMessages.MESSAGE_SEVERITIES,
    POSITION_NOT_CHECKED: cellMessages.POSITION_NOT_CHECKED,
    REPLACEMENT_RULE_NOTE: cellMessages.REPLACEMENT_RULE_NOTE,
    SLOW_RESPONSE_NOTE: cellMessages.SLOW_RESPONSE_NOTE,
    SURFACE_CHECK_NOTE: cellMessages.SURFACE_CHECK_NOTE,
    SUSPECT_CELL_NOTE: cellMessages.SUSPECT_CELL_NOTE,
    THRESHOLD_NOTES: cellMessages.THRESHOLD_NOTES,
    cellLabel: POSITIONS.map((position) => ({ input: position, output: cellMessages.cellLabel(position) })),
    checkReachBar: [1, 0.999, 0.985, 0.95, 0.949, 0.7, 0.6, 0.21, 0].map((input) => ({ input, output: cellMessages.checkReachBar(input) })),
    formatPercent: [0, 0.025, 0.03, 0.05, 0.12345, 0.985, 1].map((input) => ({ input, output: cellMessages.formatPercent(input) })),
    formatDeviation: [0, 0.0301, 0.05, 0.143925].map((input) => ({ input, output: cellMessages.formatDeviation(input) })),
    formatPercentBelowFull: [0, 0.21, 0.7, 0.9, 0.95, 0.985, 0.99999, 1].map((input) => ({ input, output: cellMessages.formatPercentBelowFull(input) })),
    formatCalendarDate: ["2026-03-10", "2026-12-01", "2026-13-01", "not a date"].map((input) => ({ input, output: cellMessages.formatCalendarDate(input) })),
    formatYearMonth: ["2026-03", "2026-00", "not a month"].map((input) => ({ input, output: cellMessages.formatYearMonth(input) })),
    describeDateCodeSuggestion: ["2026-03", "2026-13"].map((input) => ({ input, output: cellMessages.describeDateCodeSuggestion(input) })),
    describeExpiry: [
      ...everyExpiry().flatMap((expiry) =>
        LEVELS.flatMap((level) =>
          STATUSES.map((status) => ({ input: { expiry, level, status }, output: cellMessages.describeExpiry(expiry, level, status) })),
        ),
      ),
      // The expiry basis with a label date: the label as typed, padded, blank, and empty, on every clock.
      ...everyExpiry().flatMap((expiry) =>
        ["Mar 2026", "  03/2026  ", "   ", ""].flatMap((labelDate) =>
          LEVELS.map((level) => ({
            input: { expiry, level, status: "in-service", labelDate },
            output: cellMessages.describeExpiry(expiry, level, "in-service", labelDate),
          })),
        ),
      ),
    ],
    describeLinearityFlag: everyFlag().flatMap((flag) =>
      [1, 2, 3, 4].flatMap((measured) =>
        OXYGENS.map((oxygen) => ({
          input: { flag, measured, oxygen },
          output: cellMessages.describeLinearityFlag(flag, linearityResult(measured, oxygen, [flag])),
        })),
      ),
    ),
    describeLinearityResult: [0, 1, 2, 3, 4].flatMap((measured) =>
      [[], ["3H"] as const].flatMap((notMeasured) =>
        [[], [OUTLIER_LOW], [OUTLIER_LOW, WHOLE_SET_HIGH]].flatMap((flags) =>
          OXYGENS.flatMap((oxygen) =>
            [undefined, 0.001, 0.02, Infinity].map((resolution) => ({
              // Infinity has no JSON form, so the resolution is listed as text.
              input: { measured, notMeasured, flags, oxygen, resolution: String(resolution) },
              output: cellMessages.describeLinearityResult(linearityResult(measured, oxygen, flags, notMeasured, resolution)),
            })),
          ),
        ),
      ),
    ),
    describeCellCheck: [0, 1, 2, 3, 4].flatMap((measured) =>
      [[], ["3H"] as const].flatMap((notMeasured) =>
        [[], [OUTLIER_LOW], [OUTLIER_LOW, WHOLE_SET_HIGH]].flatMap((flags) =>
          OXYGENS.flatMap((oxygen) =>
            POSITIONS.map((position) => ({
              input: { measured, notMeasured, flags, oxygen, position },
              output: cellMessages.describeCellCheck(linearityResult(measured, oxygen, flags, notMeasured), position),
            })),
          ),
        ),
      ),
    ),
    describeRatioBand: [1, 0.985, 0.21].flatMap((oxygen) =>
      [THRESHOLDS, OTHER_THRESHOLDS].map((thresholds) => ({ input: { oxygen, thresholds }, output: cellMessages.describeRatioBand(oxygen, thresholds) })),
    ),
  };

  // The marks a range carries: the manufacturer's, the app's applied from the Assembly checklist, and the app's own.
  const marks: readonly Pick<ExpectedRange, "origin" | "appliedFromAssembly">[] = [
    { origin: "manufacturer" },
    { origin: "app", appliedFromAssembly: true },
    { origin: "app", appliedFromAssembly: false },
    { origin: "app" },
  ];
  // The conditions the content carries, and none.
  const conditions: readonly (string | undefined)[] = [undefined, "for Analytical Industries cells", "while the solenoid fires at Assembly step 5"];
  const ranges: readonly ExpectedRange[] = marks.flatMap((mark) =>
    conditions.flatMap((condition) =>
      [{ min: 9, max: 13 }, { min: 7.6 }, { max: 62 }, {}].map((bounds) => ({ ...bounds, ...mark, ...(condition === undefined ? {} : { condition }) })),
    ),
  );
  const range = {
    describeRange: ranges.flatMap((expected) => UNITS.map((unit) => ({ input: { range: expected, unit }, output: rangeMessages.describeRange(expected, unit) }))),
    describeRangeFlag: RANGE_DIRECTIONS.flatMap((direction) =>
      ranges.flatMap((expected) =>
        UNITS.map((unit) => {
          const flag: RangeFlag = { fieldId: "field", raw: "1", direction, range: expected };
          return { input: { flag, unit }, output: rangeMessages.describeRangeFlag(flag, unit) };
        }),
      ),
    ),
  };

  const stats = {
    ABANDONED_RUN_POINT_NOTE: statsMessages.ABANDONED_RUN_POINT_NOTE,
    ACTIVITY_COUNTS_NOTE: statsMessages.ACTIVITY_COUNTS_NOTE,
    AIR_READING_NOTE: statsMessages.AIR_READING_NOTE,
    GAS_VALUES_NOTE: statsMessages.GAS_VALUES_NOTE,
    INTERNAL_BATTERY_NOTE: statsMessages.INTERNAL_BATTERY_NOTE,
    OXYGEN_READING_NOTE: statsMessages.OXYGEN_READING_NOTE,
    POSITION_SERIES_NOTE: statsMessages.POSITION_SERIES_NOTE,
    RATIO_NOTE: statsMessages.RATIO_NOTE,
    SCRUBBER_NOTE: statsMessages.SCRUBBER_NOTE,
    SCRUBBER_TIME_NOTE: statsMessages.SCRUBBER_TIME_NOTE,
    STEADY_LINE_NOTE: statsMessages.STEADY_LINE_NOTE,
    airChartNotes: statsMessages.airChartNotes(),
    oxygenChartNotes: statsMessages.oxygenChartNotes(),
    ratioChartNotes: [1, 0.985, 0.21].flatMap((oxygen) =>
      [THRESHOLDS, OTHER_THRESHOLDS].map((thresholds) => ({ input: { oxygen, thresholds }, output: statsMessages.ratioChartNotes(oxygen, thresholds) })),
    ),
    // NaN has no JSON form, so the fraction is listed as text. An unusable fraction gives no caption.
    describeLowerOxygenPoint: [-0.1, 0, 0.21, 0.5, 0.9, 0.985, 1, 1.2, Number.NaN].map((fraction) => ({
      input: String(fraction),
      output: statsMessages.describeLowerOxygenPoint(fraction) ?? "none",
    })),
    describeExternalBatteryMinimum: [EXTERNAL_BATTERY_VOLTS.min ?? 0, 6, 7.65].map((input) => ({
      input,
      output: statsMessages.describeExternalBatteryMinimum(input),
    })),
  };

  // The in-water comparison: both stretch kinds at two thresholds, and every comparison branch
  // (millivolts, nothing compared, two cells, unchecked samples, no flag, one flag, two flags).
  const DIVE_THRESHOLDS = [{ percent: 20, seconds: 30 }, { percent: 15, seconds: 60 }];
  // The wording never reads a stretch's sample indexes, so the pinned inputs leave them out.
  const apart = { kind: "apart", cells: [2], fromSeconds: 605, toSeconds: 671, largestPercent: 23.67, largestBar: 0.284, largestTogether: true } as Omit<DivergenceStretch, "fromSample" | "toSample"> as DivergenceStretch;
  const disagree = { kind: "disagree", cells: [0, 1], fromSeconds: 59, toSeconds: 3725, largestPercent: 40, largestBar: 0.5, largestTogether: true } as Omit<DivergenceStretch, "fromSample" | "toSample"> as DivergenceStretch;
  // A middle reading of 0 has no percentage. JSON has no Infinity, so its input is pinned as text.
  const middleZero = { ...apart, largestPercent: Infinity, largestBar: 1.2 };
  const separate = { ...apart, largestPercent: 40, largestBar: 0.3, largestTogether: false };
  const full = (total: number) => [0, 1, 2].map((cell) => ({ cell, readings: total }));
  const comparison = (stretches: readonly DivergenceStretch[], compared: number, total: number, coverage = full(total)): DivergenceResult =>
    ({ thresholds: { percent: 20, seconds: 30 }, stretches, comparedSamples: compared, totalSamples: total, gaps: 0, longestSpanSeconds: total * 10, coverage });
  const comparisonInputs: { result: DivergenceResult | undefined; unit: "mv" | "ppo2"; cells: number; skipped?: number }[] = [
    { result: undefined, unit: "mv", cells: 3 },
    { result: comparison([], 0, 0), unit: "ppo2", cells: 3 },
    { result: comparison([], 0, 12), unit: "ppo2", cells: 3 },
    { result: comparison([], 500, 500), unit: "ppo2", cells: 3 },
    { result: comparison([], 499, 500), unit: "ppo2", cells: 3 },
    { result: comparison([], 480, 500), unit: "ppo2", cells: 2 },
    { result: { ...comparison([], 500, 500), gaps: 1 }, unit: "ppo2", cells: 3 },
    { result: { ...comparison([], 500, 500), gaps: 4 }, unit: "ppo2", cells: 3 },
    { result: { ...comparison([], 4, 4), gaps: 3, longestSpanSeconds: 0 }, unit: "ppo2", cells: 3 },
    { result: comparison([], 4, 4), unit: "ppo2", cells: 3, skipped: 2 },
    { result: comparison([], 500, 500, [{ cell: 0, readings: 500 }, { cell: 1, readings: 500 }, { cell: 2, readings: 0 }]), unit: "ppo2", cells: 3 },
    { result: comparison([apart], 500, 500), unit: "ppo2", cells: 3 },
    { result: comparison([disagree, apart], 500, 500), unit: "ppo2", cells: 3 },
  ];
  const divergence = {
    AGREEMENT_NOTE: divergenceMessages.AGREEMENT_NOTE,
    MILLIVOLT_NOTE: divergenceMessages.MILLIVOLT_NOTE,
    NOT_SAVED_NOTE: divergenceMessages.NOT_SAVED_NOTE,
    cellInLog: [0, 1, 2].map((input) => ({ input, output: divergenceMessages.cellInLog(input) })),
    formatGapPercent: [20, 20.01, 23.67, 40.00000000000001, 100].map((input) => ({ input, output: divergenceMessages.formatGapPercent(input) })),
    formatGap: [0.2, 0.201, 0.284, 0.3000000000000001, 1].map((input) => ({ input, output: divergenceMessages.formatGap(input) })),
    formatDiveTime: [0, 59.6, 605, 3725].map((input) => ({ input, output: divergenceMessages.formatDiveTime(input) })),
    thresholdLine: DIVE_THRESHOLDS.map((input) => ({ input, output: divergenceMessages.thresholdLine(input) })),
    describeStretch: [apart, disagree, middleZero, separate, { ...disagree, largestTogether: false }].flatMap((stretch) => DIVE_THRESHOLDS.map((thresholds) => ({ input: { stretch: Number.isFinite(stretch.largestPercent) ? stretch : { ...stretch, largestPercent: "Infinity" }, thresholds }, output: divergenceMessages.describeStretch(stretch, thresholds) }))),
    describeComparison: comparisonInputs.map((input) => ({ input, output: divergenceMessages.describeComparison(input.result, input.unit, input.cells, input.skipped ?? 0) })),
  };

  const driftPoint = (at: string, normalized?: number): DriftPoint => ({ runId: at, position: "1", at, raw: "55", millivolts: 55, oxygenOrigin: "analyzed", ...(normalized === undefined ? {} : { pressureMbar: 1000, normalized }) });
  const threePoints = [driftPoint("2026-01-01T09:00:00Z", 55.7), driftPoint("2026-02-01T09:00:00Z"), driftPoint("2026-03-01T09:00:00Z")];
  const estimate = (basis: "normalized" | "as-typed", changePerPeriod: number, withPressure: number, fractionAssumed = 0): DriftEstimate => ({
    kind: "estimate", basis, changePerPeriod, points: threePoints, from: "2026-01-01T09:00:00Z", to: "2026-03-01T09:00:00Z", spanDays: 59, withPressure, fractionAssumed,
  });
  const driftInputs: readonly DriftEstimate[] = [
    { kind: "not-enough", points: [], spanDays: 0, withPressure: 0 },
    { kind: "not-enough", points: threePoints.slice(0, 1), spanDays: 0, withPressure: 1 },
    { kind: "not-enough", points: threePoints.slice(0, 2), spanDays: 1, withPressure: 0 },
    { kind: "not-enough", points: threePoints.slice(0, 2), spanDays: 9.5, withPressure: 0 },
    { kind: "not-enough", points: threePoints.slice(0, 2), spanDays: 13.6, withPressure: 0 },
    estimate("normalized", -0.84, 3),
    estimate("normalized", -0.84, 3, 1),
    estimate("normalized", 1.26, 3),
    estimate("normalized", 0.04, 3),
    estimate("as-typed", -2, 0),
    estimate("as-typed", -0.05, 1),
  ];
  const trend = {
    TREND_INVALID_OXYGEN: driftMessages.TREND_INVALID_OXYGEN,
    DRIFT_LIMITS: driftMessages.DRIFT_LIMITS,
    SURFACE_PRESSURE_NOTE: driftMessages.SURFACE_PRESSURE_NOTE,
    SURFACE_PRESSURE_UNUSABLE: driftMessages.SURFACE_PRESSURE_UNUSABLE,
    formatMillivolts: [0, -0.84, 1.25, 12.06].map((input) => ({ input, output: driftMessages.formatMillivolts(input) })),
    describeDrift: driftInputs.map((input) => ({ input, output: driftMessages.describeDrift(input) })),
  };

  const statuses: readonly ReminderStatus[] = [
    { level: "no-date" },
    { level: "scheduled", dueOn: "2027-03-10", daysLeft: 80 },
    { level: "scheduled", dueOn: "2027-03-10" },
    { level: "due-soon", dueOn: "2027-01-01", daysLeft: 1 },
    { level: "due-soon", dueOn: "2027-01-10", daysLeft: 10 },
    { level: "due", dueOn: "2026-12-21", daysLeft: 0 },
    { level: "due", dueOn: "2026-12-21" },
    { level: "due", dueOn: "2026-12-20", daysLeft: -1 },
    { level: "due", dueOn: "2026-11-21", daysLeft: -30 },
  ];
  const intervals = [{ count: 1, unit: "days" }, { count: 1, unit: "months" }, { count: 30, unit: "days" }, { count: 6, unit: "months" }] as const;
  const order = { cellId: "A", expiresOn: "2027-01-20", orderBy: "2026-12-21", daysLeft: 30 };
  const reminders = {
    REMINDER_SOURCE_NOTE: reminderMessages.REMINDER_SOURCE_NOTE,
    CELL_ORDER_NOTE: reminderMessages.CELL_ORDER_NOTE,
    describeInterval: intervals.map((input) => ({ input, output: reminderMessages.describeInterval(input) })),
    describeReminder: statuses.map((input) => ({ input, output: reminderMessages.describeReminder(input) })),
    describeCellOrder: [[order, 30], [{ ...order, daysLeft: 1 }, 1]].map(([o, lead]) => ({ input: { order: o, lead }, output: reminderMessages.describeCellOrder(o as typeof order, lead as number) })),
    reminderEvent: intervals.map((input) => ({ input, output: reminderMessages.reminderEvent("Annual service", input) })),
    cellExpiryEvent: [{ input: "AB123", output: reminderMessages.cellExpiryEvent("AB123") }],
    cellOrderEvent: [{ input: "AB123", output: reminderMessages.cellOrderEvent("AB123", "2027-01-20") }],
  };

  const addedMarks = { ADDED_STEP_MARK, ADDED_FIELD_MARK, ADDED_FIELD_NOTE, ALL_FIELDS_ADDED_NOTE, USED_SORB_ALERT };
  return { cells, range, gas, stats, divergence, trend, reminders, marks: addedMarks };
}

// Reading the declarations, so a member added to a union fails a test as well as the type check.

function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/[^\n]*$/gm, "");
}

/** The string literals of a union, and anything else in it (a type name), separately. */
function unionParts(text: string): { literals: string[]; others: string[] } {
  const literals = [...text.matchAll(/"([^"]*)"/g)].map((match) => match[1] ?? "");
  const others = text
    .replace(/"[^"]*"/g, "")
    .split("|")
    .map((part) => part.trim())
    .filter((part) => part !== "");
  return { literals, others };
}

function typeAlias(source: string, name: string): string {
  const match = new RegExp(`export type ${name} =([^;]*);`).exec(withoutComments(source));
  if (match === null) throw new Error(`type ${name} not found`);
  return match[1] ?? "";
}

function interfaceField(source: string, name: string, field: RegExp): string {
  const clean = withoutComments(source);
  const start = clean.indexOf(`export interface ${name} {`);
  if (start < 0) throw new Error(`interface ${name} not found`);
  const block = clean.slice(start, clean.indexOf("\n}", start));
  const match = field.exec(block);
  if (match === null) throw new Error(`field ${String(field)} not found in ${name}`);
  return match[1] ?? "";
}

describe("alert wording manifest", () => {
  test("versions rise by one from 1, hashes are distinct, and the newest version is the shipped one", () => {
    expect(ALERT_WORDING_MANIFEST.length).toBeGreaterThan(0);
    ALERT_WORDING_MANIFEST.forEach((entry, index) => {
      expect(entry.version).toBe(index + 1);
      expect(entry.hash).toMatch(/^[0-9a-f]{64}$/);
    });
    expect(new Set(ALERT_WORDING_MANIFEST.map((entry) => entry.hash)).size).toBe(ALERT_WORDING_MANIFEST.length);
    expect(ALERT_WORDING_MANIFEST.at(-1)?.version).toBe(ALERT_WORDING_VERSION);
  });

  test("the newest entry is the wording the code produces, hash for hash", async () => {
    const hash = await contentHash(buildCorpus());
    // If this fails: alert wording changed. See the note at the top of this file.
    expect({ version: ALERT_WORDING_VERSION, hash }).toEqual(ALERT_WORDING_MANIFEST.at(-1));
  });

  test("a change to one word, one severity, or the order of two causes changes the hash", async () => {
    const corpus = buildCorpus();
    const base = await contentHash(corpus);
    const first = corpus.cells.describeLinearityFlag[0];
    if (first === undefined) throw new Error("no flag message");
    const { output } = first;
    const reworded = { ...corpus, cells: { ...corpus.cells, CAUSES_TITLE: `${corpus.cells.CAUSES_TITLE} ` } };
    const resevered = { ...corpus, cells: { ...corpus.cells, SURFACE_CHECK_NOTE: { ...corpus.cells.SURFACE_CHECK_NOTE, severity: "caution" } } };
    const reordered = {
      ...corpus,
      cells: { ...corpus.cells, describeLinearityFlag: [{ ...first, output: { ...output, causes: [...output.causes].reverse() } }] },
    };
    for (const changed of [reworded, resevered, reordered]) expect(await contentHash(changed)).not.toBe(base);
  });

  test("the corpus covers every export of the cell messages, the range words, and the Status notes", () => {
    const corpus = buildCorpus();
    expect(Object.keys(corpus.stats).sort()).toEqual(Object.keys(statsMessages).sort());
    expect(Object.keys(corpus.cells).sort()).toEqual(Object.keys(cellMessages).sort());
    expect(Object.keys(corpus.gas).sort()).toEqual(Object.keys(gasMessages).sort());
    expect(Object.keys(corpus.range).sort()).toEqual(Object.keys(rangeMessages).sort());
    expect(Object.keys(corpus.divergence).sort()).toEqual(Object.keys(divergenceMessages).sort());
    expect(Object.keys(corpus.trend).sort()).toEqual(Object.keys(driftMessages).sort());
    expect(Object.keys(corpus.reminders).sort()).toEqual(Object.keys(reminderMessages).sort());
  });

  test("the enumeration lists every member of every union it covers, as declared", () => {
    expect(Object.values(everyMemberListed).every((listed) => listed)).toBe(true);
    const cases: readonly (readonly [string, string, readonly string[], readonly string[]])[] = [
      ["ExpiryLevel", typeAlias(cellTypesSource, "ExpiryLevel"), LEVELS, []],
      ["CellStatus", typeAlias(cellTypesSource, "CellStatus"), STATUSES, []],
      ["ExpiryClock", typeAlias(cellTypesSource, "ExpiryClock"), CLOCKS, []],
      ["CellExpiry.missing", interfaceField(cellTypesSource, "CellExpiry", /readonly missing: readonly \(([^)]*)\)\[\];/), MISSING, []],
      ["LinearityFlagKind", typeAlias(cellTypesSource, "LinearityFlagKind"), FLAG_KINDS, []],
      ["LinearityFlag.direction", interfaceField(cellTypesSource, "LinearityFlag", /readonly direction\?: ([^;]*);/), FLAG_DIRECTIONS, []],
      [
        "LinearityResult.oxygenFraction.origin",
        [...interfaceField(cellTypesSource, "LinearityResult", /readonly oxygenFraction:([\s\S]*?)\n\s+readonly flags:/)
          .matchAll(/readonly origin: ([^;}]*)/g)].map((match) => match[1]).join("|"),
        OXYGEN_ORIGINS,
        [],
      ],
      ["CellPosition", typeAlias(checklistTypesSource, "CellPosition"), POSITIONS, []],
      ["RangeFlag.direction", interfaceField(viewsSource, "RangeFlag", /readonly direction: ([^;]*);/), RANGE_DIRECTIONS, []],
      ["ExpectedRange.origin", interfaceField(checklistTypesSource, "ExpectedRange", /readonly origin: ([^;]*);/), RANGE_ORIGINS, []],
      ["NumberUnit", typeAlias(engineTypesSource, "NumberUnit"), UNITS.filter((unit) => unit !== "bar" && unit !== "psi"), ["PressureUnit"]],
      ["PressureUnit", typeAlias(engineTypesSource, "PressureUnit"), ["bar", "psi"], []],
    ];
    for (const [name, declared, listed, typeNames] of cases) {
      const { literals, others } = unionParts(declared);
      expect({ name, literals: [...literals].sort(), others }).toEqual({ name, literals: [...listed].sort(), others: typeNames });
    }
  });
});
