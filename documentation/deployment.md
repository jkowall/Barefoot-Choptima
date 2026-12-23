# Web deployment

Barefoot Choptima is deployed as a Cloudflare Worker with static assets. Cloudflare serves the generated `dist/` bundle. The Worker script in `worker/` runs only for `/api/*`; its sign-in and sync endpoints are described in [backend.md](backend.md).

## Status

Workers Builds is **connected**. Every push to `main` deploys the app to https://choptima.barefootdive.app, so a merge to `main` needs the owner's go-ahead (see [Releasing](releasing.md)). The settings below are the ones in use.

## Repository configuration

- `wrangler.jsonc` names the `barefoot-choptima` Worker, serves `dist/` with single-page-application fallback, and declares `choptima.barefootdive.app` as a custom domain.
- `public/_headers` sets the security headers and the Content-Security-Policy. `index.html` carries a meta CSP that mirrors it. Keep them in step (the meta tag omits only `frame-ancestors`, which meta tags cannot set); `src/contentSecurityPolicy.test.ts` enforces this.
- `npm run check:deploy` runs a Wrangler dry run without publishing.
- `.github/workflows/ci.yml` runs the web checks (`npm ci`, a high-severity `npm audit --omit=dev`, `npm run check`, `npm run check:deploy`), and `.github/workflows/browser.yml` runs the browser smoke tests, skipping a change limited to Markdown files and `documentation/`. Neither deploys or holds Cloudflare credentials.
- `.github/dependabot.yml` and `.github/workflows/codeql.yml` cover dependency updates and code scanning; CodeQL skips a pull request that changes only Markdown files.
- `.github/workflows/docs.yml` builds the documentation site when its sources change and deploys it to GitHub Pages from `main`, and `.github/workflows/release.yml` publishes a GitHub release from a signed tag. Neither deploys the app or holds Cloudflare credentials.

## Cloudflare Workers Builds

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Root directory | `/` |
| Build command | `npm run check` |
| Deploy command | `npx wrangler d1 migrations apply barefoot-choptima --remote && npx wrangler deploy` |
| Non-production branch command | `npx wrangler versions upload` |

A successful build from `main` promotes the Worker version to production, so work happens on branches. Other branches create preview versions only. `preview_urls` is on in `wrangler.jsonc`, so each preview version gets its own address on the account's workers.dev subdomain, shown on the build and the version in the Cloudflare dashboard. `workers_dev` stays off, so the live app has no workers.dev address of its own. A second address would be a separate origin in the browser: records kept there would not show at the custom domain, and a tag printed there would hold that address. Records kept on a preview address are likewise separate, so use previews only to look at a change. Accounts and sync are off there.

The deploy command applies any new migration in `migrations/` to the live database before it deploys. If a migration fails, nothing is deployed and the live version stays. A migration is not undone when the deploy after it fails, so each one has to leave the version that is live working. Migrations `0001` and `0002` were applied on December 22, 2026. The Blender and Planner Workers use the account tables too, so a migration has to leave them working as well. Migration `0005` counts what each account already holds, once, when it is applied.

No Cloudflare token, account identifier, or application secret belongs in the repository or the client bundle. Provider secrets for the Worker are set by the owner with `wrangler secret put`.

## Documentation site

The documentation site is a separate build from the app. VitePress builds `documentation/` into `documentation/.vitepress/dist/`, and the Docs workflow publishes it to GitHub Pages at https://jkowall.github.io/Barefoot-Choptima/.

- Pull requests build the site without deploying it. A push to `main` builds and deploys it.
- The repository's Pages source is GitHub Actions, and the `github-pages` environment accepts deployments only from `main`.
- The base path is `/Barefoot-Choptima/`. `DOCS_BASE` overrides it for a build served at another path; see [Configuration and secrets](variables.md).
- The app links to the site from Settings > About and from the support page. A push to `main` deploys both.

## Releases

A release is a signed `vX.Y.Z` tag on `main`. The Release workflow checks the tag and publishes the GitHub release; it does not deploy the app. See [How releases work](releasing.md).

## Web analytics

The website may use Cloudflare Web Analytics, injected at the edge. The CSP allows only `https://static.cloudflareinsights.com` in `script-src` and `https://cloudflareinsights.com` in `connect-src`. The beacon is not part of the bundle, reads no application data, and is never loaded in the native apps.

## Verification

```sh
npm ci
npm run check
npm run check:deploy
```

After Cloudflare reports a successful production deployment, check https://choptima.barefootdive.app for the security headers (`curl -sI https://choptima.barefootdive.app/`), the single-page-application fallback on an unknown path, and the legal pages at `/privacy/`, `/terms/`, and `/support/`. Also check `/api/health`, which reports whether accounts and sync are on. A successful deployment proves artifact delivery only; it says nothing about checklist content.
