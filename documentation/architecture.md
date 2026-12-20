# Architecture

## What exists today (phase 0)

Barefoot Choptima is a client-only React 19 and strict TypeScript PWA built with Vite 8 and `vite-plugin-pwa`. It renders a placeholder page. There is no backend, no accounts, no storage, and no native shell.

| Area | Location | Notes |
| --- | --- | --- |
| Entry | `src/main.tsx` | Renders `App` and registers the PWA |
| Placeholder page | `src/App.tsx` | Name, development status, version, unofficial notice, project and legal links |
| PWA boundary | `src/platform/pwa.ts` | Skips service-worker registration on native platforms |
| Styles | `src/index.css`, `src/styles/` | `tokens.css` (provisional values), `base.css`, `placeholder.css` |
| Legal pages | `public/privacy`, `public/terms`, `public/support`, `public/legal.css` | Static pages; no inline styles |
| Headers and CSP | `public/_headers`, meta tag in `index.html` | Kept identical; enforced by `src/contentSecurityPolicy.test.ts` |
| Hosting config | `wrangler.jsonc` | Worker `barefoot-choptima`, static assets from `dist/` with single-page-application fallback, custom domain `choptima.barefootdive.app` |
| Native config | `capacitor.config.ts` | App ID `com.trimixblender.barefootchoptima`; no `ios/` or `android/` yet |

## Planned architecture

Everything below is planned. Section labels name the phase.

### Content model (phase 1)

- A structure layer in `src/checklists/`: stable step IDs, the official step number, input fields, ranges, and timer minimums, per unit generation.
- A separate text pack: `original` (this project's wording) now, and `official` only if the manufacturer authorizes it, swappable as a data file with no code change. Each is labeled with the manufacturer revision it tracks.
- A test pins step counts and a hash per generation and text pack. Changing wording requires a content version bump.

### Engine event log (phase 1)

- `src/engine/`, pure and deterministic.
- A run is an append-only event log; run state is a fold over events, so every device computes the same state regardless of arrival order.
- Gating (no bulk complete, reading required before completion), timer minimums with logged overrides, and range flags live here.
- Cell and reminder logic (expiry, ratios, flags, drift, what is due) are pure functions here, shared by screens, the notification scheduler, and calendar export.
- A completed run records the content version and text pack it ran against.

### Storage (phase 1)

- `src/storage/`: IndexedDB with a versioned schema and migrations, following the codec pattern used in the sibling Barefoot Dive repository.

### Backend (phase 3)

- One Cloudflare Worker serves the static assets and `/api/*`.
- D1 holds accounts, sessions, and synced records.
- Rate limiting on the authentication and sync endpoints.

### Auth (phase 3)

- Google and Sign in with Apple, verified by this project's Worker. Web uses redirect flows run by the Worker; native uses provider SDKs that return an ID token the Worker verifies.
- Opaque session tokens stored hashed, with per-device revoke. Explicit account linking from Settings. In-app account deletion.

### Sync (phase 3)

- Records carry a time-ordered ID, a hybrid logical clock stamp, and a tombstone flag. Immutable records merge as a set union; mutable records are last-write-wins by clock with the device ID as tiebreak.
- One sync endpoint pushes the outbox and pulls changes after a cursor, idempotent under retry.
- The app stays fully usable with no account.

### Subscription (phase 4)

- Native builds use a store subscription through RevenueCat. The paywall gates only starting a new build; history, cells, reminders, and export stay open, and it never interrupts a run in progress.

### Reminders (phase 2 and 4)

- One pure function computes what is due, feeding the Due panel, the notification scheduler, and calendar export.
- Native: local notifications scheduled on the device and reconciled after changes. Web: a Due panel and an "Add to calendar" file. No server push in v1.
