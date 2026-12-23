/**
 * When this tab syncs (documentation/sync.md section 9.6). Nothing starts until the diver has
 * started syncing on this device: until then storage names no account, and no request is made.
 * From then on it syncs when the app opens, after a write, when the app comes back into view or
 * online, every REGULAR_MS in view, and when asked. One tab at a time: the others find the lock
 * taken and try again. The caller supplies the lock, the account's session, and what to do when
 * records change, so this file touches neither the browser nor app state.
 */
import type { AccountClient, AccountFailure } from "../auth";
import type { Repository, StorageError, SyncState } from "../storage";
import type { SyncCall } from "./call";
import { runSync, type SyncResult } from "./run";

/** How the last sync ended. `failed`: the browser refused the lock, or the work broke off. `other-account` and `stamp-reused` wait for the diver; the rest go on by themselves. */
export type SyncOutcome = SyncResult["kind"] | "failed";

export interface SyncStatus {
  /** A sync the diver asked for, or the first one, is under way. The regular ones are too frequent to show. */
  readonly running: boolean;
  readonly outcome?: SyncOutcome;
  /** With `full`: the account that was. Another tab can have moved this device to one with room. */
  readonly fullAccount?: string;
  readonly storageError?: StorageError;
}

/** Runs the work while no other tab syncs. `wait`: until it can, else `busy` at once when another tab does. */
export type Exclusive = <T>(work: () => Promise<T>, wait: boolean) => Promise<T | "busy">;

export interface SyncServiceOptions {
  readonly store: Repository["sync"];
  readonly call: SyncCall;
  readonly session: AccountClient["session"];
  readonly exclusive: Exclusive;
  /** Stored records changed: this tab and the others read again. */
  readonly changed: () => void;
  /** What waits or is held may have changed, records or not. */
  readonly progress: () => void;
  readonly onStatus: (status: SyncStatus) => void;
  /** Whether the diver can see the app. The regular sync waits until they can. */
  readonly visible: () => boolean;
}

export interface SyncService {
  /** The diver chose to sync this device with this account, and with `from`, to leave the last one: sync's state as the screen that asked showed it. */
  begin(accountId: string, from?: SyncState): Promise<void>;
  /** Syncs now, for example because the diver asked. Does nothing on a device that never started. */
  now(): Promise<void>;
  /** The diver changed something about the account. Syncs without showing it, and says so when the account is gone. */
  check(): Promise<void>;
  /** This tab wrote something. Syncs shortly, if anything waits to be sent. */
  written(): void;
  /** The app opened or came into view, or the device came online. */
  returned(): void;
  /** The app is going out of view: what waits goes now, since a timer may not run there. */
  leaving(): void;
  /** Ends for good: no timer is left, and a sync under way stops after its call. */
  close(): void;
}

export const AFTER_WRITE_MS = 1_000;
/** The same in every Barefoot app: they share one Cloudflare account and its daily number of requests. */
export const REGULAR_MS = 60_000;
export const BUSY_MS = 5_000;
export const FIRST_RETRY_MS = 30_000;
/** The longest wait after failures, and the wait while the account is full. */
export const LONGEST_WAIT_MS = 5 * 60_000;
/** A return to the app this soon after a finished sync asks for no other: coming into view and online can arrive together. */
export const FRESH_MS = 2_000;

/** Endings that only the diver, or a return to the app, gets past. */
const WAITS_FOR_DIVER: readonly SyncOutcome[] = ["signed-out", "off", "other-account", "stamp-reused"];
/** Endings a later try gets past by itself, so what the diver agreed to still stands. */
const AGREED_WHILE: readonly SyncOutcome[] = ["offline", "server", "rate-limited", "storage", "failed"];

/**
 * `replace`: to leave `from`, sync's state when the diver said so, and no other. Its count of answers
 * goes on when the device moves between accounts, so a move away and back since then is another one.
 */
type Consent = { readonly accountId: string; readonly replace: false } | { readonly accountId: string; readonly replace: true; readonly from: SyncState };
/** Why a sync is tried: something was written, the regular time or a return came, or the diver asked. */
type Reason = "written" | "regular" | "asked";

function outcomeOf(failure: AccountFailure): "off" | "signed-out" | "offline" | "rate-limited" | "server" {
  if (failure === "unavailable") return "off";
  return failure === "signed-out" || failure === "offline" || failure === "rate-limited" ? failure : "server";
}

function stillAt(from: SyncState, state: SyncState | undefined): boolean {
  return state !== undefined && from.accountId === state.accountId && from.answers === state.answers;
}

export function createSyncService(options: SyncServiceOptions): SyncService {
  const { store, call, session, exclusive, changed, progress, onStatus, visible } = options;
  // One for what was written and one for the regular sync, so that neither puts the other off.
  const timers = new Map<Reason, ReturnType<typeof setTimeout>>();
  let current: Promise<void> | undefined;
  let writtenMeanwhile = false;
  let failures = 0;
  const passed = { deletions: 0 };
  let finishedAt = Number.NEGATIVE_INFINITY;
  /** When the regular sync is due. Undefined when only the diver, or a return to the app, starts the next. */
  let nextRegularAt: number | undefined;
  let closed = false;
  /** The account changed: the sync under way ends after its call, and one that looks at the session follows. */
  let interrupted = false;
  let status: SyncStatus = { running: false };
  /**
   * The account the diver agreed to start with, while no call could begin, as when the server did not
   * answer. Never an answer to leave another account: that one is good for a single try, since another
   * tab can move this device again before the next.
   */
  let agreed: Consent & { readonly replace: false } | undefined;
  /**
   * The last sync went through, so the next one that nobody asked for and that has nothing to send
   * takes the account from sync's state and leaves out the look at the session: the server checks the
   * account of every call. Records go out only after a look (`looked`), since the diver can have signed
   * out, and held changes are tried again only after one, since they can become records to send.
   */
  let accountConfirmed = false;
  /** The account that was full, and until when no sync but one the diver asks for tries it again. */
  let full: { readonly accountId: string; readonly until: number } | undefined;
  /** Syncs the diver asked for that wait for the one under way. It reads as running until theirs has had its turn. */
  let asking = 0;

  function report(next: SyncStatus): void {
    status = asking > 0 ? { ...next, running: true } : next;
    onStatus(status);
  }

  function cancel(reason: Reason): void {
    clearTimeout(timers.get(reason));
    timers.delete(reason);
  }

  function schedule(ms: number, reason: "written" | "regular"): void {
    if (closed) return;
    // Writing on does not put off what an earlier write waits for. The regular time counts from the last sync.
    if (reason === "written" && timers.has(reason)) return;
    cancel(reason);
    timers.set(reason, setTimeout(() => { timers.delete(reason); void attempt(reason); }, ms));
  }

  /**
   * Whether a write is left to what is planned already: the diver has to do something first, or the
   * last try failed and the next one, which sends this too, has its time. Whether a full account
   * is still the one to sync with is stored, so `accountFor` looks at that.
   */
  function writesWait(): boolean {
    return (status.outcome !== undefined && WAITS_FOR_DIVER.includes(status.outcome)) || (status.outcome !== "full" && failures > 0 && nextRegularAt !== undefined && Date.now() < nextRegularAt);
  }

  function regularIn(ms: number): void {
    nextRegularAt = Date.now() + ms;
    schedule(ms, "regular");
  }

  /** The account to sync with, or why not. Undefined when there is nothing to do and nothing to say. */
  async function accountFor(reason: Reason, consent: Consent | undefined, again: boolean): Promise<{ readonly accountId: string; readonly shown: boolean; readonly looked: boolean } | SyncStatus | "not-started" | undefined> {
    const overview = await store.overview();
    if (!overview.ok) return { running: false, outcome: "storage", storageError: overview.error };
    const { state, waiting, held } = overview.value;
    if (state === undefined && consent === undefined) return "not-started";
    if (!again && reason === "written" && waiting === 0 && state?.step === "push") return undefined;
    if (!again && reason === "regular" && !visible() && waiting === 0) return undefined;
    // It would send the same batch again to be refused.
    if (reason !== "asked" && full !== undefined && state?.accountId === full.accountId && Date.now() < full.until) {
      nextRegularAt = full.until;
      return undefined;
    }
    const shown = reason === "asked" || state?.step !== "push";
    if (accountConfirmed && waiting === 0 && held.length === 0 && !shown && state !== undefined && consent === undefined) return { accountId: state.accountId, shown, looked: false };
    const signedIn = await session();
    if (!signedIn.ok) return { running: false, outcome: outcomeOf(signedIn.failure) };
    if (!signedIn.value.signedIn) return { running: false, outcome: "signed-out" };
    const { accountId } = signedIn.value;
    // What the diver agreed to was said of one account. Another tab may have signed in to another since.
    if (consent !== undefined && consent.accountId !== accountId) return { running: false, outcome: "account-changed" };
    if (state !== undefined && state.accountId !== accountId && !(consent?.replace === true && stillAt(consent.from, state))) return { running: false, outcome: "other-account" };
    return { accountId, shown, looked: true };
  }

  /** Before the first batch with records in a sync that began without a look: what was written since, for one. */
  function lookingFirst(accountId: string): SyncCall {
    let looked = false;
    return async (batch) => {
      if (!looked && batch.changes.length > 0) {
        const signedIn = await session();
        if (!signedIn.ok) return { kind: outcomeOf(signedIn.failure) };
        if (!signedIn.value.signedIn) return { kind: "signed-out" };
        if (signedIn.value.accountId !== accountId) return { kind: "account-changed" };
        looked = true;
      }
      return call(batch);
    };
  }

  /** `again`: the last call of this sync found another account, so the session is looked at now. */
  async function sync(reason: Reason, given: Consent | undefined, again = false): Promise<void> {
    const before = status;
    if (given !== undefined) agreed = given.replace ? undefined : given;
    const consent = given ?? agreed;
    const account = await accountFor(reason, consent, again);
    if (closed) return;
    if ((account === "not-started" || account === undefined) && status.running) report({ ...status, running: false });
    if (account === "not-started") {
      // Whatever was planned was for a sync that never began.
      nextRegularAt = undefined;
      return;
    }
    if (account === undefined) {
      // Out of view only a time still ahead is kept: past it, the return to the app starts the next.
      if (nextRegularAt !== undefined && (visible() || Date.now() < nextRegularAt)) schedule(Math.max(0, nextRegularAt - Date.now()), "regular");
      return;
    }
    let ended: SyncStatus;
    if ("accountId" in account) {
      if (account.shown) report({ ...before, running: true });
      const result = await exclusive(
        // Another tab can have moved this device while this one waited for its turn, so storage compares again.
        () => runSync({ store, call: account.looked ? call : lookingFirst(account.accountId), accountId: account.accountId, replace: consent?.replace === true ? consent.from : false, passed, changed, progress, stopped: () => closed || interrupted }),
        reason === "asked",
      ).catch(() => ({ kind: "failed" as const }));
      if (result === "busy") {
        // The other tab sends what waits here too, unless it had passed that point.
        if (!closed && status.running) report({ ...before, running: false });
        schedule(BUSY_MS, "written");
        regularIn(REGULAR_MS);
        return;
      }
      accountConfirmed = result.kind === "done";
      full = result.kind === "full" ? { accountId: account.accountId, until: Date.now() + LONGEST_WAIT_MS } : undefined;
      // Once a sync began, sync's state says which account the diver agreed to.
      if (result.kind !== "storage" && result.kind !== "failed") agreed = undefined;
      // The session says whether to ask the diver about another account. Once: the next one waits as after any failure.
      if (result.kind === "account-changed" && !again && !closed) return sync(reason, undefined, true);
      ended = { running: false, outcome: result.kind, ...(result.kind === "storage" ? { storageError: result.error } : {}), ...(result.kind === "full" ? { fullAccount: account.accountId } : {}) };
    } else {
      accountConfirmed = false;
      ended = account;
    }
    // A refusal, or another account, is the diver's to answer.
    if (ended.outcome === undefined || !AGREED_WHILE.includes(ended.outcome)) agreed = undefined;
    if (closed) return;
    report(ended);
    progress();
    settle(ended.outcome);
  }

  /** When to try again by itself, by how this one ended. */
  function settle(outcome: SyncOutcome | undefined): void {
    switch (outcome) {
      case "done":
        failures = 0;
        finishedAt = Date.now();
        regularIn(REGULAR_MS);
        return;
      case "stopped":
        // The look at the session follows, and may find nothing to do out of view.
        regularIn(REGULAR_MS);
        return;
      case "full":
        // Each write would send the same batch again to be refused, so they wait for the regular time.
        cancel("written");
        failures = 1;
        regularIn(LONGEST_WAIT_MS);
        return;
      case "offline":
      case "server":
      case "rate-limited":
      case "storage":
      case "failed":
      case "account-changed":
        // A write during this try planned one of its own, which would pass over the wait.
        cancel("written");
        regularIn(Math.min(FIRST_RETRY_MS * 2 ** failures, LONGEST_WAIT_MS));
        failures += 1;
        return;
      default:
        // Signed out, switched off, or a question for the diver: a timer would only ask again.
        cancel("written");
        nextRegularAt = undefined;
        return;
    }
  }

  async function attempt(reason: Reason, consent?: Consent): Promise<void> {
    if (closed) return;
    if (current !== undefined) {
      if (reason === "written") {
        writtenMeanwhile = true;
        return current;
      }
      if (reason === "asked") {
        asking += 1;
        if (!status.running) report(status);
      }
      await current;
      if (reason === "asked") asking -= 1;
      // The one that ran did what the regular one would; what the diver asked for runs after it.
      if (reason === "regular") return;
      return attempt(reason, consent);
    }
    cancel("regular");
    cancel("written");
    const run = sync(reason, consent).finally(() => {
      current = undefined;
      if (writtenMeanwhile && !writesWait()) schedule(AFTER_WRITE_MS, "written");
      writtenMeanwhile = false;
    });
    current = run;
    return run;
  }

  return {
    begin: (accountId, from) => attempt("asked", from === undefined ? { accountId, replace: false } : { accountId, replace: true, from }),
    now: () => attempt("asked"),
    async check() {
      interrupted = true;
      while (current !== undefined) await current;
      interrupted = false;
      accountConfirmed = false;
      return attempt("regular");
    },
    written() {
      if (!writesWait()) schedule(AFTER_WRITE_MS, "written");
    },
    returned() {
      if (current !== undefined) {
        // One that began without a connection, or before the device slept, can still fail. Then it goes again at once.
        void current.then(() => { if (status.outcome === "offline") void attempt("regular"); });
      } else if (Date.now() - finishedAt >= FRESH_MS) void attempt("regular");
      else if (!writesWait()) schedule(AFTER_WRITE_MS, "written");
    },
    leaving() {
      if (!timers.has("written")) return;
      void attempt("written");
    },
    close() {
      closed = true;
      cancel("regular");
      cancel("written");
    },
  };
}

const LOCK = "choptima-sync";

/** The browser's lock across its tabs. Without one, each call still applies its page whole or not at all. */
export const browserLock: Exclusive = async (work, wait) => {
  const locks = typeof navigator === "undefined" ? undefined : (navigator as { readonly locks?: LockManager }).locks;
  if (locks === undefined) return work();
  return locks.request(LOCK, wait ? {} : { ifAvailable: true }, async (lock) => (lock === null ? ("busy" as const) : work())) as Promise<Awaited<ReturnType<typeof work>> | "busy">;
};
