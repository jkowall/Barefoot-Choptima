# For developers

Barefoot Choptima is open source under Apache 2.0. This page is the way in for contributors. For using the app, see the [user guide](guide/getting-started.md).

::: warning Safety content
This is a safety checklist for life-support equipment. Read [AGENTS.md](../AGENTS.md) before you change anything. It sets the safety, content, and process rules for people and AI assistants alike. Changes to step wording, values, alert wording, or cell math need a version bump and the owner's proofread. Never reproduce the manufacturer's checklist text.
:::

## Contributing

Start with [CONTRIBUTING.md](../CONTRIBUTING.md). Report security problems as described in the [security policy](../SECURITY.md), and follow the [code of conduct](../CODE_OF_CONDUCT.md).

## Commands

Node 24 (see `.node-version`) and npm.

```bash
npm install            # Install the locked dependency tree
npm run dev            # Vite development server
npm run lint           # ESLint
npm run test           # All Vitest suites
npm run test:watch     # Vitest watch mode
npm run test:ui        # Playwright desktop smoke suite
npm run build          # TypeScript no-emit check plus production and PWA build
npm run preview        # Serve the production build
npm run check          # lint, Vitest, and build
npm run check:deploy   # Wrangler dry run of the deployment package
npm run native:sync    # Production build, then copy it into the iOS and Android shells
npm run docs:dev       # Documentation site development server
npm run docs:build     # Build the documentation site; a dead link fails the build
npm run docs:preview   # Serve the built documentation site
```

No other scripts exist. Which gates apply to which change is in the verification matrix in [AGENTS.md](../AGENTS.md).

## Technology

React 19, strict TypeScript 6, Zustand, IndexedDB, Vite 8 with `vite-plugin-pwa`, Three.js for the 3D model (loaded only by a screen that shows it), Vitest, Playwright, vanilla CSS with IBM Plex and Jost bundled locally, Capacitor 9 for the iOS and Android shells, and Cloudflare Workers Static Assets with a Worker and D1. This site is built with VitePress from `documentation/`.

## Technical documents

| Document | What it covers |
| --- | --- |
| [Architecture](architecture.md) | What exists, and what later phases add |
| [Screens and flows](flows.md) | Each screen, what it reads and writes, and the day flow |
| [Run engine](engine.md) | The event model, commands, values, timers, and idle gaps |
| [Cell specification](cells.md) | Expiry, date codes, linearity, thresholds, and wording |
| [Checklist content](checklist-content.md) | The owner's proofread sheet of every step, in both generations |
| [Step notes](step-notes.md) | The owner's proofread sheet of every "Why" note and its sources |
| [Maintenance reminders](reminders.md) | What is due, order dates, and the calendar file |
| [Local storage](storage.md) | The database, records, merging, export, and import |
| [Backend](backend.md) | The Worker: sign-in, sessions, and the sync transport |
| [Sync](sync.md) | How a device merges what it pulls, and what it shows |
| [Rig explorer](rig.md) | The 3D model, what it saves, its checklist previews, and its sources |
| [Native shells](native.md) | The iOS and Android projects and how to build them |
| [Permissions and data boundary](permissions.md) | What is stored and which browser interfaces the app uses |
| [Tests](tests.md) | Commands and coverage |
| [Deployment](deployment.md) | Cloudflare Workers Builds and verification |
| [Configuration and secrets](variables.md) | The configuration inventory |
| [How releases work](releasing.md) | Versions, the changelog, tags, and what deploys when |
| [Roadmap](../ROADMAP.md) | Phases and the later list |
| [Changelog](../CHANGELOG.md) | User-visible changes |

## Repository layout

```text
src/app/          Screens, app state, words
src/checklists/   Content for both generations, notes, the content manifest
src/engine/       Pure run engine, cells, statistics, alert wording
src/storage/      IndexedDB repository, codec, export and import
src/auth/         Account client for the Worker's sign-in endpoints
src/sync/         Sync client
src/rig/          3D rig explorer (Three.js, loaded on demand)
src/platform/     PWA boundary, wake lock, signals, storage facts
src/ui/           Components: barefoot-design's and this app's own
src/styles/       Styles only this app has; the shared ones are in barefoot-design
worker/           Cloudflare Worker for /api/*: sign-in, sessions, sync transport
migrations/       D1 schema migrations
tests/ui/         Playwright browser tests
public/           Headers, logo files, legal pages
documentation/    These documents and the site's configuration (.vitepress/)
scripts/          Icon derivation and the release-notes check
ios/, android/    Capacitor native shells
```

The engine is pure: it imports no React, storage, or app state. A run is an append-only event log, and run state is a fold over events. Every color comes from the tokens of `barefoot-design`, or from `src/styles/tokens.css` for the few only this app has, and the app's own words are in `src/app/words.ts`. The Content-Security-Policy in `index.html` and `public/_headers` must stay in step.

## Release and deployment

Production is served from Cloudflare Workers Static Assets from `main`: Workers Builds is connected, and every push to `main` deploys. A local build, a green CI check, or a dry run is not a deployment. See [Deployment](deployment.md).

This site deploys to GitHub Pages from `main`. A release is a signed `vX.Y.Z` tag on `main`, and the release workflow publishes its notes from the changelog. See [How releases work](releasing.md).
