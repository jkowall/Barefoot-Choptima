import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountClient } from "../auth";
import type { HeldChange, SyncState } from "../storage";
import type { Batch, Replace } from "../storage/sync";
import type { CallResult } from "./call";
import { AFTER_WRITE_MS, BUSY_MS, FIRST_RETRY_MS, FRESH_MS, LONGEST_WAIT_MS, REGULAR_MS, createSyncService, type Exclusive, type SyncStatus } from "./service";

/** When a tab syncs. What a sync does is tested against the Worker in worker/devices.test.ts. */

const ok = <T>(value: T) => Promise.resolve({ ok: true as const, value });

function setUp(options: { readonly state?: SyncState; readonly account?: string } = {}) {
  const world = {
    state: options.state,
    waiting: 0,
    held: [] as HeldChange[],
    /** Runs when held changes are tried again. */
    beforeRetry: () => undefined as void,
    /** Undefined when signed out. */
    account: "account" in options ? options.account : "a-1",
    session: undefined as Awaited<ReturnType<AccountClient["session"]>> | undefined,
    sessions: 0,
    /** Runs while the session is looked at. */
    beforeSession: () => undefined as void,
    calls: [] as Batch[],
    answer: (): Promise<CallResult> => Promise.resolve({ kind: "page", page: { accepted: 0, cursor: 1, more: false, changes: [] } }),
    lockedElsewhere: false,
    lockRefused: false,
    /** Runs while a batch is read. */
    beforeBatch: () => undefined as void,
    /** Runs once a sync has the lock. */
    beforeWork: () => undefined as void,
    /** Runs just before the transaction that names the account. */
    beforeBegin: () => undefined as void,
    visible: true,
    statuses: [] as SyncStatus[],
  };
  const batch = () => ({ accountId: world.state?.accountId ?? "", deviceId: "d", cursor: 0, answers: 0, changes: [] as Batch["changes"] });
  const store = {
    overview: () => ok({ ...(world.state === undefined ? {} : { state: world.state }), waiting: world.waiting, held: world.held, seconds: [], unsent: [], notices: [] }),
    beginAccount: (accountId: string, replace: Replace) => {
      world.beforeBegin();
      const allowed = typeof replace === "object" ? replace.accountId === world.state?.accountId && replace.answers === world.state.answers : replace;
      if (world.state !== undefined && world.state.accountId !== accountId && !allowed) return ok("other-account" as const);
      if (world.state?.accountId !== accountId) world.state = { accountId, cursor: 0, step: "pull", answers: 0 };
      return ok("ready" as const);
    },
    retryHeld: () => (world.beforeRetry(), ok(0)),
    nextBatch: (_: string, sending = "all") => (world.beforeBatch(), ok({ ...batch(), changes: world.waiting > 0 && sending === "all" ? [{ kind: "settings" as const, id: "s", hlc: "1", deleted: false, body: "{}" }] : [] })),
    applyPage: (sent: Batch) => { if (sent.changes.length > 0) world.waiting = 0; return ok({ kind: "unchanged" as const, ended: true }); },
    fillOutbox: () => ok("filled" as const),
  };
  const exclusive: Exclusive = (work, wait) => (world.lockRefused ? Promise.reject(new Error("refused")) : world.lockedElsewhere && !wait ? Promise.resolve("busy" as const) : (world.beforeWork(), work()));
  const service = createSyncService({
    store: store as never,
    call: (sent) => { world.calls.push(sent); return world.answer(); },
    session: () => {
      world.sessions += 1;
      world.beforeSession();
      if (world.session !== undefined) return Promise.resolve(world.session);
      return ok(world.account === undefined ? { signedIn: false } : { signedIn: true, sessionId: "s", accountId: world.account, confirmed: true, providers: [] });
    },
    exclusive,
    changed: () => undefined,
    progress: () => undefined,
    onStatus: (status) => world.statuses.push(status),
    visible: () => world.visible,
  });
  return { world, service };
}

const synced: SyncState = { accountId: "a-1", cursor: 1, step: "push", answers: 1 };
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe("when this tab syncs", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("makes no request on a device that never started syncing, whatever happens there", async () => {
    const { world, service } = setUp();
    await service.now();
    service.written();
    service.returned();
    await pass(2 * REGULAR_MS);
    expect(world.sessions).toBe(0);
    expect(world.calls).toEqual([]);
    expect(world.statuses).toEqual([]);
  });

  it("waits a few minutes when the account is full, whatever is written, unless the diver asks", async () => {
    const { world, service } = setUp();
    world.state = synced;
    const page = world.answer;
    world.answer = () => (world.calls.at(-1)?.changes.length === 0 ? page() : Promise.resolve({ kind: "full" }));
    world.waiting = 1;
    await service.now();
    expect(world.statuses.at(-1)).toEqual({ running: false, outcome: "full", fullAccount: "a-1" });
    // One call with everything, one with deletions alone.
    expect(world.calls).toHaveLength(2);
    service.written();
    await pass(LONGEST_WAIT_MS - 1);
    expect(world.calls).toHaveLength(2);
    await pass(1);
    expect(world.calls).toHaveLength(4);
    // Coming back to the app does not bring it forward, and the time still stands.
    service.returned();
    await pass(0);
    expect(world.calls).toHaveLength(4);
    await pass(LONGEST_WAIT_MS);
    expect(world.calls).toHaveLength(6);
    await service.now();
    expect(world.calls).toHaveLength(8);
    service.close();
  });

  it("starts for the account the diver saw, and then goes on every minute", async () => {
    const { world, service } = setUp();
    await service.begin("a-1");
    expect(world.statuses.at(-1)).toEqual({ running: false, outcome: "done" });
    expect(world.calls).toHaveLength(1);
    await pass(REGULAR_MS);
    expect(world.calls).toHaveLength(2);
  });

  it("does not start when another tab signed in to another account since", async () => {
    const { world, service } = setUp({ account: "a-2" });
    await service.begin("a-1");
    expect(world.calls).toEqual([]);
    expect(world.state).toBeUndefined();
    expect(world.statuses.at(-1)?.outcome).toBe("account-changed");
  });

  it("asks before it goes on with another account, and makes no call until the diver chose", async () => {
    const { world, service } = setUp({ state: synced, account: "a-2" });
    await service.now();
    await pass(2 * REGULAR_MS);
    expect(world.calls).toEqual([]);
    expect(world.statuses.at(-1)?.outcome).toBe("other-account");
    await service.begin("a-2", synced);
    expect(world.calls.map((sent) => sent.accountId)).toEqual(["a-2"]);
  });

  it("sends a write a second later, once for several, and asks nothing when none waits", async () => {
    const { world, service } = setUp({ state: synced });
    await service.now();
    const before = world.sessions;
    service.written();
    await pass(AFTER_WRITE_MS);
    expect(world.sessions).toBe(before);
    world.waiting = 2;
    service.written();
    await pass(AFTER_WRITE_MS / 2);
    service.written();
    await pass(AFTER_WRITE_MS / 2);
    expect(world.calls).toHaveLength(2);
    // Writes with nothing to send, such as typed values, never put the regular sync off.
    for (let step = 0; step < 9; step += 1) {
      service.written();
      await pass(REGULAR_MS / 10);
    }
    expect(world.calls).toHaveLength(2);
    await pass(REGULAR_MS);
    expect(world.calls).toHaveLength(3);
  });

  it("shows a sync only when the diver asked or the first one is not finished, and looks at the session before each", async () => {
    const { world, service } = setUp({ state: synced });
    await service.now();
    expect(world.statuses).toEqual([{ running: true }, { running: false, outcome: "done" }]);
    expect(world.sessions).toBe(1);
    await pass(3 * REGULAR_MS);
    expect(world.sessions).toBe(4);
    world.waiting = 1;
    service.written();
    await pass(AFTER_WRITE_MS);
    expect(world.calls).toHaveLength(5);
    expect(world.sessions).toBe(5);
    expect(world.statuses.filter(({ running }) => running)).toHaveLength(1);
    world.state = { ...synced, step: "pull" };
    await pass(REGULAR_MS);
    expect(world.sessions).toBe(6);
    expect(world.statuses.filter(({ running }) => running)).toHaveLength(2);
    service.close();
  });

  it("shows at once that the diver asked while a regular sync is under way", async () => {
    const { world, service } = setUp({ state: synced });
    await service.now();
    const page = world.answer;
    let answer: () => void = () => undefined;
    world.answer = () => new Promise((resolve) => { answer = () => { world.answer = page; void page().then(resolve); }; });
    await pass(REGULAR_MS);
    expect(world.statuses.at(-1)?.running).toBe(false);
    const asked = service.now();
    expect(world.statuses.at(-1)?.running).toBe(true);
    const from = world.statuses.length;
    answer();
    await asked;
    expect(world.calls).toHaveLength(3);
    // Never in between, when the regular one ended and theirs had not begun.
    expect(world.statuses.slice(from, -1).every(({ running }) => running)).toBe(true);
    expect(world.statuses.at(-1)).toEqual({ running: false, outcome: "done" });
    service.close();
  });

  it("asks the diver at once when the server finds another account signed in", async () => {
    const { world, service } = setUp({ state: synced });
    await service.now();
    world.answer = () => { world.account = "a-2"; return Promise.resolve({ kind: "account-changed" }); };
    await pass(REGULAR_MS);
    expect(world.calls).toHaveLength(2);
    expect(world.sessions).toBe(3);
    expect(world.statuses.at(-1)).toEqual({ running: false, outcome: "other-account" });
    await pass(4 * LONGEST_WAIT_MS);
    expect(world.calls).toHaveLength(2);
  });

  it("looks at the session once more when the account changed during the very first call", async () => {
    const { world, service } = setUp({ state: synced });
    world.answer = () => { world.account = "a-2"; return Promise.resolve({ kind: "account-changed" }); };
    await service.now();
    expect(world.sessions).toBe(2);
    expect(world.statuses.at(-1)).toEqual({ running: false, outcome: "other-account" });
    // A server that goes on saying so is asked again no faster than after any failure.
    world.answer = () => { world.account = "a-1"; return Promise.resolve({ kind: "account-changed" }); };
    world.account = "a-1";
    const before = world.calls.length;
    await service.now();
    expect(world.calls).toHaveLength(before + 2);
    expect(world.statuses.at(-1)).toEqual({ running: false, outcome: "account-changed" });
    await pass(FIRST_RETRY_MS - 1);
    expect(world.calls).toHaveLength(before + 2);
    service.close();
  });

  it("never uses an answer to add the records to another account twice, whatever other tabs did since", async () => {
    const { world, service } = setUp({ state: synced, account: "a-2" });
    const page = world.answer;
    // The server finds a-1 signed in again, and the look at the session gets no answer.
    world.answer = () => { world.session = { ok: false, failure: "refused" }; return Promise.resolve({ kind: "account-changed" }); };
    await service.begin("a-2", synced);
    expect(world.state?.accountId).toBe("a-2");
    expect(world.calls).toHaveLength(1);
    // Another tab moved this device back to a-1, and then a-2 signed in.
    world.state = synced;
    world.session = undefined;
    world.answer = page;
    service.returned();
    await pass(0);
    expect(world.state.accountId).toBe("a-1");
    expect(world.calls).toHaveLength(1);
    expect(world.statuses.at(-1)).toEqual({ running: false, outcome: "other-account" });
    service.close();
  });

  it("does not hold a write for the account that was full once this device syncs with another", async () => {
    const { world, service } = setUp({ state: synced });
    const page = world.answer;
    world.answer = () => (world.calls.at(-1)?.changes.length === 0 ? page() : Promise.resolve({ kind: "full" }));
    world.waiting = 1;
    await service.now();
    world.state = { ...synced, accountId: "a-2" };
    world.account = "a-2";
    world.answer = page;
    const before = world.calls.length;
    service.written();
    await pass(AFTER_WRITE_MS);
    expect(world.calls).toHaveLength(before + 1);
    expect(world.calls.at(-1)?.accountId).toBe("a-2");
    expect(world.statuses.at(-1)).toEqual({ running: false, outcome: "done" });
    service.close();
  });

  it("uses an answer to leave an account for one try, and only for the account it was said of", async () => {
    const { world, service } = setUp({ state: synced, account: "a-2" });
    // Neither a refused lock nor a session without an answer lets a later try use it.
    world.lockRefused = true;
    await service.begin("a-2", synced);
    world.lockRefused = false;
    await pass(FIRST_RETRY_MS);
    expect(world.statuses.at(-1)?.outcome).toBe("other-account");
    world.session = { ok: false, failure: "offline" };
    await service.begin("a-2", synced);
    world.session = undefined;
    await pass(2 * FIRST_RETRY_MS);
    expect(world.statuses.at(-1)?.outcome).toBe("other-account");
    // Another tab moves the device away and back at the last moment.
    world.beforeBegin = () => { world.state = { ...synced, answers: 5 }; };
    await service.begin("a-2", synced);
    world.beforeBegin = () => undefined;
    expect(world.statuses.at(-1)?.outcome).toBe("other-account");
    expect(world.state?.accountId).toBe("a-1");
    // Another tab moves the device to a third account while this one waits for the lock.
    world.beforeWork = () => { world.state = { ...synced, accountId: "a-3" }; };
    await service.begin("a-2", world.state ?? synced);
    expect(world.statuses.at(-1)?.outcome).toBe("other-account");
    expect(world.state?.accountId).toBe("a-3");
    expect(world.calls).toEqual([]);
    service.close();
  });

  it("sends no further batch once the diver changed something about the account", async () => {
    const { world, service } = setUp({ state: synced });
    await service.now();
    const page = world.answer;
    let answer: () => void = () => undefined;
    world.answer = () => new Promise((resolve) => { answer = () => void page().then(resolve); });
    await pass(REGULAR_MS);
    // Written while the call is out, so there is more to send after its answer.
    world.waiting = 1;
    world.account = undefined;
    const checked = service.check();
    answer();
    await checked;
    expect(world.calls).toHaveLength(2);
    expect(world.statuses.at(-1)).toEqual({ running: false, outcome: "signed-out" });
  });

  it("sends nothing of a batch that was being read when the account changed, and keeps its regular time out of view", async () => {
    const { world, service } = setUp({ state: synced });
    await service.now();
    let checked: Promise<void> | undefined;
    world.beforeBatch = () => { world.beforeBatch = () => undefined; world.visible = false; checked = service.check(); };
    await pass(REGULAR_MS);
    await checked;
    expect(world.calls).toHaveLength(1);
    world.visible = true;
    await pass(REGULAR_MS);
    expect(world.calls).toHaveLength(2);
    service.close();
  });

  it("sends no record once the session is gone, though the last sync went through", async () => {
    const { world, service } = setUp({ state: synced });
    await service.now();
    world.account = undefined;
    world.waiting = 1;
    service.written();
    await pass(AFTER_WRITE_MS);
    expect(world.calls).toHaveLength(1);
    expect(world.statuses.at(-1)).toEqual({ running: false, outcome: "signed-out" });
  });

  it("tries no held change and sends nothing once the session is gone", async () => {
    const { world, service } = setUp({ state: synced });
    await service.now();
    let retries = 0;
    world.beforeRetry = () => { retries += 1; world.waiting = 1; };
    world.account = undefined;
    await pass(REGULAR_MS);
    expect(retries).toBe(0);
    expect(world.calls).toHaveLength(1);
    expect(world.statuses.at(-1)).toEqual({ running: false, outcome: "signed-out" });
  });

  it("tries no held change and sends nothing when the diver signs out while the session is looked at", async () => {
    const { world, service } = setUp({ state: synced });
    await service.now();
    let retries = 0;
    world.beforeRetry = () => { retries += 1; };
    world.waiting = 1;
    let checked: Promise<void> | undefined;
    // The first look still reads the old session, and answers after the sign-out. The second finds it gone.
    world.beforeSession = () => { checked = service.check(); world.beforeSession = () => { world.account = undefined; }; };
    service.written();
    await pass(AFTER_WRITE_MS);
    await checked;
    expect(world.statuses.at(-1)).toEqual({ running: false, outcome: "signed-out" });
    expect(retries).toBe(0);
    expect(world.calls).toHaveLength(1);
  });

  it("looks at the session after an account change, also when a sync was under way", async () => {
    const { world, service } = setUp({ state: synced });
    await service.now();
    const page = world.answer;
    let answer: () => void = () => undefined;
    world.answer = () => new Promise((resolve) => { answer = () => void page().then(resolve); });
    await pass(REGULAR_MS);
    world.account = undefined;
    const checked = service.check();
    answer();
    await checked;
    // The one under way, and none after the sign-out.
    expect(world.calls).toHaveLength(2);
    expect(world.statuses.at(-1)).toEqual({ running: false, outcome: "signed-out" });
  });

  it("keeps the wait of a full account through a write and a hidden tab, and tries soon after another tab had the turn", async () => {
    const { world, service } = setUp({ state: synced });
    const page = world.answer;
    world.answer = () => (world.calls.at(-1)?.changes.length === 0 ? page() : Promise.resolve({ kind: "full" }));
    world.waiting = 1;
    await service.now();
    service.written();
    world.visible = false;
    service.leaving();
    await pass(LONGEST_WAIT_MS - 1);
    expect(world.calls).toHaveLength(2);
    world.lockedElsewhere = true;
    await pass(1);
    expect(world.calls).toHaveLength(2);
    world.lockedElsewhere = false;
    await pass(BUSY_MS);
    expect(world.calls).toHaveLength(4);
    service.close();
  });

  it("ends as a failure, and tries again, when the browser refuses the lock", async () => {
    const { world, service } = setUp({ state: synced });
    world.lockRefused = true;
    await service.now();
    expect(world.statuses.at(-1)).toEqual({ running: false, outcome: "failed" });
    world.lockRefused = false;
    await pass(FIRST_RETRY_MS);
    expect(world.calls).toHaveLength(1);
    expect(world.statuses.at(-1)).toEqual({ running: false, outcome: "done" });
    service.close();
  });

  it("goes again at once when the device comes online during a try that fails", async () => {
    const { world, service } = setUp({ state: synced });
    const page = world.answer;
    let fail: () => void = () => undefined;
    world.answer = () => new Promise((resolve) => { fail = () => { world.answer = page; resolve({ kind: "offline" }); }; });
    const running = service.now();
    await pass(0);
    service.returned();
    fail();
    await running;
    await pass(0);
    expect(world.calls).toHaveLength(2);
    expect(world.statuses.at(-1)).toEqual({ running: false, outcome: "done" });
    service.close();
  });

  it("sends a write made during a sync after it", async () => {
    const { world, service } = setUp({ state: synced });
    const first = world.answer;
    world.answer = async () => {
      world.answer = first;
      service.written();
      await pass(AFTER_WRITE_MS);
      return first();
    };
    await service.now();
    world.waiting = 1;
    await pass(AFTER_WRITE_MS);
    expect(world.calls).toHaveLength(2);
  });

  it("sends what waits at once when the app goes out of view, and holds the regular sync until it is back", async () => {
    const { world, service } = setUp({ state: synced });
    await service.now();
    world.waiting = 1;
    service.written();
    world.visible = false;
    service.leaving();
    await pass(0);
    expect(world.calls).toHaveLength(2);
    await pass(3 * REGULAR_MS);
    expect(world.calls).toHaveLength(2);
    world.visible = true;
    service.returned();
    await pass(0);
    expect(world.calls).toHaveLength(3);
    // Straight back again: it is fresh.
    service.returned();
    await pass(FRESH_MS / 2);
    expect(world.calls).toHaveLength(3);
  });

  it("tries again after a failure, each time later, up to five minutes", async () => {
    const { world, service } = setUp({ state: synced });
    world.answer = () => Promise.resolve({ kind: "offline" });
    await service.now();
    for (const [wait, calls] of [[FIRST_RETRY_MS, 2], [2 * FIRST_RETRY_MS, 3], [4 * FIRST_RETRY_MS, 4], [8 * FIRST_RETRY_MS, 5], [LONGEST_WAIT_MS, 6], [LONGEST_WAIT_MS, 7]] as const) {
      await pass(wait - 1);
      expect(world.calls).toHaveLength(calls - 1);
      await pass(1);
      expect(world.calls).toHaveLength(calls);
    }
    // The diver need not wait.
    await service.now();
    expect(world.calls).toHaveLength(8);
  });

  it.each(["signed-out", "off"] as const)("does not go on asking by itself once %s, until the app is opened again", async (kind) => {
    const { world, service } = setUp({ state: synced });
    world.answer = () => Promise.resolve({ kind });
    await service.now();
    await pass(4 * LONGEST_WAIT_MS);
    expect(world.calls).toHaveLength(1);
    expect(world.statuses.at(-1)).toEqual({ running: false, outcome: kind });
    service.returned();
    await pass(0);
    expect(world.calls).toHaveLength(2);
  });

  it("says why when the account could not be read", async () => {
    const { world, service } = setUp({ state: synced });
    for (const [failure, outcome] of [["offline", "offline"], ["unavailable", "off"], ["signed-out", "signed-out"], ["refused", "server"]] as const) {
      world.session = { ok: false, failure };
      await service.now();
      expect(world.statuses.at(-1)).toEqual({ running: false, outcome });
    }
    world.session = undefined;
    world.account = undefined;
    await service.now();
    expect(world.statuses.at(-1)).toEqual({ running: false, outcome: "signed-out" });
    expect(world.calls).toEqual([]);
  });

  it("still starts what the diver agreed to when the server first did not answer, and asks no faster than after any failure", async () => {
    const { world, service } = setUp();
    world.session = { ok: false, failure: "offline" };
    await service.begin("a-1");
    expect(world.statuses.at(-1)).toEqual({ running: false, outcome: "offline" });
    await pass(FIRST_RETRY_MS - 1);
    expect(world.sessions).toBe(1);
    await pass(1);
    expect(world.sessions).toBe(2);
    world.session = undefined;
    await pass(2 * FIRST_RETRY_MS);
    expect(world.state?.accountId).toBe("a-1");
    expect(world.statuses.at(-1)).toEqual({ running: false, outcome: "done" });
  });

  it("forgets it once another account is signed in, and then asks nothing", async () => {
    const { world, service } = setUp();
    world.session = { ok: false, failure: "offline" };
    await service.begin("a-1");
    world.session = undefined;
    world.account = "a-2";
    await pass(FIRST_RETRY_MS);
    expect(world.statuses.at(-1)).toEqual({ running: false, outcome: "account-changed" });
    world.account = "a-1";
    const { sessions } = world;
    await pass(4 * LONGEST_WAIT_MS);
    expect(world.sessions).toBe(sessions);
    expect(world.state).toBeUndefined();
  });

  it("leaves a write to the next try after a failure, and to the diver when only they can go on", async () => {
    const { world, service } = setUp({ state: synced });
    world.waiting = 1;
    world.answer = () => Promise.resolve({ kind: "offline" });
    await service.now();
    service.written();
    await pass(FIRST_RETRY_MS - 1);
    expect(world.calls).toHaveLength(1);
    world.answer = () => Promise.resolve({ kind: "signed-out" });
    await pass(1);
    expect(world.calls).toHaveLength(2);
    service.written();
    await pass(4 * LONGEST_WAIT_MS);
    expect(world.calls).toHaveLength(2);
    service.returned();
    await pass(0);
    expect(world.calls).toHaveLength(3);
  });

  it("leaves it to the tab that syncs already, and tries again soon when something still waits here", async () => {
    const { world, service } = setUp({ state: synced });
    world.lockedElsewhere = true;
    world.waiting = 1;
    service.written();
    await pass(AFTER_WRITE_MS);
    expect(world.calls).toEqual([]);
    expect(world.statuses).toEqual([]);
    world.lockedElsewhere = false;
    await pass(BUSY_MS);
    expect(world.calls).toHaveLength(1);
  });

  it("syncs again after the regular time when another tab had the turn", async () => {
    const { world, service } = setUp({ state: synced });
    world.lockedElsewhere = true;
    service.returned();
    await pass(BUSY_MS);
    world.lockedElsewhere = false;
    await pass(REGULAR_MS);
    expect(world.calls.length).toBeGreaterThan(0);
  });

  it("closes: a sync under way ends after its call, and none follows", async () => {
    const { world, service } = setUp({ state: synced });
    const page = world.answer;
    world.answer = () => { service.close(); return page(); };
    await service.now();
    service.written();
    await pass(2 * REGULAR_MS);
    expect(world.calls).toHaveLength(1);
  });

  it("does not let a write made during a sync that failed pass over the wait", async () => {
    const { world, service } = setUp({ state: synced });
    world.waiting = 1;
    let answer: (result: CallResult) => void = () => undefined;
    world.answer = () => new Promise((resolve) => { answer = resolve; });
    const running = service.now();
    await pass(1_000);
    service.written();
    answer({ kind: "offline" });
    await running;
    expect(world.calls).toHaveLength(1);
    await pass(FIRST_RETRY_MS - 1_000);
    expect(world.calls).toHaveLength(1);
    await pass(1_000);
    expect(world.calls).toHaveLength(2);
    service.close();
  });
});
