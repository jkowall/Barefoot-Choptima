import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const KEY = "barefoot-choptima.sync-on-sign-in";

/** The page is shown, for example from the browser's back and forward cache. */
let shown: (event: { persisted: boolean }) => void = () => undefined;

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
  start.captureSignInStart({ addEventListener: (_: string, heard: (event: { persisted: boolean }) => void) => { shown = heard; } } as never);
  return start;
}

describe("a sign-in starts syncing", () => {
  const kept = new Map<string, string>();
  beforeEach(() => { kept.clear(); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("when it comes back to the tab that started it, and only once", async () => {
    (await load("", kept)).holdSignInStart();
    expect(kept.has(KEY)).toBe(true);
    const back = await load("?account=signed-in&session=s-1", kept);
    expect(back.signInStartSession()).toBe("s-1");
    // The app loads again by itself before the start is made, for a new version.
    const again = await load("?account=signed-in&session=s-1", kept);
    expect(again.signInStartSession()).toBe("s-1");
    again.signInStartDone();
    expect(again.signInStartSession()).toBeUndefined();
    expect(kept.has(KEY)).toBe(false);
    expect((await load("?account=signed-in&session=s-1", kept)).signInStartSession()).toBeUndefined();
  });

  it("never from an address alone, nor after a sign-in that did not complete", async () => {
    expect((await load("?account=signed-in&session=s-1", kept)).signInStartSession()).toBeUndefined();
    for (const search of ["?account=signed-in", "?account=cancelled", "?account=linked&session=s-1", "?account=confirmed&session=s-1", ""]) {
      kept.set(KEY, String(Date.now()));
      expect((await load(search, kept)).signInStartSession()).toBeUndefined();
      expect(kept.has(KEY)).toBe(false);
    }
  });

  it("not once the sign-in that left the mark can no longer finish", async () => {
    for (const [mark, session] of [[Date.now() - 9 * 60_000, "s-1"], [Date.now() - 11 * 60_000, undefined], [Date.now() + 60_000, undefined]] as const) {
      kept.set(KEY, String(mark));
      expect((await load("?account=signed-in&session=s-1", kept)).signInStartSession()).toBe(session);
    }
  });

  it("not when the diver went back from the provider's page and the browser kept this one", async () => {
    (await load("", kept)).holdSignInStart();
    shown({ persisted: false });
    expect(kept.has(KEY)).toBe(true);
    shown({ persisted: true });
    expect(kept.has(KEY)).toBe(false);
  });

  it("not where the browser refuses the storage", async () => {
    const start = await load("", kept);
    vi.stubGlobal("sessionStorage", { getItem: () => { throw new Error("refused"); }, setItem: () => { throw new Error("refused"); }, removeItem: () => { throw new Error("refused"); } });
    expect(() => start.holdSignInStart()).not.toThrow();
    start.captureSignInStart();
    expect(start.signInStartSession()).toBeUndefined();
  });
});
