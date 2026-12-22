/** Reads and writes of single records inside a transaction, shared by the repository and its sync part. */
import type { Result, RunEvent } from "../engine";
import { asCellRecord, asReminder, asRunRecord, asSettings, cellRecordProblems, isObject, reminderProblems, runRecordProblems, settingsProblems } from "./codec";
import { request } from "./idb";
import type { MutableKind, MutableRecords } from "./merge";
import { RECORD_VERSION } from "./schema";
import type { Envelope } from "./schema";
import type { StepDraft, StorageError, StoreName } from "./types";

export type R<T> = Result<T, StorageError>;
export type Decoder<T> = (value: unknown) => T | undefined;

export const ok = <T>(value: T): R<T> => ({ ok: true, value });
export const fail = <T>(error: StorageError): R<T> => ({ ok: false, error });

export function wrap(value: unknown): Envelope {
  return { v: RECORD_VERSION, value };
}

function keyText(key: IDBValidKey): string {
  return typeof key === "string" ? key : JSON.stringify(key);
}

/** Decodes stored envelopes; any malformed or newer record fails the whole read, naming its keys. */
function decodeAll<T>(store: StoreName, raws: readonly unknown[], keys: readonly IDBValidKey[], decode: Decoder<T>): R<T[]> {
  const values: T[] = [];
  const invalid: string[] = [];
  const newer: string[] = [];
  raws.forEach((raw, index) => {
    const key = keyText(keys[index] ?? index);
    if (!isObject(raw) || typeof raw.v !== "number" || !Number.isInteger(raw.v) || raw.v < 1) {
      invalid.push(key);
      return;
    }
    if (raw.v > RECORD_VERSION) {
      newer.push(key);
      return;
    }
    const value = decode(raw.value);
    if (value === undefined) invalid.push(key);
    else values.push(value);
  });
  if (invalid.length > 0) return fail({ code: "invalid-record", store, keys: invalid });
  if (newer.length > 0) return fail({ code: "newer-record", store, keys: newer });
  return ok(values);
}

export async function getOne<T>(tx: IDBTransaction, store: StoreName, key: IDBValidKey, decode: Decoder<T>): Promise<R<T | undefined>> {
  const raw: unknown = await request(tx.objectStore(store).get(key));
  if (raw === undefined) return ok(undefined);
  const decoded = decodeAll(store, [raw], [key], decode);
  return decoded.ok ? ok(decoded.value[0]) : decoded;
}

export async function getAll<T>(tx: IDBTransaction, store: StoreName, decode: Decoder<T>, index?: { name: string; key: IDBValidKey }): Promise<R<T[]>> {
  const source = index === undefined ? tx.objectStore(store) : tx.objectStore(store).index(index.name);
  const range = index?.key;
  const raws: unknown[] = await request(source.getAll(range));
  const keys = await request(source.getAllKeys(range));
  return decodeAll(store, raws, keys, decode);
}

/** True for a run or cell record that is a tombstone. */
export function isTombstone(record: object | undefined): boolean {
  return record !== undefined && "deleted" in record && record.deleted === true;
}

/** Deletes every record an index holds under a key: a run's events or drafts, a cell's events. */
export async function deleteByIndex(tx: IDBTransaction, store: StoreName, index: string, key: IDBValidKey): Promise<void> {
  const keys = await request(tx.objectStore(store).index(index).getAllKeys(key));
  for (const primary of keys) await request(tx.objectStore(store).delete(primary));
}

/** Where each kind of mutable record is stored, and how one is checked. */
export const MUTABLE: { readonly [K in MutableKind]: { readonly store: StoreName; readonly problems: (value: unknown) => readonly string[]; readonly decode: Decoder<MutableRecords[K]> } } = {
  runRecord: { store: "runRecords", problems: runRecordProblems, decode: asRunRecord },
  cellRecord: { store: "cellRecords", problems: cellRecordProblems, decode: asCellRecord },
  reminder: { store: "reminders", problems: reminderProblems, decode: asReminder },
  settings: { store: "settings", problems: settingsProblems, decode: asSettings },
};

export const RETURN_DUE_PREFIX = "return-due:";

/** Where the device store keeps that a return is due on a run (engine.md 8.2), beside the device record. */
export function returnDueKey(runId: string): string {
  return `${RETURN_DUE_PREFIX}${runId}`;
}

/** The steps whose typed values an event spends: a completion's own, and those a reopening names in `alsoReopened` (rule 8.7). */
export function stepsSpentBy(event: RunEvent): readonly string[] {
  if (event.type === "step.completed") return [event.stepId];
  return event.type === "step.reopened" ? (event.alsoReopened ?? []) : [];
}

/**
 * The ids of the events of a run that spend what was typed for a step (`stepsSpentBy`). Ids, not a
 * count: a writer has seen every such event only when it has seen each of these, whatever their
 * stamps, and a list that holds an event twice, as an export may, or another event in its place,
 * must not pass for it.
 */
function spendingIds(events: readonly RunEvent[], stepId: string): ReadonlySet<string> {
  return new Set(events.filter((event) => stepsSpentBy(event).includes(stepId)).map((event) => event.id));
}

/**
 * Whether a draft is spent: the run's log holds an event that spends what is typed for its step
 * (`stepsSpentBy`) and that the draft does not name in `seen`, so whoever typed it had not heard of
 * that event. A completion recorded the values; a reopening of an earlier step took the unit apart
 * (rule 8.7), so what was typed for a later one no longer describes it. The step then asks for
 * fresh values.
 *
 * Judged by what the draft's writer had seen and never by stamps. A stamp is taken before the write
 * it goes with, so a draft can carry a later one than an event it was typed before. A draft with no
 * `seen`, as 0.1.0 wrote, cannot show that it was typed after such an event, so any one spends it.
 */
export function draftSpent(draft: StepDraft, events: readonly RunEvent[]): boolean {
  const seen = new Set(draft.seen ?? []);
  return [...spendingIds(events, draft.stepId)].some((id) => !seen.has(id));
}

export function invalidInput<T>(store: StoreName, problems: readonly string[]): R<T> | undefined {
  return problems.length > 0 ? fail({ code: "invalid-input", store, problems }) : undefined;
}
