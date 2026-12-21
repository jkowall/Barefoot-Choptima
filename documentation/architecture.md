# Architecture

## What exists today (phase 1, on `main`, unreleased)

Barefoot Choptima is a client-only React 19 and strict TypeScript PWA built with Vite 8 and `vite-plugin-pwa`. It keeps every record in one browser. There is no backend, no accounts, no sync, and no native shell. Phase 1 is not released: no version is tagged, and the app is not deployed.

| Area | Location | Notes |
| --- | --- | --- |
| Content | `src/checklists/` | Structure and the original text pack for both generations, step notes with sources (`notes/`), the content manifest pinning each version by hash |
| Engine | `src/engine/` | Pure and deterministic: commands, the fold over the append-only run log, values, range flags, the clock, and the alert wording pin. Imports none of React, storage, or app state |
| Cells | `src/engine/cells/` | Date codes, expiry, readings, linearity, cell wording |
| Statistics | `src/engine/stats/` | Series, scrubber facts, activity, and their captions |
| Storage | `src/storage/` | IndexedDB repository with a versioned schema, codec validation, export, and import |
| Screens | `src/app/` | First run, Today, the runner, Cells, Status, History with a printable build sheet, Settings with export and import |
| [Rig explorer](rig.md) | `src/rig/` | Original Three.js geometry loaded on demand, temporary inspection state and a validated equipment preference. Checklist progress is read-only here. |
| Design system | `src/styles/`, `src/ui/`, `src/gallery/` | Tokens, components, and a gallery kept out of production |
| Platform boundary | `src/platform/` | Service worker registration (skipped on native), wake lock, signals, storage facts, tab messages, last export time |
| Legal pages | `public/privacy`, `public/terms`, `public/support`, `public/legal.css` | Static pages; no inline styles |
| Headers and CSP | `public/_headers`, meta tag in `index.html` | Kept identical; enforced by `src/contentSecurityPolicy.test.ts` |
| Hosting config | `wrangler.jsonc` | Worker `barefoot-choptima`, static assets from `dist/` with single-page-application fallback, custom domain `choptima.barefootdive.app` |
| Native config | `capacitor.config.ts` | App ID `com.trimixblender.barefootchoptima`; no `ios/` or `android/` yet |
| Documentation site | `documentation/`, `documentation/.vitepress/` | VitePress, deployed to GitHub Pages from `main` by `.github/workflows/docs.yml`. It shares no code with the app |

The run is an append-only event log and run state is a fold over it. A completed run records the content version and text pack it ran against. Details: [engine.md](engine.md), [cells.md](cells.md), [storage.md](storage.md), [flows.md](flows.md), [checklist-content.md](checklist-content.md), [step-notes.md](step-notes.md).

### Known gap: one version of each list

The content registry holds one version of each list. A run made with a version the build no longer holds is listed in History and can be deleted, but its steps cannot be shown. Nothing released depends on it yet. It has to be closed before the first content change after the first public release; [ROADMAP.md](../ROADMAP.md) lists it there.

## Planned architecture

Everything below is planned. Section labels name the phase.

### Reminders and cell trends (phase 2)

- Cell and reminder logic (what is due, drift) as pure functions in `src/engine/`, shared by screens, the notification scheduler, and calendar export. No reminder logic exists today.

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
- A merge keeps a recalibration in force. Rule 8.7 binds the commands on one device, not the fold, so stamp order alone can restore a completion of Assembly's step 15 or a later step that a device made before it saw a reopening of step 13 or 14 (engine.md 5.12). Sync must not let that happen. One way is for such a completion to record the reopening it observed, so a merge can tell it from one made after.
- The app stays fully usable with no account.

### Subscription (phase 4)

- Native builds use a store subscription through RevenueCat. The paywall gates only starting a new build; history, cells, reminders, and export stay open, and it never interrupts a run in progress.

### Reminders (phase 2 and 4)

- One pure function computes what is due, feeding the Due panel, the notification scheduler, and calendar export.
- Native: local notifications scheduled on the device and reconciled after changes. Web: a Due panel and an "Add to calendar" file. No server push in v1.
