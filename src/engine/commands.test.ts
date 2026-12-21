import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import type { ChecklistDefinition } from "../checklists/types";
import type { RunEvent, RunState } from "./types";
import type { CommandContext, CommandResult, CompleteStepInput } from "./commands";
import {
  abandonRun,
  acknowledge,
  addNote,
  cancelTimer,
  completeRun,
  completeStep,
  heldBy,
  reopenStep,
  resumeRun,
  reverifyStep,
  skipStep,
  startRun,
  startTimer,
} from "./commands";
import type { FieldInput } from "./values";
import { foldRun } from "./fold";
import { parseHlc } from "./hlc";
import { noLongerApplying, outstandingSteps, rangeFlags, reverificationKind, runOutcome, staleSteps, stepsToReverify, timerStatus } from "./views";
import type { Driver } from "./testing/fixtures";
import { SECTION_CHECKS, SECTION_PREP, THRESHOLDS, checklistText, createDriver, definition, instantAt, testHlc, testId, textPack } from "./testing/fixtures";
import { middleDefinition, preludeOps, simulateDevices } from "./testing/devices";
import type { DeviceOp } from "./testing/devices";
import { as010 } from "./testing/release010";

const RUN_ID = testId(9999);
const CELLS = { "1": "cell-A", "2": "cell-B" } as const;

const num = (raw: string, unit: "mV" | "V" | "min" | "bar" | "psi" | "%" = "mV"): FieldInput => ({ kind: "number", raw, unit });
const choice = (option: string): FieldInput => ({ kind: "choice", option });
const text = (value: string): FieldInput => ({ kind: "text", text: value });

function start(sectionIds?: readonly string[]): Driver {
  const d = createDriver();
  const result = d.run((c) => startRun(definition, null, { runId: RUN_ID, textPack, ...(sectionIds === undefined ? {} : { sectionIds }) }, c));
  if (!result.ok) throw new Error(`start failed: ${result.error.code}`);
  return d;
}

function complete(d: Driver, stepId: string, values: CompleteStepInput["values"] = {}, extra: Partial<CompleteStepInput> = {}): CommandResult {
  return d.run((c) => completeStep(definition, d.state(), { stepId, values, cellsByPosition: CELLS, ...extra }, c));
}

function must(result: CommandResult): RunEvent {
  if (!result.ok) throw new Error(`expected ok, got ${result.error.code}`);
  return result.value;
}

const doCells = (d: Driver) => must(complete(d, "cells", { c1: num("10.5"), c2: num("11") }));
const doPressure = (d: Driver) => must(complete(d, "pressure", { o2: num("200", "bar") }));
const doScrubber = (d: Driver, kind: "axial" | "radial", sorb = "granular") =>
  must(complete(d, "scrubber", { kind: choice(kind), sorb: choice(sorb), ...(kind === "radial" ? { minutes: num("30", "min") } : {}) }));
function doPrebreathe(d: Driver) {
  must(d.run((c) => startTimer(definition, d.state(), { stepId: "prebreathe" }, c)));
  d.wait(180);
  return must(complete(d, "prebreathe"));
}
const doBattery = (d: Driver) => must(complete(d, "battery", { volts: num("1.6", "V") }));
const doLoop = (d: Driver) => must(complete(d, "loop"));

function doAll(d: Driver, kind: "axial" | "radial" = "axial") {
  doCells(d);
  doPressure(d);
  doScrubber(d, kind);
  if (kind === "radial") must(complete(d, "packing"));
  doPrebreathe(d);
  doBattery(d);
  doLoop(d);
}

const finish = (d: Driver) => d.run((c) => completeRun(definition, d.state(), { text: checklistText, linearityThresholds: THRESHOLDS }, c));

describe("context and content checks", () => {
  it("5 rejects a malformed context with a typed error", () => {
    const d = start();
    const good = d.context();
    const cases: [CommandContext, string][] = [
      [{ ...good, now: "yesterday" }, "now"],
      [{ ...good, hlc: "nope" }, "hlc"],
      [{ ...good, newId: "not-a-uuid" }, "newId"],
      [{ ...good, idleGapThresholdSeconds: -1 }, "idleGapThresholdSeconds"],
      [{ ...good, idleGapThresholdSeconds: Number.NaN }, "idleGapThresholdSeconds"],
    ];
    for (const [context, field] of cases) {
      expect(abandonRun(definition, d.state(), { linearityThresholds: THRESHOLDS }, context)).toEqual({ ok: false, error: { code: "invalid-context", field } });
    }
  });

  it("5 rejects a definition that is not the one the run started with", () => {
    const d = start();
    const other = { ...definition, structureVersion: 2 };
    expect(complete(d, "pressure").ok).toBe(false);
    expect(d.run((c) => abandonRun(other, d.state(), { linearityThresholds: THRESHOLDS }, c))).toEqual({ ok: false, error: { code: "content-mismatch" } });
    expect(d.run((c) => completeRun(definition, d.state(), { text: { ...checklistText, textVersion: 4 }, linearityThresholds: THRESHOLDS }, c))).toEqual({
      ok: false,
      error: { code: "content-mismatch" },
    });
  });
});

describe("2.2 instants", () => {
  it("2.2 an instant is recorded as passed in and never rewritten", () => {
    const d = start();
    const now = "2026-12-19T12:00:05Z";
    const event = must(addNote(definition, d.state(), { text: "n" }, { ...d.context(), now, newId: testId(7777) }));
    expect(event.at).toBe(now);
    expect(foldRun([...d.events(), event])?.notes[0]?.at).toBe(now);
  });
});

describe("5.13 and 5.14 stamps and content", () => {
  it("5.13 every command on an existing run is rejected with stamp-not-later unless its stamp is later than lastHlc", () => {
    const d = start();
    doPressure(d);
    const s = d.state();
    const last = d.events().at(-1)?.hlc ?? "";
    expect(s.lastHlc).toBe(last);
    const equal = { ...d.context(), hlc: last };
    const earlier = { ...d.context(), hlc: d.events()[0]?.hlc ?? "" };
    const rejected = { ok: false, error: { code: "stamp-not-later", lastHlc: last } };
    expect(addNote(definition, s, { text: "n" }, equal)).toEqual(rejected);
    expect(abandonRun(definition, s, { linearityThresholds: THRESHOLDS }, earlier)).toEqual(rejected);
    expect(resumeRun(definition, s, {}, equal)).toEqual(rejected);
    expect(completeStep(definition, s, { stepId: "battery", values: { volts: num("1.6", "V") }, cellsByPosition: {} }, equal)).toEqual(rejected);
    expect(addNote(definition, s, { text: "n" }, d.context()).ok).toBe(true);
  });

  it("5.13 an event the fold did not apply still raises lastHlc, so commands stamp after it", () => {
    const d = start();
    must(d.run((c) => abandonRun(definition, d.state(), { linearityThresholds: THRESHOLDS }, c)));
    const late = must(abandonRun(definition, { ...d.state(), status: "active" }, { reason: "again", linearityThresholds: THRESHOLDS }, d.context()));
    // A second terminal event ordered after the end is an anomaly, but its stamp still counts.
    const state = foldRun([...d.events(), late]);
    expect(state?.anomalies).toEqual([{ eventId: late.id, reason: "after-run-ended" }]);
    expect(state?.lastHlc).toBe(late.hlc);
  });

  it("5.14 rejects a definition of another content version, a malformed context, and a second start", () => {
    const d = start();
    expect(abandonRun({ ...definition, structureVersion: 2 }, d.state(), { linearityThresholds: THRESHOLDS }, d.context())).toEqual({ ok: false, error: { code: "content-mismatch" } });
    expect(abandonRun(definition, d.state(), { linearityThresholds: THRESHOLDS }, { ...d.context(), now: "soon" })).toEqual({ ok: false, error: { code: "invalid-context", field: "now" } });
    expect(startRun(definition, d.state(), { runId: RUN_ID, textPack }, d.context())).toEqual({ ok: false, error: { code: "run-already-started" } });
  });
});

describe("5.15 cell check thresholds on the ending event", () => {
  it("5.15 completeRun records the thresholds on its event, and only the two thresholds", () => {
    const d = start();
    doAll(d);
    const event = must(d.run((c) => completeRun(definition, d.state(), { text: checklistText, linearityThresholds: { ...THRESHOLDS, extra: 9 } as typeof THRESHOLDS }, c)));
    expect(event).toMatchObject({ type: "run.completed", linearityThresholds: { betweenCells: 0.03, absolute: 0.05 } });
    expect(event.type === "run.completed" ? Object.keys(event.linearityThresholds ?? {}) : []).toEqual(["betweenCells", "absolute"]);
    expect(d.state().linearityThresholds).toEqual(THRESHOLDS);
  });

  it("5.15 abandonRun records the thresholds on its event", () => {
    const d = start();
    const event = must(d.run((c) => abandonRun(definition, d.state(), { reason: "weather", linearityThresholds: { betweenCells: 0.1, absolute: 1 } }, c)));
    expect(event).toMatchObject({ type: "run.abandoned", reason: "weather", linearityThresholds: { betweenCells: 0.1, absolute: 1 } });
  });

  it("5.15 each threshold must be a finite number above 0 and at most 1, otherwise invalid-thresholds", () => {
    const d = start();
    const bad: readonly (readonly [number, number, "betweenCells" | "absolute"])[] = [
      [0, 0.05, "betweenCells"],
      [-0.01, 0.05, "betweenCells"],
      [Number.NaN, 0.05, "betweenCells"],
      [Number.POSITIVE_INFINITY, 0.05, "betweenCells"],
      [0.03, 1.0001, "absolute"],
      [0.03, 0, "absolute"],
    ];
    for (const [betweenCells, absolute, field] of bad) {
      expect(abandonRun(definition, d.state(), { linearityThresholds: { betweenCells, absolute } }, d.context())).toEqual({ ok: false, error: { code: "invalid-thresholds", field } });
    }
    doAll(d);
    expect(completeRun(definition, d.state(), { text: checklistText, linearityThresholds: { betweenCells: 2, absolute: 0.05 } }, d.context())).toEqual({
      ok: false,
      error: { code: "invalid-thresholds", field: "betweenCells" },
    });
    expect(d.state().status).toBe("active");
  });
});

describe("5.3 startRun", () => {
  it("5.3 records the ContentRef, kind, and generation", () => {
    const d = start();
    expect(d.events()[0]).toMatchObject({
      type: "run.started",
      runId: RUN_ID,
      content: { checklistId: "assembly.gen2", structureVersion: 1, textPackId: "original", textVersion: 3 },
      kind: "assembly",
      generation: "gen2",
    });
    expect(d.events()[0]).not.toHaveProperty("sectionIds");
  });

  it("5.3 records a section scope of the definition's section ids", () => {
    const d = start([SECTION_CHECKS]);
    expect(d.state().sectionIds).toEqual([SECTION_CHECKS]);
  });

  it("5.3 rejects an empty, duplicated, or unknown scope with invalid-scope", () => {
    for (const sectionIds of [[], [SECTION_PREP, SECTION_PREP], ["nope"], [SECTION_PREP, "nope"]]) {
      const d = createDriver();
      expect(d.run((c) => startRun(definition, null, { runId: RUN_ID, textPack, sectionIds }, c))).toEqual({
        ok: false,
        error: { code: "invalid-scope" },
      });
    }
  });

  it("5.3 rejects a second start, a bad run id, and missing text", () => {
    const d = start();
    expect(d.run((c) => startRun(definition, d.state(), { runId: RUN_ID, textPack }, c))).toEqual({ ok: false, error: { code: "run-already-started" } });
    expect(d.run((c) => startRun(definition, null, { runId: "r1", textPack }, c))).toEqual({ ok: false, error: { code: "invalid-input", field: "runId" } });
    expect(d.run((c) => startRun(definition, null, { runId: RUN_ID, textPack: { id: "original", checklists: {} } }, c))).toEqual({
      ok: false,
      error: { code: "text-missing", checklistId: "assembly.gen2" },
    });
  });
});

describe("5.2 ended runs", () => {
  it("5.2 once the run has ended every command is rejected with run-ended, except addNote", () => {
    const d = start();
    must(d.run((c) => abandonRun(definition, d.state(), { reason: "weather", linearityThresholds: THRESHOLDS }, c)));
    const s = d.state();
    const c = d.context();
    const ended = { ok: false, error: { code: "run-ended" } };
    expect(startRun(definition, s, { runId: RUN_ID, textPack }, c)).toEqual(ended);
    expect(completeStep(definition, s, { stepId: "pressure", values: { o2: num("1", "bar") }, cellsByPosition: {} }, c)).toEqual(ended);
    expect(skipStep(definition, s, { stepId: "pressure", reason: "because" }, c)).toEqual(ended);
    expect(reopenStep(definition, s, { stepId: "pressure" }, c)).toEqual(ended);
    expect(startTimer(definition, s, { stepId: "prebreathe" }, c)).toEqual(ended);
    expect(cancelTimer(definition, s, { stepId: "prebreathe" }, c)).toEqual(ended);
    expect(reverifyStep(definition, s, { stepId: "cells" }, c)).toEqual(ended);
    expect(resumeRun(definition, s, {}, c)).toEqual(ended);
    expect(acknowledge(definition, s, { kind: "stale-build", detail: {} }, c)).toEqual(ended);
    expect(completeRun(definition, s, { text: checklistText, linearityThresholds: THRESHOLDS }, c)).toEqual(ended);
    expect(abandonRun(definition, s, { linearityThresholds: THRESHOLDS }, c)).toEqual(ended);
    must(d.run((ctx) => addNote(definition, d.state(), { text: "Loop flooded on the boat." }, ctx)));
    expect(d.state().notes).toEqual([{ at: d.events()[2]?.at, text: "Loop flooded on the boat." }]);
  });
});

describe("5.4 and 5.5 completeStep", () => {
  it("5.4 rejects an unknown step", () => {
    expect(complete(start(), "nope")).toEqual({ ok: false, error: { code: "unknown-step", stepId: "nope" } });
  });

  it("5.4 rejects a step whose appliesWhen does not hold (step-not-applicable)", () => {
    const d = start();
    expect(complete(d, "packing")).toEqual({ ok: false, error: { code: "step-not-applicable", stepId: "packing" } });
    doScrubber(d, "axial");
    expect(complete(d, "packing")).toEqual({ ok: false, error: { code: "step-not-applicable", stepId: "packing" } });
  });

  it("5.4 and 6.6 rejects completing a step outside the run's scope", () => {
    const d = start([SECTION_CHECKS]);
    expect(complete(d, "pressure", { o2: num("200", "bar") })).toEqual({ ok: false, error: { code: "step-not-applicable", stepId: "pressure" } });
  });

  it("5.4 rejects a completed step (already-completed) or a skipped one (not-pending) until it is reopened", () => {
    const d = start();
    doPressure(d);
    expect(complete(d, "pressure", { o2: num("190", "bar") })).toEqual({ ok: false, error: { code: "already-completed", stepId: "pressure" } });
    must(d.run((c) => skipStep(definition, d.state(), { stepId: "battery", reason: "spare pack" }, c)));
    expect(complete(d, "battery", { volts: num("1.6", "V") })).toEqual({ ok: false, error: { code: "not-pending", stepId: "battery" } });
    must(d.run((c) => reopenStep(definition, d.state(), { stepId: "battery" }, c)));
    must(complete(d, "battery", { volts: num("1.6", "V") }));
    expect(d.state().steps["battery"]).toMatchObject({ status: "completed", completions: 1 });
  });

  it("5.4 rejects a visible required field with no value (missing-value), counting blanks as no value", () => {
    const d = start();
    expect(complete(d, "cells", { c1: num("10") })).toEqual({ ok: false, error: { code: "missing-value", fieldIds: ["c2"] } });
    expect(complete(d, "cells", { c1: num("  "), c2: num("") })).toEqual({ ok: false, error: { code: "missing-value", fieldIds: ["c1", "c2"] } });
    // The dependent field is required only while visible.
    expect(complete(d, "scrubber", { kind: choice("radial"), sorb: choice("granular") })).toEqual({
      ok: false,
      error: { code: "missing-value", fieldIds: ["minutes"] },
    });
  });

  it("5.4 rejects a number that does not parse (invalid-number)", () => {
    const d = start();
    expect(complete(d, "cells", { c1: num("10mV"), c2: num("1e1") })).toEqual({ ok: false, error: { code: "invalid-number", fieldIds: ["c1", "c2"] } });
  });

  it("5.4 rejects a choice that is not an option (invalid-choice) and text over maxLength (text-too-long)", () => {
    const d = start();
    expect(complete(d, "scrubber", { kind: choice("rotary"), sorb: choice("granular") })).toEqual({
      ok: false,
      error: { code: "invalid-choice", fieldIds: ["kind"] },
    });
    expect(complete(d, "scrubber", { kind: choice("axial"), sorb: choice("granular"), note: text("x".repeat(21)) })).toEqual({
      ok: false,
      error: { code: "text-too-long", fieldIds: ["note"] },
    });
    must(complete(d, "scrubber", { kind: choice("axial"), sorb: choice("granular"), note: text("x".repeat(20)) }));
  });

  it("5.4 rejects a value of the wrong kind or unit for its field (invalid-value)", () => {
    const d = start();
    expect(complete(d, "cells", { c1: num("10", "V"), c2: choice("radial") })).toEqual({ ok: false, error: { code: "invalid-value", fieldIds: ["c1", "c2"] } });
    expect(complete(d, "pressure", { o2: num("200", "mV") })).toEqual({ ok: false, error: { code: "invalid-value", fieldIds: ["o2"] } });
  });

  it("5.4 rejects a value for a field that is not visible (unexpected-value)", () => {
    const d = start();
    expect(complete(d, "scrubber", { kind: choice("axial"), sorb: choice("granular"), minutes: num("30", "min") })).toEqual({
      ok: false,
      error: { code: "unexpected-value", fieldIds: ["minutes"] },
    });
    expect(complete(d, "pressure", { o2: num("200", "bar"), ghost: text("boo") })).toEqual({
      ok: false,
      error: { code: "unexpected-value", fieldIds: ["ghost"] },
    });
  });

  it("5.4 rejects a timed step whose timer was never started (timer-not-started)", () => {
    expect(complete(start(), "prebreathe")).toEqual({ ok: false, error: { code: "timer-not-started", stepId: "prebreathe" } });
  });

  it("5.4 rejects finishing before the minimum without an override, reporting the seconds remaining", () => {
    const d = start();
    must(d.run((c) => startTimer(definition, d.state(), { stepId: "prebreathe" }, c)));
    d.wait(60);
    // The command itself advances the clock one second: 61 seconds elapsed of 180.
    expect(complete(d, "prebreathe")).toEqual({ ok: false, error: { code: "timer-minimum-not-met", stepId: "prebreathe", secondsRemaining: 119 } });
    expect(complete(d, "prebreathe", {}, { overrideReason: " a b " })).toMatchObject({ ok: false, error: { code: "timer-minimum-not-met" } });
    expect(complete(d, "prebreathe", {}, { overrideReason: "\t\n  " })).toMatchObject({ ok: false, error: { code: "timer-minimum-not-met" } });
  });

  it("5.5 records an early finish with its override reason in the timer record", () => {
    const d = start();
    must(d.run((c) => startTimer(definition, d.state(), { stepId: "prebreathe" }, c)));
    const startedAt = d.events()[1]?.at;
    const event = must(complete(d, "prebreathe", {}, { overrideReason: "Boat leaving" }));
    expect(event).toMatchObject({
      type: "step.completed",
      timer: { startedAt, endedAt: event.at, minimumSeconds: 180, override: { reason: "Boat leaving" } },
    });
  });

  it("5.5 records the timer without an override once the minimum has elapsed, even if a reason is given", () => {
    const d = start();
    const event = doPrebreathe(d);
    if (event.type !== "step.completed") throw new Error("type");
    expect(event.timer).toEqual({ startedAt: instantAt(2), endedAt: instantAt(183), minimumSeconds: 180 });
    const again = start();
    must(again.run((c) => startTimer(definition, again.state(), { stepId: "prebreathe" }, c)));
    again.wait(200);
    expect(must(complete(again, "prebreathe", {}, { overrideReason: "not needed" }))).not.toHaveProperty("timer.override");
  });

  it("5.5 records every visible field that was given a value, with the cell in each bound position", () => {
    const d = start();
    const event = must(d.run((c) => completeStep(definition, d.state(), { stepId: "cells", values: { c1: num(" 10.50 "), c2: num("9"), slow1: { kind: "toggle", on: true } }, cellsByPosition: { "1": "cell-A" } }, c)));
    expect(event).toMatchObject({
      type: "step.completed",
      values: {
        c1: { kind: "number", raw: "10.50", unit: "mV", cellId: "cell-A" },
        c2: { kind: "number", raw: "9", unit: "mV" },
        slow1: { kind: "toggle", on: true, cellId: "cell-A" },
      },
    });
    if (event.type !== "step.completed") throw new Error("type");
    expect(event.values["c2"]).not.toHaveProperty("cellId");
    const scrubber = doScrubber(d, "axial");
    if (scrubber.type !== "step.completed") throw new Error("type");
    expect(Object.keys(scrubber.values).sort()).toEqual(["kind", "sorb"]);
  });
});

describe("6.1 and 6.4 stored values", () => {
  it("6.1 a number is stored as typed, trimmed: entering 11.50 stores 11.50", () => {
    const d = start();
    must(complete(d, "cells", { c1: num("11.50"), c2: num("\t09,0 ") }));
    expect(d.state().steps["cells"]?.values).toMatchObject({ c1: { raw: "11.50" }, c2: { raw: "09,0" } });
  });

  it("6.1 no accepted number is ever rewritten beyond trimming", () => {
    fc.assert(
      fc.property(fc.stringMatching(/^-?[0-9]{1,5}([.,][0-9]{0,5})?$/), fc.constantFrom("", " ", "\t", "  "), fc.constantFrom("", " ", "\n"), (raw, before, after) => {
        const d = start();
        must(complete(d, "pressure", { o2: num(before + raw + after, "psi") }));
        expect(d.state().steps["pressure"]?.values["o2"]).toEqual({ kind: "number", raw, unit: "psi" });
      }),
      { numRuns: 100 },
    );
  });

  it("6.4 a pressure keeps the unit it was entered in", () => {
    const d = start();
    must(complete(d, "pressure", { o2: num("3000", "psi") }));
    expect(d.state().steps["pressure"]?.values["o2"]).toEqual({ kind: "number", raw: "3000", unit: "psi" });
  });
});

describe("5.6 skip and reopen", () => {
  it("5.6 skipStep needs a reason of at least 3 non-space characters", () => {
    const d = start();
    for (const reason of ["", "ab", " a b ", "\u00a0a\u00a0b\u00a0"]) {
      expect(d.run((c) => skipStep(definition, d.state(), { stepId: "pressure", reason }, c))).toEqual({ ok: false, error: { code: "reason-too-short" } });
    }
    must(d.run((c) => skipStep(definition, d.state(), { stepId: "pressure", reason: "a b c" }, c)));
    expect(d.state().steps["pressure"]).toMatchObject({ status: "skipped", skippedReason: "a b c" });
  });

  it("5.6 skipStep needs a pending step that applies", () => {
    const d = start([SECTION_PREP]);
    doPressure(d);
    expect(d.run((c) => skipStep(definition, d.state(), { stepId: "pressure", reason: "why not" }, c))).toEqual({
      ok: false,
      error: { code: "not-pending", stepId: "pressure" },
    });
    expect(d.run((c) => skipStep(definition, d.state(), { stepId: "battery", reason: "out of scope" }, c))).toEqual({
      ok: false,
      error: { code: "step-not-applicable", stepId: "battery" },
    });
    expect(d.run((c) => skipStep(definition, d.state(), { stepId: "nope", reason: "why not" }, c))).toEqual({ ok: false, error: { code: "unknown-step", stepId: "nope" } });
  });

  it("5.6 reopenStep needs a completed or skipped step", () => {
    const d = start();
    expect(d.run((c) => reopenStep(definition, d.state(), { stepId: "pressure" }, c))).toEqual({ ok: false, error: { code: "not-reopenable", stepId: "pressure" } });
    doPressure(d);
    must(d.run((c) => reopenStep(definition, d.state(), { stepId: "pressure", reason: "misread" }, c)));
    expect(d.state().steps["pressure"]).toMatchObject({ status: "pending", completions: 1 });
    expect(d.events().at(-1)).toMatchObject({ type: "step.reopened", reason: "misread" });
  });
});

describe("5.7 timers", () => {
  it("5.7 startTimer needs a pending step that applies and has a timer; starting again restarts it", () => {
    const d = start();
    expect(d.run((c) => startTimer(definition, d.state(), { stepId: "pressure" }, c))).toEqual({ ok: false, error: { code: "no-timer", stepId: "pressure" } });
    must(d.run((c) => startTimer(definition, d.state(), { stepId: "prebreathe" }, c)));
    d.wait(100);
    must(d.run((c) => startTimer(definition, d.state(), { stepId: "prebreathe" }, c)));
    expect(d.state().steps["prebreathe"]?.timerStartedAt).toBe(instantAt(d.now()));
    d.wait(100);
    expect(complete(d, "prebreathe")).toMatchObject({ ok: false, error: { code: "timer-minimum-not-met", secondsRemaining: 79 } });
    d.wait(100);
    must(complete(d, "prebreathe"));
    expect(d.run((c) => startTimer(definition, d.state(), { stepId: "prebreathe" }, c))).toEqual({ ok: false, error: { code: "not-pending", stepId: "prebreathe" } });
    const scoped = start([SECTION_PREP]);
    expect(scoped.run((c) => startTimer(definition, scoped.state(), { stepId: "prebreathe" }, c))).toEqual({
      ok: false,
      error: { code: "step-not-applicable", stepId: "prebreathe" },
    });
  });

  it("5.7 cancelTimer needs a running timer", () => {
    const d = start();
    expect(d.run((c) => cancelTimer(definition, d.state(), { stepId: "prebreathe" }, c))).toEqual({ ok: false, error: { code: "timer-not-running", stepId: "prebreathe" } });
    must(d.run((c) => startTimer(definition, d.state(), { stepId: "prebreathe" }, c)));
    must(d.run((c) => cancelTimer(definition, d.state(), { stepId: "prebreathe" }, c)));
    expect(d.state().steps["prebreathe"]?.timerStartedAt).toBeUndefined();
    expect(complete(d, "prebreathe")).toEqual({ ok: false, error: { code: "timer-not-started", stepId: "prebreathe" } });
  });

  it("7.1 and 7.2 the countdown comes from the latest timer.started and survives a reload", () => {
    const d = start();
    must(d.run((c) => startTimer(definition, d.state(), { stepId: "prebreathe" }, c)));
    const reloaded = foldRun([...d.events()].reverse());
    const step = definition.sections[1]?.steps[1];
    if (reloaded === null || step === undefined) throw new Error("fixture");
    expect(timerStatus(step, reloaded.steps["prebreathe"], instantAt(d.now() + 50))).toMatchObject({ kind: "running", elapsedMs: 50_000, remainingSeconds: 130 });
  });

  it("7.3 completing a timed step early is possible only through an override written to the log", () => {
    const d = start();
    must(d.run((c) => startTimer(definition, d.state(), { stepId: "prebreathe" }, c)));
    expect(complete(d, "prebreathe").ok).toBe(false);
    must(complete(d, "prebreathe", {}, { overrideReason: "Surface conditions" }));
    expect(d.state().steps["prebreathe"]?.timer?.override).toEqual({ reason: "Surface conditions" });
  });
});

describe("5.8 to 5.12 completing the run", () => {
  it("5.8 completeRun is rejected with steps-outstanding, naming them", () => {
    const d = start();
    doCells(d);
    expect(finish(d)).toEqual({ ok: false, error: { code: "steps-outstanding", stepIds: ["pressure", "scrubber", "prebreathe", "battery", "loop"] } });
  });

  it("5.8 a full run completes with every applicable step completed or skipped", () => {
    const d = start();
    doCells(d);
    doPressure(d);
    doScrubber(d, "radial", "cartridge");
    must(complete(d, "packing"));
    must(d.run((c) => startTimer(definition, d.state(), { stepId: "prebreathe" }, c)));
    must(complete(d, "prebreathe", {}, { overrideReason: "Override on purpose" }));
    must(d.run((c) => skipStep(definition, d.state(), { stepId: "battery", reason: "Battery not fitted" }, c)));
    doLoop(d);
    must(finish(d));
    expect(d.state().status).toBe("completed");
    expect(runOutcome(definition, checklistText, d.state())).toEqual({ kind: "completed" });
  });

  it("5.8 and 6.6 a scoped run completes with only the in-scope steps done", () => {
    const d = start([SECTION_PREP]);
    doCells(d);
    doPressure(d);
    doScrubber(d, "radial");
    expect(outstandingSteps(definition, d.state())).toEqual([]);
    must(finish(d));
    expect(d.state().status).toBe("completed");
  });

  it("5.9 a value outside its range is recorded exactly as typed and flagged, never rejected", () => {
    const d = start();
    must(complete(d, "cells", { c1: num("8.90"), c2: num("13.5") }));
    const values = d.state().steps["cells"]?.values ?? {};
    expect(values).toMatchObject({ c1: { raw: "8.90" }, c2: { raw: "13.5" } });
    const cells = definition.sections[0]?.steps[0];
    if (cells === undefined) throw new Error("fixture");
    expect(rangeFlags(cells, values).map((flag) => [flag.fieldId, flag.raw, flag.direction])).toEqual([
      ["c1", "8.90", "below"],
      ["c2", "13.5", "above"],
    ]);
  });

  it("5.10 a step whose dependency changed after it was completed is stale and blocks completeRun", () => {
    const d = start();
    doAll(d, "radial");
    must(d.run((c) => reopenStep(definition, d.state(), { stepId: "scrubber" }, c)));
    doScrubber(d, "radial", "cartridge");
    // packing depends through appliesWhen and its text variant; loop through a field's visibleWhen.
    expect(staleSteps(definition, checklistText, d.state())).toEqual(["packing", "loop"]);
    expect(finish(d)).toEqual({ ok: false, error: { code: "steps-stale", stepIds: ["packing", "loop"] } });
    must(d.run((c) => reopenStep(definition, d.state(), { stepId: "packing" }, c)));
    must(complete(d, "packing"));
    expect(staleSteps(definition, checklistText, d.state())).toEqual(["loop"]);
    must(d.run((c) => reopenStep(definition, d.state(), { stepId: "loop" }, c)));
    doLoop(d);
    expect(staleSteps(definition, checklistText, d.state())).toEqual([]);
    must(finish(d));
  });

  it("5.10 a dependency through a field's visibleWhen or a text variant also makes a step stale", () => {
    const d = start();
    doLoop(d); // loop's remark field is visible only while the scrubber is axial
    doScrubber(d, "axial");
    expect(staleSteps(definition, checklistText, d.state())).toEqual(["loop"]);
    const variantOnly = { ...checklistText, steps: { ...checklistText.steps, pressure: { action: "x", variants: [{ when: { stepId: "cells", fieldId: "c1", equals: "y" }, action: "y" }] } } };
    const e = start();
    doPressure(e);
    doCells(e);
    expect(staleSteps(definition, variantOnly, e.state())).toEqual(["pressure"]);
    expect(staleSteps(definition, checklistText, e.state())).toEqual([]);
  });

  it("5.10 a skipped dependency makes a step stale only when the skip came after the completion", () => {
    const before = start();
    must(before.run((c) => skipStep(definition, before.state(), { stepId: "scrubber", reason: "Not checked" }, c)));
    doLoop(before);
    expect(staleSteps(definition, checklistText, before.state())).toEqual([]);

    const after = start();
    doScrubber(after, "axial");
    doLoop(after);
    must(after.run((c) => reopenStep(definition, after.state(), { stepId: "scrubber" }, c)));
    must(after.run((c) => skipStep(definition, after.state(), { stepId: "scrubber", reason: "Not checked" }, c)));
    expect(staleSteps(definition, checklistText, after.state())).toEqual(["loop"]);
  });

  it("5.10 redoing a stale step always clears its staleness, whatever its dependencies did", () => {
    const action = fc.constantFrom("reopen-scrubber", "complete-axial", "complete-radial", "skip-scrubber");
    fc.assert(
      fc.property(fc.array(action, { maxLength: 6 }), (actions) => {
        const d = start();
        doScrubber(d, "axial");
        doLoop(d);
        for (const a of actions) {
          const status = d.state().steps["scrubber"]?.status ?? "pending";
          if (a === "reopen-scrubber" && status !== "pending") must(d.run((c) => reopenStep(definition, d.state(), { stepId: "scrubber" }, c)));
          if (a === "complete-axial" && status === "pending") doScrubber(d, "axial");
          if (a === "complete-radial" && status === "pending") doScrubber(d, "radial");
          if (a === "skip-scrubber" && status === "pending") must(d.run((c) => skipStep(definition, d.state(), { stepId: "scrubber", reason: "skip it" }, c)));
        }
        for (const stepId of staleSteps(definition, checklistText, d.state())) {
          must(d.run((c) => reopenStep(definition, d.state(), { stepId }, c)));
          must(complete(d, stepId));
        }
        expect(staleSteps(definition, checklistText, d.state())).toEqual([]);
      }),
      { numRuns: 100 },
    );
  });

  it("5.11 a completed step that no longer applies is neither stale nor required, and is shown as no longer applying", () => {
    const d = start();
    doAll(d, "radial");
    must(d.run((c) => reopenStep(definition, d.state(), { stepId: "scrubber" }, c)));
    doScrubber(d, "axial");
    // loop depends on the scrubber through visibleWhen and is stale; packing no longer applies.
    expect(staleSteps(definition, checklistText, d.state())).toEqual(["loop"]);
    expect(noLongerApplying(definition, d.state()).map((view) => view.stepId)).toEqual(["packing"]);
    must(d.run((c) => reopenStep(definition, d.state(), { stepId: "loop" }, c)));
    doLoop(d);
    must(finish(d));
    expect(d.state().steps["packing"]?.status).toBe("completed");
  });

  it("5.12 a merge can leave a completed run with an open step, and the views say so", () => {
    const a = start();
    doAll(a);
    const shared = [...a.events()];
    // Device B reopens the battery step; device A, not yet seeing it, finishes the run.
    const reopen = must(reopenStep(definition, a.state(), { stepId: "battery" }, { ...a.context(), newId: testId(5000) }));
    must(finish(a));
    const merged = foldRun([...shared, reopen, ...a.events().slice(shared.length)]);
    if (merged === null) throw new Error("fold");
    expect(merged.status).toBe("completed");
    expect(outstandingSteps(definition, merged)).toEqual(["battery"]);
    expect(runOutcome(definition, checklistText, merged)).toEqual({ kind: "completed-with-open-steps", outstanding: ["battery"], stale: [], reverify: [] });
  });

  it("5.12 a resume merged with another copy's completion leaves steps to recheck, and the outcome lists them", () => {
    const a = start();
    doAll(a);
    const shared = [...a.events()];
    // Device B sat idle and recorded the return; device A, not yet seeing it, finished the run.
    a.wait(5);
    const resume = must(resumeRun(definition, a.state(), {}, { ...a.context(), newId: testId(5001) }));
    must(finish(a));
    const merged = foldRun([...shared, resume, ...a.events().slice(shared.length)]);
    if (merged === null) throw new Error("fold");
    expect(merged.status).toBe("completed");
    expect(outstandingSteps(definition, merged)).toEqual([]);
    const reverify = stepsToReverify(definition, merged);
    expect(reverify.length).toBeGreaterThan(0);
    expect(runOutcome(definition, checklistText, merged)).toEqual({ kind: "completed-with-open-steps", outstanding: [], stale: [], reverify });
  });
});

describe("section 8: resuming after a gap", () => {
  it("8.2 past the threshold every command on an active run is rejected with idle-gap, except resumeRun and abandonRun", () => {
    const d = start();
    doCells(d);
    d.setThreshold(600);
    d.wait(900);
    const s = d.state();
    const c = d.context();
    const idle = { ok: false, error: { code: "idle-gap", gapSeconds: 900 } };
    expect(completeStep(definition, s, { stepId: "pressure", values: { o2: num("1", "bar") }, cellsByPosition: {} }, c)).toEqual(idle);
    expect(skipStep(definition, s, { stepId: "pressure", reason: "because" }, c)).toEqual(idle);
    expect(reopenStep(definition, s, { stepId: "cells" }, c)).toEqual(idle);
    expect(startTimer(definition, s, { stepId: "prebreathe" }, c)).toEqual(idle);
    expect(cancelTimer(definition, s, { stepId: "prebreathe" }, c)).toEqual(idle);
    expect(reverifyStep(definition, s, { stepId: "cells" }, c)).toEqual(idle);
    expect(acknowledge(definition, s, { kind: "stale-build", detail: {} }, c)).toEqual(idle);
    expect(addNote(definition, s, { text: "note" }, c)).toEqual(idle);
    expect(completeRun(definition, s, { text: checklistText, linearityThresholds: THRESHOLDS }, c)).toEqual(idle);
    expect(abandonRun(definition, s, { linearityThresholds: THRESHOLDS }, c).ok).toBe(true);
    expect(resumeRun(definition, s, {}, c)).toMatchObject({ ok: true, value: { type: "run.resumed", gapSeconds: 900 } });
    // At exactly the threshold the gap does not exceed it.
    expect(completeStep(definition, s, { stepId: "pressure", values: { o2: num("1", "bar") }, cellsByPosition: {} }, { ...c, now: instantAt(d.now() - 300) }).ok).toBe(true);
  });

  it("8.3 resumeRun may be issued at any time on an active run and records the gap", () => {
    const d = start();
    d.wait(9);
    expect(must(d.run((c) => resumeRun(definition, d.state(), {}, c)))).toMatchObject({ type: "run.resumed", gapSeconds: 10 });
    expect(d.state().resumedHlc).toBe(d.events().at(-1)?.hlc);
  });

  it("8.4 after a resume, completed reverifyOnResume steps from before it await re-verification, most recent first", () => {
    const d = start();
    doCells(d);
    doPressure(d);
    doBattery(d);
    expect(stepsToReverify(definition, d.state())).toEqual([]);
    must(d.run((c) => resumeRun(definition, d.state(), {}, c)));
    expect(stepsToReverify(definition, d.state())).toEqual(["battery", "pressure", "cells"]);
  });

  it("8.4 a step with reverifyUntil awaits re-verification only while that later step applies and is pending", () => {
    const d = start();
    doPressure(d);
    must(d.run((c) => resumeRun(definition, d.state(), {}, c)));
    expect(stepsToReverify(definition, d.state())).toEqual(["pressure"]);
    must(d.run((c) => reverifyStep(definition, d.state(), { stepId: "pressure" }, c)));
    doPrebreathe(d);
    must(d.run((c) => resumeRun(definition, d.state(), {}, c)));
    // The oxygen-control check is done, so the state pressure left no longer matters.
    expect(stepsToReverify(definition, d.state())).toEqual([]);
    const scoped = start([SECTION_PREP]);
    doPressure(scoped);
    must(scoped.run((c) => resumeRun(definition, scoped.state(), {}, c)));
    // prebreathe is outside the scope, so it does not apply.
    expect(stepsToReverify(definition, scoped.state())).toEqual([]);
  });

  it("8.5 while steps await re-verification, completeStep, skipStep, startTimer, and completeRun are rejected", () => {
    const d = start();
    doCells(d);
    must(d.run((c) => resumeRun(definition, d.state(), {}, c)));
    const s = d.state();
    const c = d.context();
    const blocked = { ok: false, error: { code: "reverification-outstanding", stepIds: ["cells"] } };
    expect(completeStep(definition, s, { stepId: "pressure", values: { o2: num("1", "bar") }, cellsByPosition: {} }, c)).toEqual(blocked);
    expect(skipStep(definition, s, { stepId: "pressure", reason: "because" }, c)).toEqual(blocked);
    expect(startTimer(definition, s, { stepId: "prebreathe" }, c)).toEqual(blocked);
    expect(completeRun(definition, s, { text: checklistText, linearityThresholds: THRESHOLDS }, c)).toEqual(blocked);
    expect(addNote(definition, s, { text: "still allowed" }, c).ok).toBe(true);
    expect(reverifyStep(definition, s, { stepId: "pressure" }, c)).toEqual({ ok: false, error: { code: "not-awaiting-reverification", stepId: "pressure" } });
    must(d.run((ctx) => reverifyStep(definition, d.state(), { stepId: "cells" }, ctx)));
    expect(stepsToReverify(definition, d.state())).toEqual([]);
    expect(d.run((ctx) => reverifyStep(definition, d.state(), { stepId: "cells" }, ctx))).toMatchObject({ ok: false, error: { code: "not-awaiting-reverification" } });
    doPressure(d);
  });

  it("8.5 reopening a listed step removes it from the list", () => {
    const d = start();
    doCells(d);
    must(d.run((c) => resumeRun(definition, d.state(), {}, c)));
    must(d.run((c) => reopenStep(definition, d.state(), { stepId: "cells" }, c)));
    expect(stepsToReverify(definition, d.state())).toEqual([]);
    doCells(d);
    expect(stepsToReverify(definition, d.state())).toEqual([]);
  });

  it("8.6 re-verification never replaces a step's recorded values", () => {
    const d = start();
    doCells(d);
    const before = d.state().steps["cells"];
    must(d.run((c) => resumeRun(definition, d.state(), {}, c)));
    must(d.run((c) => reverifyStep(definition, d.state(), { stepId: "cells" }, c)));
    const after = d.state().steps["cells"];
    expect(after?.values).toEqual(before?.values);
    expect(after?.completedHlc).toBe(before?.completedHlc);
    expect(after?.completions).toBe(1);
  });

  it("8.7 a resume does not touch a running timer, so its record shows the true start and end", () => {
    const d = start();
    must(d.run((c) => startTimer(definition, d.state(), { stepId: "prebreathe" }, c)));
    const startedAt = d.state().steps["prebreathe"]?.timerStartedAt;
    d.wait(100);
    must(d.run((c) => resumeRun(definition, d.state(), {}, c)));
    expect(d.state().steps["prebreathe"]?.timerStartedAt).toBe(startedAt);
    d.wait(100);
    const event = must(complete(d, "prebreathe"));
    expect(event).toMatchObject({ timer: { startedAt, endedAt: instantAt(d.now()), minimumSeconds: 180 } });
  });
});

/**
 * The fixture with its timed step marked for re-verification on resume, as the real content marks
 * Assembly 24, 25, and 28. Same id and structure version, so runs started from `definition` match.
 */
const timedDefinition: ChecklistDefinition = {
  ...definition,
  sections: definition.sections.map((section) => ({
    ...section,
    steps: section.steps.map((step) => (step.id === "prebreathe" ? { ...step, reverifyOnResume: true } : step)),
  })),
};

function doTimed(d: Driver) {
  must(d.run((c) => startTimer(timedDefinition, d.state(), { stepId: "prebreathe" }, c)));
  d.wait(180);
  return must(d.run((c) => completeStep(timedDefinition, d.state(), { stepId: "prebreathe", values: {}, cellsByPosition: CELLS }, c)));
}

/** A `step.reverified` event built by hand, as an older build, an import, or another device could send. */
function forgedReverified(d: Driver, stepId: string, n: number): RunEvent {
  const c = d.context();
  return { id: testId(n), runId: RUN_ID, hlc: c.hlc, at: c.now, type: "step.reverified", stepId };
}

describe("section 8: a timed step is run again after a gap", () => {
  it("8.4 a timed step completed before a resume is listed, and the view says it is run again", () => {
    const d = start();
    doCells(d);
    doTimed(d);
    expect(stepsToReverify(timedDefinition, d.state())).toEqual([]);
    must(d.run((c) => resumeRun(timedDefinition, d.state(), {}, c)));
    expect(stepsToReverify(timedDefinition, d.state())).toEqual(["prebreathe", "cells"]);
    expect(reverificationKind(timedDefinition, "prebreathe")).toBe("run-again");
    expect(reverificationKind(timedDefinition, "cells")).toBe("confirm");
    expect(reverificationKind(timedDefinition, "pressure")).toBe("confirm");
    // The kind follows the timer alone, whether or not the step is listed.
    expect(reverificationKind(definition, "prebreathe")).toBe("run-again");
    expect(reverificationKind(timedDefinition, "no-such-step")).toBe("run-again");
  });

  it("8.5 reverifyStep on a listed timed step fails with must-run-again; an untimed listed step is confirmed as before", () => {
    const d = start();
    doCells(d);
    doTimed(d);
    must(d.run((c) => resumeRun(timedDefinition, d.state(), {}, c)));
    const before = d.events().length;
    expect(d.run((c) => reverifyStep(timedDefinition, d.state(), { stepId: "prebreathe" }, c))).toEqual({
      ok: false,
      error: { code: "must-run-again", stepId: "prebreathe" },
    });
    expect(d.events()).toHaveLength(before);
    must(d.run((c) => reverifyStep(timedDefinition, d.state(), { stepId: "cells" }, c)));
    expect(stepsToReverify(timedDefinition, d.state())).toEqual(["prebreathe"]);
    // A timed step that is not listed is refused as any unlisted step is.
    const fresh = start();
    expect(fresh.run((c) => reverifyStep(timedDefinition, fresh.state(), { stepId: "prebreathe" }, c))).toEqual({
      ok: false,
      error: { code: "not-awaiting-reverification", stepId: "prebreathe" },
    });
  });

  it("8.4 a forged step.reverified event for a listed timed step leaves it listed", () => {
    const d = start();
    doTimed(d);
    must(d.run((c) => resumeRun(timedDefinition, d.state(), {}, c)));
    const merged = foldRun([...d.events(), forgedReverified(d, "prebreathe", 6000)]);
    if (merged === null) throw new Error("fold");
    expect(merged.steps["prebreathe"]?.reverifiedHlc).toBeDefined();
    expect(stepsToReverify(timedDefinition, merged)).toEqual(["prebreathe"]);
    // The same event on an untimed step clears it, as before.
    const u = start();
    doCells(u);
    must(u.run((c) => resumeRun(timedDefinition, u.state(), {}, c)));
    const cleared = foldRun([...u.events(), forgedReverified(u, "cells", 6001)]);
    if (cleared === null) throw new Error("fold");
    expect(stepsToReverify(timedDefinition, cleared)).toEqual([]);
  });

  it("8.5 while a timed step is listed, the commands outstanding re-verification blocks stay blocked", () => {
    const d = start();
    doCells(d);
    doTimed(d);
    must(d.run((c) => resumeRun(timedDefinition, d.state(), {}, c)));
    must(d.run((c) => reverifyStep(timedDefinition, d.state(), { stepId: "cells" }, c)));
    const s = d.state();
    const c = d.context();
    const blocked = { ok: false, error: { code: "reverification-outstanding", stepIds: ["prebreathe"] } };
    expect(completeStep(timedDefinition, s, { stepId: "battery", values: { volts: num("1.6", "V") }, cellsByPosition: {} }, c)).toEqual(blocked);
    expect(skipStep(timedDefinition, s, { stepId: "battery", reason: "because" }, c)).toEqual(blocked);
    expect(startTimer(timedDefinition, s, { stepId: "prebreathe" }, c)).toEqual(blocked);
    expect(completeRun(timedDefinition, s, { text: checklistText, linearityThresholds: THRESHOLDS }, c)).toEqual(blocked);
  });

  it("8.5 reopening a listed timed step is not blocked and removes it; completing it again after the resume keeps it off the list", () => {
    const d = start();
    doCells(d);
    doTimed(d);
    must(d.run((c) => resumeRun(timedDefinition, d.state(), {}, c)));
    // Reopening is accepted while another step (cells) still awaits re-verification.
    must(d.run((c) => reopenStep(timedDefinition, d.state(), { stepId: "prebreathe" }, c)));
    expect(d.state().steps["prebreathe"]).toMatchObject({ status: "pending" });
    expect(d.state().steps["prebreathe"]?.timer).toBeUndefined();
    expect(d.state().steps["prebreathe"]?.timerStartedAt).toBeUndefined();
    expect(stepsToReverify(timedDefinition, d.state())).toEqual(["cells"]);
    must(d.run((c) => reverifyStep(timedDefinition, d.state(), { stepId: "cells" }, c)));
    doTimed(d);
    expect(stepsToReverify(timedDefinition, d.state())).toEqual([]);
    expect(d.state().steps["prebreathe"]?.completions).toBe(2);
    // A later gap lists it again, because that run of the test is now before the latest resume.
    must(d.run((c) => resumeRun(timedDefinition, d.state(), {}, c)));
    expect(stepsToReverify(timedDefinition, d.state())).toEqual(["prebreathe", "cells"]);
  });

  it("8.4 every device computes the same list from the same events in any order, with step.reverified events on the timed step", () => {
    const d = start();
    doCells(d);
    doTimed(d);
    must(d.run((c) => resumeRun(timedDefinition, d.state(), {}, c)));
    const log = [...d.events()];
    const resumedHlc = d.state().resumedHlc ?? "";
    const parsed = parseHlc(resumedHlc);
    if (!parsed.ok) throw new Error("hlc");
    const resumedMs = parsed.value.ms;
    const forged = fc
      .array(fc.tuple(fc.constantFrom("prebreathe", "cells"), fc.integer({ min: -3000, max: 3000 }), fc.nat(3)), { maxLength: 6 })
      .map((items) =>
        items.map(([stepId, delta, device], i): RunEvent => ({
          id: testId(7000 + i),
          runId: RUN_ID,
          hlc: testHlc(resumedMs + delta, i, `peer${device}`),
          at: instantAt(d.now()),
          type: "step.reverified",
          stepId,
        })),
      );
    fc.assert(
      fc.property(
        forged.chain((extra) => fc.tuple(fc.constant(extra), fc.shuffledSubarray([...log, ...extra], { minLength: log.length + extra.length }))),
        ([extra, shuffled]) => {
          const inOrder = foldRun([...log, ...extra]);
          const anyOrder = foldRun([...shuffled, ...shuffled.slice(0, 2)]);
          if (inOrder === null || anyOrder === null) throw new Error("fold");
          const list = stepsToReverify(timedDefinition, inOrder);
          expect(stepsToReverify(timedDefinition, anyOrder)).toEqual(list);
          // The timed step is listed whatever the re-verifications say; cells only until one after the resume.
          expect(list).toContain("prebreathe");
          const cellsCleared = extra.some((e) => e.type === "step.reverified" && e.stepId === "cells" && e.hlc > resumedHlc);
          expect(list.includes("cells")).toBe(!cellsCleared);
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe("other commands", () => {
  it("addNote needs text and a known step when it names one; acknowledge records its detail", () => {
    const d = start();
    expect(d.run((c) => addNote(definition, d.state(), { text: "  " }, c))).toEqual({ ok: false, error: { code: "empty-note" } });
    expect(d.run((c) => addNote(definition, d.state(), { text: "x", stepId: "nope" }, c))).toEqual({ ok: false, error: { code: "unknown-step", stepId: "nope" } });
    must(d.run((c) => addNote(definition, d.state(), { text: "Cell 2 slow", stepId: "cells" }, c)));
    must(d.run((c) => acknowledge(definition, d.state(), { kind: "expired-cell", detail: { cellId: "cell-A", daysPast: 4 } }, c)));
    const state: RunState = d.state();
    expect(state.notes).toMatchObject([{ text: "Cell 2 slow", stepId: "cells" }]);
    expect(state.acknowledgements).toMatchObject([{ kind: "expired-cell", detail: { cellId: "cell-A", daysPast: 4 } }]);
  });
});

/**
 * The fixture with a redo sequence, as the real content declares Assembly 13, 14, and 15 (rule 8.7).
 * Same id and structure version, so runs started from `definition` match.
 */
const sequenceDefinition: ChecklistDefinition = { ...definition, redoSequence: ["cells", "pressure", "battery"] };

const completeIn = (def: ChecklistDefinition, d: Driver, stepId: string, values: CompleteStepInput["values"] = {}): CommandResult =>
  d.run((c) => completeStep(def, d.state(), { stepId, values, cellsByPosition: CELLS }, c));
const reopenIn = (def: ChecklistDefinition, d: Driver, stepId: string): RunEvent => must(d.run((c) => reopenStep(def, d.state(), { stepId }, c)));
const cellValues = { c1: num("10.5"), c2: num("11") };
const pressureValues = { o2: num("200", "bar") };
const batteryValues = { volts: num("1.6", "V") };

describe("section 8: the redo sequence (rule 8.7)", () => {
  it("8.7 a later step of the sequence cannot complete while an earlier one applies and is pending; the earliest is named", () => {
    const d = start();
    const before = d.events().length;
    expect(completeIn(sequenceDefinition, d, "battery", batteryValues)).toEqual({
      ok: false,
      error: { code: "earlier-step-pending", stepId: "battery", earlierStepId: "cells" },
    });
    expect(completeIn(sequenceDefinition, d, "pressure", pressureValues)).toEqual({
      ok: false,
      error: { code: "earlier-step-pending", stepId: "pressure", earlierStepId: "cells" },
    });
    expect(d.events()).toHaveLength(before);
    must(completeIn(sequenceDefinition, d, "cells", cellValues));
    expect(completeIn(sequenceDefinition, d, "battery", batteryValues)).toEqual({
      ok: false,
      error: { code: "earlier-step-pending", stepId: "battery", earlierStepId: "pressure" },
    });
    must(completeIn(sequenceDefinition, d, "pressure", pressureValues));
    must(completeIn(sequenceDefinition, d, "battery", batteryValues));
    // Steps outside the sequence keep the free order they had, and without a sequence nothing changes.
    const free = start();
    must(completeIn(definition, free, "battery", batteryValues));
    must(completeIn(sequenceDefinition, free, "loop"));
  });

  it("8.7 heldBy names the step completeStep would name, so screens hold back entry of values with it", () => {
    const d = start();
    expect(heldBy(sequenceDefinition, d.state(), "cells")).toBeUndefined();
    expect(heldBy(sequenceDefinition, d.state(), "battery")).toBe("cells");
    expect(heldBy(sequenceDefinition, d.state(), "loop")).toBeUndefined();
    must(completeIn(sequenceDefinition, d, "cells", cellValues));
    expect(heldBy(sequenceDefinition, d.state(), "battery")).toBe("pressure");
    must(completeIn(sequenceDefinition, d, "pressure", pressureValues));
    expect(heldBy(sequenceDefinition, d.state(), "battery")).toBeUndefined();
    expect(heldBy(definition, start().state(), "battery")).toBeUndefined();
  });

  it("8.7 the order check comes after the step's own state, and before its values", () => {
    const d = start();
    // Values that would fail are not looked at while an earlier step is pending.
    expect(completeIn(sequenceDefinition, d, "pressure", {})).toEqual({
      ok: false,
      error: { code: "earlier-step-pending", stepId: "pressure", earlierStepId: "cells" },
    });
    must(completeIn(sequenceDefinition, d, "cells", cellValues));
    must(completeIn(sequenceDefinition, d, "pressure", pressureValues));
    expect(completeIn(sequenceDefinition, d, "pressure", pressureValues)).toEqual({ ok: false, error: { code: "already-completed", stepId: "pressure" } });
  });

  it("8.7 a skipped earlier step, or one that does not apply, does not hold a later one back", () => {
    const d = start();
    must(d.run((c) => skipStep(sequenceDefinition, d.state(), { stepId: "cells", reason: "cells read elsewhere" }, c)));
    must(completeIn(sequenceDefinition, d, "pressure", pressureValues));
    // `packing` applies only while the scrubber kind is radial.
    const withPacking: ChecklistDefinition = { ...definition, redoSequence: ["scrubber", "packing", "battery"] };
    const axial = start();
    must(completeIn(withPacking, axial, "scrubber", { kind: choice("axial"), sorb: choice("granular") }));
    must(completeIn(withPacking, axial, "battery", batteryValues));
    const radial = start();
    must(completeIn(withPacking, radial, "scrubber", { kind: choice("radial"), sorb: choice("granular"), minutes: num("30", "min") }));
    expect(completeIn(withPacking, radial, "battery", batteryValues)).toEqual({
      ok: false,
      error: { code: "earlier-step-pending", stepId: "battery", earlierStepId: "packing" },
    });
  });

  it("8.7 reopening the first or a middle step reopens every other step of the sequence in one event", () => {
    const d = start();
    must(completeIn(sequenceDefinition, d, "cells", cellValues));
    must(d.run((c) => skipStep(sequenceDefinition, d.state(), { stepId: "pressure", reason: "gauge away" }, c)));
    must(completeIn(sequenceDefinition, d, "battery", batteryValues));
    const before = d.events().length;
    const event = reopenIn(sequenceDefinition, d, "cells");
    expect(d.events()).toHaveLength(before + 1);
    expect(event).toMatchObject({ type: "step.reopened", stepId: "cells", alsoReopened: ["pressure", "battery"] });
    const s = d.state();
    for (const stepId of ["cells", "pressure", "battery"]) {
      expect(s.steps[stepId]).toEqual({ status: "pending", values: {}, changedHlc: event.hlc, completions: s.steps[stepId]?.completions, resetIds: [event.id] });
    }
    expect([s.steps["cells"]?.completions, s.steps["pressure"]?.completions, s.steps["battery"]?.completions]).toEqual([1, 0, 1]);

    // A middle step takes the earlier and the later ones along. A pending one is named too, so
    // nothing typed or timed for it before the reopening still counts.
    const m = start();
    must(completeIn(sequenceDefinition, m, "cells", cellValues));
    must(completeIn(sequenceDefinition, m, "pressure", pressureValues));
    const middle = reopenIn(sequenceDefinition, m, "pressure");
    expect(middle).toMatchObject({ stepId: "pressure", alsoReopened: ["cells", "battery"] });
    expect(m.state().steps["cells"]?.status).toBe("pending");
    expect(m.state().steps["battery"]).toEqual({ status: "pending", values: {}, changedHlc: middle.hlc, completions: 0, resetIds: [middle.id] });
  });

  it("8.7 reopening the last step of the sequence, or a step outside it, reopens only that step, as the event did before", () => {
    const d = start();
    must(completeIn(sequenceDefinition, d, "cells", cellValues));
    must(completeIn(sequenceDefinition, d, "pressure", pressureValues));
    must(completeIn(sequenceDefinition, d, "battery", batteryValues));
    must(completeIn(sequenceDefinition, d, "loop"));
    const last = reopenIn(sequenceDefinition, d, "battery");
    expect(last).not.toHaveProperty("alsoReopened");
    expect(Object.keys(last).sort()).toEqual(["at", "hlc", "id", "runId", "stepId", "type"]);
    expect(d.state().steps["pressure"]?.status).toBe("completed");
    const outside = reopenIn(sequenceDefinition, d, "loop");
    expect(outside).not.toHaveProperty("alsoReopened");
    // The first step with nothing else completed still names the rest of the sequence.
    const lone = start();
    must(completeIn(sequenceDefinition, lone, "cells", cellValues));
    expect(reopenIn(sequenceDefinition, lone, "cells")).toMatchObject({ alsoReopened: ["pressure", "battery"] });
  });

  it("8.7 and 8.5 after a gap, reopening a listed sequence step is not blocked and takes the sequence along", () => {
    const d = start();
    must(completeIn(sequenceDefinition, d, "cells", cellValues));
    must(completeIn(sequenceDefinition, d, "pressure", pressureValues));
    must(completeIn(sequenceDefinition, d, "battery", batteryValues));
    must(d.run((c) => resumeRun(sequenceDefinition, d.state(), {}, c)));
    expect(stepsToReverify(sequenceDefinition, d.state())).toEqual(["battery", "pressure", "cells"]);
    expect(reopenIn(sequenceDefinition, d, "cells")).toMatchObject({ alsoReopened: ["pressure", "battery"] });
    expect(stepsToReverify(sequenceDefinition, d.state())).toEqual([]);
    expect(completeIn(sequenceDefinition, d, "pressure", pressureValues)).toEqual({
      ok: false,
      error: { code: "earlier-step-pending", stepId: "pressure", earlierStepId: "cells" },
    });
    must(completeIn(sequenceDefinition, d, "cells", cellValues));
    must(completeIn(sequenceDefinition, d, "pressure", pressureValues));
    must(completeIn(sequenceDefinition, d, "battery", batteryValues));
    expect(stepsToReverify(sequenceDefinition, d.state())).toEqual([]);
    expect(d.state().steps["cells"]?.completions).toBe(2);
  });
});

/**
 * The fixture with a two-step redo sequence that also reopens the later steps, as Assembly declares
 * for steps 13 and 14 (rule 8.7). Later steps: scrubber, packing (applies only for radial),
 * prebreathe (timed), battery, loop.
 */
const laterDefinition: ChecklistDefinition = { ...definition, redoSequence: ["cells", "pressure"], redoReopensLaterSteps: true };

describe("section 8: a redo sequence that also reopens the later steps (rule 8.7)", () => {
  it("8.7 reopening the first step names the sequence, then every later step that applies or is pending, in list order", () => {
    const d = start();
    must(completeIn(laterDefinition, d, "cells", cellValues));
    must(completeIn(laterDefinition, d, "pressure", pressureValues));
    must(completeIn(laterDefinition, d, "scrubber", { kind: choice("axial"), sorb: choice("granular") }));
    doPrebreathe(d);
    must(d.run((c) => skipStep(laterDefinition, d.state(), { stepId: "battery", reason: "meter away" }, c)));
    const before = d.events().length;
    const event = reopenIn(laterDefinition, d, "cells");
    expect(d.events()).toHaveLength(before + 1);
    // `packing` does not apply (axial) and `loop` is pending: both are pending, so both are named.
    expect(event).toMatchObject({
      type: "step.reopened",
      stepId: "cells",
      alsoReopened: ["pressure", "scrubber", "packing", "prebreathe", "battery", "loop"],
    });
    const s = d.state();
    for (const stepId of ["cells", "pressure", "scrubber", "packing", "prebreathe", "battery", "loop"]) {
      expect(s.steps[stepId]).toMatchObject({ status: "pending", values: {}, changedHlc: event.hlc });
      expect(s.steps[stepId]?.timer).toBeUndefined();
    }
  });

  it("8.7 a later step that does not apply is left as it is, even when it holds a completion from when it did", () => {
    const d = start();
    must(completeIn(laterDefinition, d, "cells", cellValues));
    must(completeIn(laterDefinition, d, "pressure", pressureValues));
    must(completeIn(laterDefinition, d, "scrubber", { kind: choice("radial"), sorb: choice("granular"), minutes: num("30", "min") }));
    must(completeIn(laterDefinition, d, "packing"));
    // The scrubber is changed to axial: packing keeps its completion and no longer applies.
    must(d.run((c) => reopenStep(laterDefinition, d.state(), { stepId: "scrubber" }, c)));
    must(completeIn(laterDefinition, d, "scrubber", { kind: choice("axial"), sorb: choice("granular") }));
    expect(d.state().steps["packing"]?.status).toBe("completed");
    expect(reopenIn(laterDefinition, d, "cells")).toMatchObject({ stepId: "cells", alsoReopened: ["pressure", "scrubber", "prebreathe", "battery", "loop"] });
    expect(d.state().steps["packing"]?.status).toBe("completed");
  });

  it("8.7 reopening the last step of the sequence, or a later step, reopens only that step", () => {
    const d = start();
    must(completeIn(laterDefinition, d, "cells", cellValues));
    must(completeIn(laterDefinition, d, "pressure", pressureValues));
    must(completeIn(laterDefinition, d, "scrubber", { kind: choice("axial"), sorb: choice("granular") }));
    expect(reopenIn(laterDefinition, d, "pressure")).not.toHaveProperty("alsoReopened");
    expect(d.state().steps["scrubber"]?.status).toBe("completed");
    expect(reopenIn(laterDefinition, d, "scrubber")).not.toHaveProperty("alsoReopened");
    expect(d.state().steps["cells"]?.status).toBe("completed");
  });

  it("8.7 without the flag the later steps stay as they are, as before", () => {
    const withoutFlag: ChecklistDefinition = { ...definition, redoSequence: ["cells", "pressure"] };
    const d = start();
    must(completeIn(withoutFlag, d, "cells", cellValues));
    must(completeIn(withoutFlag, d, "pressure", pressureValues));
    must(completeIn(withoutFlag, d, "scrubber", { kind: choice("axial"), sorb: choice("granular") }));
    expect(reopenIn(withoutFlag, d, "cells")).toMatchObject({ alsoReopened: ["pressure"] });
    expect(d.state().steps["scrubber"]?.status).toBe("completed");
  });

  it("8.7 the later steps come back even when no other step of the sequence is done", () => {
    const d = start();
    must(completeIn(laterDefinition, d, "cells", cellValues));
    // A skipped step of the sequence does not hold the later steps back.
    must(d.run((c) => skipStep(laterDefinition, d.state(), { stepId: "pressure", reason: "gauge away" }, c)));
    must(completeIn(laterDefinition, d, "scrubber", { kind: choice("axial"), sorb: choice("granular") }));
    expect(reopenIn(laterDefinition, d, "cells")).toMatchObject({ stepId: "cells", alsoReopened: ["pressure", "scrubber", "packing", "prebreathe", "battery", "loop"] });
  });

  it("8.7 a later step cannot complete, nor its timer start, while a step of the sequence applies and is pending", () => {
    const d = start();
    const scrubber = { kind: choice("axial"), sorb: choice("granular") };
    expect(completeIn(laterDefinition, d, "scrubber", scrubber)).toEqual({ ok: false, error: { code: "earlier-step-pending", stepId: "scrubber", earlierStepId: "cells" } });
    expect(d.run((c) => startTimer(laterDefinition, d.state(), { stepId: "prebreathe" }, c))).toEqual({
      ok: false,
      error: { code: "earlier-step-pending", stepId: "prebreathe", earlierStepId: "cells" },
    });
    must(completeIn(laterDefinition, d, "cells", cellValues));
    expect(completeIn(laterDefinition, d, "scrubber", scrubber)).toEqual({ ok: false, error: { code: "earlier-step-pending", stepId: "scrubber", earlierStepId: "pressure" } });
    must(completeIn(laterDefinition, d, "pressure", pressureValues));
    must(completeIn(laterDefinition, d, "scrubber", scrubber));
    // After a recalibration the later steps wait again, until the sequence is done once more.
    reopenIn(laterDefinition, d, "cells");
    expect(completeIn(laterDefinition, d, "scrubber", scrubber)).toEqual({ ok: false, error: { code: "earlier-step-pending", stepId: "scrubber", earlierStepId: "cells" } });
    // Without the flag, the later steps keep their free order.
    const free = start();
    must(completeIn({ ...definition, redoSequence: ["cells", "pressure"] }, free, "scrubber", scrubber));
  });

  it("8.7 a timer running on a later pending step stops with the reopening, so it cannot count a test from before it", () => {
    const d = start();
    must(completeIn(laterDefinition, d, "cells", cellValues));
    must(completeIn(laterDefinition, d, "pressure", pressureValues));
    must(completeIn(laterDefinition, d, "scrubber", { kind: choice("axial"), sorb: choice("granular") }));
    must(d.run((c) => startTimer(laterDefinition, d.state(), { stepId: "prebreathe" }, c)));
    expect(d.state().steps["prebreathe"]?.timerStartedAt).toBeDefined();
    const event = reopenIn(laterDefinition, d, "pressure");
    expect(event).not.toHaveProperty("alsoReopened");
    // Reopening the last step of the sequence takes nothing along, so the timer is left running.
    expect(d.state().steps["prebreathe"]?.timerStartedAt).toBeDefined();
    must(completeIn(laterDefinition, d, "pressure", pressureValues));
    const late = reopenIn(laterDefinition, d, "cells");
    expect(late.type === "step.reopened" ? late.alsoReopened : undefined).toContain("prebreathe");
    expect(d.state().steps["prebreathe"]).toEqual({ status: "pending", values: {}, changedHlc: late.hlc, completions: 0, resetIds: [late.id] });
    // Completing it afterwards needs a fresh start.
    must(completeIn(laterDefinition, d, "cells", cellValues));
    must(completeIn(laterDefinition, d, "pressure", pressureValues));
    must(completeIn(laterDefinition, d, "scrubber", { kind: choice("axial"), sorb: choice("granular") }));
    expect(completeIn(laterDefinition, d, "prebreathe")).toEqual({ ok: false, error: { code: "timer-not-started", stepId: "prebreathe" } });
  });
});

/** The fixture with `cells` marked as redone after a gap, as Survival's flush and calibration step is. */
const redoDefinition: ChecklistDefinition = {
  ...definition,
  sections: definition.sections.map((section) => ({
    ...section,
    steps: section.steps.map((step) => (step.id === "cells" ? { ...step, reverifyRequiresRedo: true } : step)),
  })),
};

describe("section 8: a step the content marks as redone after a gap (rules 8.4 and 8.5)", () => {
  it("8.5 its kind is run-again; reverifyStep refuses it with must-run-again; other listed steps are confirmed as before", () => {
    expect(reverificationKind(redoDefinition, "cells")).toBe("run-again");
    expect(reverificationKind(definition, "cells")).toBe("confirm");
    expect(reverificationKind(redoDefinition, "battery")).toBe("confirm");
    const d = start();
    must(completeIn(redoDefinition, d, "cells", cellValues));
    must(completeIn(redoDefinition, d, "battery", batteryValues));
    must(d.run((c) => resumeRun(redoDefinition, d.state(), {}, c)));
    expect(stepsToReverify(redoDefinition, d.state())).toEqual(["battery", "cells"]);
    expect(d.run((c) => reverifyStep(redoDefinition, d.state(), { stepId: "cells" }, c))).toEqual({
      ok: false,
      error: { code: "must-run-again", stepId: "cells" },
    });
    must(d.run((c) => reverifyStep(redoDefinition, d.state(), { stepId: "battery" }, c)));
    expect(stepsToReverify(redoDefinition, d.state())).toEqual(["cells"]);
    expect(completeIn(redoDefinition, d, "loop")).toEqual({ ok: false, error: { code: "reverification-outstanding", stepIds: ["cells"] } });
  });

  it("8.4 a step.reverified event for it from another device leaves it listed, in any order", () => {
    const d = start();
    must(completeIn(redoDefinition, d, "cells", cellValues));
    must(d.run((c) => resumeRun(redoDefinition, d.state(), {}, c)));
    const log = [...d.events(), forgedReverified(d, "cells", 6100)];
    const merged = foldRun(log);
    const reversed = foldRun([...log].reverse());
    if (merged === null || reversed === null) throw new Error("fold");
    expect(merged.steps["cells"]?.reverifiedHlc).toBeDefined();
    expect(stepsToReverify(redoDefinition, merged)).toEqual(["cells"]);
    expect(reversed).toEqual(merged);
    // Without the mark the same event clears it, as before.
    expect(stepsToReverify(definition, merged)).toEqual([]);
  });

  it("8.4 reopening it removes it from the list; completing it again after the resume keeps it off", () => {
    const d = start();
    must(completeIn(redoDefinition, d, "cells", cellValues));
    must(d.run((c) => resumeRun(redoDefinition, d.state(), {}, c)));
    reopenIn(redoDefinition, d, "cells");
    expect(stepsToReverify(redoDefinition, d.state())).toEqual([]);
    expect(d.state().steps["cells"]?.values).toEqual({});
    must(completeIn(redoDefinition, d, "cells", { c1: num("10.9"), c2: num("11.2") }));
    expect(stepsToReverify(redoDefinition, d.state())).toEqual([]);
    expect(d.state().steps["cells"]).toMatchObject({ status: "completed", completions: 2, values: { c1: { raw: "10.9" } } });
  });
});

const axialScrubber = { kind: choice("axial"), sorb: choice("granular") };

/** The step, and the resets an event records its device had seen (rule 4.13), or undefined. */
function seenOf(event: RunEvent): { readonly stepId: string; readonly known: readonly string[] } | undefined {
  switch (event.type) {
    case "step.completed":
    case "step.skipped":
    case "timer.started":
    case "step.reverified":
      return event.knownResets === undefined ? undefined : { stepId: event.stepId, known: event.knownResets };
    default:
      return undefined;
  }
}

describe("rule 5.16: what an entry records of the resets its state had seen", () => {
  it("5.16 a completion, skip, timer start, or confirmation of a step a reset can reach names that step's resets, none included", () => {
    const d = start();
    expect(completeIn(middleDefinition, d, "cells", cellValues)).not.toHaveProperty("value.knownResets");
    expect(must(completeIn(middleDefinition, d, "pressure", pressureValues))).toMatchObject({ knownResets: [] });
    expect(must(completeIn(middleDefinition, d, "scrubber", axialScrubber))).toMatchObject({ knownResets: [] });
    expect(must(d.run((c) => startTimer(middleDefinition, d.state(), { stepId: "prebreathe" }, c)))).toMatchObject({ type: "timer.started", knownResets: [] });

    // The first reset. The reopening itself names none; what follows it names it.
    const first = reopenIn(middleDefinition, d, "pressure");
    expect(first).not.toHaveProperty("knownResets");
    expect(first).toMatchObject({ alsoReopened: ["scrubber", "packing", "prebreathe", "battery", "loop"] });
    expect(d.state().steps["prebreathe"]).toMatchObject({ resetIds: [first.id] });
    expect(d.state().steps["cells"]).not.toHaveProperty("resetIds");
    expect(must(completeIn(middleDefinition, d, "pressure", pressureValues))).toMatchObject({ knownResets: [first.id] });
    expect(must(completeIn(middleDefinition, d, "scrubber", axialScrubber))).toMatchObject({ knownResets: [first.id] });
    expect(must(d.run((c) => skipStep(middleDefinition, d.state(), { stepId: "prebreathe", reason: "done on the boat" }, c)))).toMatchObject({ knownResets: [first.id] });
    expect(must(completeIn(middleDefinition, d, "battery", batteryValues))).toMatchObject({ knownResets: [first.id] });

    // A confirmation after a gap names them too, and one of a step no reset reaches carries nothing.
    must(d.run((c) => resumeRun(middleDefinition, d.state(), {}, c)));
    expect(must(d.run((c) => reverifyStep(middleDefinition, d.state(), { stepId: "battery" }, c)))).toMatchObject({ type: "step.reverified", knownResets: [first.id] });
    expect(must(d.run((c) => reverifyStep(middleDefinition, d.state(), { stepId: "cells" }, c)))).not.toHaveProperty("knownResets");

    // A second reset joins the list, sorted. Reopening the sequence's last step alone is no reset,
    // and a plain reopening of a step outside the sequence names nothing.
    const second = reopenIn(middleDefinition, d, "pressure");
    const both = [first.id, second.id].sort();
    expect(must(completeIn(middleDefinition, d, "pressure", pressureValues))).toMatchObject({ knownResets: both });
    expect(must(completeIn(middleDefinition, d, "scrubber", axialScrubber))).toMatchObject({ knownResets: both });
    expect(reopenIn(middleDefinition, d, "scrubber")).not.toHaveProperty("alsoReopened");
    expect(must(completeIn(middleDefinition, d, "scrubber", axialScrubber))).toMatchObject({ knownResets: both });
    reopenIn(middleDefinition, d, "cells");
    expect(must(completeIn(middleDefinition, d, "cells", cellValues))).not.toHaveProperty("knownResets");
    expect(d.state().anomalies).toEqual([]);
  });

  it("5.16 without redoReopensLaterSteps only the sequence's steps carry the list; without a sequence no step does", () => {
    const d = start();
    expect(must(completeIn(sequenceDefinition, d, "cells", cellValues))).toMatchObject({ knownResets: [] });
    expect(must(completeIn(sequenceDefinition, d, "pressure", pressureValues))).toMatchObject({ knownResets: [] });
    expect(must(completeIn(sequenceDefinition, d, "scrubber", axialScrubber))).not.toHaveProperty("knownResets");
    expect(must(completeIn(sequenceDefinition, d, "battery", batteryValues))).toMatchObject({ knownResets: [] });
    const plain = start();
    doAll(plain);
    expect(plain.events().filter((event) => seenOf(event) !== undefined)).toEqual([]);
  });

  it("5.16 and 4.13 on one device every entry has seen every reset, so the fold refuses none of its own", () => {
    const d = start();
    for (let round = 0; round < 3; round += 1) {
      must(completeIn(middleDefinition, d, "cells", cellValues));
      must(completeIn(middleDefinition, d, "pressure", pressureValues));
      must(completeIn(middleDefinition, d, "scrubber", axialScrubber));
      must(completeIn(middleDefinition, d, "battery", batteryValues));
      reopenIn(middleDefinition, d, "pressure");
      reopenIn(middleDefinition, d, "cells");
    }
    expect(d.state().anomalies).toEqual([]);
    expect(d.state().steps["battery"]).toMatchObject({ status: "pending", completions: 3 });
    expect(d.state().steps["battery"]?.resetIds).toHaveLength(3);
  });
});

describe("rule 7.5: a timer started on another device", () => {
  it("7.5 counts as short of its minimum here: completing it needs a reason, or a restart on this device", () => {
    const d = start();
    doCells(d);
    doPressure(d);
    doScrubber(d, "axial");
    // The timer is started on another device, whose clock is a few minutes ahead of this one.
    const elsewhere = must(startTimer(definition, d.state(), { stepId: "prebreathe" }, { ...d.context(), hlc: testHlc(Date.UTC(2026, 11, 19, 12, 5, 0), 0, "otherdevice") }));
    const log = [...d.events(), elsewhere];
    const state = foldRun(log);
    if (state === null) throw new Error("fold");
    expect(state.steps["prebreathe"]?.timerStartedHlc).toBe(elsewhere.hlc);
    // Far past the minimum by either clock, this device still cannot show that it passed.
    const later = { ...d.context(), now: instantAt(3600), hlc: testHlc(Date.UTC(2026, 11, 19, 13, 0, 0)), newId: testId(8000) };
    const step = definition.sections[1]?.steps.find((candidate) => candidate.id === "prebreathe");
    if (step === undefined) throw new Error("step");
    expect(timerStatus(step, state.steps["prebreathe"], later.now, "testdevice1")).toMatchObject({ kind: "running", minimumMet: false, startedElsewhere: true, remainingSeconds: 180 });
    expect(timerStatus(step, state.steps["prebreathe"], later.now, "otherdevice")).toMatchObject({ kind: "running", minimumMet: true });
    expect(timerStatus(step, state.steps["prebreathe"], later.now)).not.toHaveProperty("startedElsewhere");
    // A device that could not read its own id can show no start to be its own, whoever made it.
    expect(timerStatus(step, state.steps["prebreathe"], later.now, null)).toMatchObject({ kind: "running", minimumMet: false, startedElsewhere: true, deviceUnknown: true, remainingSeconds: 180 });
    expect(completeStep(definition, state, { stepId: "prebreathe", values: {}, cellsByPosition: CELLS }, later)).toEqual({ ok: false, error: { code: "timer-started-elsewhere", stepId: "prebreathe" } });
    // With a reason, the completion records the override, as finishing early does.
    const overridden = must(completeStep(definition, state, { stepId: "prebreathe", values: {}, cellsByPosition: CELLS, overrideReason: "timed on the tablet" }, later));
    expect(overridden).toMatchObject({ timer: { startedAt: elsewhere.at, endedAt: later.now, minimumSeconds: 180, override: { reason: "timed on the tablet" } } });
    // A restart here takes this device's clock, and the minimum is measured from it again.
    const restarted = must(startTimer(definition, state, { stepId: "prebreathe" }, later));
    const afterRestart = foldRun([...log, restarted]);
    if (afterRestart === null) throw new Error("fold");
    const end = { ...later, now: instantAt(3600 + 181), hlc: testHlc(Date.UTC(2026, 11, 19, 13, 3, 1)), newId: testId(8001) };
    expect(must(completeStep(definition, afterRestart, { stepId: "prebreathe", values: {}, cellsByPosition: CELLS }, end))).not.toHaveProperty("timer.override");
  });
});

/** The resets of `stepId` that the fold of `log` applied before `event`, by id. */
function appliedResetsBefore(log: readonly RunEvent[], event: RunEvent, stepId: string): ReadonlySet<string> {
  const state = foldRun(log);
  const refused = new Set(state?.anomalies.map((anomaly) => anomaly.eventId));
  const sortsBefore = (a: RunEvent, b: RunEvent) => a.hlc < b.hlc || (a.hlc === b.hlc && a.id < b.id);
  return new Set(
    log
      .filter((other) => other.type === "step.reopened" && other.alsoReopened !== undefined && !refused.has(other.id))
      .filter((other) => other.type === "step.reopened" && (other.stepId === stepId || (other.alsoReopened ?? []).includes(stepId)) && sortsBefore(other, event))
      .map((other) => other.id),
  );
}

describe("rule 4.13: devices with their own clocks, one run, each copy holding any part of the others", () => {
  const device = fc.nat(2);
  const anyStep = fc.nat(6);
  const op = (action: fc.Arbitrary<number>, step: fc.Arbitrary<number>): fc.Arbitrary<DeviceOp> =>
    fc.record({ device, action, step, radial: fc.boolean(), to: fc.nat(2), mask: fc.oneof(fc.constant(-1), fc.integer()), reverse: fc.boolean(), advance: fc.nat(240) });
  // Weighted so that resets on several devices, entries after them, and partial sends are common:
  // a reopening favours the sequence's first step.
  const operation: fc.Arbitrary<DeviceOp> = fc.oneof(
    { weight: 6, arbitrary: op(fc.constant(0), anyStep) },
    { weight: 1, arbitrary: op(fc.constant(1), anyStep) },
    { weight: 3, arbitrary: op(fc.constant(2), fc.constantFrom(0, 1, 1, 2, 5)) },
    { weight: 2, arbitrary: op(fc.constant(3), fc.constant(4)) },
    { weight: 1, arbitrary: op(fc.constant(4), anyStep) },
    { weight: 1, arbitrary: op(fc.constant(5), anyStep) },
    { weight: 1, arbitrary: op(fc.constant(6), anyStep) },
    { weight: 4, arbitrary: op(fc.constant(9), anyStep) },
  );
  const scenario = fc
    .tuple(fc.array(fc.integer({ min: -600_000, max: 600_000 }), { minLength: 3, maxLength: 3 }), fc.boolean(), fc.array(operation, { minLength: 10, maxLength: 80 }), fc.array(fc.boolean(), { maxLength: 200 }))
    .map(([offsets, prelude, ops, pick]) => ({ offsets, ops: prelude ? [...preludeOps(3), ...ops] : ops, pick }));

  it("4.13 in any copy, an entry applies exactly when the resets of its step applied before it are the ones its device held; so no standing entry predates a reset", () => {
    let refusals = 0;
    let missing = 0;
    let standing = 0;
    fc.assert(
      fc.property(scenario, ({ offsets, ops, pick }) => {
        const { logs, union, known } = simulateDevices(offsets, ops);
        // Every device's own copy, the union, and an arbitrary part of the union in another order,
        // as a copy that received some pages, or an older export, holds.
        const part = union.filter((_, index) => pick[index % Math.max(1, pick.length)] ?? true).reverse();
        // A copy that received everything but the resets, as one whose pages with them are still to come.
        const resetless = union.filter((event) => !(event.type === "step.reopened" && event.alsoReopened !== undefined));
        for (const log of [...logs, union, part, resetless]) {
          const state = foldRun(log);
          if (state === null) continue;
          const anomalies = new Map(state.anomalies.map((anomaly) => [anomaly.eventId, anomaly.reason]));
          for (const event of log) {
            const seen = seenOf(event);
            if (seen === undefined) continue;
            const reason = anomalies.get(event.id);
            if (reason !== undefined && !reason.startsWith("reset-")) continue;
            const applied = appliedResetsBefore(log, event, seen.stepId);
            const held = known.get(event.id) ?? new Set<string>();
            const unseen = [...applied].filter((id) => !held.has(id));
            const absent = seen.known.filter((id) => !applied.has(id));
            if (reason === "reset-not-seen") refusals += 1;
            if (reason === "reset-missing") missing += 1;
            expect(reason === "reset-not-seen").toBe(unseen.length > 0);
            expect(reason === "reset-missing").toBe(unseen.length === 0 && absent.length > 0);
            // The device named exactly the resets of the step it held.
            expect(seen.known.every((id) => held.has(id))).toBe(true);
          }
          // The safety statement itself: a completion that stands was made after its device had
          // seen every reset of its step that this copy applied before it.
          for (const [stepId, step] of Object.entries(state.steps)) {
            if (step.status !== "completed" || stepId === "cells") continue;
            const completion = log.find((event) => event.type === "step.completed" && event.stepId === stepId && event.hlc === step.completedHlc);
            if (completion === undefined) throw new Error("standing completion");
            standing += 1;
            const held = known.get(completion.id) ?? new Set<string>();
            expect([...appliedResetsBefore(log, completion, stepId)].filter((id) => !held.has(id))).toEqual([]);
          }
          // Arrival order still never matters (rule 3.3).
          expect(foldRun([...log].reverse())).toEqual(state);
        }
      }),
      { numRuns: 300 },
    );
    // The scenarios reach every outcome, so the property is not vacuous.
    expect(refusals).toBeGreaterThan(0);
    expect(missing).toBeGreaterThan(0);
    expect(standing).toBeGreaterThan(0);
  });

  it("4.13 an entry of a device on version 0.1.0 applies exactly when every reset of its step applied before it is that device's own; so no standing entry predates a reset", () => {
    let unknown = 0;
    let ownResets = 0;
    fc.assert(
      fc.property(scenario, fc.integer({ min: 1, max: 7 }), ({ offsets, ops, pick }, older) => {
        // Any of the three devices runs 0.1.0, by the bits of `older`; at least one does.
        const is010 = (device: number | undefined) => device !== undefined && ((older >>> device) & 1) === 1;
        const { logs, union, known, madeBy } = simulateDevices(offsets, ops, (event, device) => (is010(device) ? as010(event) : event));
        const part = union.filter((_, index) => pick[index % Math.max(1, pick.length)] ?? true).reverse();
        for (const log of [...logs, union, part]) {
          const state = foldRun(log);
          if (state === null) continue;
          const anomalies = new Map(state.anomalies.map((anomaly) => [anomaly.eventId, anomaly.reason]));
          for (const event of log) {
            if (event.type !== "step.completed" && event.type !== "step.skipped" && event.type !== "timer.started" && event.type !== "step.reverified") continue;
            if (event.knownResets !== undefined) continue;
            const reason = anomalies.get(event.id);
            if (reason !== undefined && !reason.startsWith("reset-")) continue;
            const applied = [...appliedResetsBefore(log, event, event.stepId)];
            const others = applied.filter((id) => madeBy.get(id) !== madeBy.get(event.id));
            expect(reason).toBe(others.length > 0 ? "reset-unknown" : undefined);
            if (others.length > 0) {
              unknown += 1;
              continue;
            }
            if (applied.length > 0) ownResets += 1;
            // The safety statement: its device held every reset of the step applied before it.
            const held = known.get(event.id) ?? new Set<string>();
            expect(applied.filter((id) => !held.has(id))).toEqual([]);
          }
          expect(foldRun([...log].reverse())).toEqual(state);
        }
      }),
      { numRuns: 300 },
    );
    expect(unknown).toBeGreaterThan(0);
    expect(ownResets).toBeGreaterThan(0);
  });

  it("3.3 and 4.13 any two copies fold the same once they hold the same events, whatever each received first", () => {
    fc.assert(
      fc.property(scenario, ({ offsets, ops }) => {
        const { logs } = simulateDevices(offsets, ops);
        const [a = [], b = [], c = []] = logs;
        const ab = foldRun([...a, ...b, ...c]);
        expect(foldRun([...c, ...b, ...a])).toEqual(ab);
        expect(foldRun([...b, ...a, ...c, ...a])).toEqual(ab);
      }),
      { numRuns: 150 },
    );
  });
});
