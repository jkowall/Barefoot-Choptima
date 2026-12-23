/**
 * One sync, start to end (documentation/sync.md section 9): pulls to the end, fills the outbox the
 * first time, and pushes what waits, one call after another. Everything it changes on the device is
 * one transaction in src/storage/sync.ts, so it can stop at any point and the next one goes on.
 */
import type { Repository, StorageError } from "../storage";
import type { SyncCall } from "./call";
import type { VersionKey } from "./transport";

export type SyncResult =
  /** Everything the server had is here, and everything that waited is there. */
  | { readonly kind: "done" }
  /** This device last synced with another account, and the diver has to say what to do. */
  | { readonly kind: "other-account" }
  /** This device gave one stamp to two versions, and no copy of it explains that. Nothing is re-stamped to get past it. */
  | { readonly kind: "stamp-reused"; readonly conflicts: readonly VersionKey[] }
  | { readonly kind: "storage"; readonly error: StorageError }
  /** Everything the server had is here, and so are this device's deletions there, but the account holds all it may. The rest waits here. */
  | { readonly kind: "full" }
  | { readonly kind: "account-changed" | "signed-out" | "rate-limited" | "off" | "offline" | "server" | "stopped" };

export interface SyncRunOptions {
  readonly store: Repository["sync"];
  readonly call: SyncCall;
  /** The account the browser is signed in to, as the session said when the sync began. */
  readonly accountId: string;
  /** The diver chose to add this device's records to this account though it last synced with another. */
  readonly replace?: boolean;
  /** Called after each change to what is stored, so this tab and the others read again. */
  readonly changed: () => void;
  /** Called after each call, when what waits to be sent may have changed though no record did. */
  readonly progress?: () => void;
  /** True once this sync should end, for example because the diver signed out here. */
  readonly stopped?: () => boolean;
}

export async function runSync({ store, call, accountId, replace = false, changed, progress = () => undefined, stopped = () => false }: SyncRunOptions): Promise<SyncResult> {
  const begun = await store.beginAccount(accountId, replace);
  if (!begun.ok) return { kind: "storage", error: begun.error };
  if (begun.value === "other-account") return { kind: "other-account" };
  const retried = await store.retryHeld();
  if (!retried.ok) return { kind: "storage", error: retried.error };
  // The other tabs learn that this device syncs now, or with another account, before anything arrives.
  if (retried.value > 0 || begun.value === "started") changed();

  // After a refusal for a reused stamp: the entries it named, while empty calls bring the version
  // the server holds under it (section 9.5).
  let disputed: readonly VersionKey[] | undefined;
  // Once the account is full only deletions go, which make room, and nothing once those are refused as
  // well. Pages still come. When some deletions went, the rest is tried once more.
  let sending: "all" | "deletions" | "nothing" = "all";
  let freed = false;
  for (;;) {
    if (stopped()) return { kind: "stopped" };
    const next = await store.nextBatch(accountId, sending);
    if (!next.ok) return { kind: "storage", error: next.error };
    // Another tab gave this device to another account meanwhile.
    if (next.value === undefined) return { kind: "account-changed" };
    const batch = disputed === undefined ? next.value : { ...next.value, changes: [] };
    const result = await call(batch);
    switch (result.kind) {
      case "page": {
        const applied = await store.applyPage(batch, result.page);
        if (!applied.ok) return { kind: "storage", error: applied.error };
        if (applied.value.kind === "dropped") return { kind: "account-changed" };
        if (applied.value.kind === "applied") changed();
        progress();
        if (sending === "deletions" && batch.changes.length > 0) freed = true;
        if (!applied.value.ended) break;
        if (disputed !== undefined) {
          const waiting = await store.waiting(disputed);
          if (!waiting.ok) return { kind: "storage", error: waiting.error };
          if (waiting.value) return { kind: "stamp-reused", conflicts: disputed };
          disputed = undefined;
          break;
        }
        // The first sync's second step. Later it finds the outbox filled and does nothing.
        const filled = await store.fillOutbox(accountId);
        if (!filled.ok) return { kind: "storage", error: filled.error };
        if (filled.value === "dropped") return { kind: "account-changed" };
        const left = await store.nextBatch(accountId, sending);
        if (!left.ok) return { kind: "storage", error: left.error };
        if (left.value?.changes.length === 0) {
          if (sending === "all") return { kind: "done" };
          if (!freed) {
            // A page can have taken away what waited, as another device's deletion does.
            const waits = await store.nextBatch(accountId);
            if (!waits.ok) return { kind: "storage", error: waits.error };
            if (waits.value === undefined) return { kind: "account-changed" };
            return { kind: waits.value.changes.length === 0 ? "done" : "full" };
          }
          sending = "all";
          freed = false;
        }
        break;
      }
      case "entry-refused": {
        const refused = await store.refuse(accountId, result.entry, result.reason);
        if (!refused.ok) return { kind: "storage", error: refused.error };
        progress();
        break;
      }
      case "conflicting-version":
        if (disputed !== undefined) return { kind: "server" };
        disputed = result.conflicts;
        break;
      case "full":
        // The server refused a call that stores nothing.
        if (sending === "nothing" || batch.changes.length === 0) return { kind: "server" };
        sending = sending === "all" ? "deletions" : "nothing";
        break;
      default:
        return result;
    }
  }
}
