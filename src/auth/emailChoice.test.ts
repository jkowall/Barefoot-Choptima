import { beforeEach, describe, expect, it, vi } from "vitest";
import { holdEmailChoice, sendEmailChoice, settleEmailChoice } from "./emailChoice";
import { EMAIL_WORDING } from "./emailWording";
import type { AccountEmail, AccountResult } from "./types";

const done: AccountResult<AccountEmail> = { ok: true, value: { addresses: [], used: null, wanted: true } };
const clientThat = (answer: AccountResult<AccountEmail>) => ({ chooseEmail: vi.fn(() => Promise.resolve(answer)) });

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("sessionStorage", { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key) });
  return () => { vi.unstubAllGlobals(); };
});

describe("the email choice made beside the sign-in buttons", () => {
  it("goes once to the account that the sign-in opened, with the words shown", async () => {
    const client = clientThat(done);
    holdEmailChoice(true, false);
    // The account signed in to before the provider answered is another.
    await sendEmailChoice(client, "s-old");
    expect(client.chooseEmail).not.toHaveBeenCalled();
    settleEmailChoice("signed-in", "s-new");
    await sendEmailChoice(client, "s-new");
    await sendEmailChoice(client, "s-new");
    expect(client.chooseEmail.mock.calls).toEqual([[{ wanted: true, chosen: false, wording: EMAIL_WORDING, signIn: true }, "s-new"]]);
  });

  it.each(["cancelled", "failed", "linked"] as const)("is dropped when the sign-in ended as %s", async (outcome) => {
    const client = clientThat(done);
    holdEmailChoice(false, true);
    settleEmailChoice(outcome, undefined);
    settleEmailChoice("signed-in", "s");
    await sendEmailChoice(client, "s");
    expect(client.chooseEmail).not.toHaveBeenCalled();
  });

  it("is tried again after no answer, and not after a refusal", async () => {
    holdEmailChoice(false, true);
    settleEmailChoice("signed-in", "s");
    await sendEmailChoice(clientThat({ ok: false, failure: "offline" }), "s");
    const refused = clientThat({ ok: false, failure: "session-changed" });
    await sendEmailChoice(refused, "s");
    expect(refused.chooseEmail).toHaveBeenCalledTimes(1);
    await sendEmailChoice(refused, "s");
    expect(refused.chooseEmail).toHaveBeenCalledTimes(1);
  });

  it.each([["at once", false], ["after a try that got no answer", true]] as const)("never goes to an account that another tab signed in to since, %s", async (_when, tried) => {
    const client = clientThat(done);
    holdEmailChoice(true, true);
    settleEmailChoice("signed-in", "s-a");
    if (tried) await sendEmailChoice(clientThat({ ok: false, failure: "offline" }), "s-a");
    await sendEmailChoice(client, "s-b");
    await sendEmailChoice(client, "s-a");
    expect(client.chooseEmail).not.toHaveBeenCalled();
  });
});
