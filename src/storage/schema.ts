/**
 * Database schema, version 5 (version 2 adds the reminders store; version 3 changes no store, see its
 * entry; version 4 adds what sync keeps; version 5 mends what an early preview of 4 made). Every record is stored in an envelope `{ v, value }`: `v` is the
 * record format version, so a record written by a newer app is recognized and reported rather than
 * misread. See documentation/storage.md.
 */
import type { StoreName } from "./types";

export const DATABASE_NAME = "barefoot-choptima";
export const DATABASE_VERSION = 5;
/** The record format this build reads and writes. */
export const RECORD_VERSION = 1;

export const STORES: readonly StoreName[] = ["runRecords", "runEvents", "cellRecords", "cellEvents", "settings", "drafts", "device", "reminders", "outbox", "unsent", "held", "secondVersions", "exchanged", "runMarks", "sync"];

/** Fixed keys for the single-record stores. */
export const SETTINGS_KEY = "settings";
export const DEVICE_KEY = "device";
export const SYNC_STATE_KEY = "state";

export interface Envelope {
  readonly v: number;
  readonly value: unknown;
}

/** What a stored version of a record is found by. */
const VERSION_KEY = ["value.kind", "value.id", "value.hlc"] as const;
function indexVersions(store: IDBObjectStore): void {
  store.createIndex("record", ["value.kind", "value.id"]);
  // A version with no parent, as of the settings, is not in this index.
  store.createIndex("parent", "value.parent");
}

/**
 * Schema migrations, in order. Entry `n` upgrades a database at version `n` to version `n + 1`,
 * inside the version-change transaction. A later schema appends an entry and raises
 * DATABASE_VERSION; existing entries never change.
 */
export const MIGRATIONS: readonly ((db: IDBDatabase, tx: IDBTransaction) => void)[] = [
  (db) => {
    db.createObjectStore("runRecords", { keyPath: "value.id" });
    db.createObjectStore("runEvents", { keyPath: "value.id" }).createIndex("runId", "value.runId");
    db.createObjectStore("cellRecords", { keyPath: "value.id" });
    db.createObjectStore("cellEvents", { keyPath: "value.id" }).createIndex("cellId", "value.cellId");
    db.createObjectStore("settings");
    db.createObjectStore("drafts", { keyPath: ["value.runId", "value.stepId"] }).createIndex("runId", "value.runId");
    db.createObjectStore("device");
  },
  (db) => {
    db.createObjectStore("reminders", { keyPath: "value.id" });
  },
  // No store changes. From this version on a run's entries name what their device held (engine.md
  // 4.13) and a return can have no measured gap, which builds for version 2 neither write nor read
  // rightly: a note added by one would leave a whole run reading as incomplete. Raising the version
  // closes the database for such a build still open in another tab, and it cannot open it again.
  () => undefined,
  // What sync keeps (documentation/sync.md sections 6, 8.6, and 9). An older build still open in
  // another tab would write records without queueing them; the raised version closes it. Every stamp
  // this device has given so far is of a record written whole, which it notes (section 9.5).
  (db, tx) => {
    const device = tx.objectStore("device");
    const meta = device.get(DEVICE_KEY) as IDBRequest<Envelope | undefined>;
    meta.onsuccess = () => {
      const { lastHlc, ...rest } = (meta.result?.value ?? {}) as { readonly lastHlc?: string };
      if (meta.result !== undefined && lastHlc !== undefined) device.put({ v: meta.result.v, value: { ...rest, lastHlc, wholeUntil: lastHlc } }, DEVICE_KEY);
    };
    // Two different versions can come under one id, stamp, and device: `nth` tells them apart.
    for (const [name, key] of [["outbox", []], ["unsent", []], ["held", ["value.deviceId", "value.nth"]], ["secondVersions", ["value.deviceId", "value.nth"]]] as const) {
      const store = db.createObjectStore(name, { keyPath: [...VERSION_KEY, ...key] });
      indexVersions(store);
      if (name === "outbox") store.createIndex("hlc", "value.hlc");
    }
    db.createObjectStore("exchanged", { keyPath: ["value.accountId", "value.kind", "value.id"] }).createIndex("accountId", "value.accountId");
    db.createObjectStore("runMarks", { keyPath: "value.runId" });
    db.createObjectStore("sync");
  },
  // No released build made version 4, but previews of it did, and the first of them gave these two
  // stores a key without `nth`, and kept the cell entries sent as one list. Such a database could not
  // hold two changes under one id, stamp, and device.
  (db, tx) => {
    for (const name of ["held", "secondVersions"] as const) {
      const old = tx.objectStore(name);
      if ((old.keyPath as readonly string[]).includes("value.nth")) continue;
      const reading = old.getAll() as IDBRequest<Envelope[]>;
      reading.onsuccess = () => {
        db.deleteObjectStore(name);
        const store = db.createObjectStore(name, { keyPath: [...VERSION_KEY, "value.deviceId", "value.nth"] });
        indexVersions(store);
        for (const { v, value } of reading.result) store.put({ v, value: { nth: 0, ...(value as object) } });
      };
    }
    const sync = tx.objectStore("sync");
    const state = sync.get(SYNC_STATE_KEY) as IDBRequest<Envelope | undefined>;
    state.onsuccess = () => {
      if (state.result === undefined) return;
      const { sentCells, ...rest } = state.result.value as { readonly accountId: string; readonly sentCells?: unknown };
      if (Array.isArray(sentCells)) sync.put({ v: state.result.v, value: { ...rest, sentCells: { [rest.accountId]: sentCells } } }, SYNC_STATE_KEY);
    };
  },
];

/** Runs every migration from `oldVersion` up to DATABASE_VERSION. */
export function upgrade(db: IDBDatabase, tx: IDBTransaction, oldVersion: number): void {
  for (let version = oldVersion; version < DATABASE_VERSION; version += 1) {
    const migration = MIGRATIONS[version];
    if (migration !== undefined) migration(db, tx);
  }
}
