/**
 * The Account group's words. A draft for the owner's proofread. Nothing here says that signing in
 * copies, backs up, or syncs a record: no sync exists. `words.test.ts` holds that line.
 */
import type { AccountFailure, AccountOutcome, Provider } from "./types";
import type { MessageTone } from "../ui";

export const PROVIDER_NAMES: Readonly<Record<Provider, string>> = { google: "Google", apple: "Apple" };

export const ACCOUNT = {
  title: "Account",
  /** The state in Settings' list. */
  valueSignedIn: "Signed in",
  valueSignedOut: "Not signed in",
  valueUnavailable: "Not available yet",
  checking: "Checking whether accounts are available.",
  /** While the account is read again after an action. */
  rereading: "Reading the account from the server again.",
  unavailable: "Accounts are not available yet. The app works fully without one.",
  /** What an account is, shown whenever sign-in is offered. */
  intro: "An account is optional. It holds a random identifier, the ID each linked provider gives you, and your sessions. It holds no name and no email address.",
  recordsStay: "Signing in does not copy, back up, or sync your records. They stay in this browser only, as they do without an account.",
  signIn: (provider: string) => `Sign in with ${provider}`,
  signInHint: "Opens the provider's sign-in page, then brings you back here.",
  signedIn: "Signed in on this browser.",
  methodsTitle: "Sign-in methods",
  linked: "Linked",
  notLinked: "Not linked",
  link: (provider: string) => `Link ${provider}`,
  unlink: (provider: string) => `Unlink ${provider}`,
  unlinkHint: "The last sign-in method cannot be unlinked. Deleting the account is the way to remove it.",
  sessionsTitle: "Sessions",
  sessionsIntro: "Each browser signed in to this account. A session ends by itself 90 days after its sign-in.",
  sessionsFailed: "The list of sessions could not be read.",
  thisBrowser: "This browser",
  /** Another Barefoot app's session by the app's name; any other by where it runs. */
  client: (client: string, app: string | null) => (app === "blender" ? "Barefoot Blender" : app === "planner" ? "Barefoot Planner" : (app === null || app === "choptima") && client === "web" ? "Web browser" : "Other app"),
  signedInAt: "Signed in",
  lastUsed: "Last used",
  endsAt: "Ends",
  endSession: "End this session",
  signOut: "Sign out",
  deleteIntro: "Deletes the account from the server. Records on this device stay.",
  deleteButton: "Delete the account",
  confirmTitle: "Delete the account?",
  confirmBody: [
    "The account, its sign-in methods, and all its sessions are deleted from the server, with any copies of records synced to it. This cannot be undone.",
    "Records on this device stay as they are.",
  ],
  confirmLabel: "Delete the account",
  tryAgain: "Try again",
  unreachableTitle: "No answer from the account server",
  unreachableBody: "The account could not be read just now. The app works fully without an account.",
  /** The two reads of the account came back under different sessions, so neither is shown. */
  changedTitle: "The sign-in changed while the account was being read",
  changedBody: "This browser may have signed in or out in another tab. No account is shown until it is read again.",
  notDoneTitle: "Not done",
} as const;

/** One message after a sign-in or link comes back to the app, with its tone. Never green: nothing here is a check. */
export const OUTCOME_MESSAGES: Readonly<Record<AccountOutcome, { readonly tone: MessageTone; readonly text: string }>> = {
  "signed-in": { tone: "info", text: "Signed in." },
  linked: { tone: "info", text: "The sign-in method is linked to the account that started the link." },
  cancelled: { tone: "info", text: "Sign-in cancelled. Nothing changed." },
  expired: { tone: "caution", text: "The sign-in took longer than 10 minutes or was started in another browser. Nothing changed. Try again from here." },
  failed: { tone: "caution", text: "The sign-in did not complete. Nothing changed." },
  uncertain: { tone: "caution", text: "The server had a problem before it could confirm the sign-in, so whether it was completed is not known. Check the account below, and try again if it is not as you expect." },
  "identity-in-use": { tone: "caution", text: "That sign-in belongs to another account, so it was not linked. Nothing changed." },
  "provider-already-linked": { tone: "caution", text: "This account already has a sign-in from that provider, so it was not linked. Nothing changed." },
  "signed-out": { tone: "caution", text: "This browser was signed out before the link finished, so nothing was linked." },
  "session-changed": { tone: "caution", text: "This browser signed in or out in another tab since the account was shown, so nothing was linked. Check the account below and choose again." },
  "rate-limited": { tone: "caution", text: "Too many sign-in attempts from this connection. Nothing changed. Wait a minute and try again." },
  unavailable: { tone: "caution", text: "Sign-in with that provider is not available right now. Nothing changed." },
};

/** After an action, what happened. */
export const ACTION_MESSAGES = {
  signedOut: "Signed out. Records on this device stay.",
  sessionEnded: "The session is ended.",
  unlinked: (provider: string) => `${provider} is unlinked.`,
  deleted: "The account is deleted. Records on this device stay.",
} as const;

/**
 * Why an action was not done. Each says that nothing changed, or, where the answer was lost or
 * could not be read, that whether it was done is unconfirmed: the server may have done it before
 * the answer was lost.
 */
export const FAILURE_MESSAGES: Readonly<Record<AccountFailure, string>> = {
  offline: "The account server did not answer, so whether this was done is unconfirmed. Check the account below before trying again.",
  unavailable: "Accounts are not available right now. Nothing changed.",
  "signed-out": "This browser is no longer signed in. Nothing changed.",
  "last-identity": "The last sign-in method cannot be unlinked. Nothing changed.",
  "session-changed": "This browser signed in or out in another tab since the account was shown, so nothing was done. Check the account below and choose again.",
  "not-found": "That is no longer on the account. The list shows what is.",
  refused: "The server refused the request. Nothing changed.",
  "rate-limited": "Too many requests. Wait a minute and try again. Nothing changed.",
  server: "The account server gave an answer the app could not read, so whether this was done is unconfirmed. Check the account below before trying again.",
};
