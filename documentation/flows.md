# Screens and flows

What each screen of the app shows, what it reads and writes, and how a diving day moves through them. This page covers first run, Today, the runner, Cells, Status, History, Settings, and export and import.

Everything here runs on the device. The app makes no network request beyond loading itself. Local storage is not a backup.

## Structure

- `src/App.tsx` keeps the component gallery out of production (development, or `VITE_GALLERY=1`) and otherwise renders `src/app/AppRoot.tsx`.
- `src/app/AppRoot.tsx` opens the repository, shows first run until `firstRunComplete` holds (a settings record with a unit generation and an acknowledgement of the current notice version), then the app shell with its routes.
- `src/app/store.ts` holds app state (Zustand): the repository, the settings record, every run folded from its events, the cells, the run and the cell in focus, a Settings group to bring into view, and a busy flag. Every run change goes through `issue()`, which takes a command context from the repository's clock, runs one engine command, appends the one event it returns, and reads again only the run it touched. The append names the revision of the run (its latest stamp and event count) as this tab held it when the command was checked, or, for a completion, when Complete was pressed, before it waits for queued draft writes, and storage stores the event only if the run's stored log still ends there (`appendEvent`, storage.md); otherwise nothing is recorded, the run is read again, and the runner says "Not recorded": the run changed in another tab or window. The runner shows that message above whatever the reload brings up, the step, the return panel, or the recheck. Every settings change goes through `updateSettings()`, which writes the stored record with the change in it and then holds the record the repository returns. Everything is read at open, after an import, and when another tab says something changed.
- `src/app/cellActions.ts` is the one place that builds the five cell events and says which actions a cell's state offers. Cells have no engine command layer; no screen builds a cell event inline.
- `src/app/words.ts` holds the app's own words. Words about a step, a timer, a cell, a reading, or a range flag come from `src/checklists/`, `src/engine/cells/messages.ts`, and `src/engine/rangeMessages.ts`. Text length limits are in `src/app/limits.ts`.
- Browser facts live under `src/platform/`: `storageFacts.ts` (installed, persistent storage, and the request for it; "unknown" where a browser does not say), `changes.ts` (the message between tabs), `lastExport.ts` (the time of the last export on this device), and `signal.ts`.
- Screen styles are in `src/styles/screens.css`, loaded with the app root.

## More than one tab

After any write that changes a run, a cell, or the settings, and after an import or a delete, the tab posts one message on a `BroadcastChannel`. The message says only that something changed; it carries no record contents. Every other open tab of the app then reads everything again. Drafts are not announced. Reads overlap, so each takes a ticket as it starts, and a slice of app state (one run, the cells, or the settings) is replaced only by a read that started after the read that last replaced it. A reload that finishes after a command here keeps that command's result.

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
   | After-dive items only, build not stale | Survival | Assembly, end-of-day items (no Preflight: the manuals put Survival, or Assembly, before the next Preflight; owner's decision, 20 December 2026) |
   | After-dive items only, build stale | Assembly | Survival, end-of-day items (the reason says the build is older than the setting and the end-of-day items close the day) |
   | A build, not stale | Preflight | none |
   | A build, stale | Assembly | Survival |

   The start action is gold only when no run is in progress. It is a suggestion: every list can be started below.
3. **Explore in 3D.** A shortcut to the 3D explorer on Status: a live preview of the unit, the diver's tank and BCD choice, and the line that the model is an illustration only and cannot verify installation, which a screen reader hears as the shortcut's description.
4. **Last build.** The latest completed Assembly or Survival, how long ago and when, and for an Assembly the time since its prebreathe step. A caution callout when it is older than the stale-build threshold, stating that the threshold is the diver's own choice.
5. **Cells due.** Registered cells in service or spare that are expired or within 60 days of expiry (the engine warns at 60, 30, and 7 days), cells marked suspect, and in-service cells with no dates. A retired cell is never due. Each message comes from `describeExpiry` and `SUSPECT_CELL_NOTE`.
6. **All lists.** Each list for the diver's generation: title, generation, purpose, a link to its official document (new tab), and its start action. Post Dive starts for the after-dive items or the end-of-day items, each as its own run.
7. **Storage line.** One neutral line at the bottom, not dismissable, while all three hold: the device holds at least one run or cell, the app is not running installed, and the browser has not granted persistent storage ("unknown" counts as not). It links to the Storage group in Settings.

Starting a build with an expired in-service cell, or a Preflight with no build inside the stale-build threshold, first opens a confirmation. Confirming starts the run and records each acknowledgement in it through the engine's `acknowledge`.

- Reads: runs, cells, settings (the stale-build threshold, default 24 hours), the browser's storage facts.
- Writes: on a start, `run.started`, then the run's record (`writeRunRecord`) with its header taken from Settings at that moment (diver from `diverName`, unit serial from `unitSerial`, location and buddy empty), then any `acknowledgement.recorded` events. If the record is not written the run stays open and the screen says it was not saved.

## Runner (`#/run`)

The run in focus: the one chosen on Today, else the most recently active run, else the latest that ended. A header shows the list, the generation, and progress as "n of m done or skipped". The screen asks the browser to stay awake while a run is active (`src/platform/wakeLock.ts`), where the browser supports it. The browser drops the lock when the page hides, so the screen asks again each time it shows; a lock granted replaces the one held, which is released, so leaving the runner releases every lock, even when two requests overlapped.

### One step in focus

In a build (Assembly or Survival), Today's lines for cells in service that are due sit above the step card until the first step is completed, and at the top of the list of all steps for the whole run.

The step card shows the list and section, the place in the list, the official step number where the list has one, the action in large type, its detail, its fields, and its timer. A step this app added carries its mark and origin note, here and wherever another screen names it: the overview, a run's next step on Today, the hold point and the steps awaiting a recheck after an idle gap, the next step a pause point names, and a note's line in the summary and on the build sheet. A field this app added (the official item has no blank for it) carries the content's mark beside its label; there, where the value is typed, the mark opens on request to the content's note on what it means, and nowhere else. A step whose fields are all added shows the content's one sentence once instead of a mark on each field; the list of steps, the summary, and the build sheet show the same marks and sentence, without the note. A step with a note shows the "Why" control; opening it changes nothing and records nothing.

- **Fields.** Numbers are typed as text with a decimal keypad and stored exactly as typed. A value outside its expected range shows a flag at once, in the words and severity `describeRangeFlag` gives, and is still recorded; a row of the list of steps shows the short form. Text fields take the lengths in `src/app/limits.ts` (500 for a reason, 2,000 for a note). The primary action stays unavailable, with the reason beside it, until the engine's `valuesForCompletion` accepts the values.
- **Drafts.** Each change is written to the repository's drafts, so what was typed survives a reload. When the device refuses a draft write, a "Not saved" alert says that what was typed stays on screen but a reload would lose it. The alert holds per step: it stays while any step's latest draft write failed, and a step leaves it only when its own draft is saved, or its values are recorded or spent by a completion, never because another step saved. A completion waits for pending draft writes, then clears what was typed for the step on screen, so reopening it asks for fresh values, as after a reload, and deletes the step's draft if that completion spent it (`deleteSupersededDrafts`, storage.md). A completion made in another tab does the same here once this tab reads the run again, however late: a draft typed after the completion, once the step was reopened, here or in another tab, is newer, so it stays stored and comes back on screen, unless this tab typed for the step in the meantime. What is typed after a reopen stays until the step is completed again. A reopening of Assembly's step 13 or 14 spends what was typed for every step it names, here and in other tabs, the same way (engine.md rule 8.7), so readings typed for step 15 or later before the recalibration are not offered after it; what is typed after the reopening stays. A reopening waits for this tab's queued draft writes, and a draft typed in another tab before it heard of the reopening is dropped when its write runs (`writeDraft`, storage.md). A reopening from the recheck after an idle gap moves the focus to the earliest reopened step, as one from the step itself does, so a step chosen before the gap does not stay in focus.
- **Timer.** Start, then the time remaining to the minimum, then the time past it. The name is the step's `timerLabel`. Completing is unavailable until the minimum. Finish early opens a reason dialog; the reason goes to the engine as the override. Reaching the minimum changes the timer visibly, plays a tone, and vibrates where allowed (`src/platform/signal.ts`), each as the diver's Settings say; the timer stays gold. The tone and vibration come from `useTimerSignals` at the app's root, so they sound once per started timer on any screen, the list of steps included, and not for a timer that was already past its minimum when the app opened. In this build the tone and the vibration run only while the app is open and active, and the app sends no background or lock-screen notification. The timer counts from the clock, but a signal can still be missed, so the diver watches the timer. Restart and Stop are quiet actions; once the timer has run 10 seconds each asks first, through the irreversible confirmation (neutral confirm, focus on Cancel), naming the time that has run and saying it will not count. Under 10 seconds they act at once.
- **Used sorb.** On Assembly step 8, when Sorb and Used are chosen together, the content's `USED_SORB_ALERT` shows on the card in the treatment its severity names (an alert), at once while the diver chooses and again on what was recorded. It blocks nothing: the step completes, and the choice is recorded as entered. The summary and the build sheet show the same alert (below).
- **Other actions.** Skip (reason required), reopen a completed or skipped step to correct it (reason optional), add a note. A reason or note is saved exactly as typed, spaces included; one of nothing but spaces counts as none.
- **Steps that go together.** Assembly's oxygen flush, calibration, and oxygen readings (steps 13 to 15) are one sequence in the content (`redoSequence`). Reopening step 13 or 14 returns the other completed or skipped steps of the sequence to pending in the same event, and, since Assembly declares `redoReopensLaterSteps`, every later step that applies and is completed or skipped as well: step 17 has fastened the canister to the counterlungs, so calibrating again takes the assembled unit apart (owner's decision, 20 December 2026). The reopen dialog says which, before the diver confirms: the engine's own `reopenStep` is run on the current state and never stored (`src/app/runner/preview.ts`), and its `alsoReopened` names them. The dialog names the sequence's steps ("Reopening this step also returns step 13 and step 15 to pending.") and, when later steps come back too, counts them from the first on instead of listing each ("Reopening this step also returns step 13 and step 15 to pending, along with 13 later steps from step 16 on."). After the reopening the earliest of those steps takes the focus, the run goes on in list order, and the list of steps shows all of them pending. Reopening step 15, or a step outside the sequence, reopens that step alone. Completing a later step of the sequence while an earlier one is pending, or completing a step after step 15 or starting its timer while a step of the sequence is pending, is refused by the engine (`earlier-step-pending`); the screen shows "Not recorded" in the caution treatment, naming the earlier step ("Step 13 comes before this step and is still pending, so this step cannot be done yet."), and keeps what was typed.
- **Next.** Completing or skipping moves focus to the next step that applies and is pending. When a section has no pending step left and the next step is in another section, a pause point takes that step's place and says what was done and what is next. The step shows once the diver continues.
- **Overview.** "All steps" lists every step by section with its state. At phone width a row's state word and time sit on the line beneath its action. Recorded values, range flags, skip reasons, and an added step's origin note sit beneath each row's action line across the row's full width. A step with a note has an icon-only "Why" button at the end of its row; the note opens beneath the row. Any step opens from its row. A step whose answer it depends on changed is marked stale and offers a redo. A completed step that no longer applies is listed as such.
- **Run details.** Above the list of steps, a closed "Run details" group holds four optional text fields: Diver, Unit serial, Location, and Buddy, prefilled from the run's header. Location and Buddy say they are kept on this device and in exports and sent nowhere. While the run is active each change is written to the run's record exactly as typed, through `writeRunHeader` in app state, after a pause in typing or when the group goes away; the writes are queued in order with the drafts. Only the fields typed here are written, and the others show the run's latest record, so a field changed in another tab shows here and is not written back over. A field whose write failed stays on screen and goes into the next write, after another change or when the group goes away; the "Not saved" alert stays until every typed field is saved. Once the run is completed or abandoned the fields are read only, because a finished run's record does not change. Reads: the run's record. Writes: the run's record.
- **Finish.** When every step that applies is done or skipped, a finish panel completes the run with the diver's current cell check thresholds. Abandon is a neutral button; its confirmation has no gold button and opens on Cancel. Abandoning also passes the current thresholds.

### Return after an idle gap

When the time since the run's last event passes the idle-gap threshold (the diver's setting, default 30 minutes), the engine refuses every command but the return and abandoning. The runner shows how long the run sat and how many steps will need a recheck, worked out by folding the resume event the engine would issue without storing it. Recording the return appends `run.resumed`. Then the hold point (the next pending step) and the completed steps awaiting re-verification, most recent first: the first is in focus with its `reverify` text and what was recorded. Which actions it offers comes from the engine's `reverificationKind`: a "confirm" step is confirmed again (`reverifyStep`) or reopened to redo it; a "run-again" step (one with a timer, or one the content marks to be redone, which is Survival's oxygen flush and calibration) offers no confirm, and its one action is "Reopen step N to run it again" ("item N" in an unnumbered list), through the reason dialog. Reopening Assembly's step 13 or 14 here takes the other steps of its sequence with it, and the dialog says so, as in the runner. A reopened step is pending with no timer and no values, so the diver runs it again from the start, and the run cannot finish until it is completed again. The list of steps shows both kinds in the same recheck state. Confirming records a confirmation only. A small neutral line under the recheck body says rechecks after a gap are this app's addition and the manufacturer's lists have no such step. The state is folded from stored events, so a reload in the middle returns to the same place.

### Finished list

The summary of a completed or abandoned run, in this order:

1. The title, when it started and finished, how long it took, the diver, unit serial, location, and buddy from the run's header (each only when recorded; a run with no header record shows none), and the official document link.
2. Counts of completed and skipped steps, timers finished early, and values outside their range.
3. Every range flag and slow-response mark, and the content's used-sorb alert for a step that recorded sorb and used together, in its own severity.
4. For a list with cell readings, the cell check in the words `describeLinearityResult` produces from `runLinearity` with the thresholds the run recorded, and those thresholds marked default or different.
5. Skipped steps with their reasons; timers finished early with how long each ran, its minimum, and the reason.
6. Acknowledgements in words (an expired cell's position, serial, and expiry date; how old the last build was and the stale-build setting then, or that none was recorded), notes, and anomalies.
7. "Suggested next", with its action.
8. The record: every recorded value as typed in a compact two-column form, and every step in a disclosure, closed by default, that says how many steps it holds. A step whose answer it depends on changed after it was completed is marked Redo there, and a step awaiting a recheck after an idle gap is marked Recheck, as in the runner's overview.

A note can still be added. No verdict and no green summary.

### What a failed action says

One helper (`src/app/outcome.tsx`) turns every command's outcome into what the screen shows. A command still being written shows nothing and leaves the control usable. An engine refusal reads "Not recorded" with the reason, in the alert treatment, except a step held for an earlier step of its sequence (`earlier-step-pending`), which is a caution and names that step. An action on a run or a cell that another tab or window deleted first also reads "Not recorded", and says so: storage kept nothing (`skipped-deleted`, storage.md), and the screen does not treat the action as done. The cell page and the cell form read the same way, through the same helper. A failed write reads "Not saved": the action was not saved on this device, nothing was recorded, try again. A run whose content version this build does not hold says it cannot be shown here, and that its records are kept and are in the export.

- Reads: the run's events and state, cells, settings.
- Writes: one engine event per action: `step.completed`, `step.skipped`, `step.reopened`, `timer.started`, `timer.cancelled`, `step.reverified`, `run.resumed`, `note.added`, `run.completed`, `run.abandoned`; drafts.

## Cells (`#/cells`)

The list shows the four positions (1, 2, 3C, 3H) with the cell in service at each or "No cell registered here", then the spares, then the retired cells. Each cell shows its serial, sensor type, status, the expiry headline in the severity `describeExpiry` gives for its status, and a suspect mark; the card's accessible name is its content, so all of these are announced with the serial. "Add a cell" is the gold action.

A cell's page (the cell is chosen in app state, never in the address):

1. Serial and status; the suspect note with the diver's reason when the cell is marked suspect.
2. **Expiry.** The `describeExpiry` message: date, which clock set it (for the label date, the label as typed beside it), the dates not entered, and the action line when it is not empty (a retired cell's is empty, so it shows none). An expired cell in service or a spare is an alert; a retired cell's expiry is a note.
3. **Details.** Serial, sensor type, manufacture month, the label's do-not-use-after date as the label prints it, the day it left its packaging, notes. "Edit details" opens the form.
4. **Position and marks.** Only what the state offers (`offeredActions`): install at each position but the one it holds, take out of service, mark suspect (reason required), clear the mark, retire (reason required, a dialog with no gold button). Which installs ask first, and how, comes from `installPrompt` in `src/app/cellActions.ts`: an expired or suspect cell always asks in the irreversible form (no gold button, neutral confirm, focus on Cancel), showing the expiry headline and action line, the suspect note with its reason, and the displaced cell when there is one; an ordinary install asks only when it displaces a cell, in the ordinary form. The suspect and retire dialogs say the reason is saved in the cell's history exactly as written. A retired cell offers nothing here and says it cannot be installed again.
5. **Latest cell check.** The run that last read this cell, its list and time, and its check in the words of `describeLinearityResult`, ending with the standing surface note. With no reading yet, a line saying so and the surface note.
6. **Over time.** The cell's air, oxygen, and ratio charts over its whole history (the same charts as Status, one line), each with a table view.
7. **Readings.** Every reading of the cell from `cellSeries`, newest first: when, list, position, air and oxygen exactly as typed, and that run's check, every word and severity from `src/engine/cells/messages.ts`. A reading the run could not measure (no usable air and oxygen pair) reads "Not checked" in the caution treatment (`POSITION_NOT_CHECKED`), never a clean result. A reading the run flagged shows each flag that concerns its position, a whole-set flag included: its headline, what was measured with its threshold, its possible causes in the order to check them, and what to do, which ends with the replace-before-diving reminder. A measured reading that no flag concerns shows the cell's own line with the check's reach, as a note: "No flag for Cell 3H up to 1.0 bar", lower and rounded down when the oxygen used was weaker, and followed by "(100% oxygen assumed)" when the run recorded no usable analysis. A flag on another cell stays on that run's report, so a cell no flag concerns never shows another cell's flag (`describeCellCheck`, which takes the flags from `flagsForPosition`). The table ends with the standing note that surface readings cannot rule out a current-limited cell. Under 600 px each reading is a stacked block, and a flagged reading's words take the row's full width, with no sideways scroll.
8. **History.** Each install, removal (with the cell whose install displaced it), suspect mark, clearing, and retirement, newest first, with reasons as written.
9. **Delete the cell.** The irreversible confirmation (neutral confirm, no gold button, opens on Cancel). When an install of this cell took another cell out of service, a caution callout in the confirmation names that cell and its position: deleting removes the install too (`restoredByDeleting` in `src/app/cellActions.ts`), so that cell is in service there again, and the diver removes it if it really came out. How cell history is stored does not change. It says the details and history are removed from this device and cannot be recovered here, that a deletion record stays on this device and travels in future exports, and that the readings recorded in runs stay there, where Status groups them by position.

**Add and edit.** Serial (required, 40 characters), sensor type (60), manufacture month, the label's date as a month or a full date, the day it left its packaging, and notes (2,000). Every date is checked with the engine's `parseYearMonth` and `parseCalendarDate`; a refused date shows in the caution treatment. When the serial carries a date code and no month is typed, `describeDateCodeSuggestion` is shown with a "Use" button; the month is never filled in on its own.

- Reads: cells (records and events), runs (for readings and checks), settings (thresholds).
- Writes: cell records (`writeCellRecord`, trimmed text, an empty date left out), cell events from `src/app/cellActions.ts` (`appendCellEvent`), `deleteCell`.

## Status (`#/status`)

What the records show over time, from `src/engine/stats/`. It reports and never judges. Every value is shown as typed; the parsed number only places a point. Every caption beside a chart comes from `src/engine/stats/messages.ts` or `src/engine/cells/messages.ts`, in the treatment its severity names.

- **Range.** 30 days, 90 days (the default), 1 year, or all: the runs started in the period (`runsInRange` in `src/app/stats.ts`). The choice is screen state, not stored.
- **Cells.** For each position: the cell in service (serial, time since its last install in whole days, which is a different figure from expiry, or "Less than a day", the expiry headline in its severity) and the latest air and oxygen readings as typed, over every run. With no cell at a position, its latest readings by position. Then the air, oxygen, and oxygen-to-air ratio charts, one line per cell (`cellSeries`, so a line follows the cell wherever it sat), plus one line per position for readings with no existing cell (`positionSeries`: readings taken with no registered cell, and a deleted cell's readings). At most four lines, the four read most recently in the range; a line says how many more there are. The ratio chart draws the expected ratio and the band for 100% oxygen (`ratioBand`, with the thresholds the latest point's run used; cells.md, section 3.8), and names the reference line for 100% oxygen. A point from a run on weaker oxygen sits below that band by design; the band caption (`describeRatioBand`) says so, and the point carries `describeLowerOxygenPoint`. The chart marks a point in the alert treatment only when that run's own check flagged the cell, with that flag's headline from the cell message module as its words (a between-cell flag can sit inside the band). On the millivolt, battery, and pressure charts a value outside its range carries the range module's short line. The legend names the flag marker with one neutral label from the screen's words, "Flagged reading"; the readout and the table carry each point's own words. The chart writes no flag words of its own. A point from an abandoned run, or a run on oxygen below 100%, carries the stats module's caption. Then every cell, retired ones included, as a link to its page in Cells, which shows its whole history as charts and a table.
- **Electronics.** External and internal battery voltage over time. The external chart draws the minimum the diver's current Assembly list carries, with `describeExternalBatteryMinimum`; the internal chart has no line and says why.
- **Gas.** Oxygen cylinder pressure at each build and after each dive, the leak-down start and end pressures, the analyzed oxygen and diluent mixes, and the bailout mix. Pressures are placed in the diver's pressure unit (`pressureSeries`); the table shows each value as typed in its own unit.
- **Scrubber.** From `scrubberFacts` over every run: the latest completed Assembly, the scrubber, sorb, condition, and minutes it recorded, and the dive time recorded in Post Dive since, with the stats module's note and its caution. No limit and no time remaining.
- **Activity.** From `activity` over the range: each list's completed runs, dives and dive time logged, time since the last build (over every run), and for the latest five completed builds the counts of skipped steps, timers finished early, and values outside their range, with the note that the counts are not a score.

Every chart has a table view, and every empty chart says what will appear there and which list records it. A run whose content version this build does not hold is left out.

- Reads: runs, cells, settings (generation, pressure unit, thresholds).
- Writes: nothing. Opening a cell sets the open cell in app state and goes to Cells.

## History (`#/history`)

Every run on this device, newest first by start: list, start time, status, generation, the diver, unit serial, location, and buddy recorded in the run's header (each only when recorded), and the counts of skipped steps, overrides (timers finished early), and flags (values outside their range plus the flags the run's own cell check raised). A run whose content version this build does not hold says so in place of counts. A completed run that merged records left with steps pending, stale, or awaiting a recheck (engine.md 5.12) reads "Finished with open steps", in the caution tone, as the summary's title does; the build sheet's status says the same. Runs are ordered by the time they started, compared as times (`compareInstants`), never as text.

A run opens as a build sheet (the run is chosen in app state, never in the address):

1. **Header.** "Build sheet", the list, and the line that the sheet records what the diver entered in an unofficial app and states nothing about whether the unit is fit to dive, then the shell's unofficial notice, on screen and in print. The diver, unit serial, location, and buddy from the run's header, as recorded with the run and never from the current Settings, each only when recorded (a run with no header record, from older data or an import without one, shows none of them), then generation, status, start and end, duration, the abandon reason when there is one, the list version and text pack, and the official document and revision (new tab).
2. **Steps.** Every step that applies, in official order under its section: official number, wording, done, skipped, not done, redo (a completed step whose answer it depends on changed after it was completed, with the line that says so; what it recorded stays), or recheck (a completed step awaiting a recheck after an idle gap, in an active run or one merged as above, with the line that says so; what it recorded and when stay), the time it was done, its recorded values as typed with their range flags, the content's used-sorb alert in its own severity where the step recorded sorb and used together, its timer record (how long it ran of its minimum, and when it started), an early finish with its reason, a skip reason, a correction count, and a confirmation after a gap. A step this app added carries its mark.
3. **Cell check**, **Notes**, **Acknowledgements**, and **Anomalies**, as on the summary.
4. **Print.** A print stylesheet shows the sheet alone on light paper: no navigation, no buttons, no dark surfaces (a print token set in `tokens.css`). A Survival sheet prints on two Letter pages.
5. **Delete the run.** The irreversible confirmation (neutral confirm, no gold button, opens on Cancel). Storage writes the run's tombstone and removes its events and drafts; every screen then reads its data again, so the run leaves History, Status, Today, and each cell's page.

A run made with a list version this build does not hold shows the header it can and the words that it cannot be shown here and that its records are kept and are in the export. It can still be deleted.

- Reads: runs, settings (diver name, unit serial, thresholds).
- Writes: `deleteRun`.

## Settings (`#/settings`)

Groups, in order. Every write goes through `updateSettings()`, which reads the stored record, merges the change, writes it, and updates app state together in the write queue, so a second change made before the first is written never puts the first back. A group stored as one value (the thresholds, the signals) is changed by a function of the stored record, so a quick second edit in the group keeps the first; using the defaults again removes the group.

1. **Your unit.** Generation and pressure unit. A generation change asks first, in the ordinary confirmation ("Use the first generation lists?"), and the control shows the stored generation until the diver confirms. The pressure unit is written on one tap. A change applies to runs started afterwards.
2. **Diver and unit.** Diver name and unit serial, trimmed, left out when empty.
3. **Time limits.** The idle gap before a recheck (10 to 1,440 minutes, default 30) and when a build counts as stale (1 to 168 hours, default 24), each labeled as the diver's own choice, since the manufacturer's manuals and checklists state no validity window.
4. **Cell check thresholds.** Between cells and against the expected ratio, as percentages from 1 to 10, each with its default and source from `THRESHOLD_NOTES`, and "Use the defaults" when either is set.
5. **Timer signals.** Sound and vibration at a timer's minimum.
6. **Storage.** Whether the app is running installed and whether the browser has granted persistent storage, the statement that a browser can remove a site's data and that the app keeps no copy outside the browser until an export file is saved, and a button that asks the browser to keep the data and shows its answer.
7. **Export** and **Import** (below).
8. **About.** The version, the unofficial notice, the license, the project links (new tab), and the legal pages.

A number outside its bounds is refused at its field, with the bounds in the message, in the caution treatment (violet, dashed): nothing failed, and nothing is written. A failed write reads "Not saved".

- Reads: settings, the browser's storage facts, the last export time on this device.
- Writes: the settings record; a persistent-storage request to the browser; nothing else.

## Export and import

**Export.** "Export everything (JSON)" saves every run, cell, and setting as stored, in a file named with the local date (`barefoot-choptima-YYYY-MM-DD.json`); it is the file an import takes. "Export runs (CSV)" saves one row per recorded value as typed (`barefoot-choptima-runs-YYYY-MM-DD.csv`); it cannot be imported. The group states once that the browser's storage is not a backup, and shows the last export of everything on this device, or none, with a line saying it is the time this app made the file and cannot tell whether the file was saved or is still there. The file is built in memory and saved by the browser; nothing is sent.

**Import.** All or nothing, through the repository's `importAll`. A file over 50 MB is refused before it is read. A refused file says why (not an export of this app, damaged, a file the browser could not read, made by a newer version, or holding an event that differs from the one on this device) and that nothing changed. Times more than a day ahead of this device's clock are explained first: how many, the latest date and time, and to check the device clock. When the repository says the import may be taken anyway, "Import anyway" opens the irreversible confirmation (neutral confirm, focus on Cancel, the consequence in the caution treatment): until the real time passes the latest imported time, this device orders new records after the imported ones. A time more than 10 years ahead has no way through. A finished import shows the repository's counts, and every screen reads its data again.

- Reads: the export document from the repository; a chosen file.
- Writes: the repository's import; the time of the last export to the browser's local storage on this device.

## The day flow

1. First run, once per device.
2. Today suggests a build. The diver runs Assembly (or Survival), with its three timers on Assembly, and finishes it.
3. Today suggests Preflight. The diver runs it before entering the water.
4. After the dive, Today suggests the after-dive items of Post Dive.
5. Before the next dive, Today suggests Survival (with Assembly and the end-of-day items beside it), whichever list did the day's build, and not Preflight: the manuals put Survival or Assembly before the next Preflight, which is the diver's to follow, and the table is only the app's navigation choice. Once Survival is finished, Today suggests Preflight. Once the day's diving is over, the end-of-day items.
6. The next diving day starts with a build again. A build older than the stale-build threshold brings back the build suggestion and the acknowledgement before a Preflight.

A run left open shows first on Today. If it sat past the idle-gap threshold, the runner holds it until the return is recorded and each marked step is rechecked.
