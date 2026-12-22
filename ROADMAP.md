# Roadmap

Phases are ordered, not dated. The web version comes first, then sync, then the native apps.

| Phase | Where it stands on 22 December 2026 |
| --- | --- |
| 0. Foundation | Done |
| 1. First public web release | Released as 0.1.0 on 21 December 2026 |
| Web v1.1 | Released in 0.2.0 on 22 December 2026 |
| 2. Cells, reminders, and polish | Released in 0.2.0, except the visual regression baselines |
| 3. Accounts and sync | Released in 0.2.0, on the website |
| 4. Native apps | In progress: the app shells and the subscription are built, and sign-in and notifications are not |
| 5. Store release | On hold until the Build list's step-by-step screens have been tuned |
| 6. v1.x | Not started, apart from what web v1.1 pulled forward |

"Live" means it is on https://choptima.barefootdive.app. The [changelog](CHANGELOG.md) says what each release added.

## Phase 0: foundation (done)

Repository, build and test tooling, CI, deployment configuration, public legal pages, project documentation, and the logo. A placeholder page was the only screen until phase 1 replaced it.

## Phase 1: first public web release (done, 0.1.0)

- Design system: tokens, type, color roles, and the step-runner and Today layouts.
- Checklist structure and original step wording for Gen 1 and Gen 2, with a link to the official document on every list.
- Engine: step gating, timers, range flags, and an append-only run log.
- Cell core: inventory, expiry, and build-time linearity flags.
- Status dashboard: each cell's millivolt readings and oxygen-to-air ratio over time, battery voltages, pressures, scrubber use, and activity counts, as charts and tables of what was recorded.
- Step notes: on each step, a short "why this matters" explanation in this app's words, with its sources. Purpose only; the procedure stays with the manufacturer's manual.
- 3D rig explorer: an illustrative model of both generations, with a step preview in the runner and short motion illustrations for ten Assembly steps (the owner's decision). It has since become a screen of its own and the picture at every step of a run, with motion for 19 steps.
- Local-only web app with run history, a printable build sheet, and export and import.
- Documentation site with a user guide and feature list, published to GitHub Pages from `main`, and releases tagged from the changelog.

## Phase 2: cells, reminders, and polish (live, one item left)

- Every released version of a list stays in the app, so a run made with it still opens after the list changes.
- Drift estimates on the cell trends, and readings normalized for barometric pressure.
- Maintenance reminders, a Due panel, and calendar export.
- Cell order reminders: a lead time you set before a cell is due, so there is time to order a replacement.
- Themes and an accessibility pass.
- Visual regression baselines.

Live: everything above except the visual regression baselines, which wait for the owner's sign-off on the screens.

## Phase 3: accounts and sync (live on the website)

- Backend on Cloudflare Workers with a D1 database.
- Sign in with Google and Sign in with Apple, linkable to one account.
- Multi-device sync, per-device session management, and in-app account deletion.
- Merge rules that never resolve a clash silently: when two devices each go on with one run without the other's entries, whatever they did, the run is shown as unresolved, counts as no finished list, and is started again (engine.md rule 5.17); a device that takes a run over records a return and rechecks first (rule 8.1); and a timer started on another device needs a restart or a logged override (rule 7.5). They hold for imports too. All the merge rules are in documentation/sync.md.

All of it has been live since 22 December 2026. Signing in copies nothing by itself: each device syncs only after the diver starts it there. The iOS and Android apps get sign-in and sync in phase 4. Still open before store review: whether deleting an account must also revoke its Apple token ([backend](documentation/backend.md#open-items)).

## Phase 4: native apps (in progress)

- iOS and Android shells with native sign-in.
- Local notifications for timers and reminders, haptics, and keep-awake.
- Native subscription and store assets.

Built: both shells around the web build, with their icons and launch screens, exports through the share sheet, the subscription's screens and store calls, and the signing configuration ([native shells](documentation/native.md)). Nothing native has been signed, uploaded, or submitted.

Still to do: sign-in and sync in the apps, notifications, haptics, keep-awake, the subscription products in the store consoles, and the store assets.

## Phase 5: store release (on hold)

TestFlight and Play closed testing, store listings, and privacy labels.

The owner put this phase on hold on 22 December 2026 until the step-by-step screens of the Build list have been tuned.

## Phase 6 and v1.x

In order of intent:

1. Personal add-on steps, visibly marked as yours.
2. Buddy and instructor cross-check by QR code, with sign-off recorded on the run.
3. Pressure-pot cell checker log and cell serial entry by camera.
4. Web Push reminders.
5. Hands-free mode with spoken steps and voice commands. Readings are always typed, never spoken (the owner's decision, 21 December 2026).
6. NFC or QR tag that opens Preflight. The QR tag is live.
7. Links to the other Barefoot apps, which are live, and data passed between them, such as analyzed gas from Blender and bailout gases checked against a Planner plan.
8. Dive-time import: a dive log CSV can be compared today and is not saved.
9. In-water cell comparison from the dive-time import, where the controller's log records each cell: each cell charted against the others through the dive, with possible divergence flagged. Live.
10. Regulators on the tank setups in the 3D rig explorer. Live.
11. Bailout and stage cylinders in the 3D rig explorer, with their own regulators and gas labels. Live.
12. Unit history report: one PDF of service records, cell history, and recent build sheets, for the annual service or a sale. Live.
13. Anomaly log for the unit: a cell warning in the water, a flood, or a solenoid fault, recorded with the date and dive. It records only and gives no advice.
14. Lock-screen timers: a Live Activity on iOS and an ongoing notification on Android for the timed steps.

Each v1.x item starts from a brief in `documentation/briefs/`.

### Web v1.1 (live)

Pulled forward because it needs no server, no native code, and no record type sync would carry: the QR half of item 6 (a printed tag that opens Preflight), the links half of item 7 (links to Blender and Planner, with no data passed), the dive-time import half of item 8 with item 9 (a CSV log read on the device and not saved), items 10 and 11, and item 12. NFC tags, gas data shared with the sibling apps, and saving imported dives come later. Photo evidence was dropped: the app takes no photos (the owner's decision, 21 December 2026).

## An app for another unit

Not planned. If one starts, its first step is moving the engine, storage, sync, and design system into a shared package, so the new app is mostly content.
