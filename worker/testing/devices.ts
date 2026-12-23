/**
 * Several devices that sync through the real Worker over the D1 stand-in, for the tests of
 * documentation/sync.md section 11.1. Each has its own storage, clock, and session, and nothing
 * between them is mocked but the network, which a test can cut, delay, or answer itself.
 */
import { cellEventProblems, runEventProblems } from "../../src/storage/codec";
import type { CommandContext, CommandResult, RunEvent } from "../../src/engine";
import { completeStep, foldRun, formatHlc, startRun } from "../../src/engine";
import type { CellEvent } from "../../src/engine/cells/types";
import { definition, textPack } from "../../src/engine/testing/fixtures";
import { DATABASE_VERSION } from "../../src/storage";
import type { ExportDocument, Repository } from "../../src/storage";
import { DEVICE_KEY, MIGRATIONS } from "../../src/storage/schema";
import { forSending } from "../../src/storage/merge";
import { BASE_MS, issue, testEnvironment } from "../../src/storage/testing";
import { createSyncCall } from "../../src/sync/call";
import { runSync } from "../../src/sync/run";
import type { SyncResult } from "../../src/sync/run";
import type { SyncRequest } from "../../src/sync/transport";
import type { Env } from "../env";
import { handle } from "../index";
import { createSession } from "../sessions";
import { createTestD1 } from "./d1";

const ORIGIN = "https://choptima.example";

export type Send = () => Promise<Response>;
/** Stands between a device and the server: sends the request on, or does something else with it. */
export type Network = (send: Send, request: SyncRequest) => Promise<Response>;

export function value<T>(result: { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: unknown }): T {
  if (!result.ok) throw new Error(`expected ok, got ${JSON.stringify(result.error)}`);
  return result.value;
}

export function createServer() {
  const db = createTestD1();
  const env: Env = { ASSETS: { fetch: async () => new Response("") }, DB: db, APP_ORIGIN: ORIGIN, AUTH_ENABLED: "true", SYNC_ENABLED: "true" };
  let pullPage: number | undefined;
  let accountBytes: number | undefined;
  return {
    db,
    setPage: (size: number | undefined) => {
      pullPage = size;
    },
    /** What one account may hold, in bytes. */
    setAccountBytes: (bytes: number | undefined) => {
      accountBytes = bytes;
    },
    async signIn(accountId: string): Promise<string> {
      db.raw.prepare("INSERT OR IGNORE INTO users (id, created_at) VALUES (?, 0)").run(accountId);
      const { cookie } = await createSession(env, accountId, Date.now());
      return cookie.split(";")[0] ?? "";
    },
    /** What the browser sends, with the cookie it holds at that moment. */
    fetch: (cookie: string, url: string, init: RequestInit): Promise<Response> => {
      const headers = new Headers(init.headers);
      headers.set("cookie", cookie);
      headers.set("origin", ORIGIN);
      // The signal is left out: the stand-in answers whether or not the caller still waits.
      return handle(new Request(`${ORIGIN}${url}`, { method: init.method ?? "GET", headers, body: init.body ?? null }), env, { now: Date.now, fetch, ...(pullPage === undefined ? {} : { pullPage }), ...(accountBytes === undefined ? {} : { accountBytes }) });
    },
    rows: () => db.raw.prepare("SELECT kind, record_id AS id, hlc, device_id AS device, deleted, body FROM record_versions ORDER BY seq").all() as unknown as readonly { readonly kind: string; readonly id: string; readonly hlc: string; readonly device: string; readonly deleted: number; readonly body: string | null }[],
  };
}
export type Server = ReturnType<typeof createServer>;

export interface Device {
  readonly name: string;
  readonly repo: Repository;
  readonly factory: IDBFactory;
  account: string;
  cookie: string;
  network: Network;
  /** Seconds this device's clock is from the shared one. */
  skew: number;
  /** The calls made, as sent. */
  readonly sent: SyncRequest[];
  /** How often it was told that what is stored changed. */
  changes: number;
  sync: (options?: { readonly replace?: boolean; readonly timeoutMs?: number }) => Promise<SyncResult>;
  /** As `sync`, which must end with everything exchanged. */
  settle: () => Promise<void>;
  /** The same storage opened again, as another tab would. */
  reopen: () => Promise<Repository>;
}

/** A shared clock, in seconds after BASE_MS, that every device reads with its own skew. */
export function createWorld(server: Server = createServer()) {
  let seconds = 0;
  const devices: { readonly device: Device; readonly setClock: (ms: number) => void }[] = [];
  const setClocks = () => {
    for (const { device, setClock } of devices) setClock((seconds + device.skew) * 1000);
  };
  return {
    server,
    wait: (more: number) => {
      seconds += more;
      setClocks();
    },
    setSkew: (device: Device, skew: number) => {
      device.skew = skew;
      setClocks();
    },
    /** A device signed in to an account. With `from`, a copy of another device's storage, its id included. */
    async device(name: string, account = "account-1", from?: Device, older?: OlderRecords): Promise<Device> {
      const environment = testEnvironment(name);
      if (older !== undefined) await storeAsOlder(environment.factory, name, older);
      if (from !== undefined) await copyStorage(from, environment.factory, name);
      const repo = await environment.open();
      const passed = { deletions: 0 };
      const device: Device = {
        name,
        repo,
        factory: environment.factory,
        account,
        cookie: await server.signIn(account),
        network: (send) => send(),
        skew: 0,
        sent: [],
        changes: 0,
        sync: ({ replace = false, timeoutMs } = {}) =>
          runSync({
            store: repo.sync,
            accountId: device.account,
            replace,
            passed,
            changed: () => {
              device.changes += 1;
            },
            call: createSyncCall({
              ...(timeoutMs === undefined ? {} : { timeoutMs }),
              fetch: (url, init) => {
                const request = JSON.parse(String(init.body)) as SyncRequest;
                device.sent.push(request);
                return device.network(() => server.fetch(device.cookie, url, init), request);
              },
            }),
          }),
        settle: async () => {
          const result = await device.sync();
          if (result.kind !== "done") throw new Error(`${name} did not finish: ${JSON.stringify(result)}`);
        },
        reopen: () => environment.open(),
      };
      devices.push({ device, setClock: environment.setClock });
      setClocks();
      return device;
    },
  };
}
export type World = ReturnType<typeof createWorld>;

/** What a device held under a build that wrote every record whole, as version 0.1.0 did. */
export interface OlderRecords {
  readonly deviceId: string;
  readonly lastHlc: string;
  readonly cellRecords?: readonly unknown[];
  readonly runRecords?: readonly unknown[];
  readonly runEvents?: readonly unknown[];
}

/** Makes the database as such a build left it, so that opening it upgrades it as an update does. */
async function storeAsOlder(factory: IDBFactory, name: string, { deviceId, lastHlc, ...records }: OlderRecords): Promise<void> {
  const version = 3;
  await new Promise<void>((resolve, reject) => {
    const open = factory.open(name, version);
    open.onerror = () => reject(open.error);
    open.onupgradeneeded = () => {
      const { result: db, transaction: tx } = open;
      if (tx === null) return;
      for (const migration of MIGRATIONS.slice(0, version)) migration(db, tx);
      tx.objectStore("device").put({ v: 1, value: { deviceId, lastHlc } }, DEVICE_KEY);
      for (const [store, list] of Object.entries(records)) for (const value of list as readonly unknown[]) tx.objectStore(store).put({ v: 1, value });
    };
    open.onsuccess = () => {
      open.result.close();
      resolve();
    };
  });
}

/** Copies every store, as a restored backup or a cloned browser profile does. */
async function copyStorage(from: Device, factory: IDBFactory, name: string): Promise<void> {
  const open = (source: IDBFactory, database: string, upgrade?: (db: IDBDatabase) => void) =>
    new Promise<IDBDatabase>((resolve, reject) => {
      const request = source.open(database, DATABASE_VERSION);
      request.onupgradeneeded = () => upgrade?.(request.result);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  const source = await open(from.factory, from.name);
  const names = [...source.objectStoreNames];
  const reading = source.transaction(names, "readonly");
  const contents = await Promise.all(
    names.map(
      (store) =>
        new Promise<{ readonly store: string; readonly keyPath: string | string[] | null; readonly indexes: readonly { readonly name: string; readonly keyPath: string | string[] }[]; readonly rows: readonly (readonly [IDBValidKey, unknown])[] }>((resolve) => {
          const objectStore = reading.objectStore(store);
          const rows: [IDBValidKey, unknown][] = [];
          const indexes = [...objectStore.indexNames].map((index) => ({ name: index, keyPath: objectStore.index(index).keyPath as string | string[] }));
          objectStore.openCursor().onsuccess = (event) => {
            const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result;
            if (cursor === null) resolve({ store, keyPath: objectStore.keyPath as string | string[] | null, indexes, rows });
            else {
              rows.push([cursor.primaryKey, cursor.value]);
              cursor.continue();
            }
          };
        }),
    ),
  );
  source.close();
  const target = await open(factory, name, (db) => {
    for (const { store, keyPath, indexes } of contents) {
      const created = keyPath === null ? db.createObjectStore(store) : db.createObjectStore(store, { keyPath });
      for (const index of indexes) created.createIndex(index.name, index.keyPath);
    }
  });
  const writing = target.transaction(names, "readwrite");
  for (const { store, keyPath, rows } of contents) for (const [key, row] of rows) writing.objectStore(store).put(row, ...(keyPath === null ? [key] : []));
  await new Promise<void>((resolve) => {
    writing.oncomplete = () => resolve();
  });
  target.close();
}

/** Every device's records without what is its own: a list that is equal on devices that hold the same versions. */
export async function shared(device: Device): Promise<unknown> {
  const doc = value(await device.repo.exportAll());
  const sorted = <T extends { readonly id: string }>(list: readonly T[]) => [...list].sort((a, b) => (a.id < b.id ? -1 : 1));
  const settings = doc.settings === undefined ? {} : forSending("settings", doc.settings);
  return {
    runRecords: sorted(doc.runRecords).map((record) => forSending("runRecord", record)),
    runEvents: sorted(doc.runEvents),
    cellRecords: sorted(doc.cellRecords),
    cellEvents: sorted(doc.cellEvents),
    reminders: sorted(doc.reminders ?? []),
    settings,
  };
}

/** Every device pulls and pushes until none has anything new. */
export async function settleAll(devices: readonly Device[]): Promise<void> {
  for (let round = 0; round < 2; round += 1) for (const device of devices) await device.settle();
}

/** A fresh context from the device's own clock. */
export async function context(device: Device): Promise<CommandContext> {
  return value(await device.repo.commandContext());
}

export async function start(device: Device, runId: string): Promise<void> {
  const started = startRun(definition, null, { runId, textPack }, await context(device));
  if (!started.ok) throw new Error(started.error.code);
  value(await device.repo.startRun([started.value], () => ({ diver: "", unitSerial: "", location: "", buddy: "" })));
}

export async function command(device: Device, runId: string, make: (state: NonNullable<ReturnType<typeof foldRun>>, context: CommandContext) => CommandResult): Promise<RunEvent> {
  const state = foldRun(value(await device.repo.listEvents(runId)));
  if (state === null) throw new Error("no run");
  return issue(device.repo, (c) => make(state, c));
}

/** Records the battery step, the simplest in the synthetic list. */
export function battery(device: Device, runId: string, raw = "1.6"): Promise<RunEvent> {
  return command(device, runId, (state, c) => completeStep(definition, state, { stepId: "battery", values: { volts: { kind: "number", raw, unit: "V" } }, cellsByPosition: {} }, c));
}

export async function addCell(device: Device, serial: string): Promise<string> {
  const id = value(device.repo.newId());
  value(await device.repo.saveCellRecord(id, { serial, sensorType: "R22", notes: "" }));
  return id;
}
export async function editCell(device: Device, id: string, fields: Partial<{ serial: string; doNotUseAfter: string; notes: string }>): Promise<void> {
  const base = value(await device.repo.readCellRecord(id));
  if (base === undefined) throw new Error("no cell");
  const { serial, sensorType, manufactureMonth, doNotUseAfter, unpackagedOn, notes } = { ...base, ...fields };
  const next = { serial, sensorType, notes, ...(manufactureMonth === undefined ? {} : { manufactureMonth }), ...(doNotUseAfter === undefined ? {} : { doNotUseAfter }), ...(unpackagedOn === undefined ? {} : { unpackagedOn }) };
  const saved = value(await device.repo.saveCellRecord(id, next, base));
  if (!saved.written) throw new Error("not saved");
}
export async function install(device: Device, cellId: string, position: "1" | "2"): Promise<CellEvent> {
  const c = await context(device);
  const event: CellEvent = { id: c.newId, cellId, hlc: c.hlc, at: c.now, type: "cell.installed", position };
  if (cellEventProblems(event).length > 0) throw new Error("cell event");
  value(await device.repo.appendCellEvent(event));
  return event;
}

/** Puts a version straight on the server, as a device this build cannot be would have. */
export async function pushRaw(world: World, account: string, deviceId: string, changes: readonly unknown[]): Promise<void> {
  const cookie = await world.server.signIn(account);
  const response = await world.server.fetch(cookie, "/api/sync", { method: "POST", headers: { "x-choptima-account": account }, body: JSON.stringify({ deviceId, cursor: 0, changes }) });
  if (response.status !== 200) throw new Error(`push refused: ${String(response.status)} ${await response.text()}`);
}

/** A run as version 0.1.0 would have recorded it: the same entries, saying nothing of what came before. */
export function as010(doc: ExportDocument): ExportDocument {
  const runEvents = doc.runEvents.map((event) => Object.fromEntries(Object.entries(event).filter(([key]) => key !== "after")) as unknown as RunEvent);
  if (runEvents.some((event) => runEventProblems(event).length > 0)) throw new Error("event");
  return { ...doc, version: 1, runEvents };
}

/** A device's stamp, in seconds after the start of the shared clock. */
export function stampAt(secondsAhead: number, device: string): string {
  const stamp = formatHlc({ ms: BASE_MS + secondsAhead * 1000, counter: 0, deviceId: device });
  if (!stamp.ok) throw new Error("stamp");
  return stamp.value;
}

export async function overview(device: Device) {
  return value(await device.repo.sync.overview());
}

export const offline = () => Promise.reject(new Error("offline"));

export { BASE_MS };
