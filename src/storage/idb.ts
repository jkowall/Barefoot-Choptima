/**
 * A small promise wrapper over IndexedDB. Internal to src/storage. No runtime dependency.
 *
 * Every repository operation runs in one transaction, and `inTransaction` reports its result only
 * after the transaction commits or aborts, so a failed operation leaves nothing half written.
 */
import type { Result } from "../engine";
import type { StorageError } from "./types";

/** Resolves with a request's result, or rejects with its error. */
export function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
  });
}

export function toStorageError(cause: unknown): StorageError {
  const name = typeof cause === "object" && cause !== null && "name" in cause ? String(cause.name) : "";
  const message = cause instanceof Error ? cause.message : String(cause);
  if (name === "QuotaExceededError") return { code: "quota", message };
  return { code: "unavailable", message: message === "" ? name : message };
}

function abort(tx: IDBTransaction): void {
  try {
    tx.abort();
  } catch {
    // Already finished; oncomplete or onabort reports the outcome.
  }
}

/**
 * Runs `work` in one transaction over `stores`. `work` may await requests on that transaction only;
 * awaiting anything else would let the transaction commit early. When `work` returns an error, or
 * throws, the transaction is aborted and nothing it wrote is kept. The result arrives only once the
 * transaction has committed or aborted.
 */
export function inTransaction<T>(
  db: IDBDatabase,
  stores: readonly string[],
  mode: IDBTransactionMode,
  work: (tx: IDBTransaction) => Promise<Result<T, StorageError>>,
): Promise<Result<T, StorageError>> {
  return new Promise((resolve) => {
    let tx: IDBTransaction;
    try {
      tx = db.transaction([...stores], mode);
    } catch (cause) {
      resolve({ ok: false, error: toStorageError(cause) });
      return;
    }
    let outcome: Result<T, StorageError> | undefined;
    tx.oncomplete = () => resolve(outcome ?? { ok: false, error: { code: "unavailable", message: "transaction finished without a result" } });
    tx.onabort = () => resolve(outcome !== undefined && !outcome.ok ? outcome : { ok: false, error: toStorageError(tx.error) });
    work(tx).then(
      (result) => {
        outcome = result;
        if (!result.ok) abort(tx);
      },
      (cause: unknown) => {
        outcome = { ok: false, error: toStorageError(cause) };
        abort(tx);
      },
    );
  });
}

export interface OpenOptions {
  readonly factory: IDBFactory;
  readonly name: string;
  readonly version: number;
  readonly upgrade: (db: IDBDatabase, tx: IDBTransaction, oldVersion: number) => void;
}

/** Opens the database, running `upgrade` inside the version-change transaction when needed. */
export function openDatabase(options: OpenOptions): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let req: IDBOpenDBRequest;
    try {
      req = options.factory.open(options.name, options.version);
    } catch (cause) {
      reject(cause);
      return;
    }
    req.onupgradeneeded = (event) => {
      const tx = req.transaction;
      if (tx === null) return;
      try {
        options.upgrade(req.result, tx, event.oldVersion);
      } catch (cause) {
        tx.abort();
        reject(cause);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      // Another tab upgrading the schema: close so it can proceed. This connection stops working.
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
}
