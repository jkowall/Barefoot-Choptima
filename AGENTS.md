# AGENTS.md: Barefoot Choptima development guide

This document defines the repository-specific rules for AI/LLM assistants working on Barefoot Choptima. Barefoot Choptima shares application-shell patterns with its sibling apps, Barefoot Planner and Barefoot Blender, but its checklist content, engine, cell math, and data contracts are independent.

## Mandatory first step

Before planning, reviewing, or editing, read this file from disk rather than relying only on pasted context. Then inspect the current files and worktree state relevant to the request.

Every implementation plan must cover, when applicable:

- Code and data-model changes
- Tests and regression coverage
- Documentation impact
- Version and `CHANGELOG.md` decision
- Validation commands
- Commit, push, deployment, signing, and store-submission boundaries

## Project overview

Barefoot Choptima is a digital checklist for the Dive Rite O2ptima CM chest-mount rebreather (nickname "Choptima"), for web, iOS, and Android. It is one dive-day flow of four lists (Assembly, Survival, Preflight, Post Dive), cell inventory with expiry and linearity flags, maintenance reminders, optional accounts with sync, and records you can export. It is the third app in the Barefoot family.

Barefoot Choptima is unofficial. It is not affiliated with or endorsed by Dive Rite. The manufacturer's current checklist and manual are authoritative, and this app never replaces training or the manufacturer's documentation.

### What exists today

Phase 0 laid the repository scaffolding: lint, unit tests, a Playwright smoke test, CI, CodeQL, Dependabot, a Cloudflare Workers Static Assets configuration, a Capacitor configuration, and the public privacy, terms, and support pages.

Phase 1 was released as 0.1.0 on 21 December 2026, and the web app is live. It holds: the checklist content for both generations (`src/checklists/`), the run engine with cell math, cell wording, and statistics (`src/engine/`), local storage with export and import (`src/storage/`), the design system with its component gallery (`src/styles/`, `src/ui/`, `src/gallery/`), the step notes with their sources (`src/checklists/notes/`), and the screens: first run, Today, the runner, Cells, Status, History with a printable build sheet, and Settings with export and import (`src/app/`). Also landed: the illustrative 3D rig explorer (`src/rig/`), the documentation site (`documentation/`, built with VitePress; the Docs workflow publishes it to GitHub Pages from `main`), and releases tagged from the changelog (`.github/workflows/release.yml`). The briefs in `documentation/briefs/` say what each piece of work may rely on.

Release 0.2.0 (22 December 2026) holds web v1.1 and phases 2 and 3 below. Web v1.1 adds a printable Preflight QR tag (`src/app/tag/`), links to the Barefoot Blender and Planner apps, a printable unit report (`src/app/report/`), regulators and stage cylinders in the rig explorer, and a dive log comparison that charts a controller CSV and flags cells apart in the water (`src/engine/cells/diveLog.ts`, `src/engine/cells/divergence.ts`, `src/app/status/DiveLogPanel.tsx`). Nothing from a dive log is stored.

Phase 2 adds maintenance reminders and the cell order lead time with their due logic (`src/engine/reminders/`), the Maintenance screen and calendar file (`src/app/maintenance/`), cell trends with optional surface pressure normalizing (`src/engine/cells/drift.ts`), the theme setting (`src/platform/theme.ts`), and the axe checks (`tests/ui/accessibility.spec.ts`). Reminders show on Today and in a calendar file; nothing notifies.

Phase 3 is live on the website: the Worker in `worker/` with Google and Apple sign-in, sessions, account linking and deletion, and a sync transport on D1 (`migrations/`). `AUTH_ENABLED` and `SYNC_ENABLED` in `wrangler.jsonc` switch them. With one off, its endpoints answer 503, except that sign-in starts and callbacks send the browser back to the app (303). See `documentation/backend.md`. The sync client (`src/sync/`, `src/storage/sync.ts`) and its screens are built to the merge rules in `documentation/sync.md`; a device makes no sync request until the diver starts syncing there. Settings has an Account group (`src/auth/`, `src/app/settings/Account.tsx`) for sign-in, linking, sessions, sign-out, and account deletion; it asks `GET /api/health` and, while accounts are off, says they are not available yet and offers nothing to press.

A menu under the diver's initials (`src/app/AppMenu.tsx`) leads to sign-in and sync, Unit and rig, export, and Settings, switches the theme, and holds the links to the other Barefoot apps. It makes no request.

Phase 4 has begun too: the iOS and Android Capacitor shells (`ios/`, `android/`) wrap the web build with the app's icons and launch screens. Their native plugins are Filesystem and Share, which save exports, and RevenueCat Purchases for the native subscription (`src/platform/subscription.ts`, `src/app/subscription/`), which gates only starting a new Assembly or Survival build in the apps; the website never gates. The Xcode project names the signing team, and Android release signing reads a git-ignored `android/keystore.properties`. Nothing native has been signed, uploaded, or submitted. See `documentation/native.md`.

There are no notifications and no other native feature (native sign-in, Bluetooth) yet. Never describe a planned item as existing in code, comments, tests, or documentation. Accounts and sync are on the website only: the iOS and Android apps have no sign-in yet.

### What is planned

Work proceeds in phases. Phases 1 to 3 are live on the website, except phase 2's visual regression baselines. Phase 4 still needs native sign-in, sync in the apps, and notifications. Phase 5 is store release, on hold since 22 December 2026 until the Build list's step-by-step screens have been tuned (owner's decision). Phase 6 is the v1.x list. See `ROADMAP.md`.

## Technology

Today:

- React 19 and strict TypeScript 6
- Zustand for app state and IndexedDB (through `src/storage/`) for records
- Vite 8 with `vite-plugin-pwa`
- Three.js for the 3D model, loaded only by a screen that shows it, and only where the browser can draw it (`drawsModel` in `src/rig/webgl.ts`)
- qrcode-generator for the Preflight tag, rendered locally as SVG
- Vitest for unit tests, Playwright for browser smoke tests
- Vanilla CSS: `src/index.css` imports the shared design, `barefoot-design`, then `src/styles/`; its typefaces are bundled locally
- `barefoot-design` (<https://github.com/jkowall/barefoot-design>): the colors, type, buttons, fields, dialogs, icons and message styles the three Barefoot apps share, pinned to an exact version. Change a shared piece there, never by overriding it here
- Capacitor 9 with iOS (Swift Package Manager) and Android shells; the plugins are Filesystem, Share, and RevenueCat Purchases (`@revenuecat/purchases-capacitor`)
- Wrangler for Cloudflare Workers Static Assets, and the Worker script in `worker/` for `/api/*` with D1
- VitePress for the documentation site, a dev dependency outside the app bundle
- Node 24 (`.node-version`) and npm

Planned, by phase: local notifications.

There is no analytics SDK in the app. Without an account the website's only request of its own is the same-origin `GET /api/health` that first run and Settings make, which carries no record. No record is sent until the diver starts syncing the device. The native apps' only network dependency is RevenueCat, for the subscription. The Worker reads one provider secret (`GOOGLE_CLIENT_SECRET`), set by the owner. The hosted web domain may use Cloudflare Web Analytics injected at the edge; the CSP allowance is limited to the two `cloudflareinsights.com` hosts in `public/_headers`.

## Repository structure

```text
src/
├── app/            # Screens, app state (Zustand), words
├── checklists/     # Content for both generations, notes/, the content manifest
├── engine/         # Pure run engine, cells/, stats/, alert wording pin
├── storage/        # IndexedDB repository, codec, export and import
├── auth/           # Account client for the Worker's sign-in endpoints, and its words
├── platform/       # PWA boundary, wake lock, signals, storage facts, tab messages
├── rig/            # 3D rig explorer (Three.js, loaded on demand)
├── ui/             # Components: barefoot-design's, re-exported, and those only this app has
├── gallery/        # Component gallery (development only)
├── styles/         # Colors, component and screen styles only this app has
├── App.tsx         # Gallery switch and app root
├── main.tsx        # Entry point and PWA registration
└── index.css       # Style entry; imports barefoot-design, then src/styles/
worker/             # Cloudflare Worker for /api/*: sign-in, sessions, sync transport
migrations/         # D1 schema migrations
tests/ui/           # Playwright browser tests
public/             # _headers, derived logo files, legal.css, privacy/, terms/, support/
assets/             # logo.png (master) and logo-transparent.png
scripts/            # derive-icons.mjs: every logo size, native icons included; release-notes.mjs: the release check
ios/                # Capacitor iOS shell (Xcode project, Swift Package Manager); copied web build is git-ignored
android/            # Capacitor Android shell (Gradle project); copied web build is git-ignored
documentation/      # The documentation site (.vitepress/), user guide (guide/), technical documents, briefs/
.github/            # CI, CodeQL, Docs, and Release workflows, Dependabot, issue and PR templates, CODEOWNERS
.claude/agents/     # Subagent definitions that mirror the model and effort policy
private/            # Git-ignored: build plan, handoff notes, drafts (never commit, never quote publicly)
```

Planned directory, created in a later phase: `shared/`.

## Development commands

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

No other scripts exist. Do not document or call a script that is not in `package.json`.

Do not open GUI applications, sign, upload, submit, deploy, or publish unless the user explicitly requests that action.

## Definition of done

A task is complete only when:

1. The requested change is implemented without unrelated rewrites.
2. Behavior changes have proportionate unit or browser coverage.
3. The appropriate verification matrix below passes, or the exact unrun or failed gate is reported.
4. Public behavior, content contracts, persistence, and trust boundaries are documented.
5. Version and changelog impact are explicitly decided for release work.
6. The final response lists the outcome, validation, and remaining safety or release risks.

## Safety and content rules

This is a safety checklist for life-support equipment. These rules bind every change, whichever model or person makes it.

### Authority and wording

- The manufacturer's current checklist and manual are authoritative. Every list links to the official document.
- Dive Rite's checklist text is never reproduced verbatim. Step text is original wording keyed to the official step numbers, with identical values (voltages, pressures, times, ranges). A data-file swap to official text happens only after the owner says it is authorized.
- Any change to step wording, values, or alert wording requires a content version bump in the same change and the owner's proofread before release.
- A released content version is never edited or removed. The new version is added beside it, so a run made with the old one can still be shown as it was run (`src/checklists/released.ts`, enforced by `released.test.ts`).
- The app shows Assembly as "Build" and Survival as "Quick check", with the manual's names in small print (`LIST_NAMES` and `MANUAL_NAMES` in `src/app/words.ts`; owner's decision, 22 December 2026). Checklist content, stored ids, and technical documents keep the manual's names. In words the app shows, "Build" is that one list, never either of the two.
- Use no Dive Rite logo, wordmark, or product photos. Never claim affiliation.

### Step notes and added steps

- A step note says why a step matters: what it protects against and how the mechanism works. It never says how to perform the step, and it adds no value, limit, or interval its sources do not state. The procedure stays with the manufacturer's manual, which the note links to.
- Every note is original wording with at least one public source that carries its claim. A reason with no source is not written. No note attributes a statistic or a support experience to Dive Rite, or to anyone else, without a public source.
- A note is this app's explanation in every text pack, and the screen says so. It is shown on request, is never needed to complete a step, and never reassures. It may say what a step cannot rule out.
- A change to a note requires a notes version bump in the same change and the owner's proofread before release.
- A step that the official list for a generation does not have is marked as added by this app wherever it is shown, with where it comes from. Adding or removing one is the owner's decision.

### Verdicts and claims

- The app never shows a "safe to dive" verdict, a pass-the-whole-checklist badge, or any equivalent. It shows completion time and what was recorded.
- The prebreathe timer is labeled an oxygen-control check. It is never described as a CO2 or scrubber test.
- Cell flags say "possible", list the possible causes in the order to check them (a checking order, not a measured ranking of how often each occurs), and repeat the rule that a suspect cell is replaced before diving. A clean result reads "no flag up to 1.0 bar", with a lower figure, rounded down and never up, when the oxygen used for the check was weaker, and is never called "good". Every threshold is visible beside its flag.
- A standing note states that surface readings cannot rule out a current-limited cell.
- Do not create a public safety, validation, or compatibility claim without documented evidence and separate owner authorization.

### Run behavior

- No bulk complete. Each step is completed on its own.
- A required reading must be typed before its step completes. A reading the content marks optional may be left blank, and the record shows it blank, never as a value. Responses state the value; they are not bare confirmations.
- Entered values are never rounded or normalized for storage. Display formatting must not change the stored value.
- Finishing a timed test early requires an override that is written to the run log.
- After an idle gap, a timed step that the content marks for a recheck is reopened and run again, never confirmed: the engine refuses a confirmation of it, and no text states a condition under which an earlier timed test still counts. In Assembly the two pressure tests are marked only while step 26 is pending, so a repeat comes before the step where the checklist turns the oxygen on. The prebreathe is not marked (owner's decision, 20 December 2026). Survival's oxygen flush and calibration is also reopened and done again after an idle gap, never confirmed.
- In Assembly, reopening the oxygen flush or the calibration (step 13 or 14) returns steps 13 to 15 and every completed or skipped step after step 15 to pending, because calibrating again takes the assembled unit apart. The same reopening stops any timer running on a later step and clears readings typed but not yet recorded for steps 13 to 15 and every later step, so nothing from before the recalibration counts after it. No step after step 15 takes values, can be completed, or has its timer started while step 13, 14, or 15 is pending, and step 15 takes no readings while 13 or 14 is pending (owner's decision, 20 December 2026). A draft typed by a tab that had not heard of such a reopening, or stored before an import brought one in, is never kept. Confirming step 14 after an idle gap reopens nothing (owner's decision, 20 December 2026).
- The unit generation (Gen 1 or Gen 2) is explicit, and content is selected by it.

### Color meaning

Color is a safety signal on this checklist. Take every color from the tokens of `barefoot-design`, or from `src/styles/tokens.css` for the few only this app has.

- Red is for brand chrome and for failed or out-of-range states only: a value outside its range, an expired cell, a cell flag. Never use red for a button, a delete action included, or for decoration.
- Gold marks the active step, timers, and the primary action. A timer stays gold when its minimum is reached. Deleting a record and abandoning a run are never gold: each is a neutral button, and its confirmation has no gold button and opens with the focus on Cancel.
- Green means the diver confirmed it. Nothing turns green on its own, and no cell result or summary is green.
- Violet means caution: a close expiry, an override, a skipped or stale step, a step awaiting re-verification, a check that could not run.
- Neutral means pending, and information.
- Color never carries meaning alone. Every state also has its own shape and word.
- The severity of a cell message comes from `src/engine/cells/messages.ts`, and the severity of a range flag from `src/engine/rangeMessages.ts`. A trend's comes from `src/engine/cells/driftMessages.ts` (always a note) and a reminder's from `src/engine/reminders/messages.ts` (a due reminder is a caution, never red). A screen never chooses it.

### The 3D rig explorer

- The explorer is an illustration of the unit. It never verifies fit, installation, or a step, and it records and completes nothing. Wherever it is shown, it says it is an illustration. In a run the live model is the picture at every step, and it is never needed to complete one: where the browser cannot draw it, the step keeps its still picture.
- The whole unit is live on every other stage that pictures it (`src/app/unitModel.tsx`), with the still picture in its place until it is ready and on a browser that cannot draw it. The cells and the diver's menu keep small still pictures.
- Still pictures of the model stand in for it (`src/rig/stills/`, drawn by `scripts/render-rig-stills.mjs`, chosen in `src/app/stills.ts`). The same rule covers them: each says it is an illustration, and none shows a state. A step's picture comes from the step-to-part map below.
- Its motion illustrations are the owner's decision (20 December 2026 for Assembly's steps, 22 December 2026 for the canister in its parts and for the loop in the pressure checks, 24 December 2026 for the loop in its parts at Assembly step 18) and the only place the app shows parts going together or coming apart. Each one is approximate and states no value, limit, or interval. The loop's swelling and drawing in names the check it illustrates and never shows a result. The step-note rule is unchanged: a note never says how to perform a step.
- Adding, changing, or removing a motion illustration, or changing which part a step points to (`src/rig/parts.ts`, `src/rig/guide.ts`), needs the owner's review before release.
- Highlights in the model follow the color rules above and take their colors from the tokens of `barefoot-design`. The model's physical finishes (fabric, metal, rubber, lighting) depict equipment and carry no state meaning; the bag colors a diver can choose are the `--bf-rig-*` tokens. Besides the model they are used in one place, the disc behind the diver's initials on the menu button, and never red there.
- Equipment names, such as a controller, BCD, or cylinder model, describe the diver's choices. The model carries no third-party logo, label, or product photo.

### Unofficial notice

The text "not affiliated with or endorsed by Dive Rite; the manufacturer's current checklist is authoritative" appears on first run, in Settings, in store listings, in the README, and in the documentation site's footer. First run and the app shell carry it; a smoke test checks it.

## Architecture rules

- The engine is pure and deterministic. A run is an append-only event log; run state is a fold over events. Cell and reminder logic are pure functions shared by screens, the notification scheduler, and calendar export.
- A completed run records the content version and text pack it was run against, so history is immutable.
- Do not import React, storage, or app-state types into the engine or cell math.
- Service-worker registration is skipped on native platforms (`src/platform/pwa.ts`). Preserve that rule.
- Reminders are computed and scheduled on the device. The server adds no reminder component in v1.
- Until the diver starts syncing a device, none of its records leaves the browser. `localStorage` or IndexedDB is not a backup and must never be described as one.
- The owner turned sign-in and sync on on December 22, 2026 (`AUTH_ENABLED`, `SYNC_ENABLED`). Only the owner switches them. The sync server stores record versions and resolves none; merge rules live with the client.
- The 3D rig explorer reads checklist progress and never writes run events. Its only saved state is the optional `rig` settings field.

## Verification matrix

### Documentation only

- Inspect links, commands, and changed claims against the files in this repository.
- Search for em dashes, en dashes, and claims about features that do not exist yet.
- Run `git diff --check` once files are tracked.
- Run `npm run docs:build` when a page under `documentation/`, a root file it includes, or the site's configuration changes. A dead link fails it.
- Run code gates only when documentation changes a command or configuration contract.

### Code, styling, or application wiring

- `npm run check`
- `npm run test:ui`

### Deployment configuration, headers, or the CSP

- `npm run check`
- `npm run check:deploy`
- Keep the CSP in `index.html` and `public/_headers` in step (the meta tag omits only `frame-ancestors`). `src/contentSecurityPolicy.test.ts` enforces it.

### Legal pages

- `npm run test` (the CSP test requires `/legal.css`, no `<style>` elements, and no `style=` attributes in the three pages)
- `npm run test:ui` (the smoke test checks each page's h1)

### Release workflow or changelog

- `npm run test` (`scripts/release-notes.test.mjs` checks the release script and the changelog's format)

### Worker, auth, or sync

- `npm run check` (the Worker's tests run with Vitest, and `npm run build` type-checks `worker/`)
- `npm run check:deploy`
- An independent review by a different model family before sign-in or sync is turned on

### PWA or native wiring

- `npm run check`
- `npm run test:ui`
- `npm run native:sync`
- An unsigned Android debug build (`cd android && ./gradlew assembleDebug`), which needs the Android SDK
- An unsigned iOS simulator build (see `documentation/native.md`), which needs Xcode on macOS
- Report any native build that could not run where you are.

## Common pitfalls

1. Describing a planned feature as shipped.
2. Reproducing manufacturer checklist text, even a short phrase of a step.
3. Showing a verdict, a "good" cell state, or a green summary that implies safety.
4. Using red for a button, gold for a failure, or green for anything the diver did not confirm.
5. Rounding an entered reading, or storing a display-formatted value.
6. Letting `index.html` and `public/_headers` drift apart on the CSP.
7. Adding an inline style, `<style>` element, or third-party script and breaking the strict CSP.
8. Registering a service worker in the native WebView.
9. Committing build output, signing material, local SDK paths, or secrets.
10. Quoting or paraphrasing `private/` in a public file.
11. Writing how-to text or an unsourced claim into a step note.
12. Calling the 3D model a check, or letting it record or complete a step.

## Protected areas

Do not change these unless the request explicitly requires it and the relevant verification and review gate is planned:

- Checklist content and wording
- The engine event model
- Cell math and alert wording
- Auth, sessions, and sync merge rules
- The Content-Security-Policy: `index.html` and `public/_headers` must stay in step, and `src/contentSecurityPolicy.test.ts` enforces it
- The PWA and native registration boundary in `src/platform/pwa.ts`
- The rig explorer's step-to-part map (`src/rig/parts.ts`) and Assembly motion cues (`src/rig/guide.ts`)
- Capacitor app identity (`com.trimixblender.barefootchoptima`) and Worker name
- `private/`, which is git-ignored and holds the build plan, handoff notes, and drafts

## Model and effort policy

Use delegation only for concrete, independent, bounded work. Defaults per role, raised only where justified. Effort uses Claude's scale (low, medium, high, xhigh, max).

| Role | Model | Effort | Why this level |
| --- | --- | --- | --- |
| Lead: root integration, cross-module decisions, functional review | Fable 5.2 | high | The default for judgment work |
| Security and safety design: token verification, sessions, sync merge rules, step wording, cell math and alert wording | Fable 5.2 | xhigh | Small volume, the costliest mistakes, and the least covered by tests |
| GUI and visual design: design system, screens, charts, logo production, store screenshots | Opus 5.5 | high | UI quality is the product's edge; screenshot review catches the rest |
| Core implementation: engine, sync client, Worker, auth | Opus 5.5 | high | Correctness-critical, built against a written spec and property tests |
| Native wiring, paywall port, store assets | Opus 5.5 | medium | Follows Blender's working code |
| Tests, CI, non-visual glue; docs | Sonnet 5.5 | medium; low for docs | Bounded by a spec and verified by CI |
| Copies, renames, icon derivation, changelog, dependency bumps | Haiku 5.5 | low | Mechanical |
| Independent read-only review: auth, sync, wording drift | Codex `gpt-5.6-sol` | high | Dive's rule is high only when justified; these three are |

Rules:

- **When Fable is out of credits:** a Fable row runs on Opus 5.5 at the same effort, and Astra (the newest version, currently 6.3), run through the `codex-personal` CLI on the owner's Mac, reviews that work read-only before it lands, in addition to any review the table already requires. Its findings go to the lead, who fixes them; the reviewer does not implement.
- **Escalation:** one level up after two failed reviews of the same task. `max` only when the owner asks for it. Auth, sync, and safety wording never run below their listed level.
- **Enforced, not remembered:** the table is mirrored as agent definitions in `.claude/agents/` (model and effort per role), so each subagent starts at the right setting. The lead row is the main session, where the owner chooses model and effort.
- **Visual sign-off belongs to the owner,** from screenshots at phone, tablet, and desktop sizes.
- A different model family reviews auth, sync, and wording because it catches different mistakes. The reviewer does not implement.
- At most two child agents are active at once.
- Child agents do not spawn agents.
- One writer per shared file group. Checklist content, the engine, central types, package configuration, application state, and global CSS have one writer at a time.
- Reviewers do not fix their own findings.
- Work handed to another agent starts from a brief in `documentation/briefs/` that names the owned paths, the paths it must not touch, and the acceptance commands. The pull request that implements a brief deletes it.
- Every agent reads this file first, does not commit or push, and reports what it verified.

## Deployment and release rules

- Deployment target: Cloudflare Workers Static Assets through Workers Builds, from `main`, at https://choptima.barefootdive.app. Workers Builds is connected. See `documentation/deployment.md`.
- A push to `main` deploys to production at once. Work happens on branches. Other branches create preview versions only.
- A local build, a green CI check, a dry run, or a model completion message is not a deployment or a release.
- Native release and test artifacts are built locally by default, not by GitHub Actions. Signing identities, provisioning profiles, keystores, and store consoles stay with the owner.
- The documentation site deploys to GitHub Pages from `main` through the Docs workflow. Pull requests build it without deploying, and the `github-pages` environment accepts only `main`.
- A release is a signed `vX.Y.Z` tag on `main`. Pushing it needs the owner's explicit authorization, like any push. The Release workflow checks the tag against `package.json` and `CHANGELOG.md`, runs `npm run check`, and publishes the GitHub release. See `documentation/releasing.md`.
- Do not add services, permissions, signing material, or deployment configuration without explicit scope.

## Secrets

- Never print secret values, in chat, logs, commits, or documentation.
- Nothing secret goes in the repository or the client bundle: no tokens, keys, `.p8` or keystore files, or service-account JSON. `.env*` files are git-ignored.
- Provider secrets for the Worker are set by the owner with `wrangler secret put`. Agents never handle the values.
- `private/` is git-ignored. It may hold plans, handoff notes, and drafts. Do not commit it, and do not copy its contents into public files.

## Git, commit, and release policy

- Preserve unrelated worktree changes and inspect `git status --short --branch` before staging.
- Stage explicit intended paths. For the initial repository import, first audit the complete non-ignored inventory before staging it.
- All commits must be signed with `git commit -S`.
- Run the applicable verification gate before committing and record the result in the handoff.
- Do not amend, rebase, force-push, push, open a pull request, deploy, sign native artifacts, upload, submit, or publish without explicit owner authorization.
- Merging stays with the owner.
- Update `CHANGELOG.md` for user-visible changes. Do not bump the application version for internal-only work.

## Documentation map

- `README.md`: what the project is, status, quickstart
- `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`: how to contribute, how to report a vulnerability, and the conduct policy
- `design.md`: brand, palette, color-meaning rules, type, tokens
- `ROADMAP.md`: phases and the v1.x list
- `CHANGELOG.md`: user-visible changes
- `documentation/index.md`, `documentation/guide/`, `features.md`, `developers.md`: the documentation site's home, user guide, feature list, and contributor overview, published at https://jkowall.github.io/Barefoot-Choptima/ (configuration in `documentation/.vitepress/`)
- `documentation/architecture.md`: what exists, and what later phases add
- `documentation/flows.md`, `storage.md`, `engine.md`, `cells.md`, `checklist-content.md`, `step-notes.md`: screens, storage, engine, cells, content, and notes
- `documentation/deployment.md`: Cloudflare Workers Builds, the documentation site deploy, and verification
- `documentation/releasing.md`: versions, the changelog, tags, and what deploys when
- `documentation/native.md`: the iOS and Android shells and how to build them
- `documentation/rig.md`: the 3D rig explorer
- `documentation/tests.md`: commands, current coverage, planned coverage
- `documentation/variables.md`: configuration and secrets inventory
- `documentation/backend.md`: the Worker, sign-in, sessions, and the sync transport
- `documentation/permissions.md`: data and permission boundary
- `documentation/briefs/`: work briefs for pending work
- `.claude/agents/`: subagent definitions that mirror the policy table
