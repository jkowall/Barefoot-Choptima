import { describe, expect, it } from "vitest";
import * as engine from "./index";
import type { CommandContext, CommandResult, RunEvent, RunState } from "./index";
import { THRESHOLDS, createDriver, checklistText, definition, testId, textPack } from "./testing/fixtures";

const EXPECTED_EXPORTS = [
  "BY_THEMSELVES",
  "CALENDAR_UID_DOMAIN",
  "LINK_MAX_IDS",
  "linkCount",
  "linkEntries",
  "uncoveredEntries",
  "CELL_ORDER_LEAD_MAX_DAYS",
  "CELL_ORDER_LEAD_MIN_DAYS",
  "DEFAULT_REMINDER_NOTICE_DAYS",
  "DRIFT_MIN_READINGS",
  "DRIFT_MIN_SPAN_DAYS",
  "DRIFT_PER_DAYS",
  "REMINDER_INTERVAL_MAX",
  "REMINDER_INTERVAL_MIN",
  "REMINDER_NOTES_MAX_LENGTH",
  "REMINDER_NOTICE_MAX_DAYS",
  "REMINDER_TITLE_MAX_LENGTH",
  "STANDARD_PRESSURE_MBAR",
  "SURFACE_PRESSURE_MAX_MBAR",
  "SURFACE_PRESSURE_MIN_MBAR",
  "addDays",
  "addInterval",
  "buildCalendar",
  "cellDrift",
  "cellOrderDate",
  "cellOrderDue",
  "escapeText",
  "foldLine",
  "fromDayNumber",
  "reminderDueOn",
  "reminderStatus",
  "remindersToShow",
  "usableSurfacePressure",
  "AIR_OXYGEN_FRACTION",
  "CELL_POSITIONS",
  "DEFAULT_LINEARITY_THRESHOLDS",
  "PSI_PER_BAR",
  "activity",
  "cellExpiry",
  "cellSeries",
  "cellsByPosition",
  "convertPressure",
  "daysLeft",
  "expiryLevel",
  "flagsForPosition",
  "foldCells",
  "lastWork",
  "laterFirst",
  "mayFollow",
  "orderUnknown",
  "liveRuns",
  "positionSeries",
  "pressureSeries",
  "ratioBand",
  "recordedCellIds",
  "roleSeries",
  "runCellReadings",
  "runLinearity",
  "runThresholds",
  "scrubberFacts",
  "spareCell",
  "suggestManufactureMonth",
  "valueByRole",
  // The in-water cell comparison from a dive log: pure readers, no command.
  "CLOCK_SLACK_SECONDS",
  "DEFAULT_DIVERGENCE_THRESHOLDS",
  "DIVERGENCE_PERCENT_MAX",
  "DIVERGENCE_PERCENT_MIN",
  "DIVERGENCE_SECONDS_MAX",
  "DIVERGENCE_SECONDS_MIN",
  "DIVE_LOG_CELL_SLOTS",
  "DIVE_LOG_MAX_CELLS",
  "DIVE_LOG_MAX_CHARACTERS",
  "compareCells",
  "cellUnitConflicts",
  "cellUnitStated",
  "detectColumns",
  "deviceOf",
  "detectSeparator",
  "gapBefore",
  "logNumber",
  "MalformedCsvError",
  "mappedCellCount",
  "mappingProblem",
  "namedCells",
  "parseCsv",
  "readDiveLog",
  "statedTimeUnit",
  "timeUnitStated",
  "DEVICE_ID_RANDOM_BYTES",
  "UUID_RANDOM_BYTES",
  "abandonRun",
  "acknowledge",
  "addNote",
  "cancelTimer",
  "canonicalJson",
  "checkDefinition",
  "clockOrder",
  "DATE_AHEAD_MS",
  "compareInstants",
  "completeRun",
  "completeStep",
  "conditionHolds",
  "fieldVisible",
  "foldRun",
  "formatHlc",
  "heldBy",
  "idleGapSeconds",
  "returnGap",
  "isDeviceId",
  "isInstant",
  "isUuidV7",
  "newDeviceId",
  "nextHlc",
  "nextStep",
  "noLongerApplying",
  "observeHlc",
  "orderedSteps",
  "outstandingSteps",
  "parseDecimal",
  "parseHlc",
  "progress",
  "rangeFlags",
  "reasonIsSufficient",
  "reopenStep",
  "resumeRun",
  "reverificationKind",
  "reverifyStep",
  "runConflicts",
  "runStanding",
  "runOutcome",
  "sectionInScope",
  "skipStep",
  "staleSteps",
  "startRun",
  "startTimer",
  "stepApplies",
  "stepWording",
  "stepsToReverify",
  "systemIdSource",
  "timerRanSeconds",
  "timerStatus",
  "uuidv7",
  "valuesForCompletion",
];

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

/** A run with every kind of step history: a completion, a running timer, a skip, and a resume. */
function richRun(resume = true) {
  const d = createDriver();
  const run = (command: (c: CommandContext) => CommandResult) => {
    const result = d.run(command);
    if (!result.ok) throw new Error(result.error.code);
  };
  run((c) => engine.startRun(definition, null, { runId: testId(9000), textPack }, c));
  run((c) =>
    engine.completeStep(definition, d.state(), { stepId: "cells", values: { c1: { kind: "number", raw: "10", unit: "mV" }, c2: { kind: "number", raw: "11", unit: "mV" } }, cellsByPosition: { "1": "A" } }, c),
  );
  run((c) => engine.skipStep(definition, d.state(), { stepId: "pressure", reason: "gauge broken" }, c));
  run((c) => engine.startTimer(definition, d.state(), { stepId: "prebreathe" }, c));
  if (resume) run((c) => engine.resumeRun(definition, d.state(), {}, c));
  return d;
}

describe("public API", () => {
  it("5.1 exports exactly the reviewed functions, none of which completes more than one step", () => {
    expect(Object.keys(engine).sort()).toEqual([...EXPECTED_EXPORTS].sort());
    const bulk = /all|section|bulk|batch|many|multiple|steps$|remaining|rest/i;
    const commands = Object.keys(engine).filter((name) => /^(complete|finish|mark|check|confirm|tick|done)/i.test(name));
    expect(commands.filter((name) => bulk.test(name) && name !== "checkDefinition")).toEqual([]);
  });

  it("5.1 every command returns at most one event, and only completeStep returns a step completion", () => {
    const d = richRun(false);
    const s = d.state();
    const c = { ...d.context(), newId: testId(9100) };
    const results: [string, CommandResult][] = [
      ["completeStep", engine.completeStep(definition, s, { stepId: "battery", values: { volts: { kind: "number", raw: "1.6", unit: "V" } }, cellsByPosition: {} }, c)],
      ["reverifyStep", engine.reverifyStep(definition, s, { stepId: "cells" }, c)],
      ["reopenStep", engine.reopenStep(definition, s, { stepId: "cells" }, c)],
      ["cancelTimer", engine.cancelTimer(definition, s, { stepId: "prebreathe" }, c)],
      ["addNote", engine.addNote(definition, s, { text: "n" }, c)],
      ["acknowledge", engine.acknowledge(definition, s, { kind: "stale-build", detail: {} }, c)],
      ["resumeRun", engine.resumeRun(definition, s, {}, c)],
      ["abandonRun", engine.abandonRun(definition, s, { linearityThresholds: THRESHOLDS }, c)],
      ["completeRun", engine.completeRun(definition, s, { text: checklistText, linearityThresholds: THRESHOLDS }, c)],
      ["skipStep", engine.skipStep(definition, s, { stepId: "battery", reason: "why not" }, c)],
    ];
    // Without a resume nothing awaits re-verification, and steps are outstanding; the rest are accepted.
    expect(results.filter(([, result]) => !result.ok).map(([name]) => name)).toEqual(["reverifyStep", "completeRun"]);
    for (const [name, result] of results) {
      if (!result.ok) continue;
      expect(Array.isArray(result.value), name).toBe(false);
      expect(result.value.type === "step.completed", name).toBe(name === "completeStep");
    }
  });

  it("5.1 completing the run changes no step's status", () => {
    const d = createDriver();
    const start = d.run((c) => engine.startRun({ ...definition, kind: "postDive" }, null, { runId: testId(9001), textPack, sectionIds: ["prep"] }, c));
    expect(start.ok).toBe(true);
    for (const stepId of ["cells", "pressure", "scrubber"]) {
      expect(d.run((c) => engine.skipStep(definition, d.state(), { stepId, reason: "skip it" }, c)).ok).toBe(true);
    }
    const before = d.state().steps;
    expect(d.run((c) => engine.completeRun(definition, d.state(), { text: checklistText, linearityThresholds: THRESHOLDS }, c)).ok).toBe(true);
    expect(d.state().steps).toEqual(before);
  });
});

describe("purity", () => {
  const sources = import.meta.glob<string>(["./**/*.ts", "!./**/*.test.ts", "!./testing/**", "!./cells/**"], {
    query: "?raw",
    import: "default",
    eager: true,
  });

  it("2 engine modules read no clock, randomness, storage, DOM, or React, apart from systemIdSource", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(5);
    const forbidden = [/Date\.now\(/, /new Date\(\)/, /Math\.random\(/, /getRandomValues\(/, /from "react/, /indexedDB/, /localStorage/, /\bdocument\./, /\bwindow\./, /\bfetch\(/];
    for (const [path, source] of Object.entries(sources)) {
      const checked = path === "./ids.ts" ? source.replace(/export function systemIdSource[\s\S]*$/, "") : source;
      for (const pattern of forbidden) expect(pattern.test(checked), `${path} matches ${String(pattern)}`).toBe(false);
    }
  });

  it("2 engine modules contain no em or en dashes", () => {
    for (const [path, source] of Object.entries(sources)) expect(/[\u2013\u2014]/.test(source), path).toBe(false);
  });
});

describe("immutability", () => {
  it("1.1 the fold and every command run on deeply frozen inputs and return new objects", () => {
    const d = richRun();
    const events: readonly RunEvent[] = deepFreeze([...d.events()]);
    const state: RunState | null = deepFreeze(engine.foldRun(events));
    if (state === null) throw new Error("fold");
    const def = deepFreeze(structuredClone(definition));
    const text = deepFreeze(structuredClone(checklistText));
    const pack = deepFreeze(structuredClone(textPack));
    const c = deepFreeze({ ...d.context(), newId: testId(9200) });
    const cells = deepFreeze({ "1": "A", "2": "B" });
    const values = deepFreeze({ volts: { kind: "number", raw: " 1.6 ", unit: "V" } as const });
    const calls: (() => unknown)[] = [
      () => engine.foldRun(events),
      () => engine.startRun(def, null, deepFreeze({ runId: testId(9300), textPack: pack }), c),
      () => engine.completeStep(def, state, deepFreeze({ stepId: "battery", values, cellsByPosition: cells }), c),
      () => engine.completeStep(def, state, deepFreeze({ stepId: "prebreathe", values: {}, cellsByPosition: cells, overrideReason: "early" }), c),
      () => engine.skipStep(def, state, deepFreeze({ stepId: "battery", reason: "reason" }), c),
      () => engine.reopenStep(def, state, deepFreeze({ stepId: "cells", reason: "redo" }), c),
      () => engine.startTimer(def, state, deepFreeze({ stepId: "prebreathe" }), c),
      () => engine.cancelTimer(def, state, deepFreeze({ stepId: "prebreathe" }), c),
      () => engine.reverifyStep(def, state, deepFreeze({ stepId: "cells" }), c),
      () => engine.resumeRun(def, state, deepFreeze({}), c),
      () => engine.acknowledge(def, state, deepFreeze({ kind: "expired-cell", detail: { cellId: "A" } }), c),
      () => engine.addNote(def, state, deepFreeze({ text: "note", stepId: "cells" }), c),
      () => engine.completeRun(def, state, deepFreeze({ text, linearityThresholds: THRESHOLDS }), c),
      () => engine.abandonRun(def, state, deepFreeze({ reason: "done", linearityThresholds: THRESHOLDS }), c),
      () => engine.orderedSteps(def, state),
      () => engine.staleSteps(def, text, state),
      () => engine.stepsToReverify(def, state),
      () => engine.reverificationKind(def, "prebreathe"),
      () => engine.runOutcome(def, text, state),
      () => engine.noLongerApplying(def, state),
      () => engine.checkDefinition(def, text),
    ];
    const snapshot = JSON.stringify([events, state, def, text]);
    for (const call of calls) expect(call).not.toThrow();
    expect(JSON.stringify([events, state, def, text])).toBe(snapshot);
  });
});
