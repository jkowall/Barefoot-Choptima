/**
 * The Account group's words. A draft for the owner's proofread. One account serves Choptima, Blender,
 * and Planner, so what these say of the account covers all three, and stays true while a sibling has
 * no sign-in yet. Nothing here says that signing in copies, backs up, or syncs a record.
 * `words.test.ts` holds both lines.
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
  intro: "An account is optional. One account serves Barefoot Choptima, Barefoot Blender, and Barefoot Planner. You sign in to each app separately, once it offers sign-in. The account holds a random identifier, the ID and email address each linked provider gives you, whether you want emails, and your sessions.",
  recordsStay: "Signing in does not copy, back up, or sync your records. They stay in this browser only, as they do without an account.",
  signIn: (provider: string) => `Sign in with ${provider}`,
  signInHint: "Opens the provider's sign-in page, then brings you back here.",
  signedIn: "Signed in on this browser.",
  methodsTitle: "Sign-in methods",
  linked: "Linked",
  notLinked: "Not linked",
  link: (provider: string) => `Link ${provider}`,
  unlink: (provider: string) => `Unlink ${provider}`,
  methodsNote: "Linking or unlinking a method changes how you sign in to all three Barefoot apps. Unlinking one also removes its email address from the account.",
  emailTitle: "Email",
  emailReading: "Reading the account's email address.",
  emailFailed: "The email address could not be read just now.",
  emailFrom: (provider: string) => `From ${provider}`,
  emailRelay: "A private address from Apple's Hide My Email. It forwards to yours.",
  /** With two addresses: the one that is used, and the button on the other. */
  emailUsed: "Used for emails",
  emailUse: "Use this one",
  emailUseThis: (address: string) => `Use ${address} for emails`,
  emailNone: (provider: string) => `No address from ${provider}`,
  emailAdd: "Add your email",
  emailAddHint: "Sign in with Google again to add it.",
  emailAppleHint: "Apple gave none with this sign-in. The account works without one.",
  unlinkHint: "The last sign-in method cannot be unlinked. Deleting the account is the way to remove it.",
  sessionsTitle: "Sessions",
  sessionsIntro: "Every sign-in to this account, from any of the three Barefoot apps. Each app has its own, even in the same browser. A session ends by itself 90 days after its sign-in.",
  sessionsFailed: "The list of sessions could not be read.",
  thisBrowser: "Choptima in this browser",
  /** Another Barefoot app's session by the app's name; any other by where it runs. */
  client: (client: string, app: string | null) => (app === "blender" ? "Barefoot Blender" : app === "planner" ? "Barefoot Planner" : (app === null || app === "choptima") && client === "web" ? "Web browser" : "Other app"),
  signedInAt: "Signed in",
  lastUsed: "Last used",
  endsAt: "Ends",
  endSession: "End this session",
  signOut: "Sign out",
  deleteIntro: "Deletes the account for all three Barefoot apps, with everything synced to it. Records on your devices stay.",
  deleteButton: "Delete the account",
  confirmTitle: "Delete the account for all three apps?",
  confirmBody: [
    "Barefoot Choptima, Barefoot Blender, and Barefoot Planner share this account. Deleting it here deletes it for all three.",
    "Its sign-in methods and email addresses, its settings, all its sessions, and every record synced to it from any of the three apps are deleted from the server. This cannot be undone.",
    "Records on your devices stay as they are.",
  ],
  confirmLabel: "Delete the account",
  /** Before linking a method or deleting the account, when the last sign-in is over 10 minutes old. */
  confirmFirstTitle: "Sign in again first",
  confirmFirstBody: "Linking a sign-in method and deleting the account need a sign-in from the last 10 minutes. Sign in again with a method that is linked to this account, then choose again.",
  confirmWith: (provider: string) => `Sign in again with ${provider}`,
  confirmCancel: "Cancel",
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
  expired: { tone: "caution", text: "That sign-in can no longer finish. It may have taken longer than 10 minutes, or been replaced by a newer one. Nothing changed. Try again from here." },
  failed: { tone: "caution", text: "The sign-in did not complete. Nothing changed." },
  uncertain: { tone: "caution", text: "The server had a problem before it could confirm the sign-in, so whether it was completed is not known. Check the account below, and try again if it is not as you expect." },
  "identity-in-use": { tone: "caution", text: "That sign-in belongs to another account, so it was not linked. Nothing changed." },
  "provider-already-linked": { tone: "caution", text: "This account already has a sign-in from that provider, so it was not linked. Nothing changed." },
  "signed-out": { tone: "caution", text: "This browser was signed out before that finished, so nothing changed." },
  "session-changed": { tone: "caution", text: "This browser signed in or out in another tab since the account was shown, so nothing changed. Check the account below and choose again." },
  confirmed: { tone: "info", text: "You signed in again. For the next 10 minutes you can link a sign-in method or delete the account." },
  "confirm-first": { tone: "caution", text: "Nothing was linked, because your last sign-in was not in the last 10 minutes." },
  "confirm-other": { tone: "caution", text: "That sign-in is not linked to this account. Nothing changed. Sign in again with one that is." },
  "rate-limited": { tone: "caution", text: "Too many sign-in attempts from this connection. Nothing changed. Wait a minute and try again." },
  unavailable: { tone: "caution", text: "Sign-in with that provider is not available right now. Nothing changed." },
};

/** After an action, what happened. */
export const ACTION_MESSAGES = {
  signedOut: "Signed out of Choptima. Records on this device stay.",
  sessionEnded: "The session is ended.",
  unlinked: (provider: string) => `${provider} is unlinked.`,
  deleted: "The account is deleted for all three Barefoot apps. Records on your devices stay.",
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
  "confirm-first": "Nothing changed, because your last sign-in was not in the last 10 minutes.",
  "not-found": "That is no longer on the account. The list shows what is.",
  refused: "The server refused the request. Nothing changed.",
  "rate-limited": "Too many requests. Wait a minute and try again. Nothing changed.",
  server: "The account server gave an answer the app could not read, so whether this was done is unconfirmed. Check the account below before trying again.",
};
