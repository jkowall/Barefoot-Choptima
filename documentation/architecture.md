# Architecture

## What exists today (phase 1, on `main`, unreleased)

Barefoot Choptima is a client-only React 19 and strict TypeScript PWA built with Vite 8 and `vite-plugin-pwa`. It keeps every record in one browser. There are no accounts and no sync: the backend groundwork in `worker/` is switched off, and the app's only request to it is the Account group's check of `GET /api/health`, which reads accounts as not available. Phase 1 is not released: no version is tagged, and the app is not deployed.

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
| [Backend](backend.md) (switched off) | `worker/`, `migrations/` | Phase 3 groundwork: Google and Apple sign-in, sessions, linking, account deletion, and a sync transport on D1. `AUTH_ENABLED` and `SYNC_ENABLED` are `"false"`, so every account and sync endpoint answers 503. The Account group in Settings (`src/auth/`) is built against it and says accounts are not available yet; there is no sync client |
| [Native shells](native.md) | `capacitor.config.ts`, `ios/`, `android/` | App ID `com.trimixblender.barefootchoptima`; Capacitor shells around the web build, with Filesystem and Share for exports |
| Documentation site | `documentation/`, `documentation/.vitepress/` | VitePress, deployed to GitHub Pages from `main` by `.github/workflows/docs.yml`. It shares no code with the app |

The run is an append-only event log and run state is a fold over it. A completed run records the content version and text pack it ran against. Details: [engine.md](engine.md), [cells.md](cells.md), [storage.md](storage.md), [flows.md](flows.md), [checklist-content.md](checklist-content.md), [step-notes.md](step-notes.md).

### Known gap: one version of each list

The content registry holds one version of each list. A run made with a version the build no longer holds is listed in History and can be deleted, but its steps cannot be shown. Nothing released depends on it yet. It has to be closed before the first content change after the first public release; [ROADMAP.md](../ROADMAP.md) lists it there.

## Planned architecture

Everything below is planned. Section labels name the phase.

### Backend and auth (phase 3)

The Worker side exists and is switched off ([backend.md](backend.md)). Still to come:

- Sign-in, linking, session, and account deletion screens in Settings (`src/auth/`).
- Native sign-in (phase 4): provider SDKs return an ID token the Worker verifies.

### Sync (phase 3)

- Records carry a time-ordered ID, a hybrid logical clock stamp, and a tombstone flag. Immutable records merge as a set union; mutable records merge last write wins field by field, by each field's stamp, with the device ID inside the stamp as tiebreak, and a tombstone is final. The merge rules are specified in [sync.md](sync.md).
- One sync endpoint pushes the outbox and pulls changes after a cursor, idempotent under retry. The transport exists, switched off: it stores every version and resolves none ([backend.md](backend.md)). The client (`src/sync/`) is still to come, and builds on [sync.md](sync.md).
- A merge keeps a recalibration in force, and the engine already does this (engine.md 4.13 and 5.16): an entry for Assembly's step 13 or a later step names, by id, the reopenings of step 13 or 14 its device had seen, and the fold does not apply one that had not seen every such reopening sorting before it, nor one that names a reopening the copy lacks until it arrives. It holds for imports today, and sync needs nothing more for it.
- A merge never resolves a clash silently. The engine lists every event of a merged run that its command would refuse against the merged log, or would record otherwise (engine.md 5.17), and the app shows such a run as unresolved, with a caution, and counts it as no finished list anywhere (`src/app/standing.ts`); the diver starts the list again. A timer started on another device never shows its minimum as met (engine.md 7.5). Both hold for imports today.
- The app stays fully usable with no account.

### Subscription (phase 4)

- Native builds use a store subscription through RevenueCat (`src/platform/subscription.ts`, entitlement `pro`). The paywall gates only starting a new build (Assembly or Survival); Preflight, the after-dive and end-of-day lists, history, cells, reminders, and export stay open, and it never interrupts a run in progress. The website never gates and never loads RevenueCat. See [Native shells](native.md#subscription).

### Reminders (phase 2 and 4)

- One pure function computes what is due, feeding the Due panel, the notification scheduler, and calendar export.
- Native: local notifications scheduled on the device and reconciled after changes. Web: a Due panel and an "Add to calendar" file. No server push in v1.
