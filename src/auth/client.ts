/**
 * A small client for the Worker's account endpoints (documentation/backend.md). Every request is
 * same-origin, carries the browser's own cookies and nothing else, and is never cached. The browser
 * adds the Origin header the Worker checks on every write. Nothing here sends a record: sync is a
 * separate client.
 *
 * Sign-in itself is not a request here: it is a full-page navigation to `startUrl`, and the
 * provider sends the browser back to `/?account=<outcome>` (see accountReturn.ts).
 */
import { isProvider, type AccountFailure, type AccountResult, type AccountSession, type Provider, type SessionState } from "./types";

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export interface AccountClientOptions {
  /** The fetch to use; the browser's own by default. Tests pass a stand-in. */
  readonly fetch?: FetchLike;
  /** Where the API answers. `/api` on the app's own origin. */
  readonly base?: string;
  /** A request that has not answered by then counts as offline. */
  readonly timeoutMs?: number;
}

export interface AccountClient {
  /** True only when the Worker answers that accounts are switched on. Any failure is false. */
  health(): Promise<boolean>;
  session(): Promise<AccountResult<SessionState>>;
  signOut(): Promise<AccountResult<null>>;
  sessions(): Promise<AccountResult<readonly AccountSession[]>>;
  endSession(id: string): Promise<AccountResult<null>>;
  /** Unlinks a provider; the value is the providers still linked. */
  unlink(provider: Provider): Promise<AccountResult<readonly Provider[]>>;
  deleteAccount(): Promise<AccountResult<null>>;
}

const DEFAULT_TIMEOUT_MS = 10_000;

/** The address that starts a sign-in with `provider`, or, with `link`, links it to the signed-in account. */
export function startUrl(provider: Provider, link: boolean, base = "/api"): string {
  return `${base}/auth/${provider}/start${link ? "?link=1" : ""}`;
}

function failureOf(status: number, code: unknown): AccountFailure {
  if (status === 503) return "unavailable";
  if (status === 401) return "signed-out";
  if (status === 409 && code === "last-identity") return "last-identity";
  if (status === 404) return "not-found";
  if (status === 403) return "refused";
  if (status === 429) return "rate-limited";
  return "server";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTime(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function providersFrom(value: unknown): readonly Provider[] | undefined {
  if (!Array.isArray(value) || !value.every(isProvider)) return undefined;
  return value;
}

function sessionStateFrom(body: unknown): SessionState | undefined {
  if (!isRecord(body)) return undefined;
  if (body.signedIn === false) return { signedIn: false };
  if (body.signedIn !== true || typeof body.sessionId !== "string" || body.sessionId === "") return undefined;
  const providers = providersFrom(body.providers);
  return providers === undefined ? undefined : { signedIn: true, sessionId: body.sessionId, providers };
}

function sessionFrom(value: unknown): AccountSession | undefined {
  if (!isRecord(value)) return undefined;
  const { id, client, createdAt, lastSeenAt, expiresAt, current } = value;
  if (typeof id !== "string" || id === "" || typeof client !== "string" || typeof current !== "boolean") return undefined;
  if (!isTime(createdAt) || !isTime(lastSeenAt) || !isTime(expiresAt)) return undefined;
  return { id, client, createdAt, lastSeenAt, expiresAt, current };
}

function sessionsFrom(body: unknown): readonly AccountSession[] | undefined {
  if (!isRecord(body) || !Array.isArray(body.sessions)) return undefined;
  const sessions = body.sessions.map(sessionFrom);
  return sessions.every((session) => session !== undefined) ? (sessions as AccountSession[]) : undefined;
}

export function createAccountClient(options: AccountClientOptions = {}): AccountClient {
  // Called through a wrapper: the browser's fetch refuses to run detached from the window.
  const fetchImpl: FetchLike = options.fetch ?? ((input, init) => fetch(input, init));
  const base = options.base ?? "/api";
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  /** One request: its status and its JSON body, or offline when it never answered. */
  async function call(method: "GET" | "POST" | "DELETE", path: string): Promise<{ readonly status: number; readonly body: unknown } | "offline"> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(`${base}${path}`, {
        method,
        credentials: "same-origin",
        cache: "no-store",
        redirect: "error",
        headers: { accept: "application/json" },
        signal: controller.signal,
      });
      let body: unknown = undefined;
      const type = response.headers.get("content-type") ?? "";
      if (type.toLowerCase().startsWith("application/json")) {
        try {
          body = await response.json();
        } catch {
          body = undefined;
        }
      }
      return { status: response.status, body };
    } catch {
      return "offline";
    } finally {
      clearTimeout(timer);
    }
  }

  async function request<T>(method: "GET" | "POST" | "DELETE", path: string, read: (body: unknown) => T | undefined): Promise<AccountResult<T>> {
    const answer = await call(method, path);
    if (answer === "offline") return { ok: false, failure: "offline" };
    if (answer.status !== 200) return { ok: false, failure: failureOf(answer.status, isRecord(answer.body) ? answer.body.error : undefined) };
    const value = read(answer.body);
    return value === undefined ? { ok: false, failure: "server" } : { ok: true, value };
  }

  return {
    async health() {
      const answer = await call("GET", "/health");
      return answer !== "offline" && answer.status === 200 && isRecord(answer.body) && answer.body.accounts === true;
    },
    session: () => request("GET", "/auth/session", sessionStateFrom),
    signOut: () => request("POST", "/auth/signout", (body) => (isRecord(body) && body.signedIn === false ? null : undefined)),
    sessions: () => request("GET", "/account/sessions", sessionsFrom),
    endSession: (id) => request("DELETE", `/account/sessions/${encodeURIComponent(id)}`, (body) => (isRecord(body) && body.revoked === true ? null : undefined)),
    unlink: (provider) => request("DELETE", `/account/identities/${provider}`, (body) => (isRecord(body) ? providersFrom(body.providers) : undefined)),
    deleteAccount: () => request("DELETE", "/account", (body) => (isRecord(body) && body.deleted === true ? null : undefined)),
  };
}
