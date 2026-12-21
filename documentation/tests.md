# Tests

## Commands

```sh
npm run lint        # ESLint
npm run test        # Vitest, all suites
npm run test:watch  # Vitest watch mode
npm run test:ui     # Playwright desktop suite (Chromium)
npm run check       # lint, Vitest, and build
npm run check:deploy
npm run docs:build  # VitePress documentation site; a dead link fails the build
```

## Current coverage

Counts are left out on purpose; run the commands for the current numbers.

| Area | Where | What it checks |
| --- | --- | --- |
| Foundation and PWA boundary | `src/foundation.test.ts`, `src/platform/pwa.test.ts`, `src/platform/wakeLock.test.ts` | Registration is safe in a test environment; the service worker is skipped on native; every screen wake lock granted is released when the run leaves the screen, also when two requests overlap |
| Native export and print | `src/app/settings/download.test.ts`, `src/platform/print.test.ts` | A browser export downloads and touches no plugin; in the native apps the text is written unchanged to the cache and offered in the share sheet, a closed sheet is reported as cancelled and any other failure as failed; Print is offered only in a browser |
| Worker (sign-in and sync transport, off) | `worker/idToken.test.ts`, `worker/worker.test.ts` | Forged, altered, expired, wrong-issuer, wrong-audience, wrong-nonce, and `alg: none` ID tokens refused; key set caching and rotation; Google and Apple sign-in with state, nonce, PKCE, single-use and ten-minute transactions bound to the browser; linking and unlinking; session list, revoke, expiry, and sign-out; cross-origin writes refused; account deletion leaves no rows; sync stores a retried push once, returns bodies byte for byte, never to the sender, pages, and keeps accounts apart. D1 is a stand-in over Node's built-in SQLite (`worker/testing/d1.ts`) |
| CSP and legal pages | `src/contentSecurityPolicy.test.ts` | `public/_headers` is strict; `index.html` mirrors it; legal pages use `/legal.css` with no `<style>` or `style=` |
| Content integrity | `src/checklists/manifest.test.ts`, `canonical.test.ts`, `content.test.ts`, `text.test.ts`, `docs.test.ts`, `notes/notes.test.ts` | The newest manifest entry for each list matches the shipped structure and text hash for hash; the notes manifest matches the notes; step counts, ids, and official numbers; the documents agree with the code. Changing wording without a version bump fails |
| Alert wording pin | `src/engine/alertWording.test.ts` | Every cell message, range flag, statistics caption, and added-step and added-field mark, and every in-water comparison message, with its severity, matches the pinned hash |
| Engine | `src/engine/*.test.ts` | Gating, timers and overrides, the idle-gap rule and which real Assembly steps a return lists, values, the clock, ordering instants by time, the outcome of a run that merged records left with open steps or rechecks, and that any ordering or duplication of events converges to the same run state |
| Cells and statistics | `src/engine/cells/`, `src/engine/stats/` | Date codes, expiry, reading extraction, linearity flags, dive log parsing and column detection, in-water divergence stretches, series, and captions |
| Storage | `src/storage/*.test.ts` | Codec validation (dates that do not exist included), merge, tombstones, export, import, and drafts that a later completion, or a reopening that names their step, spent (listed, imported, and deleted only when spent), against a stand-in for IndexedDB (`fake-indexeddb`) |
| Screens' logic | `src/app/**/*.test.ts` | Suggestions, due cells, store behavior (draft write failures, spent drafts deleted behind queued writes, a command or cell write on a run or cell another tab deleted reported as not recorded, run header fields written one by one, overlapping settings saves, two quick edits of one settings group, a reload that finishes after a newer run, settings, or cell write keeping that write), the steps whose drafts a new completion or a reopening that names them spends, the cells a delete puts back in service, acknowledgements, outcome wording, statistics selection, the run header lines, when a timer's minimum is signaled (a minimum weeks ahead waited for in steps a browser timer can hold), the status History shows, and which step ids carry the added-step mark |
| Design system | `src/ui/*.test.ts*`, `src/gallery/Gallery.test.tsx` | Color contrast, components, chart and timer models, every reading a series holds at one time in the chart's readout and table, and that the reason dialog counts characters as the engine does |
| Rig explorer | `src/rig/**/*.test.ts`, `tests/ui/rig.spec.ts` | Both generations, front coverage and skid plate motion, valve and gauge orientation across onboard cylinders, side valve visibility, hose placement, front and rear camera selection, zipper travel to the seam, cable concealment and movement, electronics cover, media variants, tank geometry and linking, Halcyon plate dimensions and finish, BCD isolation, attached hardware, moving controls, tray dependencies, equipment preferences, regulators and stage cylinders with their labels, JSON round trip, checklist isolation and phone fallback. The camera, picking and context recovery test uses WebGL 2 when available. |
| Rig focus and Assembly previews | `src/rig/finishes.test.ts`, `src/rig/framing.test.ts`, `src/rig/guide.test.ts`, `src/rig/parts.test.ts`, `src/rig/colors.test.ts`, `src/rig/unit/*.test.ts`, `tests/ui/rig.spec.ts` | Fabric scale, seams, metal grain, hose continuity, tube bores and seating, generation-specific travel, rear cover opening and front plate stability, rotated component bounds, camera interpolation, shadow sizing, step and joint bindings, reversible poses, offscreen playback, tray conflicts, reduced motion and replay without changing run progress. The step map names only shipped steps; the ADV step lights both add valves, and the cylinder fill and gas analysis light the oxygen cylinder and the tanks. Highlight and ghost colors come from tokens both themes define, and no rig source types in a gold, green, violet, or red token value. |
| Browser | `tests/ui/*.spec.ts` | App name, unofficial notice, legal page headings, the phase 1 flows (runner, cells, records, settings), two tabs where one hears of the other's writes late (`holdableChanges` in `tests/ui/app.ts`), the added step's mark on each screen that names it, the project links in Settings, the user guide and release notes included, the Preflight tag and its prompt, the sibling app links, the unit report, and opening a dive log, under the production CSP, in Chromium |
| Second wording review screens | `tests/ui/cells.spec.ts`, `tests/ui/records.spec.ts`, `tests/ui/runner.spec.ts` | A cell page's check column in the cell wording module's words (each flag on a reading in full, with its threshold, possible causes, and the replacement rule, two flags with one headline kept apart; a result with no flag with its reach and the assumed oxygen; a run that flagged another cell; "Not checked"; the standing note under the readings); a cell's label date shown as typed beside the date it is due; the ratio band drawn for 100% oxygen with a run on 70% oxygen below it, its captions, and that run's reach of 0.7 bar; the used-sorb alert on Assembly step 8, in the summary, and on the build sheet; completing step 15 while step 13 is pending refused in the caution treatment, naming step 13; reopening step 14 returning steps 13 to 15 to pending together, said in the dialog first; Survival's calibration offered only a redo after a gap, with its recheck text; and reopening step 14 after step 17 counting the later steps in the dialog and returning them to pending with steps 13 to 15 |
| Releases | `scripts/release-notes.test.mjs` | A tag must be `v` plus the `package.json` version; the changelog opens with Unreleased and lists dated releases newest first; a version's notes come from its section; the project's own `CHANGELOG.md` follows the format |
| Documentation site | `npm run docs:build` | Every page builds and no link is dead |

CI runs the web checks on every pull request and push to `main`, because some unit tests read documents. The browser tests run in their own workflow, which skips a change limited to Markdown files and `documentation/`, since the app bundles neither; they use the Google Chrome that ships on GitHub's runner image instead of downloading Playwright's Chromium. Local runs on a Mac use Chrome Beta when it is installed, then Chrome, so a local run meets a browser change no later than CI does; `PLAYWRIGHT_CHROME_EXECUTABLE` picks any other build. GitHub's runners have no GPU, so the 3D explorer renders WebGL in software there, five to ten times slower than on a workstation; on CI the browser tests therefore run on two workers, with 120 seconds per test, 15 seconds per wait, and WebGL antialiasing off. A browser test that reloads the page first waits for something that shows the last change was written, because a reload aborts an IndexedDB write still in progress. The runner's Chrome is newer than a workstation's may be, and recent Chrome runs one IndexedDB write at a time across a database, so a test that holds a store back holds it with a read, which delays only writes to that store. A test that checks a screen after a delete first waits for the deleted record to leave its list, because the list returns before the app has read everything again. The Docs workflow builds the documentation site on pull requests and on `main`, and the Release workflow runs `npm run check` before it publishes a release.

## Planned coverage

- **Reminders (phase 2):** fixed-clock tests of the due function across time zones and daylight-saving changes; idempotent scheduler reconcile; calendar file import.
- **Visual regression (phase 2):** phone, tablet, and desktop baselines.
- **Worker (phase 3):** the sign-in screens and sync client end to end against `wrangler dev`, and the merge rules once they exist.
- **Native (phase 4):** notification timing and paywall behavior. Unsigned Android and iOS simulator builds are run by hand today (see [Native shells](native.md)); there is no automated native test.

## Known gaps

- Browser tests run in Chromium only, so Safari on an iPhone is unchecked.
- Storage is tested against a stand-in for IndexedDB in unit tests, not a real browser engine's.
- There are no visual-regression baselines.
- Passing tests do not show that the checklist content matches the manufacturer's documents. That is a human proofread and an independent wording review.
