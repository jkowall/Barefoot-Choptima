# Screens and flows

What each screen of the app shows, what it reads and writes, and how a diving day moves through them. This page covers part 1 of the phase 1 brief: first run, Today, and the runner. Cells, Status, History, and the editable Settings arrive with part 2; until then those routes show a "Not built yet" panel, and Settings shows only the unofficial notice, a storage note, and About.

Everything here runs on the device. The app makes no network request beyond loading itself. Local storage is not a backup.

## Structure

- `src/App.tsx` keeps the component gallery out of production (development, or `VITE_GALLERY=1`) and otherwise renders `src/app/AppRoot.tsx`.
- `src/app/AppRoot.tsx` opens the repository, shows first run until settings exist, then the app shell with its routes.
- `src/app/store.ts` holds app state (Zustand): the repository, the settings record, every run folded from its events, the cells, the run in focus, and a busy flag. Every run change goes through `issue()`, which takes a command context from the repository's clock, runs one engine command, appends the one event it returns, and reads again only the run it touched. Everything is read at open (and, once they exist, after an import or a delete).
- `src/app/words.ts` holds the app's own words. Words about a step, a timer, a cell, or a reading come from `src/checklists/` and `src/engine/cells/messages.ts`.
- Screen styles are in `src/styles/screens.css`, loaded with the app root.

## Routes

The address bar holds a fixed route name only: `#/today`, `#/run`, `#/cells`, `#/status`, `#/history`, `#/settings`. It never holds a run id, a name, or a typed value. The run in focus is kept in app state, so a reload on `#/run` opens the most recently active run.

## First run

Shown until a settings record exists, whatever the address. Nothing else is reachable.

1. **Acknowledgement.** Four points: the app is unofficial; it does not replace training or the manufacturer's documentation; the manufacturer's current checklist and manual are authoritative; the app records what was done and never says a unit is safe to dive. The unofficial notice follows. The diver accepts to continue.
2. **Setup.** Unit generation (first or second, required, no default) and pressure unit (bar or psi, required, no default). Saving writes the settings record and opens Today.

- Reads: the settings record (absent).
- Writes: the settings record (`generation`, `pressureUnit`, the default idle-gap threshold of 30 minutes, a stamp from the repository).
- Acceptance is stored as the existence of the settings record, which is written only once both steps are done. A reload between the two steps starts first run again.
- Not stored: the diver name and unit serial the brief lists as optional. The storage `Settings` type has no field for them, so setup does not ask for them.

## Today

The home screen, in this order:

1. **In progress.** Each active run: its list, the next step that applies and is pending, how long it has been idle, and when it started. The first carries the gold Continue action.
2. **Suggested next.** From completed runs only (`src/app/suggest.ts`): a build (Assembly, or Survival as the short form) when no build is recorded or the last one is older than the stale-build threshold; Preflight after a build; the after-dive items after a Preflight; then, after the after-dive items, always Survival, with Preflight and the end-of-day items as the alternatives (before the next dive, Survival and then Preflight; once the day's diving is over, the end-of-day items), whichever list did the day's build. The start action is gold only when no run is in progress. It is a suggestion: every list can be started below.
3. **Last build.** The latest completed Assembly or Survival, how long ago and when, and for an Assembly the time since its prebreathe step. A caution callout when it is older than the stale-build threshold, stating that the threshold is the diver's own choice.
4. **Cells due.** Registered cells in service or spare that are expired or within 60 days of expiry (the engine warns at 60, 30, and 7 days), cells marked suspect, and in-service cells with no dates. A retired cell is never due. Each message comes from `describeExpiry` and `SUSPECT_CELL_NOTE`.
5. **All lists.** Each list for the diver's generation: title, generation, purpose, a link to its official document (new tab), and its start action. Post Dive starts for the after-dive items or the end-of-day items, each as its own run.

Starting a build with an expired in-service cell, or a Preflight with no build inside the stale-build threshold, first opens a confirmation. Confirming starts the run and records each acknowledgement in it through the engine's `acknowledge`.

- Reads: runs, cells, settings.
- Writes: on a start, `run.started` and any `acknowledgement.recorded` events.
- The stale-build threshold is 24 hours, a constant in `src/app/store.ts`, until the Settings screen adds the setting.

## Runner (`#/run`)

The run in focus: the one chosen on Today, else the most recently active run, else the latest that ended. A header shows the list, the generation, and progress as "n of m done or skipped". The screen asks the browser to stay awake while a run is active (`src/platform/wakeLock.ts`), where the browser supports it.

### One step in focus

The step card shows the list and section, the place in the list, the official step number where the list has one, the action in large type, its detail, its fields, and its timer. A step this app added carries its mark and origin note. A step with a note shows the "Why" control; opening it changes nothing and records nothing.

- **Fields.** Numbers are typed as text with a decimal keypad and stored exactly as typed. A value outside its expected range shows a flag at once, naming the range and its origin, and is still recorded. The primary action stays unavailable, with the reason beside it, until the engine's `valuesForCompletion` accepts the values.
- **Drafts.** Each change is written to the repository's drafts, so what was typed survives a reload. A completion waits for pending draft writes, then deletes the step's draft.
- **Timer.** Start, then the time remaining to the minimum, then the time past it. The name is the step's `timerLabel`. Completing is unavailable until the minimum. Finish early opens a reason dialog; the reason goes to the engine as the override. Reaching the minimum changes the timer visibly, plays a tone, and vibrates where allowed (`src/platform/signal.ts`); the timer stays gold. The tone and the vibration fire only while the app is showing: a web page cannot signal from a locked phone or from the background, so the diver watches the timer. Restart and Stop are quiet actions; once the timer has run 10 seconds each asks first, through the irreversible confirmation (neutral confirm, focus on Cancel), naming the time that has run and saying it will not count. Under 10 seconds they act at once.
- **Other actions.** Skip (reason required), reopen a completed or skipped step to correct it (reason optional), add a note.
- **Next.** Completing or skipping moves focus to the next step that applies and is pending. When a section has no pending step left and the next step is in another section, a pause point says what was done and what is next.
- **Overview.** "All steps" lists every step by section with its state. Recorded values, range flags, skip reasons, and an added step's origin note sit beneath each row's action line across the row's full width. A step with a note has an icon-only "Why" button at the end of its row; the note opens beneath the row. Any step opens from its row. A step whose answer it depends on changed is marked stale and offers a redo. A completed step that no longer applies is listed as such.
- **Finish.** When every step that applies is done or skipped, a finish panel completes the run with the diver's current cell check thresholds. Abandon is a neutral button; its confirmation has no gold button and opens on Cancel. Abandoning also passes the current thresholds.

### Return after an idle gap

When the time since the run's last event passes the idle-gap threshold, the engine refuses every command but the return and abandoning. The runner shows how long the run sat and how many steps will need a recheck, worked out by folding the resume event the engine would issue without storing it. Recording the return appends `run.resumed`. Then the hold point (the next pending step) and the completed steps awaiting re-verification, most recent first: the first is in focus with its `reverify` text and what was recorded, confirmed again (`reverifyStep`) or reopened to redo it. Confirming records a confirmation only. The state is folded from stored events, so a reload in the middle returns to the same place.

### Finished list

The summary of a completed or abandoned run, in this order:

1. The title, when it started and finished, how long it took, and the official document link.
2. Counts of completed and skipped steps, timers finished early, and values outside their range.
3. Every range flag and slow-response mark.
4. For a list with cell readings, the cell check in the words `describeLinearityResult` produces from `runLinearity` with the thresholds the run recorded, and those thresholds marked default or different.
5. Skipped steps with their reasons; timers finished early with how long each ran, its minimum, and the reason.
6. Acknowledgements in words (an expired cell's position, serial, and expiry date; how old the last build was and the stale-build setting then, or that none was recorded), notes, and anomalies.
7. "Suggested next", with its action.
8. The record: every recorded value as typed in a compact two-column form, and every step in a disclosure, closed by default, that says how many steps it holds.

A note can still be added. No verdict and no green summary.

### What a failed action says

One helper (`src/app/outcome.tsx`) turns every command's outcome into what the screen shows. A command still being written shows nothing and leaves the control usable. An engine refusal reads "Not recorded" with the reason. A failed write reads "Not saved": the action was not saved on this device, nothing was recorded, try again. A run whose content version this build does not hold says it cannot be shown here, and that its records are kept and are in the export.

- Reads: the run's events and state, cells, settings.
- Writes: one engine event per action: `step.completed`, `step.skipped`, `step.reopened`, `timer.started`, `timer.cancelled`, `step.reverified`, `run.resumed`, `note.added`, `run.completed`, `run.abandoned`; drafts.

## The day flow

1. First run, once per device.
2. Today suggests a build. The diver runs Assembly (or Survival), with its three timers on Assembly, and finishes it.
3. Today suggests Preflight. The diver runs it before entering the water.
4. After the dive, Today suggests the after-dive items of Post Dive.
5. Before the next dive, Today suggests Survival and then Preflight, whichever list did the day's build. Once the day's diving is over, the end-of-day items.
6. The next diving day starts with a build again. A build older than the stale-build threshold brings back the build suggestion and the acknowledgement before a Preflight.

A run left open shows first on Today. If it sat past the idle-gap threshold, the runner holds it until the return is recorded and each marked step is rechecked.
