/**
 * Signing in starts syncing this device. Signing in is a full-page navigation, so the press leaves a
 * mark in this tab's sessionStorage, and only a sign-in that comes back to that mark starts anything:
 * the diver pressed the button under the words that say so, on this device. It starts for the session
 * that sign-in opened and no other, since another tab can sign in to another account meanwhile. An
 * address that merely says "signed in", or a sign-in made before the app worked this way, starts nothing.
 */
import { returnedSession } from "../auth";

const KEY = "barefoot-choptima.sync-on-sign-in";
/** The Worker gives a sign-in 10 minutes. A mark older than that was left by one that never came back. */
const HOLDS_MS = 10 * 60_000;

let wantedFor: string | undefined;

/** Runs as a sign-in starts, just before the browser leaves the page. Not for a link or a confirmation. */
export function holdSignInStart(): void {
  try {
    globalThis.sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    // A browser that refuses sessionStorage: Account in Settings offers the start instead.
  }
}

function forget(): void {
  try {
    globalThis.sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was held.
  }
}

/**
 * Reads the mark once as the app loads, after the address was read. It goes at once unless the sign-in
 * completed. Then it stays until the start is made: the app can load again by itself just after coming
 * back, for a new version, with the same address (`reloadAddress`). It goes too when the diver comes
 * back from the provider's page with the browser's Back button.
 */
export function captureSignInStart(win: Pick<Window, "addEventListener"> | undefined = typeof window === "undefined" ? undefined : window): void {
  try {
    const age = Date.now() - Number(globalThis.sessionStorage.getItem(KEY) ?? Number.NaN);
    wantedFor = age >= 0 && age <= HOLDS_MS ? returnedSession() : undefined;
  } catch {
    wantedFor = undefined;
  }
  if (wantedFor === undefined) forget();
  win?.addEventListener("pageshow", (event) => { if (event.persisted) signInStartDone(); });
}

/** The session of the sign-in that this page load came back from, when it is to start syncing. Until `signInStartDone`. */
export function signInStartSession(): string | undefined {
  return wantedFor;
}

export function signInStartDone(): void {
  wantedFor = undefined;
  forget();
}
