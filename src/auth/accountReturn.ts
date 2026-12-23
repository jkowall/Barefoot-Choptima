/**
 * The way back from a provider. The Worker ends every sign-in and link with a redirect to
 * `/?account=<outcome>`, and a sign-in adds its session's ID, which signs nobody in (worker/auth.ts). The app reads the outcome once, takes the query out of the
 * address so a reload does not show it again, and opens Settings, where the Account group shows one
 * message for it.
 */
import { settleEmailChoice } from "./emailChoice";
import { isAccountOutcome, type AccountOutcome } from "./types";

const PARAM = "account";
const SESSION_PARAM = "session";

export interface AddressParts {
  readonly pathname: string;
  readonly search: string;
  readonly hash: string;
}

export interface ReturnRead {
  /** The outcome, or undefined when the query held none or one this build does not know. */
  readonly outcome: AccountOutcome | undefined;
  /** The session that the sign-in opened. */
  readonly sessionId?: string;
  /** The address to put in place of the current one, or undefined when it needs no change. */
  readonly replaceWith: string | undefined;
}

/**
 * Reads an address. Pure: the caller replaces the address. Other query parameters are kept; an
 * address with no route opens Settings, and one with a route keeps it. A path that starts with more
 * than one slash keeps one: `//example.org` as the start of a replacement would name another origin,
 * which the browser refuses.
 */
export function readAccountReturn(address: AddressParts): ReturnRead {
  const query = new URLSearchParams(address.search);
  if (!query.has(PARAM)) return { outcome: undefined, replaceWith: undefined };
  const value = query.get(PARAM);
  const sessionId = query.get(SESSION_PARAM);
  query.delete(PARAM);
  query.delete(SESSION_PARAM);
  const rest = query.toString();
  const hash = address.hash === "" || address.hash === "#" || address.hash === "#/" ? "#/settings" : address.hash;
  return {
    outcome: isAccountOutcome(value) ? value : undefined,
    ...(sessionId === null ? {} : { sessionId }),
    replaceWith: `${address.pathname.replace(/^\/+/, "/")}${rest === "" ? "" : `?${rest}`}${hash}`,
  };
}

let held: AccountOutcome | undefined;
let taken = false;
/** The query this page load came back with, and when, for `reloadAddress`. */
let cameWith: { readonly query: string; readonly at: number } | undefined;
let signedInAs: string | undefined;

/** How long after coming back a reload of the app's own still shows the outcome. */
const RELOAD_KEEPS_MS = 30_000;

/**
 * Reads the address of this page load once, replaces it without a new history entry, and holds the
 * outcome until the Account group takes it. Later calls change nothing.
 */
export function captureAccountReturn(win: Pick<Window, "location" | "history"> | undefined = typeof window === "undefined" ? undefined : window): void {
  if (taken || win === undefined) return;
  taken = true;
  const { outcome, sessionId, replaceWith } = readAccountReturn(win.location);
  held = outcome;
  if (outcome === "signed-in") signedInAs = sessionId;
  if (outcome !== undefined) {
    settleEmailChoice(outcome, sessionId);
    cameWith = { query: new URLSearchParams({ [PARAM]: outcome, ...(sessionId === undefined ? {} : { [SESSION_PARAM]: sessionId }) }).toString(), at: Date.now() };
  }
  if (replaceWith === undefined) return;
  // This runs as the app loads: an address the browser will not take must not stop the app.
  try {
    win.history.replaceState(win.history.state, "", replaceWith);
  } catch {
    // The outcome is still shown; the address keeps its query until the next navigation.
  }
}

/**
 * Where to load the app again when a new version of it takes over the page, which it does by itself.
 * Just after coming back from a provider that would close the Account screen with its message
 * unread, so the outcome goes back in the address. Undefined for a plain reload.
 */
export function reloadAddress({ pathname, hash }: Pick<AddressParts, "pathname" | "hash">, now: number = Date.now()): string | undefined {
  return cameWith === undefined || now - cameWith.at > RELOAD_KEEPS_MS ? undefined : `${pathname.replace(/^\/+/, "/")}?${cameWith.query}${hash}`;
}

/** The outcome this page load came back with, if any, without taking it. */
export function peekAccountOutcome(): AccountOutcome | undefined {
  return held;
}

/** The session that the sign-in this page load came back from opened. Undefined after anything else. */
export function returnedSession(): string | undefined {
  return signedInAs;
}

/** Forgets the outcome once its message is on screen, so opening Settings again does not repeat it. */
export function clearAccountOutcome(): void {
  held = undefined;
}
