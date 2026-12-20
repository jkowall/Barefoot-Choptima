# Variables and secrets

No environment variables, runtime credentials, or secrets are required today. The client bundle contains no keys or endpoints.

| Name or source | Used by | Scope | Notes |
| --- | --- | --- | --- |
| `package.json` version (`0.1.0`) | Version shown in Settings, About | Client | Change for a release |
| `wrangler.jsonc` | Worker name, asset directory, custom domain | Build and deployment | Review with deployment changes |
| `capacitor.config.ts` | App ID and name for the future native shells | Build | App ID is fixed so store and sign-in records can be created against it |
| `.node-version` | Node version for local use and CI | Build | Node 24 |
| Cloudflare Workers Builds generated API token | Cloudflare build and deployment | Cloudflare account only | Created when the owner connects the repository; never commit or bundle it |

## Planned (by purpose only)

These are not defined yet and no names are reserved.

- Sign-in provider credentials for the Worker (web and native client identifiers, and a signing key for Sign in with Apple). Secrets are set by the owner with `wrangler secret put`.
- A D1 database binding and a rate-limiting binding for the Worker.
- RevenueCat public keys for the native builds and a subscription entitlement identifier.
- Native signing material, kept on the owner's machine and never committed.

Do not add credentials, account identifiers, analytics keys, or signing material to the client bundle or the repository.
