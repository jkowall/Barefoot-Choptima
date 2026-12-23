/**
 * Signing in starts syncing this device. Signing in is a full-page navigation, so the press leaves a
 * mark in this tab's sessionStorage, and only a sign-in that comes back to that mark starts anything:
 * the diver pressed the button under the words that say so, on this device. An address that merely
 * says "signed in", or a sign-in made before the app worked this way, starts nothing by itself.
 */
import { peekAccountOutcome } from "../auth";

const KEY = "barefoot-choptima.sync-on-sign-in";

let wanted = false;

/** Runs as a sign-in starts, just before the browser leaves the page. Not for a link or a confirmation. */
export function holdSignInStart(): void {
  try {
    globalThis.sessionStorage.setItem(KEY, "1");
  } catch {
    // A browser that refuses sessionStorage: Account in Settings offers the start instead.
  }
}

/** Reads the mark once as the app loads, after the address was read, and removes it however the sign-in ended. */
export function captureSignInStart(): void {
  try {
    const held = globalThis.sessionStorage.getItem(KEY) !== null;
    globalThis.sessionStorage.removeItem(KEY);
    wanted = held && peekAccountOutcome() === "signed-in";
  } catch {
    wanted = false;
  }
}

/** Whether this page load came back from such a sign-in. True until `signInStartDone`. */
export function signInStartWanted(): boolean {
  return wanted;
}

export function signInStartDone(): void {
  wanted = false;
}
