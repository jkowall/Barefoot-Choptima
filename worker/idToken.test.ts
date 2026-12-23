import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { base64UrlEncode } from "./encoding";
import { PROVIDER_TIMEOUT_MS, clearKeyCache, verifyIdToken, type VerifyOptions } from "./idToken";
import { createTestProvider, type TestProvider } from "./testing/tokens";

const NOW = Date.UTC(2026, 11, 21, 12, 0, 0);
const JWKS_URL = "https://keys.example/jwks";

let provider: TestProvider;
let fetches: number;

function options(overrides: Partial<VerifyOptions> = {}): VerifyOptions {
  return {
    jwksUrl: JWKS_URL,
    issuers: ["https://issuer.example"],
    audiences: ["client-1"],
    nonce: "nonce-1",
    now: NOW,
    fetcher: async () => {
      fetches += 1;
      return new Response(JSON.stringify(provider.jwks), { headers: { "cache-control": "max-age=600" } });
    },
    ...overrides,
  };
}

function claims(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { iss: "https://issuer.example", aud: "client-1", sub: "subject-1", nonce: "nonce-1", iat: NOW / 1000 - 10, exp: NOW / 1000 + 600, ...overrides };
}

beforeEach(async () => {
  clearKeyCache();
  fetches = 0;
  provider = await createTestProvider();
});

describe("verifyIdToken", () => {
  it("accepts a well-formed token and returns its subject", async () => {
    const result = await verifyIdToken(await provider.sign(claims()), options());
    expect(result).toMatchObject({ ok: true, subject: "subject-1" });
  });

  it("accepts an audience list and an authorized party that name only this app", async () => {
    for (const own of [{ aud: ["client-1"] }, { azp: "client-1" }, { aud: ["client-1"], azp: "client-1" }]) {
      expect((await verifyIdToken(await provider.sign(claims(own)), options())).ok).toBe(true);
    }
  });

  it("refuses a token that is also for another app, or was issued to another client", async () => {
    for (const shared of [{ aud: ["other", "client-1"] }, { aud: ["client-1", 7] }, { aud: [] }, { aud: undefined }, { azp: "other" }, { azp: "" }, { azp: null }]) {
      expect(await verifyIdToken(await provider.sign(claims(shared)), options())).toEqual({ ok: false, reason: "audience" });
    }
  });

  it("finds the signing key when a key of another kind has the same ID", async () => {
    const decoys = [{ kty: "EC", kid: provider.kid }, { ...provider.jwks.keys[0], use: "enc" }];
    const fetcher = async () => Response.json({ keys: [...decoys, ...provider.jwks.keys] });
    expect((await verifyIdToken(await provider.sign(claims()), options({ fetcher }))).ok).toBe(true);
  });

  it.each([
    ["issuer", { iss: "https://evil.example" }],
    ["audience", { aud: "someone-else" }],
    ["expired", { exp: NOW / 1000 - 61 }],
    ["issued-in-future", { iat: NOW / 1000 + 120 }],
    ["nonce", { nonce: "replayed" }],
    ["nonce", { nonce: undefined }],
    ["subject", { sub: "" }],
  ])("refuses a token with a bad claim (%s)", async (reason, override) => {
    const result = await verifyIdToken(await provider.sign(claims(override)), options());
    expect(result).toEqual({ ok: false, reason });
  });

  it("refuses a token signed by a key outside the key set", async () => {
    const stranger = await createTestProvider(provider.kid);
    const result = await verifyIdToken(await stranger.sign(claims()), options());
    expect(result).toEqual({ ok: false, reason: "signature" });
  });

  it("refuses a token whose payload was changed after signing", async () => {
    const [head, , signature] = (await provider.sign(claims())).split(".");
    const forged = base64UrlEncode(new TextEncoder().encode(JSON.stringify(claims({ sub: "victim" }))));
    const result = await verifyIdToken(`${head}.${forged}.${signature}`, options());
    expect(result).toEqual({ ok: false, reason: "signature" });
  });

  it("refuses alg none and any algorithm other than RS256", async () => {
    const none = `${base64UrlEncode(new TextEncoder().encode(JSON.stringify({ alg: "none", kid: provider.kid })))}.${base64UrlEncode(new TextEncoder().encode(JSON.stringify(claims())))}.`;
    expect(await verifyIdToken(none, options())).toEqual({ ok: false, reason: "algorithm" });
    expect(await verifyIdToken(await provider.sign(claims(), { alg: "HS256" }), options())).toEqual({ ok: false, reason: "algorithm" });
  });

  it("refuses an unknown key ID", async () => {
    const result = await verifyIdToken(await provider.sign(claims(), { kid: "rotated-away" }), options());
    expect(result).toEqual({ ok: false, reason: "unknown-key" });
  });

  it("refuses malformed tokens", async () => {
    for (const token of ["", "a.b", "a.b.c.d", "!!.??.**", "x".repeat(20_000)]) {
      expect(await verifyIdToken(token, options())).toEqual({ ok: false, reason: "malformed" });
    }
  });

  it("reports an unreachable key set without accepting the token", async () => {
    const result = await verifyIdToken(await provider.sign(claims()), options({ fetcher: async () => new Response("", { status: 500 }) }));
    expect(result).toEqual({ ok: false, reason: "keys-unavailable" });
  });

  it("shares one key set fetch between concurrent verifications", async () => {
    const token = await provider.sign(claims());
    await Promise.all([verifyIdToken(token, options()), verifyIdToken(token, options()), verifyIdToken(token, options())]);
    expect(fetches).toBe(1);
  });

  describe("with a provider that never answers", () => {
    beforeEach(() => { vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }); });
    afterEach(() => { vi.useRealTimers(); });

    it("gives up after the limit, and the next sign-in asks again", async () => {
      const token = await provider.sign(claims());
      let signal: AbortSignal | null | undefined;
      // It does not heed the signal either, as a fetch whose request was cancelled does not.
      const silent: typeof fetch = (_url, init) => { signal = init?.signal; return new Promise(() => {}); };
      const first = verifyIdToken(token, options({ fetcher: silent }));
      await vi.advanceTimersByTimeAsync(PROVIDER_TIMEOUT_MS - 1);
      const second = verifyIdToken(token, options());
      await vi.advanceTimersByTimeAsync(1);
      expect(await first).toEqual({ ok: false, reason: "keys-unavailable" });
      expect(signal?.aborted).toBe(true);
      await vi.advanceTimersByTimeAsync(PROVIDER_TIMEOUT_MS);
      expect(await second).toEqual({ ok: false, reason: "keys-unavailable" });
      expect(fetches).toBe(0);
      expect((await verifyIdToken(token, options())).ok).toBe(true);
      expect(fetches).toBe(1);
    });
  });

  it("keeps the newer key set when a given-up fetch answers late", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const token = await provider.sign(claims());
      let answer: (response: Response) => void = () => {};
      const late = verifyIdToken(token, options({ fetcher: () => new Promise((resolve) => { answer = resolve; }) }));
      await vi.advanceTimersByTimeAsync(PROVIDER_TIMEOUT_MS);
      expect(await late).toEqual({ ok: false, reason: "keys-unavailable" });
      expect((await verifyIdToken(token, options())).ok).toBe(true);
      answer(Response.json({ keys: [] }));
      await vi.advanceTimersByTimeAsync(0);
      await new Promise((resolve) => setImmediate(resolve));
      expect((await verifyIdToken(token, options())).ok).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("caches the key set and refetches early for a new key ID at most once a minute", async () => {
    const token = await provider.sign(claims());
    await verifyIdToken(token, options());
    await verifyIdToken(token, options());
    expect(fetches).toBe(1);
    const unknown = await provider.sign(claims(), { kid: "new" });
    await verifyIdToken(unknown, options({ now: NOW + 1000 }));
    expect(fetches).toBe(1);
    await verifyIdToken(unknown, options({ now: NOW + 61_000 }));
    expect(fetches).toBe(2);
  });
});
