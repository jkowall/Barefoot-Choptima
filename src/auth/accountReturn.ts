/**
 * The way back from a provider. The Worker ends every sign-in and link with a redirect to
 * `/?account=<outcome>` (worker/auth.ts). The app reads the outcome once, takes the query out of the
 * address so a reload does not show it again, and opens Settings, where the Account group shows one
 * message for it.
 */
import { isAccountOutcome, type AccountOutcome } from "./types";

const PARAM = "account";

export interface AddressParts {
  readonly pathname: string;
  readonly search: string;
  readonly hash: string;
}

export interface ReturnRead {
  /** The outcome, or undefined when the query held none or one this build does not know. */
  readonly outcome: AccountOutcome | undefined;
  /** The address to put in place of the current one, or undefined when it needs no change. */
  readonly replaceWith: string | undefined;
}

/**
 * Reads an address. Pure: the caller replaces the address. Other query parameters are kept; an
 * address with no route opens Settings, and one with a route keeps it.
 */
export function readAccountReturn(address: AddressParts): ReturnRead {
  const query = new URLSearchParams(address.search);
  if (!query.has(PARAM)) return { outcome: undefined, replaceWith: undefined };
  const value = query.get(PARAM);
  query.delete(PARAM);
  const rest = query.toString();
  const hash = address.hash === "" || address.hash === "#" || address.hash === "#/" ? "#/settings" : address.hash;
  return {
    outcome: isAccountOutcome(value) ? value : undefined,
    replaceWith: `${address.pathname}${rest === "" ? "" : `?${rest}`}${hash}`,
  };
}

let held: AccountOutcome | undefined;
let taken = false;

/**
 * Reads the address of this page load once, replaces it without a new history entry, and holds the
 * outcome until the Account group takes it. Later calls change nothing.
 */
export function captureAccountReturn(win: Pick<Window, "location" | "history"> | undefined = typeof window === "undefined" ? undefined : window): void {
  if (taken || win === undefined) return;
  taken = true;
  const { outcome, replaceWith } = readAccountReturn(win.location);
  if (replaceWith !== undefined) win.history.replaceState(win.history.state, "", replaceWith);
  held = outcome;
}

/** The outcome this page load came back with, if any, without taking it. */
export function peekAccountOutcome(): AccountOutcome | undefined {
  return held;
}

/** Forgets the outcome once its message is on screen, so opening Settings again does not repeat it. */
export function clearAccountOutcome(): void {
  held = undefined;
}
