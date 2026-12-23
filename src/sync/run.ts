/**
 * One sync, start to end (documentation/sync.md section 9): pulls to the end, fills the outbox the
 * first time, and pushes what waits, one call after another. Everything it changes on the device is
 * one transaction in src/storage/sync.ts, so it can stop at any point and the next one goes on.
 */
import type { Repository, StorageError } from "../storage";
import type { SyncCall } from "./call";
import type { Sending } from "../storage/sync";
import { MAX_CHANGES_PER_PUSH, type VersionKey } from "./transport";

/** Deletions in one push, once a push of more was refused by a full account. */
const FEW_DELETIONS = 20;

export type SyncResult =
  /** Everything the server had is here, and everything that waited is there. */
  | { readonly kind: "done" }
  /** This device last synced with another account, and the diver has to say what to do. */
  | { readonly kind: "other-account" }
  /** This device gave one stamp to two versions, and no copy of it explains that. Nothing is re-stamped to get past it. */
  | { readonly kind: "stamp-reused"; readonly conflicts: readonly VersionKey[] }
  | { readonly kind: "storage"; readonly error: StorageError }
  /** Everything the server had is here, but the account has no room for all that waits here. The deletions that make room went. */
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
  // Once the account is full only deletions go, which make room. A push of them is refused only when it
  // makes an account that is far past its limit larger still, so the ones after it are tried as well, a
  // few at a time. Pages still come. When some deletions went, the rest is tried once more.
  let sending: Sending = "all";
  let freed = false;
  for (;;) {
    if (stopped()) return { kind: "stopped" };
    const next = await store.nextBatch(accountId, sending);
    if (!next.ok) return { kind: "storage", error: next.error };
    // Another tab gave this device to another account meanwhile.
    if (next.value === undefined) return { kind: "account-changed" };
    if (typeof sending === "object" && next.value.changes.length === 0) sending = "nothing";
    const batch = disputed === undefined ? next.value : { ...next.value, changes: [] };
    const result = await call(batch);
    switch (result.kind) {
      case "page": {
        const applied = await store.applyPage(batch, result.page);
        if (!applied.ok) return { kind: "storage", error: applied.error };
        if (applied.value.kind === "dropped") return { kind: "account-changed" };
        if (applied.value.kind === "applied") changed();
        progress();
        if (sending !== "all" && batch.changes.length > 0) freed = true;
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
        if (batch.changes.length === 0) return { kind: "server" };
        if (typeof sending !== "object") sending = { skip: 0, take: MAX_CHANGES_PER_PUSH };
        else sending = { skip: sending.skip + (batch.changes.length > FEW_DELETIONS ? 0 : batch.changes.length), take: FEW_DELETIONS };
        break;
      default:
        return result;
    }
  }
}
