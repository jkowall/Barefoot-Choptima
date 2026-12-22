# Architecture

## What exists today

Barefoot Choptima is a client-only React 19 and strict TypeScript PWA built with Vite 8 and `vite-plugin-pwa`. It keeps every record in one browser. Accounts and sync are built and switched off: the backend in `worker/` answers no account or sync request, and the app's only request to it is the check of `GET /api/health` in first run and the Account group, which reads accounts as not available. Version 0.1.0 is released, and `main` is live at https://choptima.barefootdive.app.

| Area | Location | Notes |
| --- | --- | --- |
| Content | `src/checklists/` | Structure and the original text pack for both generations, step notes with sources (`notes/`), the content manifest pinning each version by hash |
| Engine | `src/engine/` | Pure and deterministic: commands, the fold over the append-only run log, values, range flags, the clock, and the alert wording pin. Imports none of React, storage, or app state |
| Cells | `src/engine/cells/` | Date codes, expiry, readings, linearity, cell wording, dive log reading and in-water cell comparison, cell trends with surface pressure normalizing |
| [Reminders](reminders.md) | `src/engine/reminders/` | What is due for the diver's own maintenance reminders and cell order lead time, their wording, and the calendar file. Pure, shared by Today, the Maintenance screen, and the calendar file |
| Statistics | `src/engine/stats/` | Series, scrubber facts, activity, and their captions |
| Storage | `src/storage/` | IndexedDB repository with a versioned schema, codec validation, export, and import |
| Screens | `src/app/` | First run, Today, the runner, Cells, Status, History with a printable build sheet and unit report, Maintenance with the calendar file, Settings with the theme, export and import, and the Preflight tag, the dive log comparison on Status |
| [Rig explorer](rig.md) | `src/rig/` | Original Three.js geometry loaded on demand, temporary inspection state and a validated equipment preference. Checklist progress is read-only here. |
| Design system | `src/styles/`, `src/ui/`, `src/gallery/` | Tokens, components, and a gallery kept out of production |
| Platform boundary | `src/platform/` | Service worker registration (skipped on native), wake lock, signals, storage facts, tab messages, last export time, the theme on the root element |
| Legal pages | `public/privacy`, `public/terms`, `public/support`, `public/legal.css` | Static pages; no inline styles |
| Headers and CSP | `public/_headers`, meta tag in `index.html` | Kept identical; enforced by `src/contentSecurityPolicy.test.ts` |
| Hosting config | `wrangler.jsonc` | Worker `barefoot-choptima`, static assets from `dist/` with single-page-application fallback, custom domain `choptima.barefootdive.app`; the Worker script runs first only for `/api/*` |
| [Backend](backend.md) (switched off) | `worker/`, `migrations/` | Phase 3 groundwork: Google and Apple sign-in, sessions, linking, account deletion, and a sync transport on D1. `AUTH_ENABLED` and `SYNC_ENABLED` are `"false"`, so every account and sync endpoint answers 503, except that sign-in starts and callbacks send the browser back to the app. The Account group in Settings (`src/auth/`) is built against it and says accounts are not available yet |
| [Sync](sync.md) client (switched off) | `src/sync/`, `src/storage/sync.ts` | Pulls, merges, and pushes record versions, one transaction for each page. Makes no request until the diver starts it on a device, which needs accounts and sync to be on |
| [Native shells](native.md) | `capacitor.config.ts`, `ios/`, `android/` | App ID `com.trimixblender.barefootchoptima`; Capacitor shells around the web build, with Filesystem and Share for exports |
| Documentation site | `documentation/`, `documentation/.vitepress/` | VitePress, deployed to GitHub Pages from `main` by `.github/workflows/docs.yml`. It shares no code with the app |

The run is an append-only event log and run state is a fold over it. A completed run records the content version and text pack it ran against. Details: [engine.md](engine.md), [cells.md](cells.md), [storage.md](storage.md), [flows.md](flows.md), [checklist-content.md](checklist-content.md), [step-notes.md](step-notes.md).

### Every released version of a list stays

A run opens only while the app holds the list and the words it started with. `src/checklists/released.ts` lists every content version a released app has started runs with, and keeps the ones since replaced (none yet). `released.test.ts` fails when a list changes and the new version is not listed there, or when a listed one no longer opens exactly as it was released. Only content from before 0.1.0, or from a newer version of the app, does not open: such a run can be abandoned (a newer one can not, since updating the app opens it), stays in History, and can be deleted.

## Planned architecture

Everything below is planned. Section labels name the phase.

### Backend and auth (phase 3)

Built and switched off ([backend.md](backend.md)). Still to come:

- Native sign-in (phase 4): provider SDKs return an ID token the Worker verifies.

### Sync (phase 3)

- Records carry a time-ordered ID, a hybrid logical clock stamp, and a tombstone flag. Immutable records merge as a set union; mutable records merge last write wins field by field, by each field's stamp, with the device ID inside the stamp as tiebreak, and a tombstone is final. The merge rules are specified in [sync.md](sync.md).
- One sync endpoint pushes the outbox and pulls changes after a cursor, idempotent under retry. The transport exists, switched off: it stores every version and resolves none ([backend.md](backend.md)). The client (`src/sync/`) is built to [sync.md](sync.md) and switched off with it.
- Every run entry names the last entries its device held (engine.md 4.13 and 5.16), so any copy shows whether it is whole, and whether an entry was made without an earlier one. Two devices that each go on with one run without the other's entries clash, whatever steps they did. The app shows such a run as unresolved, with a caution, and counts it as no finished list anywhere (engine.md 5.17, `src/app/standing.ts`); the diver starts the list again. A timer started on another device never shows its minimum as met (engine.md 7.5). All of it holds for imports today, and a recalibration on one device needs no rule of its own.
- The app stays fully usable with no account.

### Subscription (phase 4)

- Native builds use a store subscription through RevenueCat (`src/platform/subscription.ts`, entitlement `pro`). The paywall gates only starting a new build (Assembly or Survival); Preflight, the after-dive and end-of-day lists, history, cells, reminders, and export stay open, and it never interrupts a run in progress. The website never gates and never loads RevenueCat. See [Native shells](native.md#subscription).

### Reminders (phase 2 and 4)

- One pure function computes what is due, feeding the Due panel, the notification scheduler, and calendar export.
- Native: local notifications scheduled on the device and reconciled after changes. Web: a Due panel and an "Add to calendar" file. No server push in v1.
