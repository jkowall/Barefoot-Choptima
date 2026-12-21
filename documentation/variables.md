# Variables and secrets

No environment variables, runtime credentials, or secrets are required today. The client bundle contains no keys or endpoints. The documentation site build reads one optional variable, `DOCS_BASE`.

| Name or source | Used by | Scope | Notes |
| --- | --- | --- | --- |
| `package.json` version (`0.1.0`) | Version shown in Settings, About, and in the documentation site's navigation | Client and documentation site | Change for a release ([releasing.md](releasing.md)) |
| `DOCS_BASE` (optional) | Base path of the documentation site (`documentation/.vitepress/config.mts`) | Documentation build | Defaults to `/Barefoot-Choptima/` for GitHub Pages; set it only if the site moves to a custom domain |
| `wrangler.jsonc` | Worker name, asset directory, custom domain | Build and deployment | Review with deployment changes |
| `capacitor.config.ts` | App ID, name, app background, and system bar style for the native shells | Build | App ID is fixed so store and sign-in records can be created against it |
| `.node-version` | Node version for local use and CI | Build | Node 24 |
| Cloudflare Workers Builds generated API token | Cloudflare build and deployment | Cloudflare account only | Created when the owner connects the repository; never commit or bundle it |

## Planned (by purpose only)

These are not defined yet and no names are reserved.

- Sign-in provider credentials for the Worker (web and native client identifiers, and a signing key for Sign in with Apple). Secrets are set by the owner with `wrangler secret put`.
- A D1 database binding and a rate-limiting binding for the Worker.
- RevenueCat public keys for the native builds and a subscription entitlement identifier.
- Native signing material, kept on the owner's machine and never committed.

Do not add credentials, account identifiers, analytics keys, or signing material to the client bundle or the repository.
