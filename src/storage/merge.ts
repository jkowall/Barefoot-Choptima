/**
 * How two versions of one mutable record become one: field by field, last write wins by each
 * field's own stamp (documentation/sync.md section 4), and how a local write stamps the fields it
 * changes. Pure: no storage, clock, or device. Everything here takes records the codec accepted.
 */
import type { CellRecord } from "../engine/cells/types";
import type { ReminderRecord } from "../engine/reminders/types";
import type { FieldStamps, Hlc, RunRecord } from "../engine";
import { canonicalJson, parseHlc } from "../engine";
import type { Settings } from "./types";

/** The kinds of record that merge field by field, and the record type of each. */
export interface MutableRecords {
  readonly runRecord: RunRecord;
  readonly cellRecord: CellRecord;
  readonly reminder: ReminderRecord;
  readonly settings: Settings;
}
export type MutableKind = keyof MutableRecords;

type Json = Record<string, unknown>;

interface KindRules {
  /** Objects whose members merge one by one. A name of one of them alone is not a field. */
  readonly split: readonly string[];
  /** Top-level keys that are not fields. */
  readonly notFields: readonly string[];
  /** Every field this build knows and merges by its stamp, by name (sync.md 4.1). */
  readonly known: readonly string[];
  /** Fields that stay on the device: never stamped, never taken from a pull (sync.md 2.5). */
  readonly local: readonly string[];
}

const RULES: Readonly<Record<MutableKind, KindRules>> = {
  runRecord: {
    split: ["header"],
    notFields: ["id", "updated", "deleted", "fieldStamps"],
    known: ["header.surfacePressure"],
    local: ["header.diver", "header.unitSerial", "header.location", "header.buddy"],
  },
  cellRecord: {
    split: [],
    notFields: ["id", "updated", "deleted", "fieldStamps"],
    known: ["serial", "sensorType", "manufactureMonth", "doNotUseAfter", "unpackagedOn", "notes"],
    local: [],
  },
  reminder: {
    split: [],
    notFields: ["id", "updated", "deleted", "fieldStamps"],
    known: ["title", "interval", "lastDoneOn", "noticeDays", "notes"],
    local: [],
  },
  settings: {
    split: ["linearityThresholds", "signals"],
    notFields: ["updated", "fieldStamps"],
    known: [
      "pressureUnit",
      "idleGapThresholdSeconds",
      "staleBuildThresholdSeconds",
      "generation",
      "theme",
      "cellOrderLeadDays",
      "acknowledgement",
      "rig",
      "linearityThresholds.betweenCells",
      "linearityThresholds.absolute",
      "signals.sound",
      "signals.vibration",
    ],
    local: ["diverName", "unitSerial"],
  },
};

function isJson(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** One part of a field's name: a key can hold a dot or a backslash of its own (sync.md 4.1). */
function escapePart(key: string): string {
  return key.replace(/[\\.]/g, (character) => `\\${character}`);
}

/** The parts of a field's name, or undefined when it is not one `escapePart` could have made. */
function nameParts(name: string): readonly string[] | undefined {
  const parts = [""];
  for (let index = 0; index < name.length; index += 1) {
    const character = name[index];
    if (character === ".") parts.push("");
    else if (character === "\\") {
      index += 1;
      const escaped = name[index];
      if (escaped !== "." && escaped !== "\\") return undefined;
      parts[parts.length - 1] += escaped;
    } else parts[parts.length - 1] += character;
  }
  return parts;
}

/** Every field of a record that has a value, by name. */
function fieldValues(kind: MutableKind, record: object): Map<string, unknown> {
  const { split, notFields } = RULES[kind];
  const values = new Map<string, unknown>();
  for (const [key, value] of Object.entries(record)) {
    if (value === undefined || notFields.includes(key)) continue;
    if (split.includes(key) && isJson(value)) {
      for (const [member, inner] of Object.entries(value)) if (inner !== undefined) values.set(`${escapePart(key)}.${escapePart(member)}`, inner);
    } else values.set(escapePart(key), value);
  }
  return values;
}

/** The record that holds these fields. An object that is split and has no member left is absent. */
function fromValues(kind: MutableKind, values: ReadonlyMap<string, unknown>): Json {
  const top: [string, unknown][] = [];
  const members = new Map<string, [string, unknown][]>();
  for (const [name, value] of values) {
    const [first = "", second] = nameParts(name) ?? [];
    if (second === undefined) top.push([first, value]);
    else {
      const list = members.get(first);
      if (list === undefined) members.set(first, [[second, value]]);
      else list.push([second, value]);
    }
  }
  // The header's texts are required, so a run whose device never recorded them has them empty.
  if (kind === "runRecord") {
    const header = members.get("header") ?? [];
    for (const key of ["diver", "buddy", "location", "unitSerial"]) if (!header.some(([name]) => name === key)) header.push([key, ""]);
    members.set("header", header);
  }
  // `fromEntries` defines each key as its own, whatever it is called.
  return Object.fromEntries([...top, ...[...members].map(([key, entries]): [string, unknown] => [key, Object.fromEntries(entries)])]);
}

function currentMap(record: { readonly updated: Hlc; readonly fieldStamps?: FieldStamps }): FieldStamps | undefined {
  return record.fieldStamps?.at === record.updated ? record.fieldStamps : undefined;
}

/**
 * The stamp of every field a version sets or removes (sync.md 4.2): its current map's entries, or
 * without one the migration stamps, under which a value stands as of the version's own stamp and
 * only an older map says what was removed. A field with no stamp takes no part in a merge.
 */
export function fieldStampsOf<K extends MutableKind>(kind: K, record: MutableRecords[K]): ReadonlyMap<string, Hlc> {
  const current = currentMap(record);
  if (current !== undefined) return new Map(Object.entries(current.stamps));
  const values = fieldValues(kind, record);
  const stamps = new Map(Object.entries(record.fieldStamps?.stamps ?? {}));
  for (const name of values.keys()) if (!RULES[kind].local.includes(name)) stamps.set(name, record.updated);
  return stamps;
}

/** What is wrong with a record's field stamps, if anything (sync.md 4.2). Absent stamps are fine. */
export function fieldStampProblems(kind: MutableKind, record: Json, path: string): readonly string[] {
  const map = record.fieldStamps;
  if (map === undefined) return [];
  const at = `${path}.fieldStamps`;
  if (record.deleted === true) return [`${at} is present on a deleted record`];
  if (!isJson(map) || !isJson(map.stamps)) return [`${at} is not { at, stamps }`];
  const problems: string[] = [];
  const isStamp = (value: unknown): value is Hlc => typeof value === "string" && parseHlc(value).ok;
  if (!isStamp(map.at)) return [`${at}.at is not a clock stamp`];
  if (typeof record.updated === "string" && map.at > record.updated) problems.push(`${at}.at is later than ${path}.updated`);
  const { split, notFields, known, local } = RULES[kind];
  for (const [name, stamp] of Object.entries(map.stamps)) {
    const parts = nameParts(name);
    const [first = "", ...rest] = parts ?? [];
    const isField = parts !== undefined && !notFields.includes(first) && (split.includes(first) ? rest.length === 1 : rest.length === 0);
    if (!isField || local.includes(name)) problems.push(`${at}.stamps names ${JSON.stringify(name)}, which is not a field that syncs`);
    if (!isStamp(stamp)) problems.push(`${at}.stamps of ${JSON.stringify(name)} is not a clock stamp`);
    else if (stamp > map.at) problems.push(`${at}.stamps of ${JSON.stringify(name)} is later than ${at}.at`);
  }
  // A value without its stamp has no place in the order. Only a field that stays on the device and a
  // key this build does not know may have one.
  if (map.at === record.updated) {
    const values = fieldValues(kind, record);
    for (const name of known) if (values.has(name) && !Object.hasOwn(map.stamps, name)) problems.push(`${at}.stamps holds no entry for ${name}`);
  }
  return problems;
}

/** The one form a tombstone has, whoever deleted the record (sync.md 2.3). */
export function tombstoneOf<K extends "runRecord" | "cellRecord" | "reminder">(kind: K, id: string, updated: Hlc): MutableRecords[K] {
  const forms = {
    runRecord: { id, header: { diver: "", buddy: "", location: "", unitSerial: "" }, updated, deleted: true },
    cellRecord: { id, serial: "", sensorType: "", notes: "", updated, deleted: true },
    reminder: { id, title: "", interval: { count: 1, unit: "days" }, noticeDays: 0, notes: "", updated, deleted: true },
  } satisfies Omit<MutableRecords, "settings">;
  return forms[kind] as MutableRecords[K];
}

function build<K extends MutableKind>(kind: K, from: MutableRecords[K], updated: Hlc, values: ReadonlyMap<string, unknown>, stamps: ReadonlyMap<string, Hlc>): MutableRecords[K] {
  // The fields came from records of this kind that the codec accepted, each whole (sync.md 4.5).
  return {
    ...fromValues(kind, values),
    ...("id" in from ? { id: from.id, deleted: false } : {}),
    updated,
    fieldStamps: { at: updated, stamps: Object.fromEntries([...stamps].sort(([a], [b]) => (a < b ? -1 : 1))) },
  } as unknown as MutableRecords[K];
}

/** Which of two values comes first where nothing else tells them apart. */
function firstByText(a: unknown, b: unknown): boolean {
  return canonicalJson(a) <= canonicalJson(b);
}

/**
 * The record two versions make (sync.md 4.4). For every field either one stamps the later stamp
 * wins, then a value over a removal, then the value whose canonical JSON sorts first, so neither the
 * order of merges nor which side is stored decides anything. A tombstone is final.
 *
 * What has a value and no stamp, the fields that stay on the device and a newer build's keys of that
 * sort, is this device's own in a pull. An import, which can restore a whole device, takes them from
 * the version with the later `updated`; under one stamp, which a merge leaves on both sides, the one
 * that says something stands over an empty one.
 */
export function mergeRecords<K extends MutableKind>(kind: K, stored: MutableRecords[K], incoming: MutableRecords[K], source: "pull" | "import"): MutableRecords[K] {
  const deleted = (record: MutableRecords[K]) => "deleted" in record && record.deleted;
  const later = stored.updated >= incoming.updated ? stored : incoming;
  if (kind !== "settings" && (deleted(stored) || deleted(incoming))) {
    const winner = deleted(stored) && deleted(incoming) ? later : deleted(stored) ? stored : incoming;
    if ("id" in winner) return tombstoneOf(kind, winner.id, winner.updated) as MutableRecords[K];
  }
  const [mine, theirs] = [fieldValues(kind, stored), fieldValues(kind, incoming)];
  const [myStamps, theirStamps] = [fieldStampsOf(kind, stored), fieldStampsOf(kind, incoming)];
  const values = new Map<string, unknown>();
  const stamps = new Map<string, Hlc>();
  for (const name of new Set([...mine.keys(), ...theirs.keys(), ...myStamps.keys(), ...theirStamps.keys()])) {
    const [a, b] = [myStamps.get(name), theirStamps.get(name)];
    const [x, y] = [mine.get(name), theirs.get(name)];
    let value: unknown;
    if (a === undefined && b === undefined) {
      if (source === "pull") value = x;
      else if (stored.updated !== incoming.updated) value = later === stored ? x : y;
      else value = x === undefined || x === "" ? (y ?? x) : y === undefined || y === "" || firstByText(x, y) ? x : y;
    } else {
      if (a === b) value = x === undefined ? y : y === undefined || firstByText(x, y) ? x : y;
      else value = b === undefined || (a !== undefined && a > b) ? x : y;
      const stamp = a === undefined || (b !== undefined && b > a) ? b : a;
      if (stamp !== undefined) stamps.set(name, stamp);
    }
    if (value !== undefined) values.set(name, value);
  }
  return build(kind, stored, later.updated, values, stamps);
}

/** The record a version from another device becomes where none is stored: without what stays there. */
export function fromPull<K extends MutableKind>(kind: K, incoming: MutableRecords[K]): MutableRecords[K] {
  if ("deleted" in incoming && incoming.deleted) return incoming;
  const stamps = fieldStampsOf(kind, incoming);
  const values = new Map([...fieldValues(kind, incoming)].filter(([name]) => stamps.has(name)));
  return build(kind, incoming, incoming.updated, values, stamps);
}

/** What a write does to a record: the fields it sets, and those it removes (undefined), by name. */
export type FieldChange = ReadonlyMap<string, unknown>;

/** The change that makes `next` of `base`: the fields whose value differs. Without a base, all of them. */
export function changeBetween<K extends MutableKind>(kind: K, base: Omit<MutableRecords[K], "updated"> | undefined, next: Omit<MutableRecords[K], "updated">): FieldChange {
  const from = base === undefined ? new Map<string, unknown>() : fieldValues(kind, base);
  const to = fieldValues(kind, next);
  const change = new Map<string, unknown>();
  for (const [name, value] of to) if (!from.has(name) || canonicalJson(from.get(name)) !== canonicalJson(value)) change.set(name, value);
  for (const name of from.keys()) if (!to.has(name)) change.set(name, undefined);
  return change;
}

/**
 * What a form that edits a whole record changes: the fields it holds, against the version it opened
 * with. A key this build does not know is not the form's to remove (sync.md 8.1).
 */
export function formChange<K extends MutableKind>(kind: K, base: MutableRecords[K] | undefined, next: Omit<MutableRecords[K], "updated">): FieldChange {
  return new Map([...changeBetween(kind, base, next)].filter(([name, value]) => value !== undefined || RULES[kind].known.includes(name)));
}

/**
 * A stored record with a change made to it under a fresh stamp (sync.md 4.3). Only a field whose
 * value the change alters takes the stamp; every other keeps its value and its own. `id` names
 * the record when none is stored.
 */
export function applyChange<K extends MutableKind>(kind: K, stored: MutableRecords[K] | undefined, change: FieldChange, stamp: Hlc, id?: string): MutableRecords[K] {
  const values = stored === undefined ? new Map<string, unknown>() : fieldValues(kind, stored);
  const stamps = new Map(stored === undefined ? [] : fieldStampsOf(kind, stored));
  for (const [name, value] of change) {
    const before = values.get(name);
    if (value === undefined ? before === undefined : before !== undefined && canonicalJson(before) === canonicalJson(value)) continue;
    if (value === undefined) values.delete(name);
    else values.set(name, value);
    if (!RULES[kind].local.includes(name)) stamps.set(name, stamp);
  }
  const from = stored ?? ((id === undefined ? { updated: stamp } : { id, updated: stamp }) as MutableRecords[K]);
  return build(kind, from, stamp, values, stamps);
}

/** The same record under a fresh stamp: it sets and removes nothing, so no merge comes out differently (sync.md 9.4). */
export function republished<K extends MutableKind>(kind: K, stored: MutableRecords[K], stamp: Hlc): MutableRecords[K] {
  return applyChange(kind, stored, new Map(), stamp);
}

/** Whether two versions of one record hold the same values under the same stamps, whatever their `updated` (sync.md 4.3). */
export function sameFields<K extends MutableKind>(kind: K, a: MutableRecords[K], b: MutableRecords[K]): boolean {
  const text = (record: MutableRecords[K]) =>
    canonicalJson([Object.fromEntries(fieldValues(kind, record)), Object.fromEntries(fieldStampsOf(kind, record)), "deleted" in record && record.deleted]);
  return text(a) === text(b);
}

/** The record as it is sent: without the fields that stay on the device (the ones with no stamp), the header's as empty texts (sync.md 2.5). */
export function forSending<K extends MutableKind>(kind: K, record: MutableRecords[K]): MutableRecords[K] {
  if ("deleted" in record && record.deleted) return record;
  const sent = fieldStampsOf(kind, record);
  const kept = new Map([...fieldValues(kind, record)].filter(([name]) => sent.has(name)));
  const { updated, fieldStamps } = record;
  return { ...fromValues(kind, kept), ...("id" in record ? { id: record.id, deleted: record.deleted } : {}), updated, ...(fieldStamps === undefined ? {} : { fieldStamps }) } as unknown as MutableRecords[K];
}
