/**
 * Sessions: opaque random tokens, stored only as their SHA-256 hash. The browser holds the token in
 * an HttpOnly `__Host-` cookie. A session lasts a fixed SESSION_DAYS from sign-in and can be revoked
 * one device at a time.
 *
 * Ending a session deletes its row and leaves the cookie, which then names nothing: a response that
 * cleared it could arrive after another tab had signed in, and would clear that newer session's
 * cookie instead (auth.ts, at the top).
 */
import type { Env } from "./env";
import { randomToken, sha256Base64Url } from "./encoding";
import { hostCookie, readCookie } from "./http";

export const SESSION_COOKIE = "__Host-choptima_session";
/**
 * The three Barefoot apps share the sessions table. A session that names its app is good only there, so
 * its token opens nothing in another. One that names none is taken as this app's when it is used here,
 * and named then. The account can still list and end them all.
 */
export const SESSION_APP = "choptima";
export const SESSION_DAYS = 90;
const DAY_MS = 86_400_000;
/** A sign-in, or a confirmation of it, this recent allows what needs a fresh one: linking a method, deleting the account. */
export const FRESH_SIGN_IN_MS = 600_000;
/** last_seen_at is written at most this often, to keep reads from turning into writes. */
const LAST_SEEN_RESOLUTION_MS = 3_600_000;

export interface Session {
  readonly id: string;
  readonly userId: string;
  readonly createdAt: number;
  /** Whether the person signed in, or confirmed it, within FRESH_SIGN_IN_MS. */
  readonly confirmed: boolean;
}

interface SessionRow {
  id: string;
  user_id: string;
  app: string | null;
  created_at: number;
  confirmed_at: number | null;
  expires_at: number;
  last_seen_at: number;
}

export async function createSession(env: Env, userId: string, now: number): Promise<{ session: Session; cookie: string }> {
  const token = randomToken(32);
  const id = crypto.randomUUID();
  await env.DB.prepare(
    "INSERT INTO sessions (id, user_id, token_hash, app, client, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, 'web', ?, ?, ?)",
  )
    .bind(id, userId, await sha256Base64Url(token), SESSION_APP, now, now, now + SESSION_DAYS * DAY_MS)
    .run();
  const cookie = hostCookie(SESSION_COOKIE, token, { maxAgeSeconds: SESSION_DAYS * 86_400, sameSite: "Lax" });
  return { session: { id, userId, createdAt: now, confirmed: true }, cookie };
}

/**
 * The session the request's cookie names, or null when there is none, it was ended, or it has
 * expired. A caller answers null as signed out and never clears the cookie: by the time the answer
 * arrives, the browser may carry a newer one.
 */
export async function currentSession(env: Env, request: Request, now: number): Promise<Session | null> {
  const token = readCookie(request, SESSION_COOKIE);
  if (token === null || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const row = await env.DB.prepare("SELECT id, user_id, app, created_at, confirmed_at, expires_at, last_seen_at FROM sessions WHERE token_hash = ? AND (app = ? OR app IS NULL)")
    .bind(await sha256Base64Url(token), SESSION_APP)
    .first<SessionRow>();
  if (row === null) return null;
  if (row.expires_at <= now) {
    await env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(row.id).run();
    return null;
  }
  if (row.app === null) await env.DB.prepare("UPDATE sessions SET app = ? WHERE id = ? AND app IS NULL").bind(SESSION_APP, row.id).run();
  if (now - row.last_seen_at >= LAST_SEEN_RESOLUTION_MS) {
    await env.DB.prepare("UPDATE sessions SET last_seen_at = ? WHERE id = ?").bind(now, row.id).run();
  }
  return { id: row.id, userId: row.user_id, createdAt: row.created_at, confirmed: now - (row.confirmed_at ?? row.created_at) < FRESH_SIGN_IN_MS };
}
