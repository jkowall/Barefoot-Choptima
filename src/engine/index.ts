/**
 * The run engine's public API (documentation/engine.md). Everything here is pure except
 * `systemIdSource`, which reads the device clock and random source for the app to pass in. No
 * export completes more than one step (rule 5.1); `index.test.ts` pins this list.
 */
export type * from "./types";
export type { Result } from "./result";

export { deviceOf, formatHlc, nextHlc, observeHlc, parseHlc } from "./hlc";
export type { HlcError, HlcParts } from "./hlc";

export { DEVICE_ID_RANDOM_BYTES, UUID_RANDOM_BYTES, isDeviceId, isUuidV7, newDeviceId, systemIdSource, uuidv7 } from "./ids";
export type { IdError, SystemIdSource } from "./ids";

export { checkDefinition } from "./content";
export type { ConditionSite, DefinitionViolation } from "./content";

export { conditionHolds, fieldVisible, parseDecimal, sectionInScope, stepApplies } from "./values";
export type { CurrentInput, FieldInput } from "./values";

export { canonicalJson, foldRun } from "./fold";
export { runConflicts, runStanding } from "./conflicts";
export type { ConflictContent, RunConflict, RunStanding } from "./conflicts";
export { LINK_MAX_IDS, linkCount, linkEntries, uncoveredEntries } from "./links";
export { compareInstants, isInstant } from "./instant";

export {
  abandonRun,
  acknowledge,
  addNote,
  cancelTimer,
  completeRun,
  completeStep,
  heldBy,
  reasonIsSufficient,
  reopenStep,
  resumeRun,
  reverifyStep,
  skipStep,
  startRun,
  startTimer,
} from "./commands";
export type { CommandContext, CommandError, CommandResult, CompleteStepInput, StartRunInput } from "./commands";

export {
  CLOCK_SLACK_SECONDS,
  returnGap,
  idleGapSeconds,
  nextStep,
  noLongerApplying,
  orderedSteps,
  outstandingSteps,
  progress,
  rangeFlags,
  reverificationKind,
  runOutcome,
  staleSteps,
  stepWording,
  stepsToReverify,
  timerRanSeconds,
  timerStatus,
  valuesForCompletion,
} from "./views";
export type { CompletionValuesInput, Progress, RangeFlag, ReturnGap, RunOutcome, StepView, TimerStatus, ValueError } from "./views";

// Cells. The linearity check of a run is reached only through `runLinearity`, so the thresholds
// always follow rule 6.8.
export { cellsByPosition, foldCells, spareCell } from "./cells/fold";
export { cellExpiry, daysLeft, expiryLevel } from "./cells/expiry";
export type { ExpiryInput } from "./cells/expiry";
export { suggestManufactureMonth } from "./cells/dateCode";
export { AIR_OXYGEN_FRACTION, CELL_POSITIONS, DEFAULT_LINEARITY_THRESHOLDS, flagsForPosition, ratioBand } from "./cells/linearity";
export { runCellReadings, runLinearity, runThresholds, valueByRole } from "./cells/readings";
export type * from "./cells/types";
export { cellUnitConflicts, cellUnitStated, detectColumns, detectSeparator, DIVE_LOG_CELL_SLOTS, DIVE_LOG_MAX_CELLS, DIVE_LOG_MAX_CHARACTERS, logNumber, MalformedCsvError, mappedCellCount, mappingProblem, namedCells, parseCsv, readDiveLog, statedTimeUnit, timeUnitStated } from "./cells/diveLog";
export type { CsvSeparator, DiveLog, DiveLogMapping, DiveLogSample, DiveLogUnit } from "./cells/diveLog";
export { compareCells, DEFAULT_DIVERGENCE_THRESHOLDS, gapBefore, DIVERGENCE_PERCENT_MAX, DIVERGENCE_PERCENT_MIN, DIVERGENCE_SECONDS_MAX, DIVERGENCE_SECONDS_MIN } from "./cells/divergence";
export type { DivergenceResult, DivergenceStretch, DivergenceThresholds } from "./cells/divergence";

// Statistics for the Status dashboard.
export { PSI_PER_BAR, convertPressure, pressureSeries, roleSeries } from "./stats/series";
export type { PressurePoint, SeriesPoint } from "./stats/series";
export { cellSeries, positionSeries, recordedCellIds } from "./stats/cells";
export type { CellPoint, ReadingPoint } from "./stats/cells";
export { activity } from "./stats/activity";
export type { Activity, LatestRun, RunCounts } from "./stats/activity";
export { scrubberFacts } from "./stats/scrubber";
export type { ScrubberBuild, ScrubberFacts } from "./stats/scrubber";
export { BY_THEMSELVES, clockOrder, DATE_AHEAD_MS } from "./stats/clocks";
export type { ClockOrder } from "./stats/clocks";
export { lastWork, laterFirst, liveRuns, mayFollow, orderUnknown } from "./stats/types";
export type { Moment, StatsRun } from "./stats/types";

// Cell trends.
export { cellDrift, DRIFT_MIN_READINGS, DRIFT_MIN_SPAN_DAYS, DRIFT_PER_DAYS, STANDARD_PRESSURE_MBAR, SURFACE_PRESSURE_MAX_MBAR, SURFACE_PRESSURE_MIN_MBAR, usableSurfacePressure } from "./cells/drift";
export type { DriftBasis, DriftEstimate, DriftPoint } from "./cells/drift";

// Maintenance reminders and the calendar file.
export * from "./reminders";
