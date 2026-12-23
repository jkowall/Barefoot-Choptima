/**
 * The Worker entry. Static assets are served by Workers Static Assets; this script runs first only
 * for /api/* (`assets.run_worker_first` in wrangler.jsonc).
 *
 * Sign-in and sync are off unless AUTH_ENABLED and SYNC_ENABLED are "true" (wrangler.jsonc), and on any
 * address but APP_ORIGIN.
 */
import type { Env } from "./env";
import { authEnabled, routeAuth, type Deps } from "./auth";
import { error, json } from "./http";
import { routeSync, syncEnabled } from "./sync";

/**
 * The same Worker also answers on addresses such as a branch preview's, with the real database behind
 * it. Accounts and sync work only on the app's own address.
 */
function forAddress(env: Env, url: URL): Env {
  return url.origin === env.APP_ORIGIN ? env : { ...env, AUTH_ENABLED: "false" };
}

export async function handle(request: Request, bindings: Env, deps: Deps): Promise<Response> {
  const url = new URL(request.url);
  const env = forAddress(bindings, url);
  if (url.pathname !== "/api" && !url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
  const path = url.pathname.split("/").slice(2).filter((segment) => segment !== "");

  try {
    if (path.length === 1 && path[0] === "health" && request.method === "GET") {
      return json({ ok: true, accounts: authEnabled(env), sync: syncEnabled(env) });
    }
    return (await routeAuth(request, env, path, deps)) ?? (await routeSync(request, env, path, deps)) ?? error(404, "not-found");
  } catch (cause) {
    // No request data in the log: only the error's own message.
    console.error("api error", cause instanceof Error ? cause.message : "unknown");
    return error(500, "server-error");
  }
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handle(request, env, { now: Date.now, fetch: (input, init) => fetch(input, init) });
  },
};
