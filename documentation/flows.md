# Screens and flows

What each screen of the app shows, what it reads and writes, and how a diving day moves through them. This page covers first run, Today, the runner, Cells, Settings, and export and import. Status and History are under way; until they land those routes show a "Not built yet" panel.

Everything here runs on the device. The app makes no network request beyond loading itself. Local storage is not a backup.

## Structure

- `src/App.tsx` keeps the component gallery out of production (development, or `VITE_GALLERY=1`) and otherwise renders `src/app/AppRoot.tsx`.
- `src/app/AppRoot.tsx` opens the repository, shows first run until `firstRunComplete` holds (a settings record with a unit generation and an acknowledgement of the current notice version), then the app shell with its routes.
- `src/app/store.ts` holds app state (Zustand): the repository, the settings record, every run folded from its events, the cells, the run and the cell in focus, a Settings group to bring into view, and a busy flag. Every run change goes through `issue()`, which takes a command context from the repository's clock, runs one engine command, appends the one event it returns, and reads again only the run it touched. Every settings change goes through `updateSettings()`, which writes the stored record with the change in it and then holds the record the repository returns. Everything is read at open, after an import, and when another tab says something changed.
- `src/app/cellActions.ts` is the one place that builds the five cell events and says which actions a cell's state offers. Cells have no engine command layer; no screen builds a cell event inline.
- `src/app/words.ts` holds the app's own words. Words about a step, a timer, a cell, a reading, or a range flag come from `src/checklists/`, `src/engine/cells/messages.ts`, and `src/engine/rangeMessages.ts`. Text length limits are in `src/app/limits.ts`.
- Browser facts live under `src/platform/`: `storageFacts.ts` (installed, persistent storage, and the request for it; "unknown" where a browser does not say), `changes.ts` (the message between tabs), `lastExport.ts` (the time of the last export on this device), and `signal.ts`.
- Screen styles are in `src/styles/screens.css`, loaded with the app root.

## More than one tab

After any write that changes a run, a cell, or the settings, and after an import or a delete, the tab posts one message on a `BroadcastChannel`. The message says only that something changed; it carries no record contents. Every other open tab of the app then reads everything again. Drafts are not announced.

## Routes

The address bar holds a fixed route name only: `#/today`, `#/run`, `#/cells`, `#/status`, `#/history`, `#/settings`. It never holds a run id, a name, or a typed value. The run in focus is kept in app state, so a reload on `#/run` opens the most recently active run.

## First run

Shown until the settings record holds a unit generation and an acknowledgement of the current notice version (`NOTICE_VERSION`, beside the notice words in `src/app/words.ts`), whatever the address. Nothing else is reachable. No screen assumes a generation.

1. **Acknowledgement.** Four points: the app is unofficial; it does not replace training or the manufacturer's documentation; the manufacturer's current checklist and manual are authoritative; the app records what was done and never says a unit is safe to dive. The unofficial notice follows. The diver accepts to continue; the time of the acceptance is taken then.
2. **Setup.** Unit generation (first or second, required, no default), pressure unit (bar or psi, required, no default), and the optional diver name and unit serial. Saving writes the settings record with the acknowledgement and opens Today. A disclosure, "Restoring records?", offers the import panel instead (see Export and import); an imported record that completes first run opens Today.

- A stored record without an acknowledgement of the current version (from an older build or an import) shows the acknowledgement again, with a line saying the unit settings are kept. Accepting writes the acknowledgement into the stored record and opens Today. A stored record without a generation opens setup, with the stored choices filled in.
- Reads: the settings record.
- Writes: the settings record (`generation`, `pressureUnit`, `diverName` and `unitSerial` trimmed and left out when empty, `acknowledgement` with its time and notice version, the default idle-gap threshold of 30 minutes when no record existed, a stamp from the repository). A reload between the two steps starts first run again.

## Today

The home screen, in this order:

1. **In progress.** Each active run: its list, the next step that applies and is pending, how long it has been idle, and when it started. The first carries the gold Continue action.
2. **Suggested next.** From completed runs only (`src/app/suggest.ts`). The latest completed run decides where the diver is in the day; a stale build changes only which list comes before the next dive:

   | Latest completed run | Suggested | Alternatives |
   | --- | --- | --- |
   | None, or no build yet | Assembly | Survival |
   | Preflight, whatever the build's age | After-dive items | Assembly, Survival (the reason line says a new day starts with a build) |
   | Post Dive including the end-of-day items | Assembly | Survival |
   | After-dive items only, build not stale | Survival | Preflight, end-of-day items |
   | After-dive items only, build stale | Assembly | Survival, end-of-day items (the reason says the build is older than the setting and the end-of-day items close the day) |
   | A build, not stale | Preflight | none |
   | A build, stale | Assembly | Survival |

   The start action is gold only when no run is in progress. It is a suggestion: every list can be started below.
3. **Last build.** The latest completed Assembly or Survival, how long ago and when, and for an Assembly the time since its prebreathe step. A caution callout when it is older than the stale-build threshold, stating that the threshold is the diver's own choice.
4. **Cells due.** Registered cells in service or spare that are expired or within 60 days of expiry (the engine warns at 60, 30, and 7 days), cells marked suspect, and in-service cells with no dates. A retired cell is never due. Each message comes from `describeExpiry` and `SUSPECT_CELL_NOTE`.
5. **All lists.** Each list for the diver's generation: title, generation, purpose, a link to its official document (new tab), and its start action. Post Dive starts for the after-dive items or the end-of-day items, each as its own run.
6. **Storage line.** One neutral line at the bottom, not dismissable, while all three hold: the device holds at least one run or cell, the app is not running installed, and the browser has not granted persistent storage ("unknown" counts as not). It links to the Storage group in Settings.

Starting a build with an expired in-service cell, or a Preflight with no build inside the stale-build threshold, first opens a confirmation. Confirming starts the run and records each acknowledgement in it through the engine's `acknowledge`.

- Reads: runs, cells, settings (the stale-build threshold, default 24 hours), the browser's storage facts.
- Writes: on a start, `run.started` and any `acknowledgement.recorded` events.

## Runner (`#/run`)

The run in focus: the one chosen on Today, else the most recently active run, else the latest that ended. A header shows the list, the generation, and progress as "n of m done or skipped". The screen asks the browser to stay awake while a run is active (`src/platform/wakeLock.ts`), where the browser supports it.

### One step in focus

In a build (Assembly or Survival), Today's lines for cells in service that are due sit above the step card until the first step is completed, and at the top of the list of all steps for the whole run.

The step card shows the list and section, the place in the list, the official step number where the list has one, the action in large type, its detail, its fields, and its timer. A step this app added carries its mark and origin note. A step with a note shows the "Why" control; opening it changes nothing and records nothing.

- **Fields.** Numbers are typed as text with a decimal keypad and stored exactly as typed. A value outside its expected range shows a flag at once, in the words and severity `describeRangeFlag` gives, and is still recorded; a row of the list of steps shows the short form. Text fields take the lengths in `src/app/limits.ts` (500 for a reason, 2,000 for a note). The primary action stays unavailable, with the reason beside it, until the engine's `valuesForCompletion` accepts the values.
- **Drafts.** Each change is written to the repository's drafts, so what was typed survives a reload. A completion waits for pending draft writes, then deletes the step's draft.
- **Timer.** Start, then the time remaining to the minimum, then the time past it. The name is the step's `timerLabel`. Completing is unavailable until the minimum. Finish early opens a reason dialog; the reason goes to the engine as the override. Reaching the minimum changes the timer visibly, plays a tone, and vibrates where allowed (`src/platform/signal.ts`), each as the diver's Settings say; the timer stays gold. The tone and the vibration fire only while the app is showing: a web page cannot signal from a locked phone or from the background, so the diver watches the timer. Restart and Stop are quiet actions; once the timer has run 10 seconds each asks first, through the irreversible confirmation (neutral confirm, focus on Cancel), naming the time that has run and saying it will not count. Under 10 seconds they act at once.
- **Other actions.** Skip (reason required), reopen a completed or skipped step to correct it (reason optional), add a note.
- **Next.** Completing or skipping moves focus to the next step that applies and is pending. When a section has no pending step left and the next step is in another section, a pause point says what was done and what is next.
- **Overview.** "All steps" lists every step by section with its state. At phone width a row's state word and time sit on the line beneath its action. Recorded values, range flags, skip reasons, and an added step's origin note sit beneath each row's action line across the row's full width. A step with a note has an icon-only "Why" button at the end of its row; the note opens beneath the row. Any step opens from its row. A step whose answer it depends on changed is marked stale and offers a redo. A completed step that no longer applies is listed as such.
- **Finish.** When every step that applies is done or skipped, a finish panel completes the run with the diver's current cell check thresholds. Abandon is a neutral button; its confirmation has no gold button and opens on Cancel. Abandoning also passes the current thresholds.

### Return after an idle gap

When the time since the run's last event passes the idle-gap threshold (the diver's setting, default 30 minutes), the engine refuses every command but the return and abandoning. The runner shows how long the run sat and how many steps will need a recheck, worked out by folding the resume event the engine would issue without storing it. Recording the return appends `run.resumed`. Then the hold point (the next pending step) and the completed steps awaiting re-verification, most recent first: the first is in focus with its `reverify` text and what was recorded, confirmed again (`reverifyStep`) or reopened to redo it. Confirming records a confirmation only. A small neutral line under the recheck body says rechecks after a gap are this app's addition and the manufacturer's lists have no such step. The state is folded from stored events, so a reload in the middle returns to the same place.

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

## Cells (`#/cells`)

The list shows the four positions (1, 2, 3C, 3H) with the cell in service at each or "No cell registered here", then the spares, then the retired cells. Each cell shows its serial, sensor type, status, the expiry headline in the severity `describeExpiry` gives for its status, and a suspect mark. "Add a cell" is the gold action.

A cell's page (the cell is chosen in app state, never in the address):

1. Serial and status; the suspect note with the diver's reason when the cell is marked suspect.
2. **Expiry.** The `describeExpiry` message: date, which clock set it, the dates not entered, and the action line when it is not empty (a retired cell's is empty, so it shows none). An expired cell in service or a spare is an alert; a retired cell's expiry is a note.
3. **Details.** Serial, sensor type, manufacture month, the label's do-not-use-after date as the label prints it, the day it left its packaging, notes. "Edit details" opens the form.
4. **Position and marks.** Only what the state offers (`offeredActions`): install at each position but the one it holds, take out of service, mark suspect (reason required), clear the mark, retire (reason required, a dialog with no gold button). An install at a position another cell holds first names that cell and says it becomes a spare. A retired cell offers nothing here and says it cannot be installed again.
5. **Latest cell check.** The run that last read this cell, its list and time, and its check in the words of `describeLinearityResult`, ending with the standing surface note. With no reading yet, a line saying so and the surface note.
6. **Readings.** Every reading of the cell from `cellSeries`, newest first: when, list, position, air and oxygen exactly as typed, and whether that run's check flagged it.
7. **History.** Each install, removal (with the cell whose install displaced it), suspect mark, clearing, and retirement, newest first, with reasons as written.
8. **Delete the cell.** The irreversible confirmation (neutral confirm, no gold button, opens on Cancel). It says the record and history are removed permanently and that the cell's readings stay in their runs, where Status shows them by position.

**Add and edit.** Serial (required, 40 characters), sensor type (60), manufacture month, the label's date as a month or a full date, the day it left its packaging, and notes (2,000). Every date is checked with the engine's `parseYearMonth` and `parseCalendarDate`; a refused date shows in the caution treatment. When the serial carries a date code and no month is typed, `describeDateCodeSuggestion` is shown with a "Use" button; the month is never filled in on its own.

- Reads: cells (records and events), runs (for readings and checks), settings (thresholds).
- Writes: cell records (`writeCellRecord`, trimmed text, an empty date left out), cell events from `src/app/cellActions.ts` (`appendCellEvent`), `deleteCell`.

## Settings (`#/settings`)

Groups, in order. Every write goes through `updateSettings()`.

1. **Your unit.** Generation and pressure unit, written when chosen. A change applies to runs started afterwards.
2. **Diver and unit.** Diver name and unit serial, trimmed, left out when empty.
3. **Time limits.** The idle gap before a recheck (10 to 1,440 minutes, default 30) and when a build counts as stale (1 to 168 hours, default 24), each labeled as the diver's own choice with no published validity window.
4. **Cell check thresholds.** Between cells and against the expected ratio, as percentages from 1 to 10, each with its default and source from `THRESHOLD_NOTES`, and "Use the defaults" when either is set.
5. **Timer signals.** Sound and vibration at a timer's minimum.
6. **Storage.** Whether the app is running installed and whether the browser has granted persistent storage, the statement that a browser can remove a site's data and an export is the only copy outside the browser, and a button that asks the browser to keep the data and shows its answer.
7. **Export** and **Import** (below).
8. **About.** The version, the unofficial notice, the license, the project links (new tab), and the legal pages.

A number outside its bounds is refused at its field, with the bounds in the message, in the caution treatment (violet, dashed): nothing failed, and nothing is written. A failed write reads "Not saved".

- Reads: settings, the browser's storage facts, the last export time on this device.
- Writes: the settings record; a persistent-storage request to the browser; nothing else.

## Export and import

**Export.** "Export everything (JSON)" saves every run, cell, and setting as stored, in a file named with the local date (`barefoot-choptima-YYYY-MM-DD.json`); it is the file an import takes. "Export runs (CSV)" saves one row per recorded value as typed (`barefoot-choptima-runs-YYYY-MM-DD.csv`); it cannot be imported. The group states once that the browser's storage is not a backup, and shows the last export of everything on this device, or none. The file is built in memory and saved by the browser; nothing is sent.

**Import.** All or nothing, through the repository's `importAll`. A file over 50 MB is refused before it is read. A refused file says why (not an export of this app, damaged, made by a newer version, or holding an event that differs from the one on this device) and that nothing changed. Times more than a day ahead of this device's clock are explained first: how many, the latest date and time, and to check the device clock. When the repository says the import may be taken anyway, "Import anyway" opens the irreversible confirmation (neutral confirm, focus on Cancel, the consequence in the caution treatment): until the real time passes the latest imported time, this device orders new records after the imported ones. A time more than 10 years ahead has no way through. A finished import shows the repository's counts, and every screen reads its data again.

- Reads: the export document from the repository; a chosen file.
- Writes: the repository's import; the time of the last export to the browser's local storage on this device.

## The day flow

1. First run, once per device.
2. Today suggests a build. The diver runs Assembly (or Survival), with its three timers on Assembly, and finishes it.
3. Today suggests Preflight. The diver runs it before entering the water.
4. After the dive, Today suggests the after-dive items of Post Dive.
5. Before the next dive, Today suggests Survival and then Preflight, whichever list did the day's build. Once the day's diving is over, the end-of-day items.
6. The next diving day starts with a build again. A build older than the stale-build threshold brings back the build suggestion and the acknowledgement before a Preflight.

A run left open shows first on Today. If it sat past the idle-gap threshold, the runner holds it until the return is recorded and each marked step is rechecked.
