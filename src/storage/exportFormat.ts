/**
 * The export document and the runs CSV. Pure: no IndexedDB here, so both are tested directly.
 */
import type { RunEvent, RecordedValue } from "../engine";
import { canonicalJson, foldRun, isUuidV7, parseDecimal, parseHlc, runStanding } from "../engine";
import type { Result } from "../engine";
import { cellEventProblems, cellRecordProblems, draftProblems, isObject, reminderProblems, runEventProblems, runRecordProblems, settingsProblems } from "./codec";
import type { ContentLookup, ExportDocument, StorageError } from "./types";
import { EXPORT_FORMAT, EXPORT_VERSION } from "./types";

function listProblems(doc: Record<string, unknown>, key: string, check: (value: unknown, path: string) => readonly string[]): string[] {
  const list = doc[key];
  if (!Array.isArray(list)) return [`${key} is not a list`];
  return list.flatMap((item, index) => check(item, `${key}[${index}]`));
}

const isText = (value: unknown) => typeof value === "string" && value !== "";
const isAccounts = (value: unknown) => Array.isArray(value) && value.every(isText);

/** A change the file's device could not apply. Its id, stamp, and body can be anything: that can be why. */
function heldProblems(change: unknown, path: string): string[] {
  if (!isObject(change)) return [`${path} is not an object`];
  const problems = ["kind", "id", "hlc", "deviceId", "heldAt"].filter((key) => !isText(change[key])).map((key) => `${path}.${key} is not a text`);
  if (typeof change.deleted !== "boolean") problems.push(`${path}.deleted is not true or false`);
  if (change.body !== null && typeof change.body !== "string") problems.push(`${path}.body is not a text`);
  if (!isAccounts(change.accounts)) problems.push(`${path}.accounts is not a list of ids`);
  if (change.parent !== undefined && !(typeof change.parent === "string" && /^(runRecord|cellRecord|reminder):./.test(change.parent))) problems.push(`${path}.parent is not a record`);
  return problems;
}

/** Another version of an event the file holds. */
function secondProblems(second: unknown, path: string): readonly string[] {
  if (!isObject(second)) return [`${path} is not an object`];
  if (second.kind !== "runEvent" && second.kind !== "cellEvent") return [`${path}.kind is not a kind of event`];
  if (!isText(second.deviceId) || !isAccounts(second.accounts)) return [`${path} does not say where it came from`];
  return second.kind === "runEvent" ? runEventProblems(second.event, `${path}.event`) : cellEventProblems(second.event, `${path}.event`);
}

/** What a file says of runs in part (documentation/sync.md section 8.6): lists of ids, one entry for each run. */
function partialRunProblems(doc: Record<string, unknown>): string[] {
  const isIds = (value: unknown) => value === undefined || (Array.isArray(value) && value.every((id) => typeof id === "string" && isUuidV7(id)));
  const isPulls = (value: unknown) => value === undefined || (Array.isArray(value) && value.every((pull) => isObject(pull) && isIds([pull.id]) && isText(pull.accountId)));
  const isAwaited = (value: unknown) => value === undefined || (Array.isArray(value) && value.every((entries) => isObject(entries) && entries.ids !== undefined && isIds(entries.ids) && isText(entries.accountId)));
  const known = new Set(["runId", "arriving", "awaited", "arrived", "uncovered", "headerless"]);
  const runs = new Set<unknown>();
  return listProblems(doc, "partialRuns", (run, path) => {
    if (!isObject(run)) return [`${path} is not an object`];
    const problems = ["arrived", "uncovered"].filter((key) => !isIds(run[key])).map((key) => `${path}.${key} is not a list of ids`);
    // Each says why the run is not whole. One this build does not know must not be passed over.
    problems.push(...Object.keys(run).filter((key) => !known.has(key)).map((key) => `${path}.${key} is not known`));
    if (run.headerless !== undefined && run.headerless !== true) problems.push(`${path}.headerless is not true`);
    if (!isPulls(run.arriving)) problems.push(`${path}.arriving is not a list of pulls`);
    if (!isAwaited(run.awaited)) problems.push(`${path}.awaited is not a list of entries`);
    if (typeof run.runId !== "string" || !isUuidV7(run.runId)) problems.push(`${path}.runId is not an id`);
    if (runs.has(run.runId)) problems.push(`${path}.runId is listed twice`);
    runs.add(run.runId);
    return problems;
  });
}

/**
 * Validates an export document in full before anything is imported. A newer version is reported as
 * such; any malformed record rejects the whole document. Two different events that share an id
 * within the document are rejected too (engine.md 3.2).
 */
export function parseExport(value: unknown): Result<ExportDocument, StorageError> {
  if (!isObject(value) || value.format !== EXPORT_FORMAT) {
    return { ok: false, error: { code: "invalid-import", problems: ["not a Barefoot Choptima export"] } };
  }
  const version = value.version;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    return { ok: false, error: { code: "invalid-import", problems: ["version is not a positive integer"] } };
  }
  if (version > EXPORT_VERSION) return { ok: false, error: { code: "newer-import", version } };
  const problems = [
    ...(typeof value.exportedAt === "string" ? [] : ["exportedAt is not a string"]),
    ...(typeof value.sourceDeviceId === "string" ? [] : ["sourceDeviceId is not a string"]),
    ...listProblems(value, "runRecords", runRecordProblems),
    ...listProblems(value, "runEvents", runEventProblems),
    ...listProblems(value, "cellRecords", cellRecordProblems),
    ...listProblems(value, "cellEvents", cellEventProblems),
    ...listProblems(value, "drafts", draftProblems),
    ...(value.settings === undefined ? [] : settingsProblems(value.settings, "settings")),
    // Added after the first release: a document without the key has no reminders.
    ...(value.reminders === undefined ? [] : listProblems(value, "reminders", reminderProblems)),
    ...(value.partialRuns === undefined ? [] : partialRunProblems(value)),
    ...(value.held === undefined ? [] : listProblems(value, "held", heldProblems)),
    ...(value.secondVersions === undefined ? [] : listProblems(value, "secondVersions", secondProblems)),
  ];
  if (problems.length > 0) return { ok: false, error: { code: "invalid-import", problems } };
  const doc = value as unknown as ExportDocument;
  for (const [key, list] of [
    ["runEvents", doc.runEvents],
    ["cellEvents", doc.cellEvents],
  ] as const) {
    const seen = new Map<string, string>();
    const conflicts = new Set<string>();
    for (const event of list) {
      const json = canonicalJson(event);
      const earlier = seen.get(event.id);
      if (earlier !== undefined && earlier !== json) conflicts.add(event.id);
      seen.set(event.id, earlier ?? json);
    }
    if (conflicts.size > 0) return { ok: false, error: { code: "conflicting-event", store: key, ids: [...conflicts].sort() } };
  }
  // A second version is of an entry that the file holds too. Alone, it would be taken for the only one.
  const entries = new Map<string, { readonly record: string; readonly json: string }>([
    ...doc.runEvents.map((event) => [`runEvent:${event.id}`, { record: event.runId, json: canonicalJson(event) }] as const),
    ...doc.cellEvents.map((event) => [`cellEvent:${event.id}`, { record: event.cellId, json: canonicalJson(event) }] as const),
  ]);
  const alone = (doc.secondVersions ?? []).flatMap(({ kind, event }, index) => {
    const first = entries.get(`${kind}:${event.id}`);
    return first?.record === ("runId" in event ? event.runId : event.cellId) && first.json !== canonicalJson(event) ? [] : [`secondVersions[${index}] is not another version of an entry in the file`];
  });
  if (alone.length > 0) return { ok: false, error: { code: "invalid-import", problems: alone } };
  return { ok: true, value: doc };
}

/** How far ahead of this device's wall clock an imported stamp may be without the diver's say: 24 hours. */
export const IMPORT_CLOCK_TOLERANCE_MS = 24 * 60 * 60 * 1000;

/**
 * How far ahead an imported stamp may be at all: 10 years of 365.25 days. No real device date is
 * that far off, and a stamp near the clock's maximum would leave this device unable to issue stamps.
 */
export const IMPORT_CLOCK_LIMIT_MS = 10 * 365.25 * 24 * 60 * 60 * 1000;

export interface FutureStamps {
  /** How many stamps in the document are more than the tolerance ahead of the wall clock. */
  readonly count: number;
  /** The highest stamp time in the document, in Unix milliseconds. Undefined for a document with no stamps. */
  readonly latestMs?: number;
  /** The highest stamp's time minus the wall clock. Undefined for a document with no stamps. */
  readonly aheadMs?: number;
}

/** Every stamp in a document: events' `hlc` and records', drafts', and settings' `updated`. */
function documentStamps(doc: ExportDocument): readonly string[] {
  return [
    ...doc.runEvents.map((event) => event.hlc),
    ...doc.cellEvents.map((event) => event.hlc),
    ...(doc.secondVersions ?? []).map(({ event }) => event.hlc),
    ...doc.runRecords.map((record) => record.updated),
    ...doc.cellRecords.map((record) => record.updated),
    ...doc.drafts.map((draft) => draft.updated),
    ...(doc.settings === undefined ? [] : [doc.settings.updated]),
    ...(doc.reminders ?? []).map((record) => record.updated),
  ];
}

/** How far ahead of `nowMs` a document's stamps are, for the three import bands. */
export function futureStamps(doc: ExportDocument, nowMs: number): FutureStamps {
  let count = 0;
  let latestMs: number | undefined;
  for (const stamp of documentStamps(doc)) {
    const parts = parseHlc(stamp);
    if (!parts.ok) continue;
    if (parts.value.ms - nowMs > IMPORT_CLOCK_TOLERANCE_MS) count += 1;
    if (latestMs === undefined || parts.value.ms > latestMs) latestMs = parts.value.ms;
  }
  return latestMs === undefined ? { count } : { count, latestMs, aheadMs: latestMs - nowMs };
}

/**
 * The import bands. Ahead by up to the tolerance: imported. Past it and up to the limit: refused
 * unless the diver allows it. Past the limit: always refused. Undefined means the import may go on.
 */
export function futureStampsError(stamps: FutureStamps, allowFutureStamps: boolean): StorageError | undefined {
  const { aheadMs, latestMs } = stamps;
  if (aheadMs === undefined || latestMs === undefined || aheadMs <= IMPORT_CLOCK_TOLERANCE_MS) return undefined;
  const overridable = aheadMs <= IMPORT_CLOCK_LIMIT_MS;
  if (overridable && allowFutureStamps) return undefined;
  return { code: "future-stamps", latestMs, count: stamps.count, overridable };
}

const CSV_COLUMNS = [
  "run_id",
  "checklist_id",
  "generation",
  "run_status",
  "run_started_at",
  "step_id",
  "official_number",
  "completed_at",
  "completion",
  "field_id",
  "role",
  "value_kind",
  "value",
  "unit",
  "cell_id",
  "run_records",
] as const;

/**
 * A spreadsheet runs a cell that starts with one of these as a formula. Such a cell gets a leading
 * apostrophe, unless it is a plain decimal (a negative number as typed), which is left as it is.
 */
const FORMULA_START = /^[=+\-@\t\r]/;

/**
 * One CSV cell: the formula guard, then RFC 4180 quoting. Nothing else changes, so a number as
 * typed is exported as typed. The JSON export, not the CSV, is the exact record.
 */
export function csvCell(value: string): string {
  const guarded = FORMULA_START.test(value) && !parseDecimal(value).ok ? `'${value}` : value;
  return /[",\r\n]|^\s|\s$/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
}

function valueColumns(value: RecordedValue): readonly [string, string, string, string] {
  switch (value.kind) {
    case "number":
      return ["number", value.raw, value.unit, value.cellId ?? ""];
    case "choice":
      return ["choice", value.option, "", ""];
    case "text":
      return ["text", value.text, "", ""];
    case "toggle":
      return ["toggle", value.on ? "on" : "off", "", value.cellId ?? ""];
  }
}

/**
 * One row per recorded value, values exactly as typed. Every completion in the log is exported:
 * `completion` says whether it is the standing one, was superseded by a reopen or a later
 * completion, or was not applied by the fold (an anomaly). `run_records` says whether the run's
 * records count, by the rule the app uses (engine.md 5.17): `clear`, `conflict`, `unchecked`, or
 * `incomplete`, which a run in `onHold` is whatever its entries show (sync.md 7.6). The status and the completion stay what the events say. Roles and official step numbers come
 * from the content when this app holds the version the run started with.
 */
export function runsToCsv(events: readonly RunEvent[], lookup: ContentLookup, onHold: ReadonlySet<string> = new Set()): string {
  const byRun = new Map<string, RunEvent[]>();
  for (const event of events) byRun.set(event.runId, [...(byRun.get(event.runId) ?? []), event]);
  const rows: string[] = [CSV_COLUMNS.join(",")];
  for (const runId of [...byRun.keys()].sort()) {
    const runEvents = byRun.get(runId) ?? [];
    const state = foldRun(runEvents);
    const content = state === null ? undefined : lookup(state.content);
    const steps = content?.definition.sections.flatMap((section) => section.steps) ?? [];
    const shown = state === null ? "" : runStanding(runEvents, content).kind;
    const standing = shown === "clear" && onHold.has(runId) ? "incomplete" : shown;
    const notApplied = new Set(state?.anomalies.map((anomaly) => anomaly.eventId) ?? []);
    const completions = runEvents
      .filter((event): event is Extract<RunEvent, { type: "step.completed" }> => event.type === "step.completed")
      .filter((event, index, list) => list.findIndex((other) => other.id === event.id) === index)
      .sort((a, b) => (a.hlc < b.hlc ? -1 : a.hlc > b.hlc ? 1 : a.id < b.id ? -1 : 1));
    for (const event of completions) {
      const stepState = state?.steps[event.stepId];
      const completion = notApplied.has(event.id)
        ? "not-applied"
        : stepState?.status === "completed" && stepState.completedHlc === event.hlc
          ? "standing"
          : "superseded";
      const step = steps.find((candidate) => candidate.id === event.stepId);
      for (const [fieldId, value] of Object.entries(event.values).sort(([a], [b]) => (a < b ? -1 : 1))) {
        const role = step?.fields.find((field) => field.id === fieldId)?.role ?? "";
        const [kind, text, unit, cellId] = valueColumns(value);
        const row = [
          runId,
          state?.content.checklistId ?? "",
          state?.generation ?? "",
          state?.status ?? "",
          state?.startedAt ?? "",
          event.stepId,
          step?.officialNumber === null || step === undefined ? "" : String(step.officialNumber),
          event.at,
          completion,
          fieldId,
          role,
          kind,
          text,
          unit,
          cellId,
          standing,
        ];
        rows.push(row.map(csvCell).join(","));
      }
    }
  }
  return `${rows.join("\r\n")}\r\n`;
}
