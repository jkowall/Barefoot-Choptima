import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Env } from "./env";
import { PROVIDER_TIMEOUT_MS, clearKeyCache } from "./idToken";
import { SESSION_HEADER } from "./auth";
import { sha256Base64Url } from "./encoding";
import { API_HEADERS } from "./http";
import { handle } from "./index";
import { APPLE, GOOGLE } from "./providers";
import { ACCOUNT_HEADER } from "../src/sync/transport";
import { createTestD1, type TestD1 } from "./testing/d1";
import { createTestProvider, type TestProvider } from "./testing/tokens";

const ORIGIN = "https://choptima.example";
const START = Date.UTC(2026, 11, 21, 12, 0, 0);

let db: TestD1;
let clock: number;
let google: TestProvider;
let apple: TestProvider;
/** What the fake Google token endpoint returns for the next code exchange. */
let nextGoogleToken: () => Promise<string>;
/** When set, the fake Google token endpoint throws this instead of answering. */
let tokenEndpointFailure: Error | null;
let tokenRequests: URLSearchParams[];

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    ASSETS: { fetch: async () => new Response("asset") },
    DB: db,
    APP_ORIGIN: ORIGIN,
    AUTH_ENABLED: "true",
    SYNC_ENABLED: "true",
    GOOGLE_CLIENT_ID: "google-client",
    GOOGLE_CLIENT_SECRET: "google-secret",
    APPLE_SERVICES_ID: "apple-services-id",
    ...overrides,
  };
}

const fakeFetch: typeof fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  if (url === GOOGLE.jwksUrl) return Response.json(google.jwks);
  if (url === APPLE.jwksUrl) return Response.json(apple.jwks);
  if (url === GOOGLE.tokenUrl) {
    if (tokenEndpointFailure !== null) throw tokenEndpointFailure;
    tokenRequests.push(new URLSearchParams(String(init?.body)));
    return Response.json({ id_token: await nextGoogleToken() });
  }
  return new Response("unexpected", { status: 599 });
};

/** A browser: keeps cookies between requests and sends the app's Origin on writes. */
class Browser {
  readonly cookies = new Map<string, string>();
  constructor(private env: Env = makeEnv()) {}

  setEnv(env: Env): void {
    this.env = env;
  }

  async request(path: string, init: RequestInit & { origin?: string | null } = {}): Promise<Response> {
    const response = await this.send(path, init);
    this.receive(response);
    return response;
  }

  /** Sends a request with the cookies held now. Its answer changes none until `receive`, as when it is delayed. */
  async send(path: string, init: RequestInit & { origin?: string | null } = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    const cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
    if (cookie) headers.set("cookie", cookie);
    const method = init.method ?? "GET";
    const origin = init.origin === undefined ? (method === "GET" ? null : ORIGIN) : init.origin;
    if (origin !== null) headers.set("origin", origin);
    return handle(new Request(`${ORIGIN}${path}`, { ...init, headers }), this.env, { now: () => clock, fetch: fakeFetch });
  }

  /** The answer arrives: applies the cookies it sets or clears, to whatever the browser holds by now. */
  receive(response: Response): void {
    for (const setCookie of response.headers.getSetCookie()) {
      const [pair] = setCookie.split(";");
      const [name, value] = pair!.split("=") as [string, string];
      if (/Max-Age=0/.test(setCookie)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  /** The session this browser's cookie carries now, as `GET /api/auth/session` reports it. */
  async sessionId(): Promise<string> {
    const body = (await (await this.request("/api/auth/session")).json()) as { sessionId?: string };
    return body.sessionId ?? "";
  }

  /** An account write as the app sends it: naming the session the app showed. */
  async write(path: string, method: "POST" | "DELETE", sessionId?: string): Promise<Response> {
    return this.request(path, { method, headers: { [SESSION_HEADER]: sessionId ?? (await this.sessionId()) } });
  }

  /** The address the app starts a sign-in or a link at: a link names the session the app showed. */
  async startPath(provider: "google" | "apple", link: boolean): Promise<string> {
    return `/api/auth/${provider}/start${link ? `?link=1&session=${await this.sessionId()}` : ""}`;
  }

  /** Runs a whole Google sign-in, with the provider returning `subject`. */
  async signInWithGoogle(subject: string, link = false, more: Record<string, unknown> = {}): Promise<Response> {
    const start = await this.request(await this.startPath("google", link));
    expect(start.status).toBe(302);
    const authorize = new URL(start.headers.get("location")!);
    const nonce = authorize.searchParams.get("nonce")!;
    nextGoogleToken = () => google.sign({ ...idClaims("https://accounts.google.com", "google-client", subject, nonce), ...more });
    return this.request(`/api/auth/google/callback?state=${authorize.searchParams.get("state")}&code=auth-code`);
  }

  async signInWithApple(subject: string, link = false): Promise<Response> {
    const start = await this.request(await this.startPath("apple", link));
    const authorize = new URL(start.headers.get("location")!);
    const token = await apple.sign(idClaims("https://appleid.apple.com", "apple-services-id", subject, authorize.searchParams.get("nonce")!));
    const form = new URLSearchParams({ state: authorize.searchParams.get("state")!, code: "c", id_token: token });
    // Apple's page posts cross-site: its Origin is Apple's.
    return this.request("/api/auth/apple/callback", { method: "POST", body: form, origin: "https://appleid.apple.com" });
  }
}

function idClaims(iss: string, aud: string, sub: string, nonce: string): Record<string, unknown> {
  return { iss, aud, sub, nonce, iat: clock / 1000, exp: clock / 1000 + 600 };
}

function outcome(response: Response): string | null {
  return new URL(response.headers.get("location") ?? `${ORIGIN}/`).searchParams.get("account");
}

beforeEach(async () => {
  clearKeyCache();
  db = createTestD1();
  clock = START;
  tokenRequests = [];
  tokenEndpointFailure = null;
  google = await createTestProvider("g1");
  apple = await createTestProvider("a1");
});

describe("routing and switches", () => {
  it("passes non-API paths to the static assets", async () => {
    const response = await new Browser().request("/cells");
    expect(await response.text()).toBe("asset");
  });

  it("reports health and which features are on", async () => {
    const response = await new Browser(makeEnv({ AUTH_ENABLED: undefined })).request("/api/health");
    expect(await response.json()).toEqual({ ok: true, accounts: false, sync: false });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("answers 503 for every account and sync request the app makes while sign-in is off", async () => {
    const browser = new Browser(makeEnv({ AUTH_ENABLED: "false" }));
    for (const path of ["/api/auth/session", "/api/account/sessions", "/api/auth/google/other"]) {
      expect((await browser.request(path)).status).toBe(503);
    }
    expect((await browser.request("/api/sync", { method: "POST", body: "{}" })).status).toBe(503);
  });

  it.each([
    ["with its address", ORIGIN],
    ["with no address set", undefined],
  ])("sends a start or a callback back to the app while sign-in is off, %s", async (_name, origin) => {
    const browser = new Browser(makeEnv({ AUTH_ENABLED: "false", APP_ORIGIN: origin as string }));
    const form = new URLSearchParams({ state: "s", id_token: "t" });
    for (const response of [
      await browser.request("/api/auth/google/start"),
      await browser.request("/api/auth/apple/start?link=1&session=s"),
      await browser.request("/api/auth/google/callback?state=s&code=c"),
      await browser.request("/api/auth/apple/callback", { method: "POST", body: form, origin: "https://appleid.apple.com" }),
    ]) {
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe("/?account=unavailable");
      expect(response.headers.getSetCookie()).toEqual([]);
    }
  });

  it("has no accounts and no sync on any address but the app's own", async () => {
    const browser = new Browser();
    await browser.signInWithGoogle("g-sub");
    const cookie = `__Host-choptima_session=${browser.cookies.get("__Host-choptima_session")!}`;
    for (const address of ["https://preview.example", ORIGIN.replace("https:", "http:"), `${ORIGIN}:8443`]) {
      const at = (path: string, method = "GET") =>
        handle(new Request(`${address}${path}`, { method, headers: { cookie, origin: ORIGIN } }), makeEnv(), { now: () => clock, fetch: fakeFetch });
      expect(await (await at("/api/health")).json()).toEqual({ ok: true, accounts: false, sync: false });
      expect((await at("/api/auth/google/start")).headers.get("location")).toBe("/?account=unavailable");
      for (const [path, method] of [["/api/auth/session", "GET"], ["/api/account", "DELETE"], ["/api/sync", "POST"]] as const) {
        expect((await at(path, method)).status).toBe(503);
      }
      expect(await (await at("/cells")).text()).toBe("asset");
    }
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM oauth_transactions").get()).toEqual({ n: 0 });
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM users").get()).toEqual({ n: 1 });
  });

  it("limits account requests and sync by address before it looks anything up", async () => {
    const keys: string[] = [];
    const limiter = { limit: async ({ key }: { key: string }) => { keys.push(key); return { success: false }; } };
    const refuse = (): never => { throw new Error("looked up"); };
    const browser = new Browser(makeEnv({ ACCOUNT_LIMITER: limiter, DB: { prepare: refuse, batch: refuse } }));
    browser.cookies.set("__Host-choptima_session", "a".repeat(43));
    const headers = { "cf-connecting-ip": "192.0.2.1" };
    for (const [path, method] of [["/api/auth/session", "GET"], ["/api/auth/signout", "POST"], ["/api/account", "DELETE"], ["/api/sync", "POST"]] as const) {
      const response = await browser.request(path, { method, headers });
      expect([response.status, await response.json()]).toEqual([429, { error: "rate-limited" }]);
    }
    expect(keys).toEqual(Array(4).fill("account:192.0.2.1"));
  });

  it("answers no path that has more parts than its endpoint", async () => {
    const browser = new Browser();
    await browser.signInWithGoogle("g-sub");
    const id = await browser.sessionId();
    for (const path of ["/api/auth/session/x", "/api/auth/google/start/x", "/api/auth/google/callback/x", "/api/account/sessions/x/y"]) {
      expect((await browser.request(path)).status).toBe(404);
    }
    expect((await browser.write("/api/auth/signout/x", "POST", id)).status).toBe(404);
    expect((await browser.write(`/api/account/sessions/${id}/x`, "DELETE", id)).status).toBe(404);
    expect(await browser.sessionId()).toBe(id);
  });

  it("keeps sync off while SYNC_ENABLED is not true, even with sign-in on", async () => {
    const browser = new Browser(makeEnv({ SYNC_ENABLED: undefined }));
    expect((await browser.request("/api/sync", { method: "POST", body: "{}" })).status).toBe(503);
  });

  it("sends the browser back with an outcome, not JSON, when a provider is not configured", async () => {
    const browser = new Browser(makeEnv({ GOOGLE_CLIENT_SECRET: undefined }));
    browser.cookies.set("__Host-choptima_oauth", "a".repeat(43));
    const response = await browser.request("/api/auth/google/start");
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`${ORIGIN}/?account=unavailable`);
    // A sign-in another tab has under way keeps its transaction cookie.
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(browser.cookies.has("__Host-choptima_oauth")).toBe(true);
  });

  it("sends the browser back with an outcome when sign-in starts or callbacks are rate-limited", async () => {
    const limiter = { limit: async () => ({ success: false }) };
    const browser = new Browser(makeEnv({ AUTH_LIMITER: limiter }));
    const start = await browser.request("/api/auth/apple/start");
    expect(start.status).toBe(303);
    expect(outcome(start)).toBe("rate-limited");
    const callback = await browser.request("/api/auth/google/callback?state=s&code=c");
    expect(callback.status).toBe(303);
    expect(outcome(callback)).toBe("rate-limited");
    const form = new URLSearchParams({ state: "s", id_token: "t" });
    const apple = await browser.request("/api/auth/apple/callback", { method: "POST", body: form, origin: "https://appleid.apple.com" });
    expect(apple.status).toBe(303);
    expect(outcome(apple)).toBe("rate-limited");
  });

  it("returns 404 for unknown API paths and unknown providers", async () => {
    const browser = new Browser();
    expect((await browser.request("/api/nope")).status).toBe(404);
    expect((await browser.request("/api/auth/facebook/start")).status).toBe(404);
  });
});

describe("the email address a sign-in brings", () => {
  const stored = () => db.raw.prepare("SELECT subject, email, email_verified AS verified, email_is_relay AS relay FROM identities ORDER BY created_at, subject").all().map((row) => ({ ...row }));

  it("is kept beside the method, replaced by a newer one, and kept when none comes", async () => {
    await new Browser().signInWithGoogle("g", false, { email: "old@b.example", email_verified: true });
    expect(stored()).toEqual([{ subject: "g", email: "old@b.example", verified: 1, relay: 0 }]);
    await new Browser().signInWithGoogle("g", false, { email: "new@b.example", email_verified: true });
    await new Browser().signInWithGoogle("g");
    expect(stored()).toEqual([{ subject: "g", email: "new@b.example", verified: 1, relay: 0 }]);
  });

  it("never joins two accounts that have the same one", async () => {
    await new Browser().signInWithGoogle("g1", false, { email: "a@b.example", email_verified: true });
    await new Browser().signInWithGoogle("g2", false, { email: "a@b.example", email_verified: true });
    expect(db.raw.prepare("SELECT COUNT(*) AS count FROM users").get()).toMatchObject({ count: 2 });
  });

  it("is not taken when the sign-in did not become the account's", async () => {
    await new Browser().signInWithGoogle("g1", false, { email: "a@b.example" });
    const other = new Browser();
    await other.signInWithApple("a1");
    expect(outcome(await other.signInWithGoogle("g1", true, { email: "changed@b.example" }))).toBe("identity-in-use");
    expect(stored()).toContainEqual({ subject: "g1", email: "a@b.example", verified: 0, relay: 0 });
  });
});

describe("Google sign-in", () => {
  it("sends the user to Google with PKCE, state, nonce, and only the email scope", async () => {
    const start = await new Browser().request("/api/auth/google/start");
    const url = new URL(start.headers.get("location")!);
    expect(url.origin + url.pathname).toBe(GOOGLE.authorizeUrl);
    expect(url.searchParams.get("scope")).toBe("openid email");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("redirect_uri")).toBe(`${ORIGIN}/api/auth/google/callback`);
    expect(start.headers.get("set-cookie")).toMatch(/^__Host-choptima_oauth=.*Secure; HttpOnly; SameSite=Lax$/);
    for (const [name, value] of Object.entries(API_HEADERS)) expect(start.headers.get(name)).toBe(value);
  });

  it("creates an account, sets a session cookie, and reports who is signed in", async () => {
    const browser = new Browser();
    const callback = await browser.signInWithGoogle("g-sub");
    expect(callback.status).toBe(303);
    expect(outcome(callback)).toBe("signed-in");
    expect(callback.headers.getSetCookie().find((c) => c.startsWith("__Host-choptima_session="))).toMatch(/HttpOnly; SameSite=Lax/);
    expect(tokenRequests[0]!.get("code_verifier")).toMatch(/^[A-Za-z0-9_-]{64}$/);
    const session = await (await browser.request("/api/auth/session")).json();
    expect(session).toMatchObject({ signedIn: true, providers: ["google"] });
  });

  it("stores only a hash of the session token", async () => {
    const browser = new Browser();
    await browser.signInWithGoogle("g-sub");
    const token = browser.cookies.get("__Host-choptima_session")!;
    const rows = db.raw.prepare("SELECT token_hash FROM sessions").all() as { token_hash: string }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]!.token_hash).not.toContain(token);
  });

  it("signs the same subject in to the same account", async () => {
    await new Browser().signInWithGoogle("g-sub");
    await new Browser().signInWithGoogle("g-sub");
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM users").get()).toEqual({ n: 1 });
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM sessions").get()).toEqual({ n: 2 });
  });

  it("refuses a callback whose state does not match", async () => {
    const browser = new Browser();
    await browser.request("/api/auth/google/start");
    const response = await browser.request("/api/auth/google/callback?state=wrong&code=c");
    expect(outcome(response)).toBe("failed");
    expect(browser.cookies.has("__Host-choptima_session")).toBe(false);
  });

  it("refuses a callback from a browser that did not start the sign-in", async () => {
    const victim = new Browser();
    const start = await new Browser().request("/api/auth/google/start");
    const state = new URL(start.headers.get("location")!).searchParams.get("state");
    const response = await victim.request(`/api/auth/google/callback?state=${state}&code=c`);
    expect(outcome(response)).toBe("expired");
  });

  it("uses a sign-in transaction once only", async () => {
    const browser = new Browser();
    const start = await browser.request("/api/auth/google/start");
    const authorize = new URL(start.headers.get("location")!);
    const oauthCookie = browser.cookies.get("__Host-choptima_oauth")!;
    nextGoogleToken = () => google.sign(idClaims("https://accounts.google.com", "google-client", "g", authorize.searchParams.get("nonce")!));
    const callbackPath = `/api/auth/google/callback?state=${authorize.searchParams.get("state")}&code=c`;
    expect(outcome(await browser.request(callbackPath))).toBe("signed-in");
    browser.cookies.set("__Host-choptima_oauth", oauthCookie);
    expect(outcome(await browser.request(callbackPath))).toBe("expired");
  });

  it("expires a sign-in that takes longer than ten minutes", async () => {
    const browser = new Browser();
    const start = await browser.request("/api/auth/google/start");
    const state = new URL(start.headers.get("location")!).searchParams.get("state");
    clock += 601_000;
    expect(outcome(await browser.request(`/api/auth/google/callback?state=${state}&code=c`))).toBe("expired");
  });

  it("refuses an ID token whose nonce belongs to another sign-in", async () => {
    const browser = new Browser();
    const start = await browser.request("/api/auth/google/start");
    const state = new URL(start.headers.get("location")!).searchParams.get("state");
    nextGoogleToken = () => google.sign(idClaims("https://accounts.google.com", "google-client", "g", "someone-elses-nonce"));
    expect(outcome(await browser.request(`/api/auth/google/callback?state=${state}&code=c`))).toBe("failed");
  });

  it("sends the browser back with a failure when Google's token endpoint cannot be reached", async () => {
    const browser = new Browser();
    const start = await browser.request("/api/auth/google/start");
    const state = new URL(start.headers.get("location")!).searchParams.get("state");
    tokenEndpointFailure = new Error("network down");
    const response = await browser.request(`/api/auth/google/callback?state=${state}&code=c`);
    expect(response.status).toBe(303);
    expect(outcome(response)).toBe("failed");
  });

  it("gives up on a token endpoint that never finishes its answer", async () => {
    const browser = new Browser();
    const authorize = new URL((await browser.request("/api/auth/google/start")).headers.get("location")!);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      nextGoogleToken = () => new Promise(() => {});
      const waiting = browser.request(`/api/auth/google/callback?state=${authorize.searchParams.get("state")}&code=c`);
      await vi.waitFor(() => expect(tokenRequests).toHaveLength(1));
      await vi.advanceTimersByTimeAsync(PROVIDER_TIMEOUT_MS);
      expect(outcome(await waiting)).toBe("failed");
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives two first sign-ins racing with one new identity the same account", async () => {
    const browsers = [new Browser(), new Browser()];
    const tokens = new Map<string, string>();
    const callbacks: string[] = [];
    for (const [index, browser] of browsers.entries()) {
      const authorize = new URL((await browser.request("/api/auth/google/start")).headers.get("location")!);
      tokens.set(`code-${index}`, await google.sign(idClaims("https://accounts.google.com", "google-client", "new-sub", authorize.searchParams.get("nonce")!)));
      callbacks.push(`/api/auth/google/callback?state=${authorize.searchParams.get("state")}&code=code-${index}`);
    }
    nextGoogleToken = async () => tokens.get(tokenRequests[tokenRequests.length - 1]!.get("code")!)!;
    const results = await Promise.all(browsers.map((browser, index) => browser.request(callbacks[index]!)));
    expect(results.map(outcome)).toEqual(["signed-in", "signed-in"]);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM users").get()).toEqual({ n: 1 });
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM identities").get()).toEqual({ n: 1 });
  });

  it("reports a cancelled sign-in", async () => {
    const browser = new Browser();
    const start = await browser.request("/api/auth/google/start");
    const state = new URL(start.headers.get("location")!).searchParams.get("state");
    expect(outcome(await browser.request(`/api/auth/google/callback?state=${state}&error=access_denied`))).toBe("cancelled");
  });
});

describe("Sign in with Apple", () => {
  it("uses form_post and asks for the email address but no name", async () => {
    const start = await new Browser().request("/api/auth/apple/start");
    const url = new URL(start.headers.get("location")!);
    expect(url.searchParams.get("response_mode")).toBe("form_post");
    expect(url.searchParams.get("scope")).toBe("email");
    // Apple returns with a cross-site POST, which a Lax cookie would not accompany.
    expect(start.headers.get("set-cookie")).toMatch(/^__Host-choptima_oauth=.*SameSite=None$/);
  });

  it("signs in from Apple's cross-site POST", async () => {
    const browser = new Browser();
    expect(outcome(await browser.signInWithApple("a-sub"))).toBe("signed-in");
    expect(await (await browser.request("/api/auth/session")).json()).toMatchObject({ signedIn: true, providers: ["apple"] });
  });

  it("refuses a callback that is not a URL-encoded form, or is too large", async () => {
    for (const [body, type] of [
      ['{"id_token":"x"}', "application/json"],
      [`state=x&id_token=${"a".repeat(20_000)}`, "application/x-www-form-urlencoded"],
    ] as const) {
      const browser = new Browser();
      await browser.request("/api/auth/apple/start");
      const response = await browser.request("/api/auth/apple/callback", {
        method: "POST",
        body,
        headers: { "content-type": type },
        origin: "https://appleid.apple.com",
      });
      expect(outcome(response)).toBe("failed");
    }
  });

  it("refuses a token signed with Google's key as Apple's", async () => {
    const browser = new Browser();
    const start = await browser.request("/api/auth/apple/start");
    const authorize = new URL(start.headers.get("location")!);
    const token = await google.sign(idClaims("https://appleid.apple.com", "apple-services-id", "a", authorize.searchParams.get("nonce")!));
    const form = new URLSearchParams({ state: authorize.searchParams.get("state")!, id_token: token });
    const response = await browser.request("/api/auth/apple/callback", { method: "POST", body: form, origin: "https://appleid.apple.com" });
    expect(outcome(response)).toBe("failed");
  });
});

describe("linking", () => {
  it("links Apple to a Google account, and either signs in to the same account", async () => {
    const browser = new Browser();
    await browser.signInWithGoogle("g-sub");
    expect(outcome(await browser.signInWithApple("a-sub", true))).toBe("linked");
    expect(await (await browser.request("/api/auth/session")).json()).toMatchObject({ providers: ["apple", "google"] });
    await new Browser().signInWithApple("a-sub");
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM users").get()).toEqual({ n: 1 });
  });

  it("will not take over an identity that belongs to another account", async () => {
    await new Browser().signInWithApple("a-sub");
    const browser = new Browser();
    await browser.signInWithGoogle("g-sub");
    expect(outcome(await browser.signInWithApple("a-sub", true))).toBe("identity-in-use");
  });

  it("drops a link whose session ended before the provider answered", async () => {
    const browser = new Browser();
    await browser.signInWithGoogle("g-sub");
    const start = await browser.request(await browser.startPath("apple", true));
    const authorize = new URL(start.headers.get("location")!);
    await browser.write("/api/auth/signout", "POST");
    const token = await apple.sign(idClaims("https://appleid.apple.com", "apple-services-id", "a-sub", authorize.searchParams.get("nonce")!));
    const form = new URLSearchParams({ state: authorize.searchParams.get("state")!, id_token: token });
    const response = await browser.request("/api/auth/apple/callback", { method: "POST", body: form, origin: "https://appleid.apple.com" });
    expect(outcome(response)).toBe("expired");
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM identities").get()).toEqual({ n: 1 });
  });

  it("does not link a second identity from the same provider", async () => {
    const browser = new Browser();
    await browser.signInWithGoogle("g-sub");
    expect(outcome(await browser.signInWithGoogle("other-google-sub", true))).toBe("provider-already-linked");
  });

  it("needs a session to start linking, and sends the browser back with an outcome without one", async () => {
    const response = await new Browser().request("/api/auth/apple/start?link=1");
    expect(response.status).toBe(303);
    expect(outcome(response)).toBe("signed-out");
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM oauth_transactions").get()).toEqual({ n: 0 });
  });

  it("starts no link when the browser carries another session than the one the app showed", async () => {
    const browser = new Browser();
    await browser.signInWithGoogle("account-a");
    const shown = await browser.sessionId();
    // Another tab signs this browser in to another account, replacing the shared cookie.
    await browser.signInWithGoogle("account-b");
    const now = await browser.sessionId();
    browser.cookies.set("__Host-choptima_oauth", "a".repeat(43));

    for (const provider of ["google", "apple"]) {
      for (const query of [`?link=1&session=${shown}`, "?link=1&session=", "?link=1", `?link=1&session=${now}x`]) {
        const response = await browser.request(`/api/auth/${provider}/start${query}`);
        expect(response.status).toBe(303);
        expect(response.headers.get("location")).toBe(`${ORIGIN}/?account=session-changed`);
        // A sign-in another tab has under way keeps its transaction cookie.
        expect(response.headers.getSetCookie()).toEqual([]);
      }
    }
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM oauth_transactions").get()).toEqual({ n: 0 });
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM identities").get()).toEqual({ n: 2 });

    // Chosen again for the account shown now, the link goes to that account.
    expect(outcome(await browser.signInWithApple("a-sub", true))).toBe("linked");
    expect(await (await browser.request("/api/auth/session")).json()).toMatchObject({ sessionId: now, providers: ["apple", "google"] });
  });

  it("links to the account it was chosen for when another tab signs in after the start", async () => {
    const browser = new Browser();
    await browser.signInWithGoogle("account-a");
    const chosen = browser.cookies.get("__Host-choptima_session")!;
    const authorize = new URL((await browser.request(await browser.startPath("apple", true))).headers.get("location")!);
    const link = browser.cookies.get("__Host-choptima_oauth")!;
    await browser.signInWithGoogle("account-b");
    browser.cookies.set("__Host-choptima_oauth", link);
    const token = await apple.sign(idClaims("https://appleid.apple.com", "apple-services-id", "a-sub", authorize.searchParams.get("nonce")!));
    const form = new URLSearchParams({ state: authorize.searchParams.get("state")!, id_token: token });
    const response = await browser.request("/api/auth/apple/callback", { method: "POST", body: form, origin: "https://appleid.apple.com" });
    expect(outcome(response)).toBe("linked");
    expect(await (await browser.request("/api/auth/session")).json()).toMatchObject({ providers: ["google"] });
    browser.cookies.set("__Host-choptima_session", chosen);
    expect(await (await browser.request("/api/auth/session")).json()).toMatchObject({ providers: ["apple", "google"] });
  });

  it("never passes the session ID in the address on to the provider, and the ID opens nothing without the cookie", async () => {
    const browser = new Browser();
    await browser.signInWithGoogle("g-sub");
    const id = await browser.sessionId();
    for (const provider of ["google", "apple"] as const) {
      const start = await browser.request(await browser.startPath(provider, true));
      expect(start.status).toBe(302);
      expect(start.headers.get("location")).not.toContain(id);
      expect(start.headers.get("referrer-policy")).toBe("no-referrer");
      expect(start.headers.get("cache-control")).toBe("no-store");
    }
    // Someone who has only the ID: as the header, as the address, and as the cookie itself.
    const stranger = new Browser();
    expect((await stranger.write("/api/account", "DELETE", id)).status).toBe(401);
    expect(outcome(await stranger.request(`/api/auth/apple/start?link=1&session=${id}`))).toBe("signed-out");
    stranger.cookies.set("__Host-choptima_session", id);
    expect(await (await stranger.request("/api/auth/session")).json()).toEqual({ signedIn: false });
    expect((await stranger.write("/api/account", "DELETE", id)).status).toBe(401);
  });

  it("unlinks a provider but never the last one", async () => {
    const browser = new Browser();
    await browser.signInWithGoogle("g-sub");
    await browser.signInWithApple("a-sub", true);
    expect((await browser.write("/api/account/identities/apple", "DELETE")).status).toBe(200);
    const last = await browser.write("/api/account/identities/google", "DELETE");
    expect(last.status).toBe(409);
    expect(await last.json()).toEqual({ error: "last-identity" });
  });
});

describe("sessions and account deletion", () => {
  it("lists sessions and revokes another device's", async () => {
    const phone = new Browser();
    const laptop = new Browser();
    await phone.signInWithGoogle("g-sub");
    await laptop.signInWithGoogle("g-sub");
    const { sessions } = (await laptop.request("/api/account/sessions").then((r) => r.json())) as { sessions: { id: string; current: boolean }[] };
    expect(sessions).toHaveLength(2);
    const other = sessions.find((s) => !s.current)!;
    expect((await laptop.write(`/api/account/sessions/${other.id}`, "DELETE")).status).toBe(200);
    expect(await (await phone.request("/api/auth/session")).json()).toEqual({ signedIn: false });
  });

  it("takes no other Barefoot app's session as its own, and lists and ends it by its app", async () => {
    const browser = new Browser();
    await browser.signInWithGoogle("g-sub");
    const id = await browser.sessionId();
    // Another app's Worker stores a session on the same account.
    const token = "b".repeat(43);
    db.raw
      .prepare("INSERT INTO sessions (id, user_id, token_hash, app, client, created_at, last_seen_at, expires_at) SELECT 'theirs', user_id, ?, 'blender', 'web', created_at, last_seen_at, expires_at FROM sessions")
      .run(await sha256Base64Url(token));
    const other = new Browser();
    other.cookies.set("__Host-choptima_session", token);
    expect(await (await other.request("/api/auth/session")).json()).toEqual({ signedIn: false });
    expect((await other.write("/api/account", "DELETE", "theirs")).status).toBe(401);
    expect((await call(other, { deviceId: "d1", cursor: 0, changes: [] })).status).toBe(401);

    const list = async () => ((await (await browser.request("/api/account/sessions")).json()) as { sessions: { id: string; app: string }[] }).sessions.map((s) => [s.id, s.app]).sort();
    expect(await list()).toEqual([[id, "choptima"], ["theirs", "blender"]].sort());
    expect((await browser.write("/api/account/sessions/theirs", "DELETE")).status).toBe(200);
    expect(await list()).toEqual([[id, "choptima"]]);
  });

  it("keeps everyone signed in when the app column arrives, and names a session when it is used here", async () => {
    const browser = new Browser();
    await browser.signInWithGoogle("g-sub");
    // As the table stood before migration 0003, then the migration over its rows.
    db.raw.exec("ALTER TABLE sessions DROP COLUMN app");
    db.raw.exec(readFileSync(join(import.meta.dirname, "..", "migrations", "0003_session_app.sql"), "utf8"));
    // A sibling's Worker that does not name itself yet still stores a session.
    db.raw
      .prepare("INSERT INTO sessions (id, user_id, token_hash, client, created_at, last_seen_at, expires_at) SELECT 'theirs', user_id, 'hash', 'web', created_at, last_seen_at, expires_at FROM sessions")
      .run();
    const apps = () => db.raw.prepare("SELECT id, app FROM sessions ORDER BY id = 'theirs'").all();
    expect(apps().map((row) => row.app)).toEqual([null, null]);
    const id = await browser.sessionId();
    expect(id).not.toBe("");
    expect(apps()).toEqual([{ id, app: "choptima" }, { id: "theirs", app: null }]);
  });

  describe("a fresh sign-in", () => {
    const OLD = 600_000;
    /** Signs in again with `provider` as `subject`, to confirm the session the browser carries. */
    async function confirm(browser: Browser, provider: "google" | "apple", subject: string): Promise<Response> {
      const start = await browser.request(`/api/auth/${provider}/start?confirm=1&session=${await browser.sessionId()}`);
      expect(start.status).toBe(302);
      const params = new URL(start.headers.get("location")!).searchParams;
      const [state, nonce] = [params.get("state")!, params.get("nonce")!];
      if (provider === "google") {
        nextGoogleToken = () => google.sign(idClaims("https://accounts.google.com", "google-client", subject, nonce));
        return browser.request(`/api/auth/google/callback?state=${state}&code=c`);
      }
      const form = new URLSearchParams({ state, id_token: await apple.sign(idClaims("https://appleid.apple.com", "apple-services-id", subject, nonce)) });
      return browser.request("/api/auth/apple/callback", { method: "POST", body: form, origin: "https://appleid.apple.com" });
    }
    const confirmed = async (browser: Browser) => ((await (await browser.request("/api/auth/session")).json()) as { confirmed: boolean }).confirmed;

    it("is needed to delete the account and to link a method, once ten minutes have passed", async () => {
      const browser = new Browser();
      await browser.signInWithGoogle("g-sub");
      clock += OLD - 1;
      expect(await confirmed(browser)).toBe(true);
      clock += 1;
      expect(await confirmed(browser)).toBe(false);
      const refused = await browser.write("/api/account", "DELETE");
      expect([refused.status, await refused.json()]).toEqual([403, { error: "confirm-first" }]);
      const link = await browser.request(await browser.startPath("apple", true));
      expect(outcome(link)).toBe("confirm-first");
      expect(link.headers.getSetCookie()).toEqual([]);
      expect(db.raw.prepare("SELECT COUNT(*) AS n FROM users").get()).toEqual({ n: 1 });
      expect(db.raw.prepare("SELECT COUNT(*) AS n FROM oauth_transactions").get()).toEqual({ n: 0 });
      // Everything else goes on.
      expect((await browser.request("/api/account/sessions")).status).toBe(200);
    });

    it("comes from any linked method, on the same session, and lasts ten minutes", async () => {
      const browser = new Browser();
      await browser.signInWithGoogle("g-sub");
      expect(outcome(await browser.signInWithApple("a-sub", true))).toBe("linked");
      const id = await browser.sessionId();
      for (const [provider, subject] of [["google", "g-sub"], ["apple", "a-sub"]] as const) {
        clock += OLD;
        expect(await confirmed(browser)).toBe(false);
        const answer = await confirm(browser, provider, subject);
        expect(outcome(answer)).toBe("confirmed");
        expect(answer.headers.getSetCookie()).toEqual([]);
        expect(await confirmed(browser)).toBe(true);
      }
      expect(await browser.sessionId()).toBe(id);
      expect(db.raw.prepare("SELECT COUNT(*) AS n FROM sessions").get()).toEqual({ n: 1 });
      expect((await browser.write("/api/account", "DELETE")).status).toBe(200);
    });

    it("does not come from a sign-in that is not linked to the account, new or another account's, and links none", async () => {
      await new Browser().signInWithApple("someone");
      const browser = new Browser();
      await browser.signInWithGoogle("g-sub");
      clock += OLD;
      for (const [provider, subject] of [["google", "other-google"], ["apple", "someone"], ["apple", "new-apple"]] as const) {
        expect(outcome(await confirm(browser, provider, subject))).toBe("confirm-other");
        expect(await confirmed(browser)).toBe(false);
      }
      expect(db.raw.prepare("SELECT COUNT(*) AS n FROM identities").get()).toEqual({ n: 2 });
      expect((await browser.write("/api/account", "DELETE")).status).toBe(403);
    });

    it("is stored apart from a link, so that a Worker that does not know it links nothing", async () => {
      const browser = new Browser();
      await browser.signInWithGoogle("g-sub");
      const id = await browser.sessionId();
      await browser.request(`/api/auth/apple/start?confirm=1&session=${id}`);
      expect(db.raw.prepare("SELECT link_session_id, confirm_session_id FROM oauth_transactions").all()).toEqual([{ link_session_id: null, confirm_session_id: id }]);
    });

    it("ends with the session that asked for it", async () => {
      const browser = new Browser();
      await browser.signInWithGoogle("g-sub");
      const start = await browser.request(`/api/auth/google/start?confirm=1&session=${await browser.sessionId()}`);
      const params = new URL(start.headers.get("location")!).searchParams;
      nextGoogleToken = () => google.sign(idClaims("https://accounts.google.com", "google-client", "g-sub", params.get("nonce")!));
      await browser.write("/api/auth/signout", "POST");
      expect(outcome(await browser.request(`/api/auth/google/callback?state=${params.get("state")!}&code=c`))).toBe("expired");
      expect(db.raw.prepare("SELECT COUNT(*) AS n FROM sessions").get()).toEqual({ n: 0 });
    });

    it("on one device allows nothing on another", async () => {
      const [left, mine] = [new Browser(), new Browser()];
      await left.signInWithGoogle("g-sub");
      await mine.signInWithGoogle("g-sub");
      clock += OLD;
      expect(outcome(await confirm(mine, "google", "g-sub"))).toBe("confirmed");
      expect((await left.write("/api/account", "DELETE")).status).toBe(403);
    });

    it("is asked for only by the browser's own session", async () => {
      const browser = new Browser();
      expect(outcome(await browser.request("/api/auth/google/start?confirm=1&session=x"))).toBe("signed-out");
      await browser.signInWithGoogle("g-sub");
      expect(outcome(await browser.request("/api/auth/google/start?confirm=1&session=x"))).toBe("session-changed");
    });
  });

  it("cannot revoke a session of another account", async () => {
    const mine = new Browser();
    const theirs = new Browser();
    await mine.signInWithGoogle("me");
    await theirs.signInWithGoogle("them");
    const { sessions } = (await theirs.request("/api/account/sessions").then((r) => r.json())) as { sessions: { id: string }[] };
    expect((await mine.write(`/api/account/sessions/${sessions[0]!.id}`, "DELETE")).status).toBe(404);
  });

  it("signs out", async () => {
    const browser = new Browser();
    await browser.signInWithGoogle("g-sub");
    await browser.write("/api/auth/signout", "POST");
    expect(await (await browser.request("/api/auth/session")).json()).toEqual({ signedIn: false });
    // Signed out already: there is no session to name, and signing out again is not refused.
    expect((await browser.request("/api/auth/signout", { method: "POST" })).status).toBe(200);
  });

  it("ends a session after 90 days", async () => {
    const browser = new Browser();
    await browser.signInWithGoogle("g-sub");
    clock += 90 * 86_400_000;
    expect(await (await browser.request("/api/auth/session")).json()).toEqual({ signedIn: false });
  });

  it("refuses cookie-authenticated writes from another origin", async () => {
    const browser = new Browser();
    await browser.signInWithGoogle("g-sub");
    for (const origin of ["https://evil.example", null]) {
      expect((await browser.request("/api/account", { method: "DELETE", origin })).status).toBe(403);
      expect((await browser.request("/api/sync", { method: "POST", body: "{}", origin })).status).toBe(403);
    }
  });

  it("deletes the account with its identities, sessions, and synced records", async () => {
    const browser = new Browser();
    await browser.signInWithGoogle("g-sub");
    await browser.signInWithApple("a-sub", true);
    await sync(browser, { deviceId: "d1", cursor: 0, changes: [change("runRecord", "r1", "1")] });
    expect((await browser.write("/api/account", "DELETE")).status).toBe(200);
    for (const table of ["users", "identities", "sessions", "record_versions", "oauth_transactions"]) {
      expect(db.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()).toEqual({ n: 0 });
    }
    // The cookie stays, and names nothing.
    expect(await (await browser.request("/api/auth/session")).json()).toEqual({ signedIn: false });
  });

  it("takes what the other Barefoot apps synced to the account along, and leaves other accounts alone", async () => {
    const them = new Browser();
    await them.signInWithGoogle("them");
    const me = new Browser();
    await me.signInWithGoogle("me");
    // Stand-ins for the tables the siblings' own migrations add to this database, with the reference
    // to `users` each of them has (documentation/backend.md).
    for (const table of ["blender_versions", "planner_versions"]) {
      db.raw.exec(`CREATE TABLE ${table} (user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE)`);
      db.raw.exec(`INSERT INTO ${table} SELECT id FROM users`);
    }
    const [mine, theirs] = [await accountId(me), await accountId(them)];
    expect(mine).not.toBe(theirs);
    expect((await me.write("/api/account", "DELETE")).status).toBe(200);
    for (const table of ["blender_versions", "planner_versions"]) {
      expect(db.raw.prepare(`SELECT user_id FROM ${table}`).all()).toEqual([{ user_id: theirs }]);
    }
  });

  it("takes the shared settings, the email choices, and an unlinked method's address along", async () => {
    // Written here by hand: no app writes them yet (migrations/0006_shared_settings_and_email.sql).
    const them = new Browser();
    await them.signInWithGoogle("them");
    const me = new Browser();
    await me.signInWithGoogle("me");
    await me.signInWithApple("me-apple", true);
    const [mine, theirs] = [await accountId(me), await accountId(them)];
    for (const id of [mine, theirs]) {
      db.raw.prepare("INSERT INTO account_settings (user_id, name, value, changed_at, app) VALUES (?, 'theme', '\"dark\"', 0, 'blender')").run(id);
      db.raw.prepare("INSERT INTO email_choices (user_id, wanted, chosen, created_at, app, wording) VALUES (?, 1, 0, 1, 'choptima', '1')").run(id);
      db.raw.prepare("UPDATE identities SET email = provider || '@example.com', email_verified = 1, email_is_relay = 0 WHERE user_id = ?").run(id);
    }
    expect((await me.write("/api/account/identities/apple", "DELETE")).status).toBe(200);
    expect(db.raw.prepare("SELECT email FROM identities WHERE user_id = ?").all(mine)).toEqual([{ email: "google@example.com" }]);
    expect((await me.write("/api/account", "DELETE")).status).toBe(200);
    for (const table of ["account_settings", "email_choices", "identities"]) {
      expect(db.raw.prepare(`SELECT user_id FROM ${table}`).all()).toEqual([{ user_id: theirs }]);
    }
  });
});

describe("a response that arrives after another tab replaced the cookie", () => {
  const OAUTH = "__Host-choptima_oauth";
  const SESSION = "__Host-choptima_session";
  const LIMITED = { limit: async () => ({ success: false }) };

  /** Starts a sign-in and returns what the provider would send back for it. */
  async function begin(browser: Browser, provider: "google" | "apple", subject: string) {
    const start = await browser.request(`/api/auth/${provider}/start`);
    const params = new URL(start.headers.get("location")!).searchParams;
    const state = params.get("state")!;
    const token =
      provider === "google"
        ? await google.sign(idClaims("https://accounts.google.com", "google-client", subject, params.get("nonce")!))
        : await apple.sign(idClaims("https://appleid.apple.com", "apple-services-id", subject, params.get("nonce")!));
    /** Sends the provider's return; the answer is not applied until `receive`. */
    const send = (): Promise<Response> => {
      nextGoogleToken = async () => token;
      if (provider === "google") return browser.send(`/api/auth/google/callback?state=${state}&code=c`);
      return postApple(browser, new URLSearchParams({ state, id_token: token }));
    };
    const finish = async (): Promise<Response> => {
      const response = await send();
      browser.receive(response);
      return response;
    };
    return { state, send, finish };
  }

  function postApple(browser: Browser, body: BodyInit, type?: string): Promise<Response> {
    return browser.send("/api/auth/apple/callback", {
      method: "POST",
      body,
      origin: "https://appleid.apple.com",
      ...(type === undefined ? {} : { headers: { "content-type": type } }),
    });
  }

  describe.each(["google", "apple"] as const)("a database that fails during a %s sign-in", (provider) => {
    /** The database, failing on the statements that match. */
    function failingDb(match: RegExp): Env["DB"] {
      return {
        prepare: (sql: string) => {
          if (match.test(sql)) throw new Error("D1 is not answering");
          return db.prepare(sql);
        },
        batch: (statements: Parameters<Env["DB"]["batch"]>[0]) => db.batch(statements),
      } as Env["DB"];
    }

    let logged: ReturnType<typeof vi.spyOn>;
    beforeEach(() => { logged = vi.spyOn(console, "error").mockImplementation(() => undefined); });
    afterEach(() => { logged.mockRestore(); });

    it("ends as failed when the start cannot be stored", async () => {
      const response = await new Browser(makeEnv({ DB: failingDb(/INSERT INTO oauth_transactions/) })).request(`/api/auth/${provider}/start`);
      expect(response.status).toBe(303);
      expect(outcome(response)).toBe("failed");
      expect(response.headers.getSetCookie()).toEqual([]);
    });

    it("ends as failed when the callback fails before the account is touched, and can still complete", async () => {
      const browser = new Browser();
      const current = await begin(browser, provider, "sub");
      browser.setEnv(makeEnv({ DB: failingDb(/SELECT provider, state FROM oauth_transactions/) }));
      expect(outcome(await current.finish())).toBe("failed");
      browser.setEnv(makeEnv());
      expect(outcome(await current.finish())).toBe("signed-in");
    });

    it("ends as uncertain, not as nothing changed, when it fails once the account is being stored", async () => {
      const browser = new Browser();
      const current = await begin(browser, provider, "sub");
      browser.setEnv(makeEnv({ DB: failingDb(/INSERT INTO sessions/) }));
      const response = await current.finish();
      expect(response.status).toBe(303);
      expect(outcome(response)).toBe("uncertain");
      // The account was stored, so "nothing changed" would have been wrong; the browser is not signed in.
      expect(await db.prepare("SELECT COUNT(*) AS n FROM identities").first<{ n: number }>()).toEqual({ n: 1 });
      expect(response.headers.getSetCookie()).toEqual([]);
      // Only the error's own message is logged.
      expect(logged.mock.calls).toEqual([["sign-in error", "D1 is not answering"]]);
    });
  });

  describe.each(["google", "apple"] as const)("a refused callback, with a newer %s sign-in under way", (newer) => {
    it.each<[string, (browser: Browser, older: Record<"google" | "apple", Awaited<ReturnType<typeof begin>>>) => Promise<Response>, string]>([
      ["an older Google callback past the limit", async (b, older) => { b.setEnv(makeEnv({ AUTH_LIMITER: LIMITED })); return older.google.send(); }, "rate-limited"],
      ["an older Apple callback past the limit", async (b, older) => { b.setEnv(makeEnv({ AUTH_LIMITER: LIMITED })); return older.apple.send(); }, "rate-limited"],
      ["an older Google callback", (_b, older) => older.google.send(), "failed"],
      ["an older Apple callback", (_b, older) => older.apple.send(), "failed"],
      ["an older Google sign-in cancelled", (b, older) => b.send(`/api/auth/google/callback?state=${older.google.state}&error=access_denied`), "failed"],
      ["an older Apple sign-in cancelled", (b, older) => postApple(b, new URLSearchParams({ state: older.apple.state, error: "user_cancelled_authorize" })), "failed"],
      ["a Google callback with no state", (b) => b.send("/api/auth/google/callback?code=c"), "failed"],
      ["an Apple callback with no state", (b) => postApple(b, new URLSearchParams({ id_token: "t" })), "failed"],
      ["an Apple callback that is not a form", (b) => postApple(b, "{}", "application/json"), "failed"],
      ["an Apple callback that is too large", (b) => postApple(b, "a".repeat(20_000), "application/x-www-form-urlencoded"), "failed"],
    ])("%s leaves it to complete", async (_name, refused, expected) => {
      const browser = new Browser();
      const older = { google: await begin(browser, "google", "old-g"), apple: await begin(browser, "apple", "old-a") };
      const current = await begin(browser, newer, "new-sub");
      const cookie = browser.cookies.get(OAUTH);

      const response = await refused(browser, older);
      browser.receive(response);
      expect(outcome(response)).toBe(expected);
      expect(response.headers.getSetCookie()).toEqual([]);
      expect(browser.cookies.get(OAUTH)).toBe(cookie);

      browser.setEnv(makeEnv());
      expect(outcome(await current.finish())).toBe("signed-in");
      expect(db.raw.prepare("SELECT subject FROM identities").all()).toEqual([{ subject: "new-sub" }]);
    });
  });

  it.each(["google", "apple"] as const)("refuses a %s callback that carries the other provider's state, and uses nothing up", async (provider) => {
    const browser = new Browser();
    const current = await begin(browser, provider, "sub");
    const wrong =
      provider === "google"
        ? await postApple(browser, new URLSearchParams({ state: current.state, id_token: "t" }))
        : await browser.send(`/api/auth/google/callback?state=${current.state}&code=c`);
    expect(outcome(wrong)).toBe("failed");
    expect(outcome(await current.finish())).toBe("signed-in");
  });

  it("a callback that used up its own sign-in leaves one that started while the provider was asked", async () => {
    for (const provider of ["google", "apple"] as const) {
      const browser = new Browser();
      const first = await begin(browser, provider, "first");
      const answer = await first.send();
      expect(outcome(answer)).toBe("signed-in");
      const second = await begin(browser, provider, "second");
      browser.receive(answer);
      expect(outcome(await second.finish())).toBe("signed-in");
    }
  });

  it("a used-up sign-in stays used up though its cookie remains", async () => {
    for (const provider of ["google", "apple"] as const) {
      const browser = new Browser();
      const only = await begin(browser, provider, "sub");
      expect(outcome(await only.finish())).toBe("signed-in");
      expect(browser.cookies.has(OAUTH)).toBe(true);
      expect(outcome(await only.finish())).toBe("expired");
      // Two callbacks at once with one cookie: one gets it.
      const raced = await begin(browser, provider, "sub");
      expect((await Promise.all([raced.send(), raced.send()])).map(outcome).sort()).toEqual(["expired", "signed-in"]);
    }
  });

  it.each([
    ["sign-out", () => "/api/auth/signout", "POST"],
    ["account deletion", () => "/api/account", "DELETE"],
    ["ending this session", (id: string) => `/api/account/sessions/${id}`, "DELETE"],
  ] as const)("a delayed answer to %s leaves the session another tab signed in to", async (_name, path, method) => {
    const browser = new Browser();
    await browser.signInWithGoogle("account-a");
    const a = await browser.sessionId();
    const answer = await browser.send(path(a), { method, headers: { [SESSION_HEADER]: a } });
    expect(answer.status).toBe(200);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM sessions").get()).toEqual({ n: 0 });

    await browser.signInWithGoogle("account-b");
    const b = await browser.sessionId();
    browser.receive(answer);
    expect(answer.headers.getSetCookie()).toEqual([]);
    expect(b).not.toBe("");
    expect(await browser.sessionId()).toBe(b);
  });

  it.each([
    ["signed out", async (browser: Browser) => { await browser.write("/api/auth/signout", "POST"); }],
    ["revoked", async (browser: Browser) => { const id = await browser.sessionId(); await browser.write(`/api/account/sessions/${id}`, "DELETE", id); }],
    ["deleted with its account", async (browser: Browser) => { await browser.write("/api/account", "DELETE"); }],
    ["expired", async () => { clock += 90 * 86_400_000; }],
  ])("the cookie of a session that was %s is signed out everywhere, is never cleared, and is replaced by a sign-in", async (_name, end) => {
    const browser = new Browser();
    await browser.signInWithGoogle("g-sub");
    const id = await browser.sessionId();
    const dead = browser.cookies.get(SESSION)!;
    await end(browser);
    expect(browser.cookies.get(SESSION)).toBe(dead);

    // Each names the dead session too, as a tab that still shows it would.
    const headers = { [SESSION_HEADER]: id };
    const answers: [Response, number][] = [
      [await browser.request("/api/auth/session"), 200],
      [await browser.request("/api/auth/signout", { method: "POST", headers }), 200],
      [await browser.request("/api/account/sessions"), 401],
      [await browser.request(`/api/account/sessions/${id}`, { method: "DELETE", headers }), 401],
      [await browser.request("/api/account/identities/google", { method: "DELETE", headers }), 401],
      [await browser.request("/api/account", { method: "DELETE", headers }), 401],
      [await browser.request("/api/sync", { method: "POST", body: JSON.stringify({ deviceId: "d", cursor: 0 }) }), 401],
    ];
    for (const [response, status] of answers) {
      expect(response.status).toBe(status);
      expect(await response.json()).toEqual(status === 200 ? { signedIn: false } : { error: "signed-out" });
      expect(response.headers.getSetCookie()).toEqual([]);
    }
    const link = await browser.request(`/api/auth/apple/start?link=1&session=${id}`);
    expect(outcome(link)).toBe("signed-out");
    expect(link.headers.getSetCookie()).toEqual([]);

    expect(outcome(await browser.signInWithGoogle("g-sub"))).toBe("signed-in");
    expect(browser.cookies.get(SESSION)).not.toBe(dead);
    expect(await browser.sessionId()).not.toBe(id);
    expect(await (await browser.request("/api/auth/session")).json()).toMatchObject({ signedIn: true, providers: ["google"] });
  });
});

describe("account writes bound to the session the app showed", () => {
  it("refuses a write that names another session, or none, and changes nothing", async () => {
    const browser = new Browser();
    await browser.signInWithGoogle("account-a");
    const shown = await browser.sessionId();
    // Another tab signs this browser in to another account, replacing the shared cookie.
    await browser.signInWithGoogle("account-b");
    const now = await browser.sessionId();
    expect(now).not.toBe(shown);

    for (const [path, method] of [
      ["/api/account", "DELETE"],
      ["/api/account/identities/google", "DELETE"],
      [`/api/account/sessions/${now}`, "DELETE"],
      ["/api/auth/signout", "POST"],
    ] as const) {
      const stale = await browser.write(path, method, shown);
      expect(stale.status).toBe(409);
      expect(await stale.json()).toEqual({ error: "session-changed" });
      expect((await browser.request(path, { method })).status).toBe(409);
    }
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM users").get()).toEqual({ n: 2 });
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM identities").get()).toEqual({ n: 2 });
    expect(await browser.sessionId()).toBe(now);

    // Named correctly, the same write goes through, and deletes only the account the cookie names.
    expect((await browser.write("/api/account", "DELETE", now)).status).toBe(200);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM users").get()).toEqual({ n: 1 });
  });

  it("checks the session before the header, so a browser with no session hears signed-out", async () => {
    const response = await new Browser().request("/api/account", { method: "DELETE", headers: { [SESSION_HEADER]: "anything" } });
    expect(response.status).toBe(401);
  });
});

function change(kind: string, id: string, hlc: string, body: string | null = `{"v":1,"value":{"id":"${id}"}}`) {
  const parent = kind === "runEvent" || kind === "cellEvent" ? { parent: "p1" } : {};
  return body === null ? { kind, id, hlc, deleted: true, ...parent } : { kind, id, hlc, deleted: false, body, ...parent };
}

interface SyncResponse {
  accepted: number;
  cursor: number;
  more: boolean;
  changes: { kind: string; id: string; hlc: string; deviceId: string; deleted: boolean; body: string | null }[];
}

async function accountId(browser: Browser): Promise<string> {
  return ((await (await browser.request("/api/auth/session")).json()) as { accountId: string }).accountId;
}

/** A call as the client makes it: for the account it last saw signed in. */
async function call(browser: Browser, body: unknown, account?: string): Promise<Response> {
  return browser.request("/api/sync", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { "content-type": "application/json", [ACCOUNT_HEADER]: account ?? (await accountId(browser)) } });
}

async function sync(browser: Browser, body: unknown): Promise<SyncResponse> {
  const response = await call(browser, body);
  expect(response.status).toBe(200);
  return (await response.json()) as SyncResponse;
}

describe("sync transport", () => {
  it("needs a session", async () => {
    expect((await new Browser().request("/api/sync", { method: "POST", body: "{}" })).status).toBe(401);
  });

  it("delivers one device's versions to another, byte for byte, and not back to the sender", async () => {
    const phone = new Browser();
    await phone.signInWithGoogle("g-sub");
    const laptop = new Browser();
    await laptop.signInWithGoogle("g-sub");

    const body = '{"v":1,"value":{"id":"r1","reading":"1.10"}}';
    const pushed = await sync(phone, { deviceId: "phone", cursor: 0, changes: [change("runRecord", "r1", "0001", body)] });
    expect(pushed).toMatchObject({ accepted: 1, changes: [] });

    const pulled = await sync(laptop, { deviceId: "laptop", cursor: 0, changes: [] });
    expect(pulled.changes).toEqual([{ seq: 1, kind: "runRecord", id: "r1", hlc: "0001", deviceId: "phone", deleted: false, body }]);
    expect((await sync(laptop, { deviceId: "laptop", cursor: pulled.cursor, changes: [] })).changes).toEqual([]);
  });

  it("stores a retried push once", async () => {
    const browser = new Browser();
    await browser.signInWithGoogle("g-sub");
    const request = { deviceId: "d1", cursor: 0, changes: [change("cellEvent", "e1", "0001"), change("cellRecord", "c1", "0002", null)] };
    await sync(browser, request);
    await sync(browser, request);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM record_versions").get()).toEqual({ n: 2 });
  });

  it("refuses a version that reuses a stored key with other content, and stores nothing from that push", async () => {
    const browser = new Browser();
    await browser.signInWithGoogle("g-sub");
    await sync(browser, { deviceId: "d1", cursor: 0, changes: [change("cellRecord", "c1", "0001", '"first"')] });
    const response = await call(browser, { deviceId: "d1", cursor: 0, changes: [change("cellRecord", "c2", "0002"), change("cellRecord", "c1", "0001", null)] });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "conflicting-version", conflicts: [{ kind: "cellRecord", id: "c1", hlc: "0001" }] });
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM record_versions").get()).toEqual({ n: 1 });
  });

  it("refuses a push that carries one key twice with different content, and stores nothing", async () => {
    const browser = new Browser();
    await browser.signInWithGoogle("g-sub");
    const response = await call(browser, { deviceId: "d1", cursor: 0, changes: [change("runRecord", "ok", "0001"), change("cellRecord", "c1", "0001", '"a"'), change("cellRecord", "c1", "0001", '"b"')] });
    expect(response.status).toBe(409);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM record_versions").get()).toEqual({ n: 0 });
  });

  it("rolls back the whole push when a racing write took a key first", async () => {
    const browser = new Browser();
    await browser.signInWithGoogle("g-sub");
    const userId = (db.raw.prepare("SELECT id FROM users").get() as { id: string }).id;
    // Simulate the race: the row appears between the preflight check and the insert.
    const original = db.batch.bind(db);
    (db as { batch: typeof db.batch }).batch = async (statements) => {
      if (!(statements[0] as unknown as { sql: string }).sql.trimStart().startsWith("INSERT")) return original(statements);
      db.raw.prepare("INSERT INTO record_versions (user_id, kind, record_id, hlc, device_id, deleted, body, received_at) VALUES (?, 'cellRecord', 'c1', '0001', 'd1', 0, '\"other\"', 0)").run(userId);
      (db as { batch: typeof db.batch }).batch = original;
      return original(statements);
    };
    const response = await call(browser, { deviceId: "d1", cursor: 0, changes: [change("runRecord", "ok", "0001"), change("cellRecord", "c1", "0001", '"mine"')] });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "conflicting-version", conflicts: [{ kind: "cellRecord", id: "c1", hlc: "0001" }] });
    expect(db.raw.prepare("SELECT record_id FROM record_versions").all()).toEqual([{ record_id: "c1" }]);
  });

  it("refuses a streamed body over the limit without a content length", async () => {
    const browser = new Browser();
    await browser.signInWithGoogle("g-sub");
    const chunk = new TextEncoder().encode("x".repeat(65_536));
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 1;
        if (sent > 40) controller.close();
        else controller.enqueue(chunk);
      },
    });
    const response = await browser.request("/api/sync", { method: "POST", body, duplex: "half", headers: { [ACCOUNT_HEADER]: await accountId(browser) } } as RequestInit);
    expect(response.status).toBe(400);
    expect(sent).toBeLessThan(40);
  });

  it("keeps every version and decides between none of them", async () => {
    const a = new Browser();
    await a.signInWithGoogle("g-sub");
    await sync(a, { deviceId: "a", cursor: 0, changes: [change("settings", "settings", "0002", '"from a"')] });
    await sync(a, { deviceId: "b", cursor: 0, changes: [change("settings", "settings", "0001", '"from b"')] });
    const pulled = await sync(a, { deviceId: "c", cursor: 0, changes: [] });
    expect(pulled.changes.map((c) => c.body)).toEqual(['"from a"', '"from b"']);
  });

  it("keeps each account's records apart", async () => {
    const me = new Browser();
    await me.signInWithGoogle("me");
    const them = new Browser();
    await them.signInWithGoogle("them");
    await sync(them, { deviceId: "t", cursor: 0, changes: [change("runRecord", "secret", "1")] });
    expect((await sync(me, { deviceId: "m", cursor: 0, changes: [] })).changes).toEqual([]);
  });

  it("pages a long pull", async () => {
    const browser = new Browser();
    await browser.signInWithGoogle("g-sub");
    for (let batch = 0; batch < 2; batch += 1) {
      const changes = Array.from({ length: 75 }, (_, i) => change("runEvent", `e${batch}-${i}`, "1"));
      await sync(browser, { deviceId: "writer", cursor: 0, changes });
    }
    const first = await sync(browser, { deviceId: "reader", cursor: 0, changes: [] });
    expect(first).toMatchObject({ more: true });
    expect(first.changes).toHaveLength(100);
    const second = await sync(browser, { deviceId: "reader", cursor: first.cursor, changes: [] });
    expect(second).toMatchObject({ more: false });
    expect(second.changes).toHaveLength(50);
  });

  it.each([
    [{ deviceId: "", cursor: 0 }, "invalid-device"],
    [{ deviceId: "d", cursor: -1 }, "invalid-cursor"],
    [{ deviceId: "d", cursor: 0, changes: [null] }, "invalid-change"],
    [{ deviceId: "d", cursor: 0, changes: [{ kind: "runRecord", id: "x", deleted: true }] }, "invalid-change"],
    [{ deviceId: "d", cursor: 0, changes: Array.from({ length: 201 }, (_, i) => change("runEvent", `e${i}`, "1")) }, "too-many-changes"],
  ])("refuses a malformed request (%#: %s)", async (body, code) => {
    const browser = new Browser();
    await browser.signInWithGoogle("g-sub");
    const response = await call(browser, body);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: code });
  });

  it.each([
    ["an unknown kind", change("drafts", "x", "1"), "invalid"],
    ["a body that is not text", { kind: "runRecord", id: "x", hlc: "1", deleted: false, body: { parsed: 1.0 } }, "invalid"],
    ["a deletion with a body", { kind: "runRecord", id: "x", hlc: "1", deleted: true, body: "{}" }, "invalid"],
    ["a deletion of a kind that has none", change("settings", "settings", "1", null), "invalid"],
    ["an event that names no run", { kind: "runEvent", id: "x", hlc: "1", deleted: false, body: "{}" }, "invalid"],
    ["a record that names a parent", { ...change("cellRecord", "x", "1"), parent: "p1" }, "invalid"],
    ["a record one byte too large", change("runRecord", "x", "1", "x".repeat(65_537)), "too-large"],
    ["a record too large in bytes though not in characters", change("runRecord", "x", "1", "\u20ac".repeat(21_846)), "too-large"],
    ["a run event one byte too large", change("runEvent", "x", "1", "x".repeat(262_145)), "too-large"],
  ])("names the one entry it cannot store and stores nothing of the batch: %s", async (_name, entry, reason) => {
    const browser = new Browser();
    await browser.signInWithGoogle("g-sub");
    const response = await call(browser, { deviceId: "d", cursor: 0, changes: [change("runRecord", "fine", "1"), entry] });
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: "entry-refused", entry: { kind: entry.kind, id: entry.id, hlc: "1" }, reason });
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM record_versions").get()).toEqual({ n: 0 });
  });

  it("takes bodies up to the limit of their kind", async () => {
    const browser = new Browser();
    await browser.signInWithGoogle("g-sub");
    const answer = await sync(browser, { deviceId: "d", cursor: 0, changes: [change("runRecord", "r", "1", "x".repeat(65_536)), change("runEvent", "e", "1", "x".repeat(262_144)), change("reminder", "m", "1")] });
    expect(answer.accepted).toBe(3);
  });

  it("refuses a call for another account than the one signed in, and one that names none, before it reads or returns anything", async () => {
    const browser = new Browser();
    await browser.signInWithGoogle("account-a");
    const a = await accountId(browser);
    await sync(browser, { deviceId: "d", cursor: 0, changes: [change("runRecord", "r1", "1")] });
    await browser.signInWithGoogle("account-b");
    await sync(browser, { deviceId: "other", cursor: 0, changes: [change("runRecord", "b1", "1")] });
    for (const body of [{ deviceId: "d", cursor: 0, changes: [change("runRecord", "r2", "1")] }, { deviceId: "d", cursor: 0, changes: [] }, "not json"]) {
      const response = await call(browser, body, a);
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({ error: "account-changed" });
      const unnamed = await browser.request("/api/sync", { method: "POST", body: JSON.stringify(body) });
      expect(unnamed.status).toBe(409);
      expect(await unnamed.json()).toEqual({ error: "account-changed" });
    }
    expect(db.raw.prepare("SELECT record_id FROM record_versions ORDER BY seq").all()).toEqual([{ record_id: "r1" }, { record_id: "b1" }]);
  });

  it("leaves out of a page only what the request carries, so two installations with one device id get each other's work", async () => {
    const browser = new Browser();
    await browser.signInWithGoogle("g-sub");
    const first = change("runRecord", "r1", "1");
    expect((await sync(browser, { deviceId: "same", cursor: 0, changes: [first] })).changes).toEqual([]);
    const copy = await sync(browser, { deviceId: "same", cursor: 0, changes: [change("runRecord", "r2", "2")] });
    expect(copy.changes.map(({ id }) => id)).toEqual(["r1"]);
    // Another device's version under the same key is not this request's.
    const other = await sync(browser, { deviceId: "other", cursor: 0, changes: [change("runRecord", "r1", "1", '"else"')] });
    expect(other.changes.map(({ id, body }) => [id, body])).toEqual([["r1", first.body], ["r2", change("runRecord", "r2", "2").body]]);
  });

  describe("a deletion", () => {
    const stored = () => db.raw.prepare("SELECT kind, record_id AS id, hlc, deleted FROM record_versions ORDER BY seq").all();

    it.each([
      ["runRecord", "runEvent"],
      ["cellRecord", "cellEvent"],
    ])("of a %s removes its versions and its events, and nothing of another", async (kind, event) => {
      const browser = new Browser();
      await browser.signInWithGoogle("g-sub");
      const of = (id: string, parent: string) => ({ ...change(event, id, "2"), parent });
      const same = kind === "runRecord" ? change("cellRecord", "gone", "1") : change("runRecord", "gone", "1");
      await sync(browser, { deviceId: "a", cursor: 0, changes: [change(kind, "gone", "1"), change(kind, "gone", "9"), of("e1", "gone"), of("e2", "stays"), change(kind, "stays", "1"), same] });
      // The one in the same request goes too, whichever comes first.
      await sync(browser, { deviceId: "b", cursor: 0, changes: [of("e3", "gone"), change(kind, "gone", "5", null), of("e4", "gone")] });
      expect(stored()).toEqual([
        { kind: event, id: "e2", hlc: "2", deleted: 0 },
        { kind, id: "stays", hlc: "1", deleted: 0 },
        { kind: same.kind, id: "gone", hlc: "1", deleted: 0 },
        { kind, id: "gone", hlc: "5", deleted: 1 },
      ]);
    });

    it("takes what is sent of the record afterwards, stores nothing of it, and refuses nothing", async () => {
      const browser = new Browser();
      await browser.signInWithGoogle("g-sub");
      await sync(browser, { deviceId: "a", cursor: 0, changes: [change("runRecord", "r", "5", null), change("reminder", "m", "5", null)] });
      const late = [change("runRecord", "r", "9"), { ...change("runEvent", "e", "9"), parent: "r" }, change("reminder", "m", "9"), change("runRecord", "r", "8", null), change("reminder", "fine", "9")];
      const answer = await sync(browser, { deviceId: "b", cursor: 0, changes: late });
      expect(answer.accepted).toBe(late.length);
      // The deletion reaches the sender in the same answer.
      expect(answer.changes).toEqual([expect.objectContaining({ kind: "runRecord", id: "r", deleted: true, body: null }), expect.objectContaining({ kind: "reminder", id: "m", deleted: true })]);
      expect(stored().map((row) => [row.id, row.hlc, row.deleted])).toEqual([["r", "5", 1], ["m", "5", 1], ["r", "8", 1], ["fine", "9", 0]]);
      // And again, as a retry.
      expect((await sync(browser, { deviceId: "b", cursor: answer.cursor, changes: late })).accepted).toBe(late.length);
      expect(stored()).toHaveLength(4);
    });

    it("of one account leaves another's records alone", async () => {
      const [me, them] = [new Browser(), new Browser()];
      await me.signInWithGoogle("me");
      await them.signInWithGoogle("them");
      await sync(them, { deviceId: "t", cursor: 0, changes: [change("runRecord", "r", "1")] });
      await sync(me, { deviceId: "m", cursor: 0, changes: [change("runRecord", "r", "5", null)] });
      await sync(them, { deviceId: "t", cursor: 0, changes: [change("runRecord", "r", "6")] });
      expect(stored().filter((row) => row.deleted === 0)).toHaveLength(2);
    });
  });

  describe("what an account may hold", () => {
    const usage = () => (db.raw.prepare("SELECT bytes FROM record_usage").get() as { bytes: number } | undefined)?.bytes;
    const counted = () => (db.raw.prepare("SELECT COALESCE(SUM(512 + COALESCE(LENGTH(CAST(body AS BLOB)), 0)), 0) AS bytes FROM record_versions").get() as { bytes: number }).bytes;

    it("is counted exactly through new versions, retries, and deletions", async () => {
      const browser = new Browser();
      await browser.signInWithGoogle("g-sub");
      const pushes = [
        [change("runRecord", "r1", "0001", "\"\u00e9\u00e9\""), { ...change("runEvent", "e1", "0002", "{}"), parent: "r1" }, change("cellRecord", "c1", "0003")],
        // A retry, a second version of a stored record, and one entry twice.
        [change("runRecord", "r1", "0001", "\"\u00e9\u00e9\""), change("runRecord", "r1", "0004", "[1]"), change("runRecord", "r1", "0004", "[1]")],
        // A deletion takes the record's versions and its events along, one that came with it included.
        [{ ...change("runEvent", "e2", "0005", "{}"), parent: "r1" }, change("runRecord", "r1", "0006", null)],
        [change("runRecord", "r1", "0006", null), change("runRecord", "r1", "0007", "[2]")],
      ];
      for (const changes of pushes) {
        await sync(browser, { deviceId: "d1", cursor: 0, changes });
        expect(usage()).toBe(counted());
      }
      expect(usage()).toBeGreaterThan(0);
    });

    it("refuses a push past the limit whole, and takes reads, retries, and deletions", async () => {
      const browser = new Browser();
      await browser.signInWithGoogle("g-sub");
      const limited = async (changes: unknown[], accountBytes = 1200) => {
        const cookie = `__Host-choptima_session=${browser.cookies.get("__Host-choptima_session")!}`;
        const { accountId } = (await (await browser.request("/api/auth/session")).json()) as { accountId: string };
        return handle(
          new Request(`${ORIGIN}/api/sync`, { method: "POST", headers: { cookie, origin: ORIGIN, [ACCOUNT_HEADER]: accountId }, body: JSON.stringify({ deviceId: "d1", cursor: 0, changes }) }),
          makeEnv(),
          { now: () => clock, fetch: fakeFetch, accountBytes },
        );
      };
      const first = [change("cellRecord", "c1", "0001", "{}"), change("cellRecord", "c2", "0002", "{}")];
      expect((await limited(first)).status).toBe(200);
      const before = usage();

      const refused = await limited([change("cellRecord", "c3", "0003", "{}"), change("cellRecord", "c4", "0004", "{}")]);
      expect([refused.status, await refused.json()]).toEqual([507, { error: "storage-full" }]);
      expect(usage()).toBe(before);
      expect(db.raw.prepare("SELECT COUNT(*) AS n FROM record_versions").get()).toEqual({ n: 2 });

      expect((await limited([])).status).toBe(200);
      expect((await limited(first)).status).toBe(200);
      // Full to the last byte: a deletion alone still goes in, and makes room.
      expect((await limited([change("cellRecord", "c1", "0005", null)], before)).status).toBe(200);
      expect(usage()).toBe(counted());
    });

    it("is counted again before a push is refused, so that a Worker that did not count leaves nothing wrong", async () => {
      const browser = new Browser();
      await browser.signInWithGoogle("g-sub");
      await sync(browser, { deviceId: "d1", cursor: 0, changes: [change("cellRecord", "c1", "0001", "{}")] });
      // As after deletions that were not counted.
      db.raw.exec("UPDATE record_usage SET bytes = 1000000000");
      await sync(browser, { deviceId: "d1", cursor: 0, changes: [change("cellRecord", "c2", "0002", "{}")] });
      expect(usage()).toBe(counted());
    });

    it("goes with the account", async () => {
      const browser = new Browser();
      await browser.signInWithGoogle("g-sub");
      await sync(browser, { deviceId: "d1", cursor: 0, changes: [change("cellRecord", "c1", "0001", "{}")] });
      expect((await browser.write("/api/account", "DELETE")).status).toBe(200);
      expect(usage()).toBeUndefined();
    });

    it("starts with what a Worker before the count stored, and is nobody's records but the account's own", async () => {
      const browser = new Browser();
      await browser.signInWithGoogle("g-sub");
      await sync(browser, { deviceId: "d1", cursor: 0, changes: [change("cellRecord", "c1", "0001", "{}")] });
      const other = new Browser();
      await other.signInWithGoogle("other");
      await sync(other, { deviceId: "d1", cursor: 0, changes: [change("cellRecord", "c1", "0001", "{\"a\":1}")] });
      db.raw.exec("DELETE FROM record_usage");
      await sync(browser, { deviceId: "d1", cursor: 0, changes: [change("cellRecord", "c2", "0002", "{}")] });
      expect(usage()).toBe(2 * 514);
      await sync(other, { deviceId: "d1", cursor: 0, changes: [change("cellRecord", "c2", "0002", "{}")] });
      expect(db.raw.prepare("SELECT bytes FROM record_usage ORDER BY bytes").all()).toEqual([{ bytes: 1028 }, { bytes: 1033 }]);
    });
  });

  it("finds what a push touches by its key, never by reading all the account holds", async () => {
    const browser = new Browser();
    await browser.signInWithGoogle("g-sub");
    const statements = new Set<string>();
    const { prepare } = db;
    db.prepare = (sql) => {
      statements.add(sql);
      return prepare(sql);
    };
    await sync(browser, { deviceId: "d1", cursor: 0, changes: [change("runRecord", "r1", "0001", null), change("cellRecord", "c1", "0002")] });
    const versions = [...statements].filter((sql) => sql.includes("record_versions") && !sql.startsWith("SELECT MAX(seq)") && !sql.startsWith("INSERT INTO record_usage")); // The highest is the index's last entry, and the count of all is made once.
    expect(versions.length).toBeGreaterThanOrEqual(5);
    const plan = versions.flatMap((sql) => (db.raw.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { readonly detail: string }[]).map((row) => row.detail));
    const touches = plan.filter((line) => /^(SEARCH|SCAN) (record_versions|stored|gone)\b/.test(line));
    expect(touches.length).toBeGreaterThanOrEqual(6);
    expect(touches.filter((line) => line.startsWith("SCAN") || line.endsWith("(user_id=?)"))).toEqual([]);
  });
});
