import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const KEY = "barefoot-choptima.sync-on-sign-in";

/** A page load at this address, in a tab whose sessionStorage is `kept`. */
async function load(search: string, kept: Map<string, string>) {
  vi.resetModules();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
    removeItem: (key: string) => kept.delete(key),
  });
  const { captureAccountReturn } = await import("../auth");
  const start = await import("./signInStart");
  captureAccountReturn({ location: { pathname: "/", search, hash: "" }, history: { state: null, replaceState: () => undefined } } as never);
  start.captureSignInStart();
  return start;
}

describe("a sign-in starts syncing", () => {
  const kept = new Map<string, string>();
  beforeEach(() => { kept.clear(); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("when it comes back to the tab that started it, and only once", async () => {
    (await load("", kept)).holdSignInStart();
    expect(kept.has(KEY)).toBe(true);
    const back = await load("?account=signed-in", kept);
    expect(back.signInStartWanted()).toBe(true);
    expect(kept.has(KEY)).toBe(false);
    back.signInStartDone();
    expect(back.signInStartWanted()).toBe(false);
    expect((await load("?account=signed-in", kept)).signInStartWanted()).toBe(false);
  });

  it("never from an address alone, nor after a sign-in that did not complete", async () => {
    expect((await load("?account=signed-in", kept)).signInStartWanted()).toBe(false);
    for (const search of ["?account=cancelled", "?account=linked", "?account=confirmed", ""]) {
      kept.set(KEY, "1");
      expect((await load(search, kept)).signInStartWanted()).toBe(false);
      expect(kept.has(KEY)).toBe(false);
    }
  });

  it("not where the browser refuses the storage", async () => {
    const start = await load("", kept);
    vi.stubGlobal("sessionStorage", { getItem: () => { throw new Error("refused"); }, setItem: () => { throw new Error("refused"); } });
    expect(() => start.holdSignInStart()).not.toThrow();
    start.captureSignInStart();
    expect(start.signInStartWanted()).toBe(false);
  });
});
