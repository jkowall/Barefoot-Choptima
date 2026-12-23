/**
 * Connects sync (src/sync) to app state: which tab syncs and when, and what a screen shows of it.
 * On a device that never started syncing nothing here makes a request. The native apps have no
 * sign-in yet, so they never sync.
 */
import { Capacitor } from "@capacitor/core";
import { create } from "zustand";
import { createAccountClient } from "../auth";
import { listenForOwnWrites, tellOtherTabs } from "../platform/changes";
import { requestPersistentStorage } from "../platform/storageFacts";
import type { Repository, SyncState } from "../storage";
import { createSyncCall } from "../sync/call";
import { browserLock, createSyncService, type SyncService, type SyncStatus } from "../sync/service";
import { signInStartDone, signInStartSession } from "./signInStart";
import { reload, reloadSync, useApp } from "./store";

/** This tab's own view of the sync: whether one runs, and how the last one ended. What is stored is in `useApp`'s `sync`. */
export const useSyncStatus = create<SyncStatus>(() => ({ running: false }));

/** The same, for a screen. Since this tab found the account full, another tab or a deletion can have cleared all that waited, or another tab can have moved this device to another account. */
export function useShownSyncStatus(): SyncStatus {
  const status = useSyncStatus();
  const waiting = useApp((state) => state.sync?.waiting);
  const accountId = useApp((state) => state.sync?.state?.accountId);
  return status.outcome === "full" && (waiting === 0 || status.fullAccount !== accountId) ? { running: status.running } : status;
}

let service: SyncService | undefined;

/**
 * One full read at a time, and one more when records changed during it: a first sync brings many
 * pages, and reading everything after each would take longer than the sync.
 */
function createReader(): () => void {
  let reading = false;
  let again = false;
  const read = async () => {
    reading = true;
    do {
      again = false;
      tellOtherTabs();
      await reload();
    } while (again);
    reading = false;
  };
  return () => {
    if (reading) again = true;
    else void read();
  };
}

/** Starts watching for reasons to sync, once the repository is open. Returns how to stop. */
export function startSync(store: Repository["sync"]): () => void {
  if (Capacitor.isNativePlatform()) return () => undefined;
  const session = createAccountClient().session;
  const current = createSyncService({
    store,
    call: createSyncCall(),
    session,
    exclusive: browserLock,
    changed: createReader(),
    progress: () => { void reloadSync(); },
    onStatus: (status) => useSyncStatus.setState(status, true),
    visible: () => document.visibilityState === "visible",
  });
  service = current;
  const onVisibility = () => {
    if (document.visibilityState === "visible") current.returned();
    else current.leaving();
  };
  const onOnline = () => current.returned();
  const stopListening = listenForOwnWrites(() => current.written());
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("online", onOnline);
  let stopped = false;
  /** Back from a sign-in: this device syncs with that account from now on, unless it last synced with another. Then the Account screen asks. */
  const startSignedIn = async (sessionId: string) => {
    // From the first moment, so that first run holds its form until the account's settings are here or do not come.
    useSyncStatus.setState({ running: true }, true);
    const signedIn = await session();
    if (stopped) return;
    if (signedIn.ok && signedIn.value.signedIn && signedIn.value.sessionId === sessionId) await beginSync(signedIn.value.accountId);
    else {
      useSyncStatus.setState({ running: false }, true);
      current.returned();
    }
    if (!stopped) signInStartDone();
  };
  const returned = signInStartSession();
  if (returned !== undefined) void startSignedIn(returned);
  else current.returned();
  return () => {
    stopped = true;
    stopListening();
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("online", onOnline);
    current.close();
    if (service === current) service = undefined;
  };
}

/**
 * The diver chose to sync this device with this account, by signing in or by the button on a screen. `from`: though it last synced with another, as sync's state on the screen that asked said.
 * It also asks the browser to keep this site's storage, for what has not synced yet and the names
 * that never do. The sync does not wait for the answer or depend on it. Returns sync's
 * state after it, whichever account that names.
 */
export async function beginSync(accountId: string, from?: SyncState): Promise<SyncState | undefined> {
  // First, while a press still counts: a browser may show its question only then.
  void requestPersistentStorage();
  await service?.begin(accountId, from);
  await reloadSync();
  return useApp.getState().sync?.state;
}

/** Syncs now. Does nothing on a device that never started. */
export async function syncNow(): Promise<void> {
  await service?.now();
}

/** Syncs after something about the account changed. Shows nothing of it unless it does not go through. */
export async function checkSync(): Promise<void> {
  await service?.check();
}

/** Whether this device syncs, so that a deletion here reaches the diver's other devices too. */
export function useSyncs(): boolean {
  return useApp((state) => state.sync?.state !== undefined);
}
