/**
 * Runtime validation of every record the repository reads, writes, or imports: shape, ids (UUIDv7),
 * stamps (`parseHlc`), and instants (`isInstant`). Each check returns the list of problems; an
 * empty list means the record is valid. Following Barefoot Planner's codec pattern, a record that fails
 * is reported, never dropped or repaired.
 */
import { parseCalendarDate, parseYearMonth } from "../engine/cells/dates";
import type { CellEvent, CellRecord } from "../engine/cells/types";
import type { RunEvent, RunRecord } from "../engine";
import { LINK_MAX_IDS, isDeviceId, isInstant, isUuidV7, parseHlc } from "../engine";
import type { ReminderRecord } from "../engine/reminders/types";
import {
  CELL_ORDER_LEAD_MAX_DAYS,
  CELL_ORDER_LEAD_MIN_DAYS,
  REMINDER_INTERVAL_MAX,
  REMINDER_INTERVAL_MIN,
  REMINDER_NOTES_MAX_LENGTH,
  REMINDER_NOTICE_MAX_DAYS,
  REMINDER_TITLE_MAX_LENGTH,
} from "../engine/reminders/types";
import { fieldStampProblems } from "./merge";
import type { DeviceMeta, Settings, StepDraft } from "./types";
import { isRig } from "../rig/config";
import {
  DIVER_NAME_MAX_LENGTH,
  IDLE_GAP_MAX_SECONDS,
  IDLE_GAP_MIN_SECONDS,
  STALE_BUILD_MAX_SECONDS,
  STALE_BUILD_MIN_SECONDS,
  SURFACE_PRESSURE_MAX_LENGTH,
  THEME_SETTINGS,
  UNIT_SERIAL_MAX_LENGTH,
} from "./types";

type Problems = string[];
type Fields = Record<string, unknown>;

export function isObject(value: unknown): value is Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const KINDS = ["assembly", "survival", "preflight", "postDive"];
const GENERATIONS = ["gen1", "gen2"];
const POSITIONS = ["1", "2", "3C", "3H"];
const UNITS = ["mV", "V", "%", "min", "bar", "psi"];
const ACK_KINDS = ["expired-cell", "stale-build"];
const TEXT_PACKS = ["original", "official"];

function string(o: Fields, key: string, path: string, problems: Problems, optional = false): void {
  const value = o[key];
  if (value === undefined && optional) return;
  if (typeof value !== "string") problems.push(`${path}.${key} is not a string`);
}

function uuid(o: Fields, key: string, path: string, problems: Problems, optional = false): void {
  const value = o[key];
  if (value === undefined && optional) return;
  if (typeof value !== "string" || !isUuidV7(value)) problems.push(`${path}.${key} is not a UUIDv7`);
}

function hlc(o: Fields, key: string, path: string, problems: Problems, optional = false): void {
  const value = o[key];
  if (value === undefined && optional) return;
  if (typeof value !== "string" || !parseHlc(value).ok) problems.push(`${path}.${key} is not a clock stamp`);
}

function instant(o: Fields, key: string, path: string, problems: Problems, optional = false): void {
  const value = o[key];
  if (value === undefined && optional) return;
  if (typeof value !== "string" || !isInstant(value)) problems.push(`${path}.${key} is not an ISO 8601 UTC instant`);
}

function oneOf(o: Fields, key: string, allowed: readonly string[], path: string, problems: Problems, optional = false): void {
  const value = o[key];
  if (value === undefined && optional) return;
  if (typeof value !== "string" || !allowed.includes(value)) problems.push(`${path}.${key} is not one of ${allowed.join(", ")}`);
}

function boolean(o: Fields, key: string, path: string, problems: Problems): void {
  if (typeof o[key] !== "boolean") problems.push(`${path}.${key} is not a boolean`);
}

function count(o: Fields, key: string, path: string, problems: Problems): void {
  const value = o[key];
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) problems.push(`${path}.${key} is not a non-negative number`);
}

/**
 * Optional cell check thresholds: each a finite number above 0 and at most 1 (engine.md 5.15). A
 * run's end records both; settings may hold one, the other at its default.
 */
function thresholds(o: Fields, path: string, problems: Problems, eachOptional = false): void {
  const value = o.linearityThresholds;
  if (value === undefined) return;
  if (!isObject(value)) {
    problems.push(`${path}.linearityThresholds is not an object`);
    return;
  }
  for (const key of ["betweenCells", "absolute"]) {
    const field = value[key];
    if (field === undefined && eachOptional) continue;
    if (typeof field !== "number" || !Number.isFinite(field) || field <= 0 || field > 1) {
      problems.push(`${path}.linearityThresholds.${key} is not a number above 0 and at most 1`);
    }
  }
}

/** A whole number from `min` to `max`, inclusive. */
function wholeInRange(o: Fields, key: string, min: number, max: number, path: string, problems: Problems): void {
  const value = o[key];
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    problems.push(`${path}.${key} is not a whole number from ${min} to ${max}`);
  }
}

/** Optional text with no surrounding space and at most `max` characters. */
function trimmedText(o: Fields, key: string, max: number, path: string, problems: Problems): void {
  const value = o[key];
  if (value === undefined) return;
  if (typeof value !== "string") problems.push(`${path}.${key} is not a string`);
  else if (value !== value.trim()) problems.push(`${path}.${key} has surrounding space`);
  else if ([...value].length > max) problems.push(`${path}.${key} is longer than ${max} characters`);
}

function stringList(o: Fields, key: string, path: string, problems: Problems, optional = false): void {
  const value = o[key];
  if (value === undefined && optional) return;
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) problems.push(`${path}.${key} is not a list of strings`);
}

/**
 * The optional `alsoReopened` of a `step.reopened` event (engine.md 8.7): when present, a non-empty
 * list of step ids, each a non-empty string, none repeated, and none equal to the event's `stepId`.
 * The command writes it only in that form, so any other form did not come from the engine. An event
 * without it is checked as before.
 */
function alsoReopened(o: Fields, path: string, problems: Problems): void {
  const value = o.alsoReopened;
  if (value === undefined) return;
  if (!Array.isArray(value) || value.length === 0 || !value.every((item) => typeof item === "string" && item !== "")) {
    problems.push(`${path}.alsoReopened is not a non-empty list of step ids`);
    return;
  }
  if (new Set(value).size !== value.length) problems.push(`${path}.alsoReopened names a step twice`);
  if (value.includes(o.stepId)) problems.push(`${path}.alsoReopened names the event's own step`);
}

/**
 * The optional `after` of any run event (engine.md 4.13): when present, a list of event ids
 * (UUIDv7), none repeated and none the event's own, possibly empty: the entries its device held.
 * An event without it, as version 0.1.0 wrote, is checked as before.
 */
function after(o: Fields, path: string, problems: Problems): void {
  const value = o.after;
  if (value === undefined) return;
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string" && isUuidV7(item))) {
    problems.push(`${path}.after is not a list of event ids`);
    return;
  }
  if (new Set(value).size !== value.length) problems.push(`${path}.after names an event twice`);
  if (value.includes(o.id)) problems.push(`${path}.after names the event itself`);
}

function recordedValue(value: unknown, path: string, problems: Problems): void {
  if (!isObject(value)) {
    problems.push(`${path} is not an object`);
    return;
  }
  switch (value.kind) {
    case "number":
      string(value, "raw", path, problems);
      oneOf(value, "unit", UNITS, path, problems);
      uuid(value, "cellId", path, problems, true);
      return;
    case "choice":
      string(value, "option", path, problems);
      return;
    case "text":
      string(value, "text", path, problems);
      return;
    case "toggle":
      boolean(value, "on", path, problems);
      uuid(value, "cellId", path, problems, true);
      return;
    default:
      problems.push(`${path}.kind is not a value kind`);
  }
}

function valueMap(o: Fields, key: string, path: string, problems: Problems, input = false): void {
  const values = o[key];
  if (!isObject(values)) {
    problems.push(`${path}.${key} is not an object`);
    return;
  }
  for (const [fieldId, value] of Object.entries(values)) {
    recordedValue(value, `${path}.${key}.${fieldId}`, problems);
    // A draft holds what was typed; it never carries a cell id.
    if (input && isObject(value) && value.cellId !== undefined) problems.push(`${path}.${key}.${fieldId}.cellId is not allowed in a draft`);
  }
}

function timerRecord(value: unknown, path: string, problems: Problems): void {
  if (!isObject(value)) {
    problems.push(`${path} is not an object`);
    return;
  }
  instant(value, "startedAt", path, problems);
  instant(value, "endedAt", path, problems);
  count(value, "minimumSeconds", path, problems);
  if (value.override !== undefined) {
    if (!isObject(value.override)) problems.push(`${path}.override is not an object`);
    else string(value.override, "reason", `${path}.override`, problems);
  }
}

export function runEventProblems(value: unknown, path = "event"): readonly string[] {
  const problems: Problems = [];
  if (!isObject(value)) return [`${path} is not an object`];
  uuid(value, "id", path, problems);
  uuid(value, "runId", path, problems);
  hlc(value, "hlc", path, problems);
  instant(value, "at", path, problems);
  after(value, path, problems);
  switch (value.type) {
    case "run.started": {
      const content = value.content;
      if (!isObject(content)) problems.push(`${path}.content is not an object`);
      else {
        string(content, "checklistId", `${path}.content`, problems);
        count(content, "structureVersion", `${path}.content`, problems);
        oneOf(content, "textPackId", TEXT_PACKS, `${path}.content`, problems);
        count(content, "textVersion", `${path}.content`, problems);
      }
      oneOf(value, "kind", KINDS, path, problems);
      oneOf(value, "generation", GENERATIONS, path, problems);
      stringList(value, "sectionIds", path, problems, true);
      break;
    }
    case "step.completed":
      string(value, "stepId", path, problems);
      valueMap(value, "values", path, problems);
      if (value.timer !== undefined) timerRecord(value.timer, `${path}.timer`, problems);
      break;
    case "step.reopened":
      string(value, "stepId", path, problems);
      string(value, "reason", path, problems, true);
      alsoReopened(value, path, problems);
      break;
    case "step.skipped":
      string(value, "stepId", path, problems);
      string(value, "reason", path, problems);
      break;
    case "step.reverified":
      string(value, "stepId", path, problems);
      break;
    case "timer.started":
      string(value, "stepId", path, problems);
      break;
    case "timer.cancelled":
      string(value, "stepId", path, problems);
      break;
    case "acknowledgement.recorded": {
      oneOf(value, "kind", ACK_KINDS, path, problems);
      const detail = value.detail;
      const ok = isObject(detail) && Object.values(detail).every((d) => typeof d === "string" || (typeof d === "number" && Number.isFinite(d)));
      if (!ok) problems.push(`${path}.detail is not a map of strings and numbers`);
      break;
    }
    case "run.resumed":
      // Absent when no clock measured the gap (engine.md 8.1).
      if (value.gapSeconds !== undefined) count(value, "gapSeconds", path, problems);
      break;
    case "note.added":
      string(value, "text", path, problems);
      string(value, "stepId", path, problems, true);
      break;
    case "run.linked": {
      // It exists only for what it names (documentation/sync.md section 8.4).
      const names = Array.isArray(value.after) ? value.after.length : 0;
      if (names < 1 || names > LINK_MAX_IDS) problems.push(`${path}.after names no entry, or more than ${String(LINK_MAX_IDS)}`);
      if (value.last !== undefined && value.last !== true) problems.push(`${path}.last is not true`);
      break;
    }
    case "run.completed":
      thresholds(value, path, problems);
      break;
    case "run.abandoned":
      string(value, "reason", path, problems, true);
      thresholds(value, path, problems);
      break;
    default:
      problems.push(`${path}.type is not a run event type`);
  }
  return problems;
}

export function runRecordProblems(value: unknown, path = "runRecord"): readonly string[] {
  const problems: Problems = [];
  if (!isObject(value)) return [`${path} is not an object`];
  uuid(value, "id", path, problems);
  hlc(value, "updated", path, problems);
  boolean(value, "deleted", path, problems);
  const header = value.header;
  if (!isObject(header)) problems.push(`${path}.header is not an object`);
  else {
    for (const key of ["diver", "buddy", "location", "unitSerial"]) string(header, key, `${path}.header`, problems);
    const pressure = header.surfacePressure;
    if (pressure !== undefined && (typeof pressure !== "string" || [...pressure].length > SURFACE_PRESSURE_MAX_LENGTH)) {
      problems.push(`${path}.header.surfacePressure is not a string of at most ${SURFACE_PRESSURE_MAX_LENGTH.toString()} characters`);
    }
  }
  problems.push(...fieldStampProblems("runRecord", value, path));
  return problems;
}

export function cellRecordProblems(value: unknown, path = "cellRecord"): readonly string[] {
  const problems: Problems = [];
  if (!isObject(value)) return [`${path} is not an object`];
  uuid(value, "id", path, problems);
  string(value, "serial", path, problems);
  string(value, "sensorType", path, problems);
  string(value, "notes", path, problems);
  hlc(value, "updated", path, problems);
  boolean(value, "deleted", path, problems);
  // The cell form and the expiry math read these with the same two parsers, so a date that one
  // of them would ignore, such as 2026-02-30, never gets stored: ignoring it could lose an expiry clock.
  const month = value.manufactureMonth;
  if (month !== undefined && (typeof month !== "string" || parseYearMonth(month) === undefined)) problems.push(`${path}.manufactureMonth is not YYYY-MM`);
  const label = value.doNotUseAfter;
  if (label !== undefined && (typeof label !== "string" || (parseYearMonth(label) === undefined && parseCalendarDate(label) === undefined))) {
    problems.push(`${path}.doNotUseAfter is not YYYY-MM or a real YYYY-MM-DD date`);
  }
  const opened = value.unpackagedOn;
  if (opened !== undefined && (typeof opened !== "string" || parseCalendarDate(opened) === undefined)) problems.push(`${path}.unpackagedOn is not a real YYYY-MM-DD date`);
  problems.push(...fieldStampProblems("cellRecord", value, path));
  return problems;
}

export function cellEventProblems(value: unknown, path = "cellEvent"): readonly string[] {
  const problems: Problems = [];
  if (!isObject(value)) return [`${path} is not an object`];
  uuid(value, "id", path, problems);
  uuid(value, "cellId", path, problems);
  hlc(value, "hlc", path, problems);
  instant(value, "at", path, problems);
  switch (value.type) {
    case "cell.installed":
      oneOf(value, "position", POSITIONS, path, problems);
      break;
    case "cell.removed":
    case "cell.cleared-suspect":
      break;
    case "cell.marked-suspect":
      string(value, "reason", path, problems, true);
      break;
    case "cell.retired":
      string(value, "reason", path, problems);
      break;
    default:
      problems.push(`${path}.type is not a cell event type`);
  }
  return problems;
}

export function settingsProblems(value: unknown, path = "settings"): readonly string[] {
  const problems: Problems = [];
  if (!isObject(value)) return [`${path} is not an object`];
  oneOf(value, "pressureUnit", ["bar", "psi"], path, problems);
  if (value.idleGapThresholdSeconds !== undefined) wholeInRange(value, "idleGapThresholdSeconds", IDLE_GAP_MIN_SECONDS, IDLE_GAP_MAX_SECONDS, path, problems);
  oneOf(value, "generation", GENERATIONS, path, problems, true);
  oneOf(value, "unitSerialGeneration", GENERATIONS, path, problems, true);
  if (value.rig !== undefined && !isRig(value.rig)) problems.push(`${path}.rig is invalid`);
  hlc(value, "updated", path, problems);
  thresholds(value, path, problems, true);
  trimmedText(value, "diverName", DIVER_NAME_MAX_LENGTH, path, problems);
  trimmedText(value, "unitSerial", UNIT_SERIAL_MAX_LENGTH, path, problems);
  if (value.staleBuildThresholdSeconds !== undefined) {
    wholeInRange(value, "staleBuildThresholdSeconds", STALE_BUILD_MIN_SECONDS, STALE_BUILD_MAX_SECONDS, path, problems);
  }
  const signals = value.signals;
  if (signals !== undefined) {
    if (!isObject(signals)) problems.push(`${path}.signals is not an object`);
    else {
      for (const key of ["sound", "vibration"]) if (signals[key] !== undefined) boolean(signals, key, `${path}.signals`, problems);
    }
  }
  oneOf(value, "theme", THEME_SETTINGS, path, problems, true);
  if (value.cellOrderLeadDays !== undefined) {
    wholeInRange(value, "cellOrderLeadDays", CELL_ORDER_LEAD_MIN_DAYS, CELL_ORDER_LEAD_MAX_DAYS, path, problems);
  }
  const acknowledgement = value.acknowledgement;
  if (acknowledgement !== undefined) {
    if (!isObject(acknowledgement)) problems.push(`${path}.acknowledgement is not an object`);
    else {
      instant(acknowledgement, "at", `${path}.acknowledgement`, problems);
      wholeInRange(acknowledgement, "noticeVersion", 1, Number.MAX_SAFE_INTEGER, `${path}.acknowledgement`, problems);
    }
  }
  problems.push(...fieldStampProblems("settings", value, path));
  return problems;
}

/**
 * A reminder record (documentation/reminders.md). A live reminder has a trimmed title of 1 to 80
 * characters; a tombstone has its title and notes emptied and keeps only what the merge needs.
 */
export function reminderProblems(value: unknown, path = "reminder"): readonly string[] {
  const problems: Problems = [];
  if (!isObject(value)) return [`${path} is not an object`];
  uuid(value, "id", path, problems);
  hlc(value, "updated", path, problems);
  boolean(value, "deleted", path, problems);
  string(value, "title", path, problems);
  string(value, "notes", path, problems);
  const deleted = value.deleted === true;
  if (deleted) {
    // A tombstone keeps nothing the diver wrote, so an import cannot hide text in one.
    if (typeof value.title === "string" && value.title !== "") problems.push(`${path}.title is not empty on a deleted reminder`);
    if (typeof value.notes === "string" && value.notes !== "") problems.push(`${path}.notes is not empty on a deleted reminder`);
    if (value.lastDoneOn !== undefined) problems.push(`${path}.lastDoneOn is present on a deleted reminder`);
  }
  if (typeof value.title === "string" && !deleted) {
    if (value.title.trim() === "") problems.push(`${path}.title is empty`);
    trimmedText(value, "title", REMINDER_TITLE_MAX_LENGTH, path, problems);
  }
  if (typeof value.notes === "string" && [...value.notes].length > REMINDER_NOTES_MAX_LENGTH) problems.push(`${path}.notes is longer than ${REMINDER_NOTES_MAX_LENGTH.toString()} characters`);
  const interval = value.interval;
  if (!isObject(interval)) problems.push(`${path}.interval is not an object`);
  else {
    oneOf(interval, "unit", ["days", "months"], `${path}.interval`, problems);
    wholeInRange(interval, "count", REMINDER_INTERVAL_MIN, REMINDER_INTERVAL_MAX, `${path}.interval`, problems);
  }
  wholeInRange(value, "noticeDays", 0, REMINDER_NOTICE_MAX_DAYS, path, problems);
  const done = value.lastDoneOn;
  if (done !== undefined && (typeof done !== "string" || parseCalendarDate(done) === undefined)) problems.push(`${path}.lastDoneOn is not a real YYYY-MM-DD date`);
  problems.push(...fieldStampProblems("reminder", value, path));
  return problems;
}

export function draftProblems(value: unknown, path = "draft"): readonly string[] {
  const problems: Problems = [];
  if (!isObject(value)) return [`${path} is not an object`];
  uuid(value, "runId", path, problems);
  string(value, "stepId", path, problems);
  valueMap(value, "values", path, problems, true);
  string(value, "overrideReason", path, problems, true);
  if (value.cells !== undefined && !(isObject(value.cells) && Object.values(value.cells).every((id) => typeof id === "string"))) problems.push(`${path}.cells is not a cell id by field`);
  if (value.seen !== undefined && !(Array.isArray(value.seen) && value.seen.every((id) => typeof id === "string" && isUuidV7(id)))) problems.push(`${path}.seen is not a list of event ids`);
  hlc(value, "updated", path, problems);
  return problems;
}

export function deviceProblems(value: unknown, path = "device"): readonly string[] {
  const problems: Problems = [];
  if (!isObject(value)) return [`${path} is not an object`];
  if (typeof value.deviceId !== "string" || !isDeviceId(value.deviceId)) problems.push(`${path}.deviceId is not a device id`);
  hlc(value, "lastHlc", path, problems, true);
  hlc(value, "wholeUntil", path, problems, true);
  return problems;
}

/** The checks that make a value of each type trustworthy. The casts below rely on them. */
export const asRunEvent = (value: unknown): RunEvent | undefined => (runEventProblems(value).length === 0 ? (value as RunEvent) : undefined);
export const asRunRecord = (value: unknown): RunRecord | undefined => (runRecordProblems(value).length === 0 ? (value as RunRecord) : undefined);
export const asCellRecord = (value: unknown): CellRecord | undefined => (cellRecordProblems(value).length === 0 ? (value as CellRecord) : undefined);
export const asCellEvent = (value: unknown): CellEvent | undefined => (cellEventProblems(value).length === 0 ? (value as CellEvent) : undefined);
export const asSettings = (value: unknown): Settings | undefined => (settingsProblems(value).length === 0 ? (value as Settings) : undefined);
export const asReminder = (value: unknown): ReminderRecord | undefined => (reminderProblems(value).length === 0 ? (value as ReminderRecord) : undefined);
export const asDraft = (value: unknown): StepDraft | undefined => (draftProblems(value).length === 0 ? (value as StepDraft) : undefined);
/** That a return is due on a run after the work with this stamp (engine.md 8.2). */
export const asReturnDue = (value: unknown): { readonly lastWorkHlc: string } | undefined => (isObject(value) && typeof value.lastWorkHlc === "string" && parseHlc(value.lastWorkHlc).ok ? { lastWorkHlc: value.lastWorkHlc } : undefined);
export const asDevice = (value: unknown): DeviceMeta | undefined => (deviceProblems(value).length === 0 ? (value as DeviceMeta) : undefined);
