# Brief: phase 1 documents and public pages

Role: docs-writer. Start only when the lead says the phase 1 screens are finished and committed. Read `AGENTS.md` from disk first.

Status: Part 1 implemented by the docs writer and reviewed by the lead (the commit that follows the screens). Part 2, the accuracy pass after the third wording review, implemented by the docs writer and reconciled by the lead. The pull request that completes phase 1 deletes this brief.

## Outcome

Every document and public page describes the app as it is at the end of phase 1: a web app that keeps its records in one browser, with no account, no server, and no sync. Today most of them still describe the placeholder page. Nothing planned is described as existing, and nothing that exists is left described as planned.

## Read first

`documentation/flows.md`, `documentation/storage.md`, `documentation/engine.md`, `documentation/cells.md`, `src/storage/types.ts`, `src/engine/types.ts` (the run header), `src/platform/`, `package.json`, and the current text of every file you own.

## Owned paths

- `README.md`, `ROADMAP.md`, `CHANGELOG.md`
- `documentation/architecture.md`, `documentation/permissions.md`, `documentation/tests.md`, `documentation/variables.md`
- `public/privacy/index.html`, `public/support/index.html`
- In `AGENTS.md`, only these sections: "What exists today", "Technology", "Repository structure", "Development commands" (only if `package.json` changed), "Documentation map". Every rule section stays as it is.

## Do not touch

`src/**`, `tests/**`, `scripts/**`, `public/_headers`, `index.html`, `public/terms/**`, `documentation/briefs/**`, and the documents other roles own: `flows.md`, `storage.md`, `engine.md`, `cells.md`, `checklist-content.md`, `step-notes.md`, `deployment.md`, `design.md`.

## What each must say

Take every fact from the code and the documents above, never from this brief's wording. Where the code and this brief disagree, the code wins and you report it.

1. **Privacy page.** What the app stores on the device now, by kind: settings (the unit generation, the pressure unit, thresholds, the optional diver name and unit serial, the first-run acknowledgement), checklist runs (every value as typed, times, notes, and the run's diver, buddy, and location fields), cell records (serials, dates, status, readings), and unfinished entries. All of it stays in the browser and is sent nowhere. Say plainly that a buddy's name typed into a run is another person's data, kept on the device and included in exports like the rest. An export file holds everything, and the diver decides where it goes. How to remove data: delete a run, delete a cell, or clear the site's data in the browser. No account exists. The website analytics section stays as it is. New effective date.
2. **Support page.** A section on keeping records: they live in one browser; a browser can delete them; what makes that less likely (installing the app to the Home Screen, persistent storage); an exported file is the only copy outside the browser; where export and import are. This is where the browser's own rule is stated with its source: Safari deletes a site's stored data after seven days of Safari use without a visit, and counts a Home Screen web app on its own use ([WebKit, March 2020](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/)); WebKit also evicts under storage pressure and grants persistent storage on heuristics ([WebKit, August 2023](https://webkit.org/blog/14403/updates-to-storage-policy/)). Open both pages and confirm each sentence before you write it. Never call browser storage a backup.
3. **`documentation/permissions.md`.** Rewrite "Today": the IndexedDB stores and what each holds, and every browser interface the app uses, each with why: IndexedDB, the service worker and its cache, Screen Wake Lock, vibration, Web Audio (a generated tone, no file), persistent storage (asked only from a button), BroadcastChannel between tabs, a file download for export, a file picker for import, and print. The app makes no network request beyond its own files. Check each against `src/platform/` and the screens, and leave out any the code does not use.
4. **`documentation/architecture.md`.** What exists: content, engine, cells, statistics, storage, the screens, and the platform boundary, with the rule that the engine imports none of React, storage, or app state. Planned work stays under its own heading. State one known gap: the content registry holds one version of each list, so a run made with a version the build no longer holds is listed in History and can be deleted, but its steps cannot be shown. Nothing released depends on it yet. It has to be closed before the first content change after the first public release, and `ROADMAP.md` lists it there.
5. **`documentation/tests.md`.** The suites that exist, by what they check. Give no count that goes stale without a date beside it. Known gaps, stated plainly: browser tests run in Chromium only, so Safari on an iPhone is unchecked; storage is tested against a stand-in for IndexedDB in unit tests; no visual-regression baselines; and passing tests do not show that the checklist content matches the manufacturer's documents.
6. **`README.md` and `ROADMAP.md`.** Status, what the app does today, the quickstart, and the unofficial notice in the form `AGENTS.md` gives. Phase 1 is marked by what it delivered. Later phases stay planned.
7. **`CHANGELOG.md`.** One entry under "Unreleased" for what a diver can now do. The lead decides the version; do not bump it.
8. **`AGENTS.md`.** The five sections listed above, brought in line with the tree and `package.json`.

## Rules

- No em dashes or en dashes anywhere.
- The legal pages use `/legal.css`, with no `<style>` element and no `style=` attribute. A test enforces it.
- No verdict words about a unit or a cell ("safe", "ready", "pass", "good"). The app records; it does not judge.
- Never describe the prebreathe as a CO2 or scrubber test.
- Do not quote or paraphrase anything under `private/`.
- Every claim about a browser's behavior carries a link to a primary source.

## Acceptance

```bash
npm run check
npm run test:ui
git diff --check
```

Report what you changed, each command you ran with its result, every claim you could not confirm in the code, and every place this brief was wrong.

## Part 2: accuracy pass after the third wording review

Role: docs-writer. Start when the lead says the engine and wording fixes of 20 December 2026 are merged.

The third independent wording review read the user guide, the feature list, and the README for the first time, and found claims that say more than the app does or say it differently. The lead gives the docs writer the list. The reference for every sentence is the code and its specifications (`src/app/words.ts`, the message modules, the content, `documentation/engine.md`, `cells.md`, `storage.md`, `flows.md`), never the guide. The documents also describe two owner decisions of 20 December 2026: reopening Assembly step 13 or 14 returns every completed later step to pending, and Today offers no Preflight shortcut right after a dive. Until the first release, the site says what the release will include and does not offer the app link as live.

Paths for this part: `README.md`, `documentation/index.md`, `documentation/features.md`, `documentation/guide/**`, `documentation/flows.md`, `documentation/engine.md` (section 8 wording), `documentation/checklist-content.md` (the recheck, units, and duration descriptions only), `documentation/releasing.md`, `documentation/.vitepress/config.mts`.

Acceptance: `npm run docs:build`, `npx vitest run src/checklists`, and `git diff --check`.
