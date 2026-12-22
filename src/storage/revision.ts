/** Which version of the records a screen was read from, so storage can tell whether it still stands. */
import { canonicalJson } from "../engine";
import type { Hlc } from "../engine";
import type { CellEvent, CellRecord } from "../engine/cells/types";
import type { CellsRevision, HeldChange, LogRevision } from "./types";

/** Entries are only ever added to a run's log, so its latest stamp and its size tell two versions apart. */
export function isAt(revision: LogRevision, events: readonly { readonly hlc: Hlc }[]): boolean {
  return events.length === revision.eventCount && events.reduce<Hlc>((max, { hlc }) => (hlc > max ? hlc : max), "") === revision.lastHlc;
}

/**
 * What every record says, and every event by its id and stamp. A count would not do: one import can
 * take a deleted cell's events away and add as many of another cell's. Nor would a record's stamps: a
 * merge can bring an older change to another field, and the later stamp stays (sync.md 4.4), and a
 * record sent again gets a new one, though it says what it did (sync.md 9.1). And every change to a
 * cell that is held: what it says is not known, so the screen says so, and an answer given before it
 * came is not one given with it.
 */
export function cellsRevision(records: readonly CellRecord[], events: readonly CellEvent[], held: readonly HeldChange[]): CellsRevision {
  const changes = held.filter(({ kind }) => kind === "cellRecord" || kind === "cellEvent").map(({ kind, id, hlc, deviceId, nth }) => JSON.stringify([kind, id, hlc, deviceId, nth]));
  return [...records.map((record) => canonicalJson({ ...record, updated: undefined, fieldStamps: undefined })), ...events.map(({ id, hlc }) => `${hlc} ${id}`), ...changes].sort().join();
}
