/**
 * The choice about being emailed, from the switch beside the sign-in buttons to the account. Signing
 * in leaves the page, so the choice waits in this tab's sessionStorage and goes to the account that
 * the sign-in opened. If it never gets there the account has no choice, and is not emailed.
 */
import type { AccountClient } from "./client";
import { EMAIL_WORDING } from "./emailWording";
import type { AccountOutcome } from "./types";

const KEY = "barefoot-choptima.email-choice";

export interface EmailChoice {
  readonly wanted: boolean;
  /** Whether the person set it. False when they were shown the default and left it. */
  readonly chosen: boolean;
  readonly wording: string;
}

interface Held extends EmailChoice {
  /** The sign-in it was made for has come back. Until then the account in this browser is another. */
  readonly signedIn?: boolean;
}

function storage(): Storage | undefined {
  try {
    return globalThis.sessionStorage;
  } catch {
    return undefined;
  }
}

function read(): Held | undefined {
  try {
    const value = JSON.parse(storage()?.getItem(KEY) ?? "null") as Partial<Held> | null;
    return typeof value?.wanted === "boolean" && typeof value.chosen === "boolean" && typeof value.wording === "string" ? (value as Held) : undefined;
  } catch {
    return undefined;
  }
}

function write(held: Held | undefined): void {
  try {
    if (held === undefined) storage()?.removeItem(KEY);
    else storage()?.setItem(KEY, JSON.stringify(held));
  } catch {
    // A browser that refuses sessionStorage: no choice reaches the account, so it is not emailed.
  }
}

/** Holds what the switch said as a sign-in starts. */
export function holdEmailChoice(wanted: boolean, chosen: boolean): void {
  write({ wanted, chosen, wording: EMAIL_WORDING });
}

/** The provider sent the browser back: the choice stands only if that signed in. */
export function settleEmailChoice(outcome: AccountOutcome): void {
  const held = read();
  if (held !== undefined) write(outcome === "signed-in" ? { ...held, signedIn: true } : undefined);
}

/** Sends the held choice to the account just signed in to. One that could not be sent is tried again the next time. */
export async function sendEmailChoice(client: Pick<AccountClient, "chooseEmail">, sessionId: string): Promise<void> {
  const held = read();
  if (held?.signedIn !== true) return;
  const { wanted, chosen, wording } = held;
  const sent = await client.chooseEmail({ wanted, chosen, wording }, sessionId);
  if (sent.ok || (sent.failure !== "offline" && sent.failure !== "server" && sent.failure !== "rate-limited")) write(undefined);
}
