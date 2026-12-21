/**
 * What the Worker's account endpoints answer (documentation/backend.md), as the app reads them.
 * Every answer is checked against these shapes before the app uses it.
 */

export type Provider = "google" | "apple";

/** The sign-in providers, in the order the screen lists them. */
export const PROVIDERS: readonly Provider[] = ["google", "apple"];

export function isProvider(value: unknown): value is Provider {
  return value === "google" || value === "apple";
}

/** `GET /api/auth/session`. */
export type SessionState =
  | { readonly signedIn: false }
  | { readonly signedIn: true; readonly sessionId: string; readonly providers: readonly Provider[] };

/** One entry of `GET /api/account/sessions`. Times are milliseconds since the epoch, as the Worker stores them. */
export interface AccountSession {
  readonly id: string;
  readonly client: string;
  readonly createdAt: number;
  readonly lastSeenAt: number;
  readonly expiresAt: number;
  readonly current: boolean;
}

/**
 * Why a request did not do what it asked.
 *
 * offline       the request never reached a server (no network, or it took too long)
 * unavailable   accounts are switched off (503)
 * signed-out    no session, or it ended (401)
 * last-identity the only sign-in method cannot be unlinked (409)
 * not-found     the session or sign-in method is not there (404)
 * refused       the Worker refused the request's origin (403)
 * rate-limited  too many requests (429)
 * server        any other answer, or one the app could not read
 */
export type AccountFailure = "offline" | "unavailable" | "signed-out" | "last-identity" | "not-found" | "refused" | "rate-limited" | "server";

export type AccountResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly failure: AccountFailure };

/**
 * The outcome the Worker puts in `/?account=<outcome>` when a sign-in or a link comes back from
 * the provider (worker/auth.ts, backToApp).
 */
export const ACCOUNT_OUTCOMES = ["signed-in", "linked", "cancelled", "expired", "failed", "identity-in-use", "provider-already-linked", "signed-out"] as const;

export type AccountOutcome = (typeof ACCOUNT_OUTCOMES)[number];

export function isAccountOutcome(value: unknown): value is AccountOutcome {
  return typeof value === "string" && (ACCOUNT_OUTCOMES as readonly string[]).includes(value);
}
