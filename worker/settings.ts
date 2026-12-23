/**
 * The settings that the three Barefoot apps share (`account_settings`, documentation/sync.md section
 * 13). They travel in the sync call (sync.ts), so an app sends one only once its person syncs there.
 * Which address to email is the account's own (email.ts).
 */
import type { Env } from "./env";
import { SESSION_APP } from "./sessions";
import { knownSettings, type SharedSetting } from "../src/sync/settings";

/** Changes read from one call; there are fewer names than this. */
const MAX_SETTINGS = 20;

/** The changes a call carries, or undefined when it asks for no settings, as a build from before them does. */
export function readSettings(value: unknown): readonly SharedSetting[] | undefined {
  return Array.isArray(value) ? knownSettings(value.slice(0, MAX_SETTINGS)) : undefined;
}

/**
 * Stores each change that is newer than what the account holds, whichever app that came from. A time
 * later than the server's counts as the server's, so a clock that is ahead does not win for good. How far
 * it is ahead shows in `sentAt`, its time as it made the call. Its changes are moved back by that much,
 * so that a change sent again, after an answer that was lost, keeps the time it had the first time.
 */
export async function storeSettings(env: Env, userId: string, changes: readonly SharedSetting[], sentAt: number, now: number): Promise<void> {
  if (changes.length === 0) return;
  const ahead = Math.max(0, sentAt - now);
  await env.DB.batch(
    changes.map(({ name, value, changedAt }) =>
      env.DB.prepare(
        `INSERT INTO account_settings (user_id, name, value, changed_at, app) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (user_id, name) DO UPDATE SET value = excluded.value, changed_at = excluded.changed_at, app = excluded.app
         WHERE excluded.changed_at > account_settings.changed_at`,
      ).bind(userId, name, value === null ? null : JSON.stringify(value), Math.max(0, Math.min(changedAt - ahead, now)), SESSION_APP),
    ),
  );
}

function parsed(value: string | null): unknown {
  if (value === null) return null;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return undefined;
  }
}

/** The shared settings the account holds, those this build knows. */
export async function settingsOf(env: Env, userId: string): Promise<readonly SharedSetting[]> {
  const { results } = await env.DB.prepare("SELECT name, value, changed_at FROM account_settings WHERE user_id = ? ORDER BY name")
    .bind(userId)
    .all<{ name: string; value: string | null; changed_at: number }>();
  return knownSettings(results.map((row) => ({ name: row.name, value: parsed(row.value), changedAt: row.changed_at })));
}
