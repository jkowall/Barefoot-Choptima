/** Sign-in and account management against the Worker's endpoints. Nothing here syncs a record. */
export { clearAccountOutcome, captureAccountReturn, peekAccountOutcome, readAccountReturn, reloadAddress, returnedSession, type AddressParts, type ReturnRead } from "./accountReturn";
export { holdEmailChoice, sendEmailChoice, type EmailChoice } from "./emailChoice";
export { EMAIL_WORDING, EMAIL_WORDINGS } from "./emailWording";
export { SESSION_HEADER, confirmUrl, createAccountClient, listIsFor, startUrl, type AccountClient, type AccountClientOptions, type FetchLike } from "./client";
export { ACCOUNT, ACTION_MESSAGES, FAILURE_MESSAGES, OUTCOME_MESSAGES, PROVIDER_NAMES } from "./words";
export { ACCOUNT_OUTCOMES, PROVIDERS, isAccountOutcome, isProvider, type AccountEmail, type AccountFailure, type AccountOutcome, type AccountResult, type AccountSession, type Health, type Provider, type SessionState } from "./types";
