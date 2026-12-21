import { describe, expect, it } from "vitest";
import { SESSION_HEADER, createAccountClient, startUrl, type FetchLike } from "./client";

interface Call {
  readonly url: string;
  readonly init: RequestInit;
}

/** A fetch stand-in: answers by method and path, and records every request. */
function stand(answers: Record<string, () => Response | Promise<Response>>) {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, init });
    const answer = answers[`${init.method ?? "GET"} ${url}`];
    if (answer === undefined) throw new TypeError("Failed to fetch");
    return answer();
  };
  return { calls, client: createAccountClient({ fetch, timeoutMs: 50 }) };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8" } });
}

describe("health", () => {
  it("is on or off only when the Worker says so", async () => {
    expect(await stand({ "GET /api/health": () => json({ ok: true, accounts: true, sync: false }) }).client.health()).toBe("on");
    expect(await stand({ "GET /api/health": () => json({ ok: true, accounts: false, sync: false }) }).client.health()).toBe("off");
    expect(await stand({ "GET /api/health": () => json({ ok: true, accounts: "true" }) }).client.health()).toBe("no-answer");
    expect(await stand({ "GET /api/health": () => json({ accounts: true }) }).client.health()).toBe("no-answer");
    expect(await stand({ "GET /api/health": () => json({ error: "server-error" }, 500) }).client.health()).toBe("no-answer");
  });

  it("is no answer with no network, with a timeout, and when a static server answers with the app's page", async () => {
    expect(await stand({}).client.health()).toBe("no-answer");
    // A request that never answers: the client's own timeout ends the wait.
    const slow = createAccountClient({
      fetch: (url, init) => new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))),
      timeoutMs: 10,
    });
    expect(await slow.health()).toBe("no-answer");
    const html = new Response("<!doctype html><title>app</title>", { status: 200, headers: { "content-type": "text/html" } });
    expect(await stand({ "GET /api/health": () => html }).client.health()).toBe("no-answer");
  });
});

describe("requests", () => {
  it("are same-origin, never cached, and never follow a redirect", async () => {
    const { calls, client } = stand({ "GET /api/auth/session": () => json({ signedIn: false }) });
    await client.session();
    expect(calls).toHaveLength(1);
    expect(calls[0]?.init).toMatchObject({ method: "GET", credentials: "same-origin", cache: "no-store", redirect: "error" });
  });

  it("send each write with its own method and path, the session the screen showed, and no body", async () => {
    const { calls, client } = stand({
      "POST /api/auth/signout": () => json({ signedIn: false }),
      "DELETE /api/account/sessions/a%2Fb": () => json({ revoked: true }),
      "DELETE /api/account/identities/apple": () => json({ providers: ["google"] }),
      "DELETE /api/account": () => json({ deleted: true }),
    });
    expect(await client.signOut("shown-1")).toEqual({ ok: true, value: null });
    expect(await client.endSession("a/b", "shown-1")).toEqual({ ok: true, value: null });
    expect(await client.unlink("apple", "shown-1")).toEqual({ ok: true, value: ["google"] });
    expect(await client.deleteAccount("shown-1")).toEqual({ ok: true, value: null });
    expect(calls.map((call) => `${call.init.method ?? ""} ${call.url}`)).toEqual([
      "POST /api/auth/signout",
      "DELETE /api/account/sessions/a%2Fb",
      "DELETE /api/account/identities/apple",
      "DELETE /api/account",
    ]);
    expect(calls.every((call) => call.init.body === undefined)).toBe(true);
    expect(calls.every((call) => new Headers(call.init.headers).get(SESSION_HEADER) === "shown-1")).toBe(true);
  });

  it("send no session header on a read", async () => {
    const { calls, client } = stand({ "GET /api/account/sessions": () => json({ sessions: [] }) });
    await client.sessions();
    expect(new Headers(calls[0]?.init.headers).has(SESSION_HEADER)).toBe(false);
  });
});

describe("answers", () => {
  it("read the session and the session list", async () => {
    const { client } = stand({
      "GET /api/auth/session": () => json({ signedIn: true, sessionId: "s1", providers: ["apple", "google"] }),
      "GET /api/account/sessions": () => json({ sessions: [{ id: "s1", client: "web", createdAt: 1, lastSeenAt: 2, expiresAt: 3, current: true }] }),
    });
    expect(await client.session()).toEqual({ ok: true, value: { signedIn: true, sessionId: "s1", providers: ["apple", "google"] } });
    expect(await client.sessions()).toEqual({ ok: true, value: [{ id: "s1", client: "web", createdAt: 1, lastSeenAt: 2, expiresAt: 3, current: true }] });
  });

  it("refuse a shape they do not expect", async () => {
    const bad = [
      { signedIn: true, providers: ["google"] },
      { signedIn: true, sessionId: "s1", providers: ["github"] },
      { signedIn: "yes" },
      [],
      null,
    ];
    for (const body of bad) {
      expect(await stand({ "GET /api/auth/session": () => json(body) }).client.session()).toEqual({ ok: false, failure: "server" });
    }
    const sessions = stand({ "GET /api/account/sessions": () => json({ sessions: [{ id: "s1", client: "web", createdAt: "1", lastSeenAt: 2, expiresAt: 3, current: true }] }) });
    expect(await sessions.client.sessions()).toEqual({ ok: false, failure: "server" });
    const deleted = stand({ "DELETE /api/account": () => json({ deleted: false }) });
    expect(await deleted.client.deleteAccount("s1")).toEqual({ ok: false, failure: "server" });
  });

  it("name each failure from its status", async () => {
    const cases: [Response, string][] = [
      [json({ error: "accounts-disabled" }, 503), "unavailable"],
      [json({ error: "signed-out" }, 401), "signed-out"],
      [json({ error: "last-identity" }, 409), "last-identity"],
      [json({ error: "session-changed" }, 409), "session-changed"],
      [json({ error: "conflict" }, 409), "server"],
      [json({ error: "not-found" }, 404), "not-found"],
      [json({ error: "cross-origin" }, 403), "refused"],
      [json({ error: "rate-limited" }, 429), "rate-limited"],
      [json({ error: "server-error" }, 500), "server"],
      [new Response("<html></html>", { status: 404, headers: { "content-type": "text/html" } }), "not-found"],
    ];
    for (const [response, failure] of cases) {
      expect(await stand({ "DELETE /api/account/identities/google": () => response }).client.unlink("google", "s1")).toEqual({ ok: false, failure });
    }
    expect(await stand({}).client.signOut("s1")).toEqual({ ok: false, failure: "offline" });
  });
});

describe("startUrl", () => {
  it("names the provider, and asks for a link only when linking", () => {
    expect(startUrl("google", false)).toBe("/api/auth/google/start");
    expect(startUrl("apple", true)).toBe("/api/auth/apple/start?link=1");
  });
});
