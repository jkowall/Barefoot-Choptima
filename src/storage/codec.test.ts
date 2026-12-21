import { describe, expect, it } from "vitest";
import type { RunEvent } from "../engine";
import { cellEventProblems, cellRecordProblems, deviceProblems, draftProblems, runEventProblems, runRecordProblems, settingsProblems } from "./codec";
import { csvCell, runsToCsv } from "./exportFormat";
import { contentFor } from "./testing";

const ID = "0193e1a0-0000-7000-8000-000000000001";
const RUN = "0193e1a0-0000-7000-8000-000000000002";
const HLC = "1766145600000-0000-device1";
const AT = "2026-12-19T12:00:00.000Z";
const base = { id: ID, runId: RUN, hlc: HLC, at: AT };

describe("record validation", () => {
  it("accepts every run event type in its valid shape", () => {
    const events: unknown[] = [
      { ...base, type: "run.started", content: { checklistId: "assembly.gen2", structureVersion: 1, textPackId: "original", textVersion: 3 }, kind: "assembly", generation: "gen2", sectionIds: ["a"] },
      { ...base, type: "step.completed", stepId: "s", values: { a: { kind: "number", raw: "1", unit: "psi", cellId: ID }, b: { kind: "choice", option: "x" }, c: { kind: "text", text: "" }, d: { kind: "toggle", on: false } }, timer: { startedAt: AT, endedAt: AT, minimumSeconds: 180, override: { reason: "why" } } },
      { ...base, type: "step.reopened", stepId: "s" },
      { ...base, type: "step.reopened", stepId: "s", reason: "gap", alsoReopened: ["t", "u"] },
      { ...base, type: "step.skipped", stepId: "s", reason: "why" },
      { ...base, type: "step.reverified", stepId: "s" },
      { ...base, type: "timer.started", stepId: "s" },
      { ...base, type: "timer.cancelled", stepId: "s" },
      { ...base, type: "acknowledgement.recorded", kind: "expired-cell", detail: { cellId: ID, days: 3 } },
      { ...base, type: "run.resumed", gapSeconds: 900 },
      { ...base, type: "note.added", text: "n" },
      { ...base, type: "run.completed" },
      { ...base, type: "run.completed", linearityThresholds: { betweenCells: 0.03, absolute: 0.05 } },
      { ...base, type: "run.abandoned", reason: "weather" },
      { ...base, type: "run.abandoned", linearityThresholds: { betweenCells: 1, absolute: 0.005 } },
    ];
    for (const event of events) expect(runEventProblems(event)).toEqual([]);
  });

  it("names every problem: ids, stamps, instants, enums, values, and unknown types", () => {
    expect(runEventProblems(null)).toEqual(["event is not an object"]);
    expect(runEventProblems({ ...base, id: "x", hlc: "1-2-3", at: "2026-02-30T00:00:00Z", type: "nope" })).toEqual([
      "event.id is not a UUIDv7",
      "event.hlc is not a clock stamp",
      "event.at is not an ISO 8601 UTC instant",
      "event.type is not a run event type",
    ]);
    expect(runEventProblems({ ...base, type: "step.completed", stepId: "s", values: { a: { kind: "number", raw: 1, unit: "kPa", cellId: "c" } } })).toEqual([
      "event.values.a.raw is not a string",
      "event.values.a.unit is not one of mV, V, %, min, bar, psi",
      "event.values.a.cellId is not a UUIDv7",
    ]);
    expect(runEventProblems({ ...base, type: "acknowledgement.recorded", kind: "idle-gap", detail: { a: Number.NaN } })).toHaveLength(2);
    expect(runEventProblems({ ...base, type: "run.resumed", gapSeconds: -1 })).toEqual(["event.gapSeconds is not a non-negative number"]);
  });

  it("8.7 a step.reopened event may name the other steps it reopens; without them it is checked as before", () => {
    const reopened = { ...base, type: "step.reopened", stepId: "calibrate" };
    expect(runEventProblems(reopened)).toEqual([]);
    expect(runEventProblems({ ...reopened, reason: "gap", alsoReopened: ["oxygen-flush", "cells-in-oxygen"] })).toEqual([]);
    expect(runEventProblems({ ...reopened, alsoReopened: ["oxygen-flush"] })).toEqual([]);
    const notAList = "event.alsoReopened is not a non-empty list of step ids";
    expect(runEventProblems({ ...reopened, alsoReopened: "oxygen-flush" })).toEqual([notAList]);
    expect(runEventProblems({ ...reopened, alsoReopened: [] })).toEqual([notAList]);
    expect(runEventProblems({ ...reopened, alsoReopened: ["oxygen-flush", 15] })).toEqual([notAList]);
    expect(runEventProblems({ ...reopened, alsoReopened: [""] })).toEqual([notAList]);
    expect(runEventProblems({ ...reopened, alsoReopened: null })).toEqual([notAList]);
    expect(runEventProblems({ ...reopened, alsoReopened: ["oxygen-flush", "oxygen-flush"] })).toEqual(["event.alsoReopened names a step twice"]);
    expect(runEventProblems({ ...reopened, alsoReopened: ["calibrate", "oxygen-flush"] })).toEqual(["event.alsoReopened names the event's own step"]);
    // The field belongs to step.reopened only; on another event type it is an unknown key, kept as
    // unknown keys are (documentation/storage.md).
    expect(runEventProblems({ ...base, type: "step.skipped", stepId: "s", reason: "why", alsoReopened: [] })).toEqual([]);
  });

  it("checks the fields that say what an event was recorded against (engine.md 5.17 and 7.6)", () => {
    const stamp = HLC;
    const timer = { startedAt: AT, endedAt: AT, minimumSeconds: 30 };
    const completed = { ...base, type: "step.completed", stepId: "s", values: {} };
    expect(runEventProblems({ ...completed, timer, timerStartedHlc: stamp })).toEqual([]);
    expect(runEventProblems({ ...completed, timer })).toEqual([]);
    expect(runEventProblems({ ...completed, timerStartedHlc: stamp })).toEqual(["event.timerStartedHlc has no timer"]);
    expect(runEventProblems({ ...completed, timer, timerStartedHlc: "yesterday" })).toHaveLength(1);
    expect(runEventProblems({ ...completed, dependedOn: { t: HLC } })).toEqual([]);
    expect(runEventProblems({ ...completed, dependedOn: {} })).toEqual([]);
    expect(runEventProblems({ ...completed, dependedOn: "t" })).toEqual(["event.dependedOn is not an object"]);
    expect(runEventProblems({ ...completed, dependedOn: { t: 4 } })).toHaveLength(1);
    const resumed = { ...base, type: "run.resumed", gapSeconds: 9000 };
    expect(runEventProblems(resumed)).toEqual([]);
    expect(runEventProblems({ ...resumed, awaitingRecheck: [] })).toEqual([]);
    expect(runEventProblems({ ...resumed, awaitingRecheck: ["s"] })).toEqual([]);
    expect(runEventProblems({ ...resumed, awaitingRecheck: "s" })).toHaveLength(1);
    expect(runEventProblems({ ...resumed, awaitingRecheck: ["s", 4] })).toHaveLength(1);
    const ended = { ...base, type: "run.completed" };
    expect(runEventProblems(ended)).toEqual([]);
    expect(runEventProblems({ ...ended, closedSteps: { s: stamp } })).toEqual([]);
    expect(runEventProblems({ ...ended, closedSteps: ["s"] })).toEqual(["event.closedSteps is not an object"]);
    expect(runEventProblems({ ...ended, closedSteps: { s: "yesterday" } })).toHaveLength(1);
  });

  it("4.13 and 5.16 a completion, skip, timer start, or confirmation may name the resets its device had seen; without it the event is checked as before", () => {
    const events = [
      { ...base, type: "step.completed", stepId: "s", values: {} },
      { ...base, type: "step.skipped", stepId: "s", reason: "why" },
      { ...base, type: "timer.started", stepId: "s" },
      { ...base, type: "step.reverified", stepId: "s" },
    ];
    const resetA = "01890a5d-ac96-7a3b-8f5c-123456789abc";
    const resetB = "01890a5d-ac97-7a3b-8f5c-123456789abc";
    const notAList = "event.knownResets is not a list of event ids";
    for (const event of events) {
      expect(runEventProblems(event)).toEqual([]);
      expect(runEventProblems({ ...event, knownResets: [] })).toEqual([]);
      expect(runEventProblems({ ...event, knownResets: [resetA, resetB] })).toEqual([]);
      // The engine writes them sorted, and the fold reads them as a set, so the order is not checked.
      expect(runEventProblems({ ...event, knownResets: [resetB, resetA] })).toEqual([]);
      for (const bad of [0, 1, "x", null, [1], ["not-a-uuid"], [resetA, 2], {}]) {
        expect(runEventProblems({ ...event, knownResets: bad })).toEqual([notAList]);
      }
      expect(runEventProblems({ ...event, knownResets: [resetA, resetA] })).toEqual(["event.knownResets names an event twice"]);
      // The count that unreleased builds wrote before the list is an unknown key, kept as it is.
      expect(runEventProblems({ ...event, resetsSeen: 2 })).toEqual([]);
      expect(runEventProblems({ ...event, resetsSeen: "x" })).toEqual([]);
    }
    // The field belongs to those four types; on another one it is an unknown key, kept as unknown
    // keys are (documentation/storage.md), and the fold does not read it there.
    expect(runEventProblems({ ...base, type: "timer.cancelled", stepId: "s", knownResets: "x" })).toEqual([]);
    expect(runEventProblems({ ...base, type: "step.reopened", stepId: "s", knownResets: [1] })).toEqual([]);
  });

  it("5.17 a confirmation may name the completion it confirms by its stamp", () => {
    const confirmation = { ...base, type: "step.reverified", stepId: "s" };
    expect(runEventProblems({ ...confirmation, confirmedHlc: base.hlc })).toEqual([]);
    for (const bad of [0, "x", null, {}, "1797000000000-0000"]) {
      expect(runEventProblems({ ...confirmation, confirmedHlc: bad })).toEqual(["event.confirmedHlc is not a clock stamp"]);
    }
    // On another type it is an unknown key.
    expect(runEventProblems({ ...base, type: "step.completed", stepId: "s", values: {}, confirmedHlc: "x" })).toEqual([]);
  });

  it("5.15 a stored ending event with malformed thresholds is a problem like any other", () => {
    expect(runEventProblems({ ...base, type: "run.completed", linearityThresholds: { betweenCells: 0, absolute: 1.5 } })).toEqual([
      "event.linearityThresholds.betweenCells is not a number above 0 and at most 1",
      "event.linearityThresholds.absolute is not a number above 0 and at most 1",
    ]);
    expect(runEventProblems({ ...base, type: "run.abandoned", linearityThresholds: "strict" })).toEqual(["event.linearityThresholds is not an object"]);
  });

  it("validates run records, cell records, cell events, settings, drafts, and device metadata", () => {
    expect(runRecordProblems({ id: ID, header: { diver: "", buddy: "", location: "", unitSerial: "" }, updated: HLC, deleted: false })).toEqual([]);
    expect(runRecordProblems({ id: ID, header: { diver: 1 }, updated: HLC, deleted: "no" })).toHaveLength(5);
    const cell = { id: ID, serial: "1", sensorType: "R22D", notes: "", updated: HLC, deleted: false };
    expect(cellRecordProblems({ ...cell, manufactureMonth: "2026-01", doNotUseAfter: "2027-06-30", unpackagedOn: "2026-02-01" })).toEqual([]);
    expect(cellRecordProblems({ ...cell, manufactureMonth: "2026-13", doNotUseAfter: "June 2027", unpackagedOn: "2026-02" })).toHaveLength(3);
    // Dates that do not exist are refused, as the expiry math would ignore them and lose a clock.
    expect(cellRecordProblems({ ...cell, doNotUseAfter: "2026-02-30", unpackagedOn: "2026-02-30" })).toEqual([
      "cellRecord.doNotUseAfter is not YYYY-MM or a real YYYY-MM-DD date",
      "cellRecord.unpackagedOn is not a real YYYY-MM-DD date",
    ]);
    expect(cellRecordProblems({ ...cell, doNotUseAfter: "2027-04-31", unpackagedOn: "2027-02-29" })).toHaveLength(2);
    // A leap day is real, and a label may give a month only.
    expect(cellRecordProblems({ ...cell, doNotUseAfter: "2028-02-29", unpackagedOn: "2028-02-29" })).toEqual([]);
    expect(cellRecordProblems({ ...cell, doNotUseAfter: "2027-02" })).toEqual([]);
    expect(cellEventProblems({ id: ID, cellId: ID, hlc: HLC, at: AT, type: "cell.installed", position: "3C" })).toEqual([]);
    expect(cellEventProblems({ id: ID, cellId: ID, hlc: HLC, at: AT, type: "cell.installed", position: "4" })).toHaveLength(1);
    expect(cellEventProblems({ id: ID, cellId: ID, hlc: HLC, at: AT, type: "cell.retired" })).toEqual(["cellEvent.reason is not a string"]);
    expect(settingsProblems({ pressureUnit: "bar", idleGapThresholdSeconds: 600, linearityThresholds: { betweenCells: 0.05, absolute: 0.1 }, updated: HLC })).toEqual([]);
    expect(settingsProblems({ pressureUnit: "kPa", idleGapThresholdSeconds: 600, updated: HLC })).toHaveLength(1);
    expect(draftProblems({ runId: RUN, stepId: "s", values: { a: { kind: "text", text: "x" } }, updated: HLC })).toEqual([]);
    expect(deviceProblems({ deviceId: "abc123", lastHlc: HLC })).toEqual([]);
    expect(deviceProblems({ deviceId: "ABC-1" })).toEqual(["device.deviceId is not a device id"]);
  });
});

describe("runs CSV", () => {
  it("quotes values with commas, quotes, line breaks, or edge spaces, and changes nothing else", () => {
    const events: RunEvent[] = [
      { ...base, type: "run.started", content: { checklistId: "unknown", structureVersion: 1, textPackId: "original", textVersion: 1 }, kind: "assembly", generation: "gen1" },
      {
        ...base,
        id: "0193e1a0-0000-7000-8000-000000000003",
        hlc: "1766145600001-0000-device1",
        type: "step.completed",
        stepId: "s",
        values: { a: { kind: "text", text: 'He said "ok",\nthen left ' }, b: { kind: "number", raw: "-0,50", unit: "bar" } },
      },
    ];
    const lines = runsToCsv(events, contentFor).split("\r\n");
    expect(lines[1]).toBe(`${RUN},unknown,gen1,active,${AT},s,,${AT},standing,a,,text,"He said ""ok"",\nthen left ",,,clear`);
    expect(lines[2]).toBe(`${RUN},unknown,gen1,active,${AT},s,,${AT},standing,b,,number,"-0,50",bar,,clear`);
  });
});

describe("runs CSV formula guard", () => {
  it("a cell starting with =, +, -, @, a tab, or a carriage return gets a leading apostrophe", () => {
    expect(csvCell("=1+1")).toBe("'=1+1");
    expect(csvCell("+5")).toBe("'+5");
    expect(csvCell("-cmd")).toBe("'-cmd");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("\tx")).toBe("'\tx");
    expect(csvCell("\rx")).toBe('"\'\rx"');
    expect(csvCell('=HYPERLINK("http://example.invalid","x")')).toBe('"\'=HYPERLINK(""http://example.invalid"",""x"")"');
  });

  it("a number as typed, a negative one included, is never changed", () => {
    expect(csvCell("-0.5")).toBe("-0.5");
    expect(csvCell("-12")).toBe("-12");
    expect(csvCell("-0,50")).toBe('"-0,50"');
    expect(csvCell("11.50")).toBe("11.50");
    expect(csvCell("-")).toBe("'-");
    expect(csvCell("plain text")).toBe("plain text");
  });

  it("every cell is guarded, not only the value column: a crafted step id and field id", () => {
    const events: RunEvent[] = [
      { ...base, type: "run.started", content: { checklistId: "unknown", structureVersion: 1, textPackId: "original", textVersion: 1 }, kind: "assembly", generation: "gen1" },
      {
        ...base,
        id: "0193e1a0-0000-7000-8000-000000000003",
        hlc: "1766145600001-0000-device1",
        type: "step.completed",
        stepId: "=cmd|' /C calc'!A0",
        values: { "@field": { kind: "text", text: "+danger" }, n: { kind: "number", raw: "-3", unit: "bar" } },
      },
    ];
    const lines = runsToCsv(events, contentFor).split("\r\n");
    expect(lines[1]).toBe(`${RUN},unknown,gen1,active,${AT},'=cmd|' /C calc'!A0,,${AT},standing,'@field,,text,'+danger,,,clear`);
    expect(lines[2]).toBe(`${RUN},unknown,gen1,active,${AT},'=cmd|' /C calc'!A0,,${AT},standing,n,,number,-3,bar,,clear`);
  });
});

describe("settings fields and bounds", () => {
  const plain = { pressureUnit: "bar", idleGapThresholdSeconds: 1800, updated: HLC };
  const ok = (extra: Record<string, unknown>) => settingsProblems({ ...plain, ...extra });

  it("a record with none of the optional fields is valid", () => {
    expect(settingsProblems(plain)).toEqual([]);
  });

  it("idle gap: a whole number from 600 to 86400", () => {
    expect(ok({ idleGapThresholdSeconds: 600 })).toEqual([]);
    expect(ok({ idleGapThresholdSeconds: 86_400 })).toEqual([]);
    expect(ok({ idleGapThresholdSeconds: 599 })).toEqual(["settings.idleGapThresholdSeconds is not a whole number from 600 to 86400"]);
    expect(ok({ idleGapThresholdSeconds: 86_401 })).toHaveLength(1);
    expect(ok({ idleGapThresholdSeconds: 900.5 })).toHaveLength(1);
  });

  it("stale build: a whole number from 3600 to 604800", () => {
    expect(ok({ staleBuildThresholdSeconds: 3_600 })).toEqual([]);
    expect(ok({ staleBuildThresholdSeconds: 604_800 })).toEqual([]);
    expect(ok({ staleBuildThresholdSeconds: 3_599 })).toEqual(["settings.staleBuildThresholdSeconds is not a whole number from 3600 to 604800"]);
    expect(ok({ staleBuildThresholdSeconds: 604_801 })).toHaveLength(1);
  });

  it("diver name at most 80 characters and unit serial at most 40, trimmed", () => {
    expect(ok({ diverName: "a".repeat(80), unitSerial: "s".repeat(40) })).toEqual([]);
    expect(ok({ diverName: "a".repeat(81) })).toEqual(["settings.diverName is longer than 80 characters"]);
    expect(ok({ unitSerial: "s".repeat(41) })).toEqual(["settings.unitSerial is longer than 40 characters"]);
    expect(ok({ diverName: " Jonah" })).toEqual(["settings.diverName has surrounding space"]);
    expect(ok({ unitSerial: 12 })).toEqual(["settings.unitSerial is not a string"]);
    // Characters, not UTF-16 units: 80 emoji fit.
    expect(ok({ diverName: "\u{1F42C}".repeat(80) })).toEqual([]);
    expect(ok({ diverName: "" })).toEqual([]);
  });

  it("signals: two booleans", () => {
    expect(ok({ signals: { sound: false, vibration: true } })).toEqual([]);
    expect(ok({ signals: { sound: "yes", vibration: true } })).toEqual(["settings.signals.sound is not a boolean"]);
    expect(ok({ signals: true })).toEqual(["settings.signals is not an object"]);
  });

  it("acknowledgement: an instant and a notice version of at least 1", () => {
    expect(ok({ acknowledgement: { at: AT, noticeVersion: 1 } })).toEqual([]);
    expect(ok({ acknowledgement: { at: AT, noticeVersion: 0 } })).toEqual(["settings.acknowledgement.noticeVersion is not a whole number from 1 to 9007199254740991"]);
    expect(ok({ acknowledgement: { at: "yesterday", noticeVersion: 2 } })).toEqual(["settings.acknowledgement.at is not an ISO 8601 UTC instant"]);
  });

  it("unknown fields are kept, not refused, as for every other record", () => {
    expect(ok({ theme: "dark" })).toEqual([]);
  });
});
