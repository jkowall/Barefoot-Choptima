/**
 * How two versions of one mutable record become one: field by field, last write wins by each
 * field's own stamp (documentation/sync.md section 4), and how a local write stamps the fields it
 * changes. Pure: no storage, clock, or device. Everything here takes records the codec accepted.
 */
import type { CellRecord } from "../engine/cells/types";
import type { ReminderRecord } from "../engine/reminders/types";
import type { FieldStamps, Hlc, RunRecord } from "../engine";
import { canonicalJson, parseHlc } from "../engine";
import { SETTINGS_KEY } from "./schema";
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

/** Whether a record is a tombstone. By its kind: the settings have none, whatever keys of a newer build's they hold. */
export function isDeleted<K extends MutableKind>(kind: K, record: MutableRecords[K]): boolean {
  return kind !== "settings" && "deleted" in record && record.deleted;
}

/** The key a record is stored and sent under. By its kind too: a key `id` in the settings is one this build does not know. */
export function recordId<K extends MutableKind>(kind: K, record: MutableRecords[K]): string {
  return kind !== "settings" && "id" in record ? record.id : SETTINGS_KEY;
}

interface KindRules {
  /** Objects whose members merge one by one. A name of one of them alone is not a field. */
  readonly split: readonly string[];
  /** Top-level keys that are not fields. */
  readonly notFields: readonly string[];
  /** Every field this build knows and merges by its stamp, by name (sync.md 4.1). */
  readonly known: readonly string[];
  /** Fields that stay on the device: stamped apart, never sent, never taken from a pull (sync.md 2.5). */
  readonly local: readonly string[];
  /** Synced fields that a build before sync stored without a stamp, so a current map may lack them (sync.md 4.2). */
  readonly late: readonly string[];
}

const RULES: Readonly<Record<MutableKind, KindRules>> = {
  runRecord: {
    split: ["header"],
    notFields: ["id", "updated", "deleted", "fieldStamps"],
    known: ["header.surfacePressure", "header.unitSerial"],
    local: ["header.diver", "header.location", "header.buddy"],
    late: ["header.unitSerial"],
  },
  cellRecord: {
    split: [],
    notFields: ["id", "updated", "deleted", "fieldStamps"],
    known: ["serial", "sensorType", "manufactureMonth", "doNotUseAfter", "unpackagedOn", "notes"],
    local: [],
    late: [],
  },
  reminder: {
    split: [],
    notFields: ["id", "updated", "deleted", "fieldStamps"],
    known: ["title", "interval", "lastDoneOn", "noticeDays", "notes"],
    local: [],
    late: [],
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
      "unitSerial",
      "unitSerialGeneration",
    ],
    local: ["diverName"],
    late: ["unitSerial", "unitSerialGeneration"],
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

/** The header's texts are required, so an empty one says that there is none (sync.md 4.1). */
const HEADER_TEXTS = ["diver", "buddy", "location", "unitSerial"] as const;
const EMPTY_IS_ABSENT: ReadonlySet<string> = new Set(HEADER_TEXTS.map((key) => `header.${key}`));

/** Every field of a record that has a value, by name. */
function fieldValues(kind: MutableKind, record: object): Map<string, unknown> {
  const { split, notFields } = RULES[kind];
  const values = new Map<string, unknown>();
  for (const [key, value] of Object.entries(record)) {
    if (value === undefined || notFields.includes(key)) continue;
    if (split.includes(key) && isJson(value)) {
      for (const [member, inner] of Object.entries(value)) {
        const name = `${escapePart(key)}.${escapePart(member)}`;
        if (inner !== undefined && !(kind === "runRecord" && inner === "" && EMPTY_IS_ABSENT.has(name))) values.set(name, inner);
      }
    } else values.set(escapePart(key), value);
  }
  // Written before the serial said which generation it is of: it is of the one beside it.
  if (kind === "settings" && values.has("unitSerial") && !values.has("unitSerialGeneration") && values.has("generation")) values.set("unitSerialGeneration", values.get("generation"));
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
  if (kind === "runRecord") {
    const header = members.get("header") ?? [];
    for (const key of HEADER_TEXTS) if (!header.some(([name]) => name === key)) header.push([key, ""]);
    members.set("header", header);
  }
  // `fromEntries` defines each key as its own, whatever it is called.
  return Object.fromEntries([...top, ...[...members].map(([key, entries]): [string, unknown] => [key, Object.fromEntries(entries)])]);
}

function currentMap(record: { readonly updated: Hlc; readonly fieldStamps?: FieldStamps }): FieldStamps | undefined {
  return record.fieldStamps?.at === record.updated ? record.fieldStamps : undefined;
}

/**
 * Whether a version is of a build before field stamps. Such a build wrote and took over records
 * whole, so what one lacks was not there as of its stamp (sync.md 4.2).
 */
function isWhole<K extends MutableKind>(kind: K, record: MutableRecords[K]): boolean {
  return record.fieldStamps === undefined && !isDeleted(kind, record);
}

/**
 * The stamp of every field a version sets or removes (sync.md 4.2): its current map's entries, or
 * without one the migration stamps. In a version with no map at all every field this build knows
 * stands, or is removed, as of the version's own stamp; beside an older map only the values do, and
 * the map says what was removed. A field with no stamp takes no part in a merge.
 */
export function fieldStampsOf<K extends MutableKind>(kind: K, record: MutableRecords[K]): ReadonlyMap<string, Hlc> {
  const { local, late, known } = RULES[kind];
  const stamps = new Map(Object.entries(record.fieldStamps?.stamps ?? {}));
  const current = currentMap(record) !== undefined;
  const kept = deviceOnlyNames(kind, record);
  if (isWhole(kind, record)) for (const name of known) stamps.set(name, record.updated);
  for (const name of fieldValues(kind, record).keys()) {
    if (local.includes(name) || kept.has(name)) continue;
    if (!current || (late.includes(name) && !stamps.has(name))) stamps.set(name, (current && name === "unitSerialGeneration" ? stamps.get("unitSerial") : undefined) ?? record.updated);
  }
  return stamps;
}

/** The same for the fields that stay on the device. One whose value was stored without a stamp takes the version's. */
export function deviceStampsOf<K extends MutableKind>(kind: K, record: MutableRecords[K]): ReadonlyMap<string, Hlc> {
  const stamps = new Map(Object.entries(record.fieldStamps?.deviceOnly ?? {}));
  const current = currentMap(record) !== undefined;
  const kept = deviceOnlyNames(kind, record);
  if (isWhole(kind, record)) for (const name of RULES[kind].local) stamps.set(name, record.updated);
  for (const name of fieldValues(kind, record).keys()) if (kept.has(name) && !(current && stamps.has(name))) stamps.set(name, record.updated);
  return stamps;
}

/** The fields of a record that stay on the device: the ones this build knows, and any other the record says does. */
function deviceOnlyNames<K extends MutableKind>(kind: K, record: MutableRecords[K]): ReadonlySet<string> {
  return new Set([...RULES[kind].local, ...Object.keys(record.fieldStamps?.deviceOnly ?? {})]);
}

/** What is wrong with a record's field stamps, if anything (sync.md 4.2). Absent stamps are fine. */
export function fieldStampProblems(kind: MutableKind, record: Json, path: string): readonly string[] {
  const map = record.fieldStamps;
  if (map === undefined) return [];
  const at = `${path}.fieldStamps`;
  if (kind !== "settings" && record.deleted === true) return [`${at} is present on a deleted record`];
  if (!isJson(map) || !isJson(map.stamps)) return [`${at} is not { at, stamps }`];
  const problems: string[] = [];
  const isStamp = (value: unknown): value is Hlc => typeof value === "string" && parseHlc(value).ok;
  if (!isStamp(map.at)) return [`${at}.at is not a clock stamp`];
  if (typeof record.updated === "string" && map.at > record.updated) problems.push(`${at}.at is later than ${path}.updated`);
  const { split, notFields, known, local, late } = RULES[kind];
  const { stamps } = map;
  const { deviceOnly = {} } = map;
  if (!isJson(deviceOnly)) return [`${at}.deviceOnly is not a list of stamps`];
  const isField = (name: string) => {
    const parts = nameParts(name);
    const [first = "", ...rest] = parts ?? [];
    return parts !== undefined && !notFields.includes(first) && (split.includes(first) ? rest.length === 1 : rest.length === 0);
  };
  const lists = [
    { key: "stamps", entries: stamps, wrong: (name: string) => local.includes(name), what: "a field that syncs" },
    { key: "deviceOnly", entries: deviceOnly, wrong: (name: string) => known.includes(name) || Object.hasOwn(stamps, name), what: "a field that stays on the device" },
  ];
  for (const { key, entries, wrong, what } of lists) {
    for (const [name, stamp] of Object.entries(entries)) {
      if (!isField(name) || wrong(name)) problems.push(`${at}.${key} names ${JSON.stringify(name)}, which is not ${what}`);
      if (!isStamp(stamp)) problems.push(`${at}.${key} of ${JSON.stringify(name)} is not a clock stamp`);
      else if (stamp > map.at) problems.push(`${at}.${key} of ${JSON.stringify(name)} is later than ${at}.at`);
    }
  }
  // A value without its stamp has no place in the order. Only a field that a build before sync stored
  // that way, one that stays on the device, and a key this build does not know may have one.
  if (map.at === record.updated) {
    const values = fieldValues(kind, record);
    for (const name of known) if (values.has(name) && !late.includes(name) && !Object.hasOwn(stamps, name)) problems.push(`${at}.stamps holds no entry for ${name}`);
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

function build<K extends MutableKind>(kind: K, from: MutableRecords[K], updated: Hlc, values: ReadonlyMap<string, unknown>, stamps: ReadonlyMap<string, Hlc>, device: ReadonlyMap<string, Hlc>): MutableRecords[K] {
  const sorted = (map: ReadonlyMap<string, Hlc>) => Object.fromEntries([...map].sort(([a], [b]) => (a < b ? -1 : 1)));
  // The fields came from records of this kind that the codec accepted, each whole (sync.md 4.5).
  return {
    ...fromValues(kind, values),
    ...(kind === "settings" ? {} : { id: recordId(kind, from), deleted: false }),
    updated,
    fieldStamps: { at: updated, stamps: sorted(stamps), ...(device.size === 0 ? {} : { deviceOnly: sorted(device) }) },
  } as unknown as MutableRecords[K];
}

/**
 * A version with these fields as `from` has them, each value with its own stamp, or without them. A
 * value never goes under the stamp of another version: that stamp's device would find something it
 * did not write under it, and take itself for a copy (sync.md 9.5).
 */
export function withFieldsOf<K extends MutableKind>(kind: K, record: MutableRecords[K], names: readonly string[], from?: MutableRecords[K]): MutableRecords[K] {
  const take = <T>(read: (version: MutableRecords[K]) => ReadonlyMap<string, T>): ReadonlyMap<string, T> => {
    const [result, own] = [new Map(read(record)), from === undefined ? new Map<string, T>() : read(from)];
    for (const name of names) {
      const value = own.get(name);
      if (value === undefined) result.delete(name);
      else result.set(name, value);
    }
    return result;
  };
  return build(kind, record, record.updated, take<unknown>((version) => fieldValues(kind, version)), take((version) => fieldStampsOf(kind, version)), take((version) => deviceStampsOf(kind, version)));
}

/** The settings that sync and that a file does not change on a device that shares them (src/storage/shared.ts). */
const KEPT_BY_IMPORT: readonly string[] = ["theme", "pressureUnit"];

/** Which of two values comes first where nothing else tells them apart. */
function firstByText(a: unknown, b: unknown): boolean {
  return canonicalJson(a) <= canonicalJson(b);
}

/**
 * The record two versions make (sync.md 4.4). For every field either one stamps the later stamp
 * wins, then a value over a removal, then the value whose canonical JSON sorts first, so neither the
 * order of merges nor which side is stored decides anything. A tombstone is final.
 *
 * The fields that stay on the device are this device's own in a pull. An import, which can restore a
 * whole device, merges them by their own stamps like the rest. A key this build does not know that
 * has a value and no stamp at all is this device's own in a pull too, and an import takes it from the
 * version with the later `updated`; under one stamp, which a merge leaves on both sides, the one that
 * says something stands over an empty one.
 */
export function mergeRecords<K extends MutableKind>(kind: K, stored: MutableRecords[K], incoming: MutableRecords[K], source: "pull" | "import"): MutableRecords[K] {
  const later = stored.updated >= incoming.updated ? stored : incoming;
  if (kind !== "settings" && (isDeleted(kind, stored) || isDeleted(kind, incoming))) {
    const winner = isDeleted(kind, stored) && isDeleted(kind, incoming) ? later : isDeleted(kind, stored) ? stored : incoming;
    return tombstoneOf(kind, recordId(kind, winner), winner.updated) as MutableRecords[K];
  }
  const [mine, theirs] = [fieldValues(kind, stored), fieldValues(kind, incoming)];
  const own = new Set([...deviceOnlyNames(kind, stored), ...deviceOnlyNames(kind, incoming)]);
  const myStamps = new Map([...fieldStampsOf(kind, stored), ...deviceStampsOf(kind, stored)]);
  const theirStamps = new Map([...fieldStampsOf(kind, incoming), ...deviceStampsOf(kind, incoming)]);
  if (source === "pull") for (const name of own) for (const map of [theirs, theirStamps]) map.delete(name);
  const values = new Map<string, unknown>();
  const stamps = new Map<string, Hlc>();
  const device = new Map<string, Hlc>();
  for (const name of new Set([...mine.keys(), ...theirs.keys(), ...myStamps.keys(), ...theirStamps.keys()])) {
    const [a, b] = [myStamps.get(name), theirStamps.get(name)];
    const [x, y] = [mine.get(name), theirs.get(name)];
    let value: unknown;
    if (a === undefined && b === undefined) {
      if (source === "pull") value = x;
      else if (stored.updated !== incoming.updated) value = later === stored ? x : y;
      // In one order for every pair, so that three versions merge the same in any: absent, then empty, then by text.
      else if (x === undefined || y === undefined) value = x === undefined ? y : x;
      else if (x === "" || y === "") value = x === "" ? y : x;
      else value = firstByText(x, y) ? x : y;
    } else {
      if (a === b) value = x === undefined ? y : y === undefined || firstByText(x, y) ? x : y;
      else value = b === undefined || (a !== undefined && a > b) ? x : y;
      const stamp = a === undefined || (b !== undefined && b > a) ? b : a;
      if (stamp !== undefined) (own.has(name) ? device : stamps).set(name, stamp);
    }
    if (value !== undefined) values.set(name, value);
  }
  return build(kind, stored, later.updated, values, stamps, device);
}

/** The record a version from another device becomes where none is stored: without what stays there. */
export function fromPull<K extends MutableKind>(kind: K, incoming: MutableRecords[K]): MutableRecords[K] {
  if (isDeleted(kind, incoming)) return incoming;
  const stamps = fieldStampsOf(kind, incoming);
  const values = new Map([...fieldValues(kind, incoming)].filter(([name]) => stamps.has(name)));
  return build(kind, incoming, incoming.updated, values, stamps, new Map());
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
 * value the change alters takes the stamp; every other keeps its value and its own. A field the
 * change removes takes it even when it has no value here: another copy may hold one. The unit's
 * generation and serial are set as one choice (`nameUnit`). `id` names the record when none is stored.
 */
export function applyChange<K extends MutableKind>(kind: K, stored: MutableRecords[K] | undefined, change: FieldChange, stamp: Hlc, id?: string): MutableRecords[K] {
  const values = stored === undefined ? new Map<string, unknown>() : fieldValues(kind, stored);
  const stamps = new Map(stored === undefined ? [] : fieldStampsOf(kind, stored));
  const device = new Map(stored === undefined ? [] : deviceStampsOf(kind, stored));
  for (const [name, given] of change) {
    const value = kind === "runRecord" && given === "" && EMPTY_IS_ABSENT.has(name) ? undefined : given;
    const before = values.get(name);
    if (value !== undefined && before !== undefined && canonicalJson(before) === canonicalJson(value)) continue;
    if (value === undefined) values.delete(name);
    else values.set(name, value);
    (RULES[kind].local.includes(name) || device.has(name) ? device : stamps).set(name, stamp);
  }
  if (kind === "settings") nameUnit(stored === undefined ? new Map() : fieldValues(kind, stored), change, values, stamps, stamp);
  const from = stored ?? ((id === undefined ? { updated: stamp } : { id, updated: stamp }) as MutableRecords[K]);
  return build(kind, from, stamp, values, stamps, device);
}

/**
 * What a change of the settings says of the unit (sync.md 4.9). A serial is of the generation it was
 * entered for, so it is stored with that one and confirms it, and a serial in use goes along to
 * another generation. So a merge never makes a unit of one device's generation and another's serial.
 */
function nameUnit(before: ReadonlyMap<string, unknown>, change: FieldChange, values: Map<string, unknown>, stamps: Map<string, Hlc>, stamp: Hlc): void {
  const [generation, serial] = [values.get("generation"), values.get("unitSerial")];
  const entered = change.has("unitSerial") && (stamps.get("unitSerial") === stamp || values.get("unitSerialGeneration") !== generation);
  const moved = stamps.get("generation") === stamp && serial !== undefined && before.get("unitSerialGeneration") === before.get("generation");
  if (!entered && !moved) return;
  if (serial === undefined || generation === undefined) values.delete("unitSerialGeneration");
  else values.set("unitSerialGeneration", generation);
  stamps.set("unitSerial", stamp).set("unitSerialGeneration", stamp);
  if (generation !== undefined) stamps.set("generation", stamp);
}

/** The same record under a fresh stamp: it sets and removes nothing, so no merge comes out differently (sync.md 9.4). */
export function republished<K extends MutableKind>(kind: K, stored: MutableRecords[K], stamp: Hlc): MutableRecords[K] {
  return applyChange(kind, stored, new Map(), stamp);
}

/** Whether two versions of one record hold the same values under the same stamps, whatever their `updated` (sync.md 4.3). */
export function sameFields<K extends MutableKind>(kind: K, a: MutableRecords[K], b: MutableRecords[K]): boolean {
  const text = (record: MutableRecords[K]) =>
    canonicalJson([Object.fromEntries(fieldValues(kind, record)), Object.fromEntries(fieldStampsOf(kind, record)), Object.fromEntries(deviceStampsOf(kind, record)), isDeleted(kind, record)]);
  return text(a) === text(b);
}

/**
 * Whether a version that this device made, as it `came` back, is of this installation, which holds
 * `stored` (sync.md 9.5). `isOwn`: whether a stamp is of this device's id. An installation keeps
 * every field it wrote under the stamp it wrote it at, or a later one, whatever was written since.
 * So it is not when a field that came has a stamp of this device's that is later than the stored
 * one, or the same with another value, or when it lacks what a write here set, though it has
 * something else of that very write. `wholeUntil`: the last stamp this device gave in a build that
 * wrote records whole. A whole write gave every field that a record can have its stamp, also one that
 * it left out, so one of these that is older here shows that this installation did not make it,
 * whichever field came under that stamp. It kept nothing of a field it did not know and removed, and
 * an older version can have brought that back since, so such a field by itself shows nothing.
 * And a field under such a stamp that came with an older one beside it was written alone, which this
 * installation did not do until then.
 *
 * The settings that an import leaves as they are on a device that shares them (sync.md section 13)
 * say nothing by being older: that device took the rest of the write from a file, and not these.
 */
export function sameWrites<K extends MutableKind>(kind: K, stored: MutableRecords[K], came: MutableRecords[K], isOwn: (stamp: Hlc) => boolean, wholeUntil?: Hlc): boolean {
  const [x, y] = [fieldValues(kind, stored), fieldValues(kind, came)];
  const [s, t] = [fieldStampsOf(kind, stored), fieldStampsOf(kind, came)];
  const writes = new Set([came.updated, ...t.values()]);
  const { known, late } = RULES[kind];
  const wasWhole = (stamp: Hlc) => wholeUntil !== undefined && stamp <= wholeUntil;
  const whole = known.filter((name) => !late.includes(name) && !(kind === "settings" && KEPT_BY_IMPORT.includes(name)));
  const missed = (stamp: Hlc) => whole.some((name) => (s.get(name) ?? "") < stamp);
  const wroteAlone = (stamp: Hlc) => whole.some((name) => (t.get(name) ?? "") < stamp);
  for (const name of new Set([...s.keys(), ...t.keys()])) {
    const [mine, theirs] = [s.get(name), t.get(name)];
    if (mine !== theirs) {
      if (theirs !== undefined && isOwn(theirs)) {
        if ((mine === undefined || mine < theirs) && (!wasWhole(theirs) || known.includes(name))) return false;
        if (wasWhole(theirs) && (wroteAlone(theirs) || missed(theirs))) return false;
      }
      if (mine !== undefined && isOwn(mine) && writes.has(mine) && (theirs === undefined || theirs < mine) && !(kind === "settings" && KEPT_BY_IMPORT.includes(name))) return false;
    } else if (mine !== undefined && isOwn(mine) && canonicalJson([x.get(name) ?? null, x.has(name)]) !== canonicalJson([y.get(name) ?? null, y.has(name)])) return false;
  }
  return true;
}

/** Whether a run's record says which unit the run is of, or that it names none. One made for a run that had no record does not. */
export function namesUnit(record: RunRecord): boolean {
  return fieldStampsOf("runRecord", record).has("header.unitSerial");
}

/** The record as it is sent: without the fields that stay on the device and their stamps, the header's as empty texts (sync.md 2.5). */
export function forSending<K extends MutableKind>(kind: K, record: MutableRecords[K]): MutableRecords[K] {
  if (isDeleted(kind, record)) return record;
  const sent = fieldStampsOf(kind, record);
  const kept = new Map([...fieldValues(kind, record)].filter(([name]) => sent.has(name)));
  const { updated, fieldStamps } = record;
  return { ...fromValues(kind, kept), ...(kind === "settings" ? {} : { id: recordId(kind, record), deleted: false }), updated, ...(fieldStamps === undefined ? {} : { fieldStamps: { at: fieldStamps.at, stamps: fieldStamps.stamps } }) } as unknown as MutableRecords[K];
}
