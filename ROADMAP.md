# Roadmap

Barefoot Choptima is in development. Phases are ordered, not dated. The aim is to get a free, on-brand web version public early, then add sync and the native apps.

## Phase 0: foundation (done)

Repository, build and test tooling, CI, deployment configuration, public legal pages, project documentation, and the logo. A placeholder page was the only screen until phase 1 replaced it.

## Phase 1: first public web release (on `main`, unreleased)

- Design system: tokens, type, color roles, and the step-runner and Today layouts.
- Checklist structure and original step wording for Gen 1 and Gen 2, with a link to the official document on every list.
- Engine: step gating, timers, range flags, and an append-only run log.
- Cell core: inventory, expiry, and build-time linearity flags.
- Status dashboard: each cell's millivolt readings and oxygen-to-air ratio over time, battery voltages, pressures, scrubber use, and activity counts, as charts and tables of what was recorded.
- Step notes: on each step, a short "why this matters" explanation in this app's words, with its sources. Purpose only; the procedure stays with the manufacturer's manual.
- 3D rig explorer: an illustrative model of both generations on Status, with a shortcut on Today, a step preview in the runner, and short motion illustrations for ten Assembly steps (the owner's decision).
- Local-only web app with run history, a printable build sheet, and export and import.
- Documentation site with a user guide and feature list, published to GitHub Pages from `main`, and releases tagged from the changelog.

Delivered on `main`: all of the above, including the screens (first run, Today, the runner, Cells, Status, History, Settings). Still to do before release: an independent check of the fixes for the third wording review, the owner's proofread of content, notes, and alert wording and of the rig explorer's step map and motion illustrations, owner sign-off on screenshots of the app and the documentation site, removing the phase 1 briefs, the 0.1.0 changelog entry, and the deployment connection.

## Phase 2: cells, reminders, and polish

- Close the known gap: the content registry holds one version of each list, so a run made with a version the build no longer holds cannot show its steps. Keep every released version beside the new one before the first content change after the first public release.
- Drift estimates on the cell trends, and readings normalized for barometric pressure.
- Maintenance reminders, a Due panel, and calendar export.
- Cell order reminders: a lead time you set before a cell is due, so there is time to order a replacement.
- Themes, an accessibility pass, and visual regression baselines.

Built on a branch, not yet merged: cell trends with surface pressure normalizing, maintenance reminders with the Maintenance due panel and the calendar file, cell order reminders, the theme setting with Sunlight and Match device, and the accessibility checks. Still to do: the content version registry, and the visual regression baselines once the owner signs off the screens.

## Phase 3: accounts and sync

- Backend on Cloudflare Workers with a D1 database.
- Sign in with Google and Sign in with Apple, linkable to one account.
- Multi-device sync, per-device session management, and in-app account deletion.
- Merge rules that keep a recalibration in force across devices and never resolve a clash silently: a step completed on a device that had not seen the recalibration does not stay completed after it (engine.md rule 4.13), a run whose merged records do not fit together is shown as unresolved, counts as no finished list, and is started again (rule 5.17), and a timer started on another device needs a restart or a logged override (rule 7.5). These are built in the engine and the app and hold for imports today. The rest of the sync merge rules are specified in documentation/sync.md; the sync client that applies them, and the storage and Worker changes it needs, are still to come.

## Phase 4: native apps

- iOS and Android shells with native sign-in.
- Local notifications for timers and reminders, haptics, and keep-awake.
- Native subscription and store assets.

## Phase 5: store release

TestFlight and Play closed testing, store listings, and privacy labels.

## Phase 6 and v1.x

In order of intent:

1. Personal add-on steps, visibly marked as yours.
2. Buddy and instructor cross-check by QR code, with sign-off recorded on the run.
3. Pressure-pot cell checker log and cell serial entry by camera.
4. Web Push reminders.
5. Hands-free mode with spoken steps and voice commands.
6. NFC or QR tag that opens Preflight.
7. Links to the other Barefoot apps, such as analyzed gas from Blender and bailout gases checked against a Dive plan.
8. Photo evidence per step and dive-time import.
9. In-water cell comparison from the dive-time import, where the controller's log records each cell: each cell charted against the others through the dive, with possible divergence flagged.
10. Regulators on the tank setups in the 3D rig explorer.
11. Bailout and stage cylinders in the 3D rig explorer, with their own regulators and gas labels.
12. Unit history report: one PDF of service records, cell history, and recent build sheets, for the annual service or a sale.
13. Anomaly log for the unit: a cell warning in the water, a flood, or a solenoid fault, recorded with the date and dive. It records only and gives no advice.
14. Lock-screen timers: a Live Activity on iOS and an ongoing notification on Android for the timed steps.

Each v1.x item starts from a brief in `documentation/briefs/`.

### Web v1.1

Pulled forward because it needs no server, no native code, and no record type sync would carry: the QR half of item 6 (a printed tag that opens Preflight), the links half of item 7 (links to Blender and Dive, with no data passed), the dive-time import half of item 8 with item 9 (a CSV log read on the device and not saved), items 10 and 11, and item 12. NFC tags, gas data shared with the sibling apps, saving imported dives, and photo evidence wait for phases 3 and 4.

## An app for another unit

Not planned. If one starts, its first step is moving the engine, storage, sync, and design system into a shared package, so the new app is mostly content.
