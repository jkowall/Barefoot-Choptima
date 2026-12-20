import { describe, expect, it } from "vitest";
import { holdWakeLock, type VisiblePage, type WakeLockSentinelLike } from "./wakeLock";

/** A wake lock whose requests are granted when the test says, with a count of each lock's releases. */
function fakeWakeLock() {
  const pending: ((lock: WakeLockSentinelLike) => void)[] = [];
  return {
    wakeLock: { request: () => new Promise<WakeLockSentinelLike>((resolve) => { pending.push(resolve); }) },
    pending,
    /** Grants the request at `index`, and returns the lock it gave. */
    grant(index: number): { released: number } {
      const lock = { released: 0 };
      pending[index]?.({ release: () => { lock.released += 1; return Promise.resolve(); } });
      return lock;
    },
  };
}

function fakePage(): VisiblePage & { readonly show: () => void; readonly hide: () => void } {
  const target = new EventTarget();
  let state: DocumentVisibilityState = "visible";
  return {
    get visibilityState() { return state; },
    addEventListener: (type, listener) => { target.addEventListener(type, listener); },
    removeEventListener: (type, listener) => { target.removeEventListener(type, listener); },
    show: () => { state = "visible"; target.dispatchEvent(new Event("visibilitychange")); },
    hide: () => { state = "hidden"; target.dispatchEvent(new Event("visibilitychange")); },
  };
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("the screen wake lock during a run", () => {
  it("releases every lock granted when the page hides and shows before the first request is granted, in either order", async () => {
    for (const [firstGranted, secondGranted] of [[0, 1], [1, 0]] as const) {
      const fake = fakeWakeLock();
      const page = fakePage();
      const release = holdWakeLock(fake.wakeLock, page);
      page.hide();
      page.show();
      expect(fake.pending).toHaveLength(2);
      const first = fake.grant(firstGranted);
      await settled();
      const second = fake.grant(secondGranted);
      await settled();
      // The lock granted later replaces the one held, which is released.
      expect(first.released).toBe(1);
      expect(second.released).toBe(0);
      release();
      await settled();
      expect(second.released).toBe(1);
    }
  });

  it("releases a lock granted after the run has left the screen", async () => {
    const fake = fakeWakeLock();
    const release = holdWakeLock(fake.wakeLock, fakePage());
    release();
    const lock = fake.grant(0);
    await settled();
    expect(lock.released).toBe(1);
  });

  it("asks only while the page shows, and stops asking once released", () => {
    const fake = fakeWakeLock();
    const page = fakePage();
    page.hide();
    const release = holdWakeLock(fake.wakeLock, page);
    expect(fake.pending).toHaveLength(0);
    page.show();
    expect(fake.pending).toHaveLength(1);
    release();
    page.hide();
    page.show();
    expect(fake.pending).toHaveLength(1);
  });
});
