# Variables and secrets

The client bundle contains no keys or endpoints. The Worker in `worker/` reads the variables, bindings, and one secret below; sign-in and sync are switched off, so none is needed for the app to work today. The documentation site build reads one optional variable, `DOCS_BASE`.

| Name or source | Used by | Scope | Notes |
| --- | --- | --- | --- |
| `package.json` version (`0.1.0`) | Version shown in Settings, About, and in the documentation site's navigation | Client and documentation site | Change for a release ([releasing.md](releasing.md)) |
| `DOCS_BASE` (optional) | Base path of the documentation site (`documentation/.vitepress/config.mts`) | Documentation build | Defaults to `/Barefoot-Choptima/` for GitHub Pages; set it only if the site moves to a custom domain |
| `wrangler.jsonc` | Worker name, asset directory, custom domain, bindings, Worker variables | Build and deployment | Review with deployment changes |
| `APP_ORIGIN`, `AUTH_ENABLED`, `SYNC_ENABLED`, `GOOGLE_CLIENT_ID`, `APPLE_SERVICES_ID` | Worker (`worker/env.ts`) | Worker variables in `wrangler.jsonc` | Public values. The two switches are `"false"`; see [backend.md](backend.md) |
| `DB` (D1 `barefoot-choptima`), `AUTH_LIMITER`, `SYNC_LIMITER` | Worker | Bindings in `wrangler.jsonc` | The D1 database ID is an identifier, not a credential |
| `GOOGLE_CLIENT_SECRET` | Worker, Google code exchange | Worker secret | Set by the owner with `wrangler secret put`; never in the repository |
| `.dev.vars` | `wrangler dev` | Local only | Git-ignored; local values for the Worker variables and the secret |
| `capacitor.config.ts` | App ID, name, app background, and system bar style for the native shells | Build | App ID is fixed so store and sign-in records can be created against it |
| `.node-version` | Node version for local use and CI | Build | Node 24 |
| Cloudflare Workers Builds generated API token | Cloudflare build and deployment | Cloudflare account only | Created when the owner connects the repository; never commit or bundle it |

## Planned (by purpose only)

These are not defined yet and no names are reserved.

- Native sign-in client identifiers (phase 4), and the Sign in with Apple key if Apple token revocation is added. Secrets are set by the owner with `wrangler secret put`.
- RevenueCat public keys for the native builds and a subscription entitlement identifier.
- Native signing material, kept on the owner's machine and never committed.

Do not add credentials, account identifiers, analytics keys, or signing material to the client bundle or the repository.
