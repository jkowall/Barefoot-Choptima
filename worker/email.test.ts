/** The account's email addresses, and the choice about being emailed. */
import { describe, expect, it } from "vitest";
import type { Env } from "./env";
import { emailFrom, keepEmail } from "./email";
import { SESSION_HEADER } from "./auth";
import { handle } from "./index";
import { createSession } from "./sessions";
import { createTestD1 } from "./testing/d1";

const ORIGIN = "https://choptima.example";

async function setUp() {
  const db = createTestD1();
  const env: Env = { ASSETS: { fetch: async () => new Response("") }, DB: db, APP_ORIGIN: ORIGIN, AUTH_ENABLED: "true", SYNC_ENABLED: "true" };
  db.raw.exec("INSERT INTO users (id, created_at) VALUES ('u', 1); INSERT INTO identities (provider, subject, user_id, created_at) VALUES ('google', 'g', 'u', 1), ('apple', 'a', 'u', 2)");
  const { session, cookie } = await createSession(env, "u", 1000);
  let time = 1000;
  const call = async (method: string, path = "", body?: unknown, headers: Record<string, string> = {}) => {
    const response = await handle(
      new Request(`${ORIGIN}/api/account/${path}`, { method, headers: { cookie: cookie.split(";")[0] ?? "", origin: ORIGIN, [SESSION_HEADER]: session.id, ...headers }, body: body === undefined ? null : JSON.stringify(body) }),
      env,
      { now: () => time, fetch },
    );
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  };
  const give = (provider: "google" | "apple", address: string) => keepEmail(env, provider, provider === "google" ? "g" : "a", { address, verified: true, relay: provider === "apple" }).run();
  return { db, call, give, at: (ms: number) => { time = ms; } };
}

describe("an address from a sign-in", () => {
  it("is read with its flags, which Apple can send as text", () => {
    expect(emailFrom({ email: "a@b.example", email_verified: true })).toEqual({ address: "a@b.example", verified: true, relay: false });
    expect(emailFrom({ email: "x@privaterelay.appleid.com", email_verified: "true" })).toEqual({ address: "x@privaterelay.appleid.com", verified: true, relay: true });
    expect(emailFrom({ email: "a@b.example", email_verified: "false", is_private_email: "true" })).toEqual({ address: "a@b.example", verified: false, relay: true });
  });

  it.each([undefined, "", "no-at", "two words@b.example", `${"a".repeat(250)}@b.example`, 7])("is left out when it is %j", (email) => {
    expect(emailFrom({ email })).toBeUndefined();
  });
});

describe("/api/account/email", () => {
  it("shows every address, and uses the first sign-in's until another is picked", async () => {
    const { call, give } = await setUp();
    expect((await call("GET", "email")).body).toEqual({ addresses: [], used: null, wanted: null });
    await give("apple", "x@privaterelay.appleid.com");
    await give("google", "a@b.example");
    expect((await call("GET", "email")).body).toEqual({
      addresses: [
        { provider: "google", email: "a@b.example", verified: true, relay: false },
        { provider: "apple", email: "x@privaterelay.appleid.com", verified: true, relay: true },
      ],
      used: "google",
      wanted: null,
    });
    expect((await call("POST", "email/provider", { provider: "apple" })).body.used).toBe("apple");
  });

  it("refuses to use a method that has no address", async () => {
    const { call, give } = await setUp();
    await give("google", "a@b.example");
    expect((await call("POST", "email/provider", { provider: "apple" })).status).toBe(404);
    expect((await call("POST", "email/provider", { provider: "other" })).status).toBe(400);
  });

  it("forgets the address and the pick when the method is unlinked", async () => {
    const { db, call, give } = await setUp();
    await give("google", "a@b.example");
    await give("apple", "x@privaterelay.appleid.com");
    await call("POST", "email/provider", { provider: "apple" });
    expect((await call("DELETE", "identities/apple")).status).toBe(200);
    expect((await call("GET", "email")).body).toMatchObject({ addresses: [{ provider: "google" }], used: "google" });
    expect(db.raw.prepare("SELECT * FROM account_settings").all()).toEqual([]);
  });

  it("keeps every choice, and lets a default that was only left never replace one", async () => {
    const { db, call } = await setUp();
    const choose = async (wanted: boolean, chosen: boolean) => (await call("POST", "email/choice", { wanted, chosen, wording: "choptima-1" })).body.wanted;
    expect(await choose(true, false)).toBe(true);
    expect(await choose(false, true)).toBe(false);
    expect(await choose(true, false)).toBe(false);
    expect(db.raw.prepare("SELECT wanted, chosen, app, wording, created_at AS at FROM email_choices ORDER BY seq").all().map((row) => ({ ...row }))).toEqual([
      { wanted: 1, chosen: 0, app: "choptima", wording: "choptima-1", at: 1000 },
      { wanted: 0, chosen: 1, app: "choptima", wording: "choptima-1", at: 1000 },
    ]);
  });

  it("takes no write from another site, for another session, or of another shape", async () => {
    const { call } = await setUp();
    const choice = { wanted: true, chosen: true, wording: "choptima-1" };
    expect((await call("POST", "email/choice", choice, { origin: "https://else.example" })).status).toBe(403);
    expect((await call("POST", "email/choice", choice, { [SESSION_HEADER]: "other" })).status).toBe(409);
    expect((await call("GET", "email", undefined, { cookie: "" })).status).toBe(401);
    for (const body of [{}, { ...choice, wanted: 1 }, { ...choice, wording: "<b>" }, null]) expect((await call("POST", "email/choice", body)).status).toBe(400);
    expect((await call("DELETE", "email")).status).toBe(404);
  });

  it("leaves nothing once the account is deleted", async () => {
    const { db, call, give } = await setUp();
    await give("apple", "x@privaterelay.appleid.com");
    await call("POST", "email/provider", { provider: "apple" });
    await call("POST", "email/choice", { wanted: true, chosen: true, wording: "choptima-1" });
    expect((await call("DELETE", "")).body).toEqual({ deleted: true });
    for (const table of ["account_settings", "email_choices", "identities", "users"]) expect(db.raw.prepare(`SELECT * FROM ${table}`).all()).toEqual([]);
  });

  it("lets a choice made at sign-in that arrives late or twice give way to one made since", async () => {
    const { db, call, at } = await setUp();
    db.raw.exec("INSERT INTO email_choices (user_id, wanted, chosen, created_at, app, wording) VALUES ('u', 0, 1, 500, 'blender', 'x')");
    const atSignIn = { wanted: true, chosen: true, wording: "choptima-1", signIn: true };
    // It replaces one from before the sign-in.
    expect((await call("POST", "email/choice", atSignIn)).body.wanted).toBe(true);
    at(2000);
    expect((await call("POST", "email/choice", { ...atSignIn, wanted: false, signIn: undefined })).body.wanted).toBe(false);
    at(3000);
    expect((await call("POST", "email/choice", atSignIn)).body.wanted).toBe(false);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM email_choices").get()).toEqual({ n: 3 });
  });
});
