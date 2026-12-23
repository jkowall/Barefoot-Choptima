/**
 * The account's email addresses and the choice about being emailed. No email is sent from here.
 *
 * GET  /api/account/email           each sign-in method's address, which one is used, and the choice
 * POST /api/account/email/choice    { wanted, chosen, wording, signIn? }: adds a row to email_choices
 * POST /api/account/email/provider  { provider }: which method's address to use, when there are two
 *
 * An address only says where the person can be reached: accounts are found by (provider, subject) and
 * never by it. An account with no choice stored was never told of one, so it is not emailed.
 */
import type { Env } from "./env";
import { error, json, readJson } from "./http";
import { isProviderName, type ProviderName } from "./providers";
import { SESSION_APP, type Session } from "./sessions";

const MAX_EMAIL_LENGTH = 254;
const MAX_BODY_BYTES = 1_024;
const WORDING_PATTERN = /^[a-z0-9.-]{1,40}$/;
/** Hide My Email's addresses, for a token that does not say. */
const APPLE_RELAY = /@privaterelay\.appleid\.com$/i;
/** The shared setting that holds the method whose address is used. */
export const EMAIL_PROVIDER = "email.provider";

export interface Email {
  readonly address: string;
  readonly verified: boolean;
  readonly relay: boolean;
}

/** The address in a verified ID token, or undefined when it has none that can be used. Apple can send its flags as text. */
export function emailFrom(claims: Readonly<Record<string, unknown>>): Email | undefined {
  const { email } = claims;
  if (typeof email !== "string" || email.length > MAX_EMAIL_LENGTH || !/^[^\s@]+@[^\s@]+$/.test(email)) return undefined;
  const isTrue = (claim: unknown) => claim === true || claim === "true";
  return { address: email, verified: isTrue(claims.email_verified), relay: isTrue(claims.is_private_email) || APPLE_RELAY.test(email) };
}

/** Keeps the address a sign-in brought beside its method. One that brings none leaves the stored one. */
export function keepEmail(env: Env, provider: ProviderName, subject: string, email: Email) {
  return env.DB.prepare("UPDATE identities SET email = ?, email_verified = ?, email_is_relay = ? WHERE provider = ? AND subject = ?").bind(
    email.address,
    email.verified ? 1 : 0,
    email.relay ? 1 : 0,
    provider,
    subject,
  );
}

/** Forgets which address to use when it names a method that is no longer linked. */
export function forgetProvider(env: Env, userId: string, provider: ProviderName) {
  return env.DB.prepare(
    "DELETE FROM account_settings WHERE user_id = ?1 AND name = ?2 AND value = ?3 AND NOT EXISTS (SELECT 1 FROM identities WHERE user_id = ?1 AND provider = ?4)",
  ).bind(userId, EMAIL_PROVIDER, JSON.stringify(provider), provider);
}

interface AddressRow {
  provider: ProviderName;
  email: string;
  email_verified: number | null;
  email_is_relay: number | null;
}

async function emailOf(env: Env, userId: string): Promise<Response> {
  // The one from the first sign-in is used unless the person picked another.
  const { results } = await env.DB.prepare("SELECT provider, email, email_verified, email_is_relay FROM identities WHERE user_id = ? AND email IS NOT NULL ORDER BY created_at, provider")
    .bind(userId)
    .all<AddressRow>();
  const picked = await env.DB.prepare("SELECT value FROM account_settings WHERE user_id = ? AND name = ?").bind(userId, EMAIL_PROVIDER).first<{ value: string | null }>();
  const used = results.find((row) => JSON.stringify(row.provider) === picked?.value) ?? results[0];
  const choice = await env.DB.prepare("SELECT wanted FROM email_choices WHERE user_id = ? ORDER BY seq DESC LIMIT 1").bind(userId).first<{ wanted: number }>();
  return json({
    addresses: results.map((row) => ({ provider: row.provider, email: row.email, verified: row.email_verified === 1, relay: row.email_is_relay === 1 })),
    used: used?.provider ?? null,
    wanted: choice === null ? null : choice.wanted === 1,
  });
}

/** Routes /api/account/email*, for a request whose session and origin auth.ts has checked. */
export async function routeEmail(request: Request, env: Env, session: Session, path: readonly string[], now: number): Promise<Response> {
  const [what] = path;
  if (what === undefined && request.method === "GET") return emailOf(env, session.userId);
  if (request.method !== "POST" || (what !== "choice" && what !== "provider")) return error(404, "not-found");
  const read = await readJson(request, MAX_BODY_BYTES);
  const body = typeof read === "object" && read !== null ? (read as Record<string, unknown>) : {};

  if (what === "choice") {
    const { wanted, chosen, wording, signIn } = body;
    if (typeof wanted !== "boolean" || typeof chosen !== "boolean" || typeof wording !== "string" || !WORDING_PATTERN.test(wording)) return error(400, "invalid-body");
    // A default that was only left as it was never replaces what the account says already. One made
    // beside the sign-in buttons (`signIn`) can arrive late or twice: it gives way to any since that sign-in.
    await env.DB.prepare(
      `INSERT INTO email_choices (user_id, wanted, chosen, created_at, app, wording) SELECT ?1, ?2, ?3, ?4, ?5, ?6
       WHERE NOT EXISTS (SELECT 1 FROM email_choices WHERE user_id = ?1 AND created_at >= ?7)`,
    )
      .bind(session.userId, wanted ? 1 : 0, chosen ? 1 : 0, now, SESSION_APP, wording, !chosen ? 0 : signIn === true ? session.createdAt : Number.MAX_SAFE_INTEGER)
      .run();
    return emailOf(env, session.userId);
  }

  const { provider } = body;
  if (typeof provider !== "string" || !isProviderName(provider)) return error(400, "invalid-body");
  const { meta } = await env.DB.prepare(
    `INSERT INTO account_settings (user_id, name, value, changed_at, app) SELECT ?1, ?2, ?3, ?4, ?5
     WHERE EXISTS (SELECT 1 FROM identities WHERE user_id = ?1 AND provider = ?6 AND email IS NOT NULL)
     ON CONFLICT (user_id, name) DO UPDATE SET value = excluded.value, changed_at = MAX(excluded.changed_at, account_settings.changed_at + 1), app = excluded.app`,
  )
    .bind(session.userId, EMAIL_PROVIDER, JSON.stringify(provider), now, SESSION_APP, provider)
    .run();
  return meta.changes === 0 ? error(404, "not-found") : emailOf(env, session.userId);
}
