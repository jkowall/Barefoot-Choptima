# Brief: the local-only web app (phase 1)

**Role:** gui-designer (Opus 5.5, high). **Status:** open. Needs the content, the engine, storage, and the design system to be in place. Two parts, done in order.

## Outcome

A diver can open the web app with no account, run any of the four lists on a phone, tablet, or laptop, track cells, see what was recorded over time on a Status dashboard, and take the records away. Everything is stored on the device and works offline.

## Read first

`AGENTS.md`, `design.md`, `documentation/engine.md`, `documentation/cells.md`, `documentation/storage.md`, `documentation/checklist-content.md`, the public APIs in `src/engine/index.ts`, `src/storage/index.ts`, and `src/checklists/index.ts`, and the primitives in `src/ui/`.

## Owned paths

- `src/app/**`, `src/App.tsx`, `src/main.tsx`
- `src/platform/**` (new files; keep `pwa.ts` behavior)
- `tests/ui/**`
- `documentation/flows.md`

## Do not touch

`src/checklists/**`, `src/engine/**`, `src/storage/**`, `package.json`, the Content-Security-Policy, and configuration. Change `src/styles/**` and `src/ui/**` only to fix a primitive or add a missing one, and say so in the report. If the engine, storage, or content cannot support a behavior below, stop and report it; do not reimplement their logic in the app.

## Rules that bind every screen

1. All run changes go through engine commands. The app never builds a run event itself and never completes more than one step per action. Cell events are the one case with no engine command: Part 2 says how the app builds them.
2. Every value is shown exactly as it was typed. No rounding, padding, or unit conversion of recorded values, on screen, in print, or in exports.
3. No verdict anywhere: no "safe", "ready", "pass", "good", "all clear", no green summary screen. A finished list says when it finished and what was recorded, skipped, overridden, and flagged.
4. Colors and states follow `design.md` and the color rules in `AGENTS.md`. State is never carried by color alone. Green appears only for what the diver confirmed, so nothing turns green on its own and no cell result or summary is green. No button is red. Gold is the action that moves a run forward, so deleting a record and abandoning a run are never gold: each is a neutral button, and its confirmation has no gold button and opens with the focus on Cancel. A gold button there would be tapped by habit, and neither action can be taken back.
5. The unofficial notice appears on first run and in Settings. Every list links to its official document.
6. The address bar holds only fixed route names (for example `#/today`). Never an id, a name, or an entered value.
7. Nothing leaves the device. No network requests beyond loading the app.
8. Words about a step, a timer, a cell, or a reading come from the text pack and the wording modules (`src/checklists/`, `src/engine/cells/messages.ts`, `src/engine/stats/messages.ts`), never from screen code. A cell message is shown with the severity it carries, through the one mapping in `src/ui`.
9. The engine decides. A check in the screen (a required field, a reason's length, a timer minimum) is a convenience; when a command returns an error, the screen shows it and changes nothing. Every command takes its stamp and its time from the storage repository's clock.
10. The component gallery stays out of the production bundle (development, or a build with `VITE_GALLERY=1`). Keep that when `src/App.tsx` gains its routes.
11. Step notes are shown on request and never in the way. Every step that has a note shows the "Why" control; opening it changes nothing in the run and is not recorded. The note and its sources come from `getChecklistNotes(checklistId)` and the labels around it from `STEP_NOTE_WORDS`, both exported from `src/checklists`. A screen never writes, shortens, or combines a note. A step with no note shows no control. The notes are written while the screens are built, so the lookup returns no note for a step until its note lands: no test may depend on which steps have a note or on a note's text.
12. A step this app added (`origin: "app"`) carries its mark and its `originNote` wherever the step appears: the runner, the summary, History, the printable sheet, and both exports.
13. Deleting a run or a cell removes it from this device permanently, through the repository's delete operation. The confirmation says so in plain words: the recorded steps, values, and notes are removed from this device permanently, and this cannot be undone. It does not say "for good": the check that keeps verdict words out of the screens rejects "good" wherever it appears, and that check stays as strict as it is. Nothing of a deleted run appears in History, Status, or an export. A deleted cell's record and history are removed; the readings it took stay in their runs, the confirmation says that too, and Status shows them by position.

## Carried over from the design review

Three fixes to the primitives, done with Part 1 and listed in the report:

1. The delete confirmation's confirm button is gold. Rule 4 says what it becomes. The dialog primitives gain the option, the gallery shows it, and `design.md` states the rule.
2. The gallery's long example note reads like a real note and makes technical claims with no source. An example note makes no claim about the unit: write it about the layout it demonstrates.
3. In the resume panel at 375 pixels the idle time breaks in the middle of the value.

## Part 1: first run, Today, and the runner

**First run.** A safety acknowledgement the diver must accept before anything else: the app is unofficial; it does not replace training or the manufacturer's documentation; the manufacturer's current checklist is authoritative; the app records what was done and never says a unit is safe to dive. Then setup: unit generation (required, no default), pressure unit (bar or psi), and optional diver name and unit serial. Acceptance and setup are stored in settings.

**Today.** The home screen.

- A run in progress comes first: which list, which step, and how long it has been idle.
- Otherwise it suggests the next list from what the records show, using the purposes in the checklist content: a build (Assembly, or Survival as the short form) when no build is recent; Preflight after a build and before each entry; Post Dive after a Preflight, covering the after-dive items; the end-of-day items once the day's diving is over. It is a suggestion. Every list can always be started from the same screen.
- Time since the last build was completed, and since its prebreathe step, with a caution when the build is older than the stale-build setting.
- What is due: in-service and spare cells that are expired or inside the 60-day, 30-day, or 7-day level, cells marked suspect, and in-service cells with no dates. A retired cell is never due.
- Starting a build with an expired in-service cell, or a Preflight with no build inside the stale-build window, needs an acknowledgement that is recorded in the run.

**Runner.** One step in focus.

- Shows the list, progress, the official step number where the list has numbers, the action in large type, its detail, its fields, and its timer.
- The primary action completes the step and moves focus to the next step that applies and is pending. At the end of a section it stops at a pause point that says what is done and what is next.
- A step with required fields cannot be completed until each has a value. A value outside its expected range shows a flag at once, naming the range and its origin, and is still recorded.
- A timed step: start the timer, watch the time remaining to the minimum, then the time past it. The timer's name is the step's `timerLabel` from the text pack. The primary action is unavailable until the minimum is reached. Finishing early is a separate action that requires a reason. Reaching the minimum is signalled by a visible change plus sound and vibration where the device allows; the timer stays gold, because a minimum that has passed is not a confirmed step.
- Other actions: skip with a reason, reopen a completed step to correct it, add a note.
- An overview lists every step with its state and lets the diver open any step. Stale steps are marked and offer a redo.
- What the diver has typed but not completed survives a reload.
- Returning after the idle-gap setting: the engine rejects every action until the return is recorded (`resumeRun`). Show how long the run sat, then the hold point and the completed steps awaiting re-verification, most recent first. Each shows its `reverify` text from the text pack and what was recorded, and is confirmed, or reopened when its state changed, before the run continues. Confirming records a confirmation only; it never replaces a recorded value or a timer record. This survives a reload in the middle.
- Post Dive is started for either the after-dive items or the end-of-day items.
- When a list is finished: the time, counts of completed, skipped, and overridden steps, the recorded values, every flag, the cell check result in the words `src/engine/cells/messages.ts` produces, anomalies if any, the link to the official document, and the suggested next list.
- Completing or abandoning a run passes the diver's current cell check thresholds to the engine, which records them in the run. A finished run's cell check always uses the thresholds it recorded, never the current setting, and the summary and the build sheet print them and mark any that differ from the default.
- The screen stays awake during a run where the browser supports it.

Tests for part 1, in `tests/ui/`: first run cannot be bypassed; a full Assembly for each generation with the browser clock controlled so the three timers run their minimums; an early finish with a reason; a skipped step; a reopened and corrected step; reload in the middle of a step and in the middle of a timer; offline reload and finish; the idle-gap flow; no console errors under the production Content-Security-Policy; no entered value in the address bar.

## Part 1 review: fixes before Part 2

Part 1 is reviewed and committed as delivered. The engine boundary, the color rules, the as-typed display, the idle return, and the added-step mark are right. These are the findings. Fix them in one pass, with tests, and report each by its number.

**What a screen got wrong**

1. **The suggestion after a dive leaves Survival out.** `src/app/suggest.ts` suggests Preflight alone after the after-dive items when the day's build was an Assembly, and suggests Survival only when the day's build was a Survival. Section 2 of `documentation/checklist-content.md` gives Survival's purpose as the critical checks before every dive and again before each further dive of the day, whichever list did the build. After the after-dive items the suggestion is always Survival, with Preflight and the end-of-day items as the alternatives, and one reason line: before the next dive, Survival and then Preflight; once the day's diving is over, the end-of-day items. The reason that leaves Survival out goes away. Update the tests and `documentation/flows.md`.
2. **Cells due starts at 30 days.** The engine has a 60-day level with its own words, and warnings at 60, 30, and 7 days are what the plan promised. Today lists a cell from the 60-day level on.
3. **Stop and Restart throw away a running timer at one tap.** They sit a thumb's width above Complete. A mis-tap at the end of a five-minute prebreathe costs the five minutes or forces an override that misstates what happened. Once a timer has run 10 seconds, Stop and Restart each ask first, through the irreversible confirmation (neutral confirm, focus on Cancel), naming the time that has run and saying it will not count. Under 10 seconds they act at once.
4. **Three errors say the wrong thing.** One helper turns an `IssueOutcome` into what the screen shows, used by every caller.
   - Busy: `Runner` (abandon, finish), `Summary` (add a note), and `Today` (start) show the storage error when a command is still being written. Busy shows nothing and leaves the control usable, as `StepFocus` already does.
   - A failed write shows "This browser did not allow the app to open its local database". A failed write gets its own words: the action was not saved on this device, nothing was recorded, try again. A diver must never be left believing a step was recorded when it was not.
   - A run whose content version this build does not hold shows "Not recorded" and a checklist id. It gets its own words: this run was made with a list version this build does not hold, so it cannot be shown here; its records are kept and are in the export.
5. **Acknowledgements in the summary are raw keys** (`cellId`, `staleBuildSeconds: 86400`). Show each in words from the same details: for an expired cell, the position, the serial, and the expiry date; for a stale build, how old the last build was and the setting then in force, or that no build was recorded. Never a cell id, never a count of seconds.
6. **A timer finished early shows its reason and nothing else.** Add how long it ran and its minimum, from the timer record. That is the fact the override records.
7. **Every command reloads every run.** `reload()` reads and folds all runs after each event. With a season of runs behind it, completing one step would re-read them all. After a command, read again only the run it touched. Read everything at open, after an import, and after a delete.

**Layout**

8. **The summary is 10,119 pixels tall at 375, 27 phone screens, and the suggested next list is the last thing on it.** New order: title, times, and the official document link (it belongs to the finished list, not to the suggestion); counts; flags; the cell check; skipped steps and timers finished early; acknowledgements, notes, anomalies; then "Suggested next" with its action; then the record. In the record, the recorded values use a compact two-column form (label, then the value in the reading face at body size), and the list of all steps is closed by default behind a native disclosure that says how many steps it holds. Targets: for a run with no flags the suggestion is within the first three phone screens, and the sample Assembly summary is under 5,000 pixels at 375 with the steps closed.
9. **Overview rows at phone width.** The "Why" control takes a line of its own under every row, which makes a 30-step overview 5,430 pixels tall at 375. In a row it is an icon-only button, named by `STEP_NOTE_WORDS.control`, set in the row; the open note still appears beneath the row, and the step card keeps the labeled control. A range flag in a row is squeezed into a column about 135 pixels wide and runs to ten lines: values, flags, and skip reasons span the row's full width beneath the action line.
10. **Note sources.** In an open note, a source's title and the line that says where in it sit too close: the place line touches the last line of the link. Give the place line its own space.
11. **First run.** After "Save and continue" with nothing chosen, "Choose one to continue." replaces the hint in the same quiet style and is easy to miss. Show it as a message with an icon, tie it to its group for a screen reader, and move focus to the first group with no choice. Neutral or caution, never red: nothing failed.
12. **Small.** The loading text in `AppRoot.tsx` moves to `words.ts`. `previewRecheck` in `Resume.tsx` folds the whole run and draws random bytes every second: compute it once per change of the run's events. Say in `documentation/flows.md` that the tone and the vibration at a timer's minimum fire only while the app is showing, and that a web page cannot signal from a locked phone.

**Rulings on the report's questions**

- **"for good".** Rule 13 is reworded and the verdict-word check stays as it is.
- **Settings fields.** The storage `Settings` type gains optional fields in the engine follow-up: diver name, unit serial, the stale-build threshold, sound, vibration, and the first-run acknowledgement with its time and notice version. Part 2 uses them. Until then the constants stay.
- **Range flag words** move to a wording module the safety designer owns. Part 2 imports them from there and removes `rangeText`, `rangeFlagText`, and `RANGE_ORIGIN` from `words.ts`. Leave them where they are in this pass.
- **Assumptions accepted:** the prebreathe found by its step id; the Post Dive sections by their ids; a toggle recorded only when touched; the pause-point rule; the return preview folded and never stored; a failed acknowledgement after a start leaves the run open and shows the error; the no-break space between a value and its unit, on display only; the trimmed reason.

Capture again the screens these fixes change, at the three sizes.

## Part 2: the remaining screens, in two passes

Part 2 is built in two passes, and the lead reviews each before the next starts. Pass A is every screen that writes: cells, settings, first run, export and import. Pass B is the two that only read: Status and History. Do the pass you are given and stop there. Pass A is landed.

### What the follow-ups give you

Read `documentation/storage.md` again: its Settings, Import, and clock sections changed.

- **Settings fields.** `Settings` now holds `diverName`, `unitSerial`, `staleBuildThresholdSeconds`, `signals`, and `acknowledgement`, all optional. Their bounds and defaults are exported from `src/storage` (`IDLE_GAP_MIN_SECONDS`, `STALE_BUILD_MAX_SECONDS`, `DEFAULT_STALE_BUILD_SECONDS`, `DEFAULT_SIGNALS`, `DIVER_NAME_MAX_LENGTH`, and the rest). Take every bound and default from there. The app's own stale-build constant goes away.
- **Text is refused if it has surrounding space.** Trim before writing, and leave the field out when nothing is left.
- **A settings write replaces the whole record.** Write the stored record with the one change in it. A fresh object loses every other field, the acknowledgement included.
- **Import.** `importAll(document, { allowFutureStamps })`, and the error `{ code: "future-stamps", latestMs, count, overridable }`. The report gains `futureStampsAccepted`.
- **A deleted cell's readings.** `positionSeries(runs, thresholds, existingCellIds)` takes the ids of the cells that exist now. Readings a deleted cell took appear in their position's series, with no cell.
- **Range flag words.** `src/engine/rangeMessages.ts` is committed. Import it by its path. `describeRangeFlag(flag, unit)` returns `{ severity, full, short }`, and `describeRange(range, unit)` returns the range alone. The full line goes beside a field while the value is typed, beside a recorded value, and in the summary. The short line goes in a row of the list of steps, after the field's label and a colon. Take the treatment from `severity`. `unit` is the unit of the number value, so the two places that pass an empty string as a fallback go away. Remove `rangeText`, `rangeFlagText`, and `RANGE_ORIGIN` from `words.ts`. The proofread document has a dated paragraph, "Not on the screens yet", in its section 7.1. The lead removes it when this lands; do not edit that file.
- **A retired cell has no action line.** `describeExpiry` returns an empty `action` for a retired cell at every level. Show no line for an empty string, anywhere a message part can be empty.
- **Cells have no command layer.** An action on a cell is one `CellEvent` that the app builds (`repo.newId()`, `repo.nextStamp()`, the instant) and stores with `appendCellEvent`. The fold in `src/engine/cells/fold.ts` decides the state, and its header says how: installing at a position that holds a cell makes that cell a spare, a cell installed while in service elsewhere moves, and a retired cell stays retired. One tested module in `src/app/` builds the five cell events and says which actions a cell's state offers; no screen builds an event inline, and the screen offers nothing the fold would ignore or that changes nothing (removing a spare, clearing a cell that is not suspect, installing a cell where it already is). Storage refuses a malformed event and the fold defines the state for any order of events, so this module cannot corrupt a record; its job is to keep meaningless entries out of a cell's history. Retiring a cell needs a reason, trimmed and not empty. Before an install that displaces a cell, the screen names the cell that becomes a spare.
- **Dates.** Check a typed date with `parseCalendarDate` and a month with `parseYearMonth`, from `src/engine/cells/dates.ts`. Storage checks the shape only, so a date such as February 31 has to be refused at the field. A month is two selects or a checked text field: `<input type="month">` falls back to plain text in Safari on macOS and in Firefox. The label's do-not-use-after is stored as the label prints it, a month or a full date.
- **Text lengths.** Storage puts no limit on a cell's serial, type, or notes, or on a reason or a note in a run. Every free-text field in the app gets a `maxLength` from one set of constants in `src/app/`: 40 for a serial, 60 for a type, 500 for a reason, 2,000 for a note. They are limits of the screens, chosen by the lead, and the sync validation in phase 3 adopts them. The fields in the runner get them too.

### Carried from the review of the fixes

The twelve fixes are reviewed and committed. Four findings came out of that review. Do them first in pass A, with tests.

1. **A stale build outranks where the diver is in the day.** `suggestNext` checks the stale build before it looks at the latest run. Two things go wrong. A Preflight started on a stale build, with the acknowledgement recorded, is followed by "Assembly" as the suggestion, so the after-dive items for the dive that follows are never suggested. And after the after-dive items with a stale build, the end-of-day items are not offered. The latest completed run decides where the diver is, and the stale build changes only which list comes before the next dive:
   - No completed build: Assembly, with Survival as the alternative.
   - Latest is a Preflight: the after-dive items, whatever the age of the build. Alternatives: Assembly and Survival, because a new diving day starts with a build. No time window decides between them: both are offered, and the reason line says both.
   - Latest is a Post Dive run that includes the end-of-day items, alone or with the after-dive items: the day is closed. Assembly, with Survival as the alternative.
   - Latest is a Post Dive run with the after-dive items only, build not stale: Survival, with Preflight and the end-of-day items as alternatives, as today.
   - The same, build stale: Assembly, with Survival and the end-of-day items as alternatives. The reason line says the build is older than the diver's setting and that the end-of-day items close the day.
   - Latest is a build: Preflight, or Assembly with Survival as the alternative when the build is stale, as today.
   Test each row, and the Preflight row with a stale build in the browser: the summary and Today both suggest the after-dive items. Update `documentation/flows.md`.
2. **A generation is never assumed.** `Today.tsx` falls back to the second generation when the settings hold none. The settings type allows that, and an imported record can be in that state. A settings record with no generation sends the diver to setup, and no screen picks a generation on its own.
3. **State follows what was stored.** `saveSettings` puts its own object in app state after the write. Put the record the repository returns there, so the screen can never show a setting that was not written.
4. **Step list rows at phone width.** With the status word, the time, the arrow, and the "Why" button on one line, the action text is left a column about 110 pixels wide and runs to five lines. At phone width the status word and the time move to the line beneath the action, so the action text has the row's width.

### Pass A: cells, settings, first run, export and import

**Cells.** The four positions with the cell in each, spares, and retired cells. Add and edit a cell (serial, type, manufacture month, label date, date unpackaged); typing a serial offers the manufacture month from its date code as a suggestion to confirm against the label. Install at a position, remove, mark suspect with a reason, clear, retire with a reason. Each cell shows its expiry and which clock set it, its history, its readings exactly as typed, and the latest cell check with the standing note about what a surface check cannot show. The checklists work with no cells entered; readings are then recorded without a cell.

A cell can be deleted after the confirmation rule 13 describes. Its confirmation also says what stays: the readings the cell took remain in their runs, and Status shows them by position.

**Settings.** Unit generation, pressure unit, diver name and unit serial, the idle-gap threshold (10 minutes to 24 hours, default 30 minutes) and the stale-build threshold (1 hour to 7 days, default 24 hours), each labeled as the diver's own choice because no published validity window exists, the two cell check thresholds with their defaults and sources, sound and vibration, export of everything as JSON, export of runs as CSV, import of a JSON export, whether the browser has granted persistent storage, and About: version, the unofficial notice, the license, and project links. Changing the unit generation affects new runs only.

Each control states its bounds, and a value outside them is refused at the field with the bounds in the message, in the caution treatment, never red: nothing failed. The source line beside each cell check threshold comes from `THRESHOLD_NOTES` in `src/engine/cells/messages.ts`.

**Export.** Everything as one JSON file, and the runs as CSV, each named with the date. The screen says once, in plain words, that the browser's storage is not a backup, that clearing site data or removing the app removes the records, and that an exported file is the only copy outside this browser. It shows when the last export was made on this device, or that none was.

**Keeping the records.** Until sync exists, the records live in one browser, and a browser can delete them. WebKit says Safari deletes what a site has stored, IndexedDB included, after seven days of Safari use without a visit to the site, and that a web app added to the Home Screen is counted on its own use instead ([WebKit, March 2020](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/)). WebKit also evicts under storage pressure, and grants persistent storage on heuristics such as being opened from the Home Screen ([WebKit, August 2023](https://webkit.org/blog/14403/updates-to-storage-policy/)). A diver who opens the site in a Safari tab at weekends is the usual case, not an edge case, so the app says this where it matters and never where it competes with the checklist.

- `src/platform/` gains the two facts and the one request: whether the app is running installed (display mode standalone, or `navigator.standalone`), whether storage is persistent (`navigator.storage.persisted()`), and asking for it (`navigator.storage.persist()`). Each answers "unknown" where the browser has no such interface. Nothing else in the app touches these interfaces.
- Settings has a Storage group: installed or in a browser tab, persistent or not, a button that asks the browser to keep the data and then shows what the browser answered, and the statement in plain words: a browser can remove what a site saves, for example when the site has not been opened for a while or the device is short of space; installing the app and persistent storage make that less likely; an exported file is the only copy outside this browser. No day count in the app's own words: the browser's rule can change, and the support page carries the figure with its source.
- Today shows one line while all three hold: the device holds at least one run or cell, the app is not installed, and storage is not persistent. The line says the records are kept only in this browser and can be removed by it, and links to the Storage group. It is information: the neutral treatment, below everything about the dive day, never violet and never red, because it says nothing about the unit. It goes away when either condition changes. It cannot be dismissed, so it needs no stored flag.
- The words live in `words.ts` and go on the owner's proofread list. They never call the browser's storage a backup, and never promise that installing keeps the data.

**Import.** An import is all or nothing, and the screen shows the counts the repository reports.

- A refused file changes nothing, and the screen says so with the reason the repository gives: not an export of this app, made by a newer version, or malformed.
- A file larger than 50 MB is refused before it is read, with the size limit in the message. Years of records are a few megabytes, and reading a mistaken file of any size would freeze the tab.
- `future-stamps` with `overridable` true: the screen says the file holds times ahead of this device's clock, shows the latest one as a date and time and how many there are, and tells the diver to check this device's date and time first. It then offers "Import anyway" behind the irreversible confirmation (neutral confirm, focus on Cancel, caution treatment), which says what follows: until the real time passes that time, this device orders its new records after the imported ones.
- `future-stamps` with `overridable` false: the file holds a time more than 10 years ahead and cannot be imported. No way through is offered.
- After an import every screen reads its data again.

**First run, once the storage fields exist.** Accepting the acknowledgement is recorded with its time and the notice version (a constant beside the notice words; it rises when the points change). First run is complete only when a settings record holds an acknowledgement for the current notice version. A settings record without one, from an older build or an import, shows the acknowledgement again and keeps the diver's choices. Setup also offers the diver name and unit serial, both optional.

**Cells due inside a build.** In an Assembly or Survival run, the Today lines for cells in service that are due appear above the step card until the first step is completed, and at the top of the list of all steps for the whole run.

**More than one tab.** After a tab writes, every other open tab of the app reads its data again, so no tab shows a run or a cell that another tab has changed. A `BroadcastChannel` is enough, and it sends no record contents, only that something changed. A command from a tab that had not caught up is still safe, because the engine orders events the same way everywhere, but the diver must not be looking at a stale list.

**What moves in from the follow-ups.** The stale-build threshold, sound, and vibration read from Settings. The range flag words come from their module.

Tests for pass A, in the browser:

- Add four cells and install them. Run a build. Each cell's history shows its air and oxygen readings exactly as typed.
- Run two builds where one cell reads 6% low in oxygen, and see the flag with its threshold in the summary and on the cell.
- Install a cell that is past its date. Starting a build asks for the acknowledgement and records it, and the summary shows it in words.
- A cell inside 60 days of expiry appears on Today and above the first step of a build.
- Change each setting, reload, and find it kept. A name typed with spaces around it is stored trimmed. An out-of-bounds threshold is refused at the field.
- Accept the first-run notice, reload, and go straight to Today. A settings record with no acknowledgement shows the notice again and keeps the generation and the pressure unit.
- Export, clear the browser's storage, import, and find the same runs, cells, and settings.
- With a run on the device, not installed, and storage not persistent (stub the two platform answers), Today shows the storage line and Settings shows the same facts. With storage persistent, Today does not show it.
- Import a file stamped two days ahead: refused, nothing changed, the way through offered, and accepted only after the confirmation.
- Complete a step in one tab and see it completed in a second tab without a reload.
- Delete a cell: its confirmation has no gold button and opens on Cancel, and the cell is gone after a reload.

### Carried from the review of Pass A

Pass A is reviewed and committed. Do these before Pass B. Each is a rule the lead decided. Where a rule needs new words they are given here, they live in `words.ts`, and they go on the owner's proofread list.

1. **Installing an expired or suspect cell asks first, and nothing steers toward it.** Today an install asks only when it displaces another cell, and its confirm is gold. When the cell being installed is past its expiry or marked suspect, the install always opens a confirmation, whether or not it displaces a cell. The dialog shows the cell's own lines from the wording module in their severity: the expiry message's headline and action line when it is expired, the suspect note with the diver's reason when it is suspect, and the displaced-cell sentence when that applies. It is the irreversible form: no gold button, a neutral confirm, focus on Cancel. Gold marks the primary action, and this app does not recommend putting such a cell in service. The app still records and does not block. An install of a cell that is neither keeps today's behavior. Which installs ask, and in which form, is a pure tested function in `cellActions.ts`. Browser test: installing an expired spare shows the alert line, no gold button, and focus on Cancel, and confirming installs it.
2. **A reason dialog names the right record.** The hint under the reason field says "Saved in the run record exactly as written." In the two cell dialogs (mark suspect, retire) that is wrong. `ReasonDialog` takes that sentence from its caller, with today's words as the default; the cell dialogs say "Saved in the cell's history exactly as written."
3. **A refusal in the cell form shows the caution flag.** The refusal renders as bare text under the dashed violet frame. Use `InlineFlag` in the caution tone, as Settings and first run do, so the state has its icon and its word as well as its frame.
4. **A change of unit generation in Settings asks first.** The choice writes on one tap, and the generation selects the list content. Choosing the other generation opens the ordinary confirmation, and the control shows the stored generation until the diver confirms. Words: title "Use the first generation lists?" (or second); body "Lists you start from now on are the first generation lists. Runs already started keep theirs. Choose the generation of the unit you dive."; confirm "Use the first generation lists". The pressure unit keeps writing on one tap, because its unit shows beside every pressure field as the value is typed. Browser test: the stored generation does not change until the confirmation.
5. **No fallback unit.** `StepFocus.tsx` passes `settings?.pressureUnit ?? "bar"`. As with the generation, no screen assumes a unit: first run guarantees the record, and with none the runner renders nothing.
6. **A cell card's name carries its state.** The card's `aria-label` replaces its content for a screen reader, so the status, the expiry headline, and the suspect mark are never announced. Let the content name the button. Browser test: the accessible name of an expired, suspect spare holds its status, its expiry headline, and the suspect mark.
7. **Readings at phone width.** The readings table scrolls sideways at 375 wide, which puts the air and oxygen readings behind a scroll. Under 600 px each reading is a stacked block: when and list, then position, air, oxygen, and the check. No sideways scroll. Pass B's tables take the same pattern.
8. **A file that cannot be read.** Reading the chosen file can fail, and the panel then stays on "Reading the file" with its button disabled. Show the refused state with "The file could not be read." and the line that nothing changed.
9. **Pin the not-an-export reason.** `importOutcome.ts` matches a storage problem by its literal text. Add a test that passes an object that is not an export through storage's `parseExport` and feeds the error to `importView`, so a change of that text fails a test instead of changing the message without notice.
10. **What the last-export time means.** The app records when it made the file. It cannot see whether the browser saved it or whether it still exists. Add one line under the fact: "The time this app made the file. It cannot tell whether the file was saved or is still there."
11. **Field width on wide screens.** At 1440 wide the text fields and the two-option choices in Settings stretch across the whole column. Cap them at a readable width, as the number fields already are.

Note for Pass B: the delete-cell confirmation says Status shows a deleted cell's readings by position. Pass B makes that true, and its test list already covers it.

### From the wording review: what the screens show

The independent wording review changed three things the screens render. Item 1 is built (commit 37209dd); items 2 and 3 are built in the commit after c3b3f66.

1. **A timed step is run again after a gap** (after the engine brief's Part 6). `reverificationKind(definition, stepId)` says `"confirm"` or `"run-again"`. For `"run-again"` the recheck panel offers no confirm: its one action is the reopen, through the existing reason dialog, labeled "Reopen step 25 to run it again" with the step's own number. The step's `reverify` text and the count stay. A reopened step is pending with no timer and no values, so the diver runs it again from the start. `RESUME.recheckBody` becomes "Confirm each step again, or reopen it to redo it. A step with a timer is reopened and run again. Confirming records a confirmation only: what was recorded stays as it was." The list of steps shows the same state for both kinds. Browser test: after a gap past Assembly step 25, the panel offers no confirm for steps 24 and 25, reopening one returns it to the runner with its timer not started, and the run cannot finish until each is completed again.
2. **Added fields are marked** (after the content brief's Part 6). A field the official item has no blank for carries `origin: "app"`. Render the content's exported mark beside the field's label in the step card, the list of steps, the summary, and the build sheet. For a step where every field is added, render the content's one sentence once instead of a mark on each field. No screen writes its own mark words.
3. **The causes title comes from the message module** (after the content brief's Part 6). Take the title above a flag's causes from the cell message module, and delete `SUMMARY.causes`.

### Pass B: Status and History

**Status.** The dashboard: what the records show over time, from `src/engine/stats/`. It reports and never judges.

- Cells: for each position, the cell's serial, time in service, expiry, and its latest air and oxygen readings as typed. Charts of the air reading, the oxygen reading, and the oxygen-to-air ratio over time, one line per cell, with the expected ratio and the threshold band from `documentation/cells.md` on the ratio chart. A line follows the cell, not the position. Any cell, retired ones included, opens to its full history as a chart and a table.
- Electronics: external and internal battery voltage over time, with the manufacturer's minimum drawn where the content gives one.
- Gas: oxygen cylinder pressure at each build and after each dive, the leak-down start and end pressures, and the analyzed mixes.
- Scrubber: the kind and the minutes entered at the latest build, and the dive time logged since. No limit and no time remaining in this phase.
- Activity: builds, preflights, and post-dive runs completed, dives and total dive time, time since the last build, and for recent builds the counts of skipped steps, timers finished early, and out-of-range values.
- A range control: 30 days, 90 days, 1 year, all. Every chart has a table view. Every value appears as typed; pressures entered in different units are converted only to place points on one axis, and the table shows what was entered.
- A diver who has registered no cells still gets the charts, one line per position.
- Any standing note or caption beside a chart comes from `src/engine/stats/messages.ts` or `src/engine/cells/messages.ts`. Do not write interpretive text about readings in the screen code.
- Empty states say what will appear and which list records it.

**History.** Runs, newest first, with list, date, status, and counts of skipped steps, overrides, and flags. A run opens as a build sheet: header, each step with its official number, wording, recorded values, times, timer records, notes, acknowledgements, and anomalies. It prints cleanly on one or two pages with a print stylesheet. A run can be deleted after a confirmation.

The build sheet is a record, and it must not read as a certificate. It carries the diver's name and the unit serial when Settings holds them, the list's official document and revision, and one line saying that it records what the diver entered in an unofficial app and states nothing about whether the unit is fit to dive. That line lives in `words.ts` and goes on the owner's proofread list. A run made with a list version this build does not hold shows the words from Part 1 review finding 4, and can still be deleted.

Tests for pass B, in the browser:

- Status charts a cell's air reading, oxygen reading, and ratio across two builds, with the values as typed in the table view, and keeps the cell's line after it moves to another position.
- A diver with no cells gets one line per position. After a cell is deleted, its readings stay on Status by position.
- The range control changes what the charts and tables hold.
- History lists runs newest first with their counts. A run opens as a build sheet whose values match what was typed, character for character.
- The print stylesheet: the build sheet at print media has no navigation, no buttons, and no dark surfaces.
- Delete a run from History: no gold button, focus on Cancel, and the run is gone from History, Status, and Today after a reload.
- No screen in the app holds a verdict word. Extend the gallery's check to the built screens.

### Carried from the review of Pass B

Built in the commit after c3b3f66, with the run details (the run header written at start, edited in the runner while the run is active, and read by the summary, History, and the build sheet) and the lead's three follow-ups: the chart legend label from the caller, typed text in the text font, and the race in the browser helper `completeActive`.

Pass B, the eleven findings from Pass A, and the run-again recheck are reviewed and committed. Do these next, with items 2 and 3 of "From the wording review" above. Each is a rule the lead decided; new words live in `words.ts` and go on the owner's proofread list.

1. **A chart's flag words come from the wording modules.** `LineChart` writes "Out of range" in its readout and table, and "outside expected range" in a point's accessible name, for every flagged point. On the oxygen-to-air ratio chart a point is flagged by its run's cell check. The between-cell check can flag a cell whose ratio sits inside the band, so those words can be false there, and a cell flag says "possible". The primitive takes a flagged point's words from its caller. The millivolt, battery, and pressure charts pass the range module's short line for the flag; the ratio chart passes the cell message module's words for the flag that marked the point. Browser test: a ratio point flagged only by the between-cell check, inside the band, does not read "Out of range".
2. **The printed sheet carries the unofficial notice.** The build sheet leaves the app on paper, to instructors, charters, and logbooks. Show the shell's unofficial notice on the sheet, under the record line, on screen and in print, with the notice's existing words.
3. **Time in service is in days.** "In service for 0 s" reads as a timer. Show whole days, and "Less than a day" under one day.
4. **The run-delete confirmation names every place.** A deleted run's readings also leave each cell's page. The second body line becomes "Status, History, Today, and each cell's page stop showing it."
5. **The readout covers the top axis label.** At 375 wide the ratio chart's readout sits over its top tick, and at 1440 the air chart's readout sits over its top tick. Keep the top tick clear of the readout.

### Carried from the second wording review

Start after the safety designer's Part 8 of the content brief and the implementer's B1 and B3 engine work land, since both change strings and steps your browser tests check.

1. **M3, the check column on a cell's page.** `src/app/cells/Cells.tsx` shows a bare "Flagged" or "No flag" badge per run (`CELLS.flagged`, `CELLS.noFlag`). A clean result always carries its reach, so the column shows the governed result headline from `describeLinearityResult` (for example "No flag up to 1.0 bar"), and a flagged run shows its flag headline. A reading the run could not measure keeps the "Not checked" caution it shows today (`POSITION_NOT_CHECKED` from the cell wording module). Delete the two words once nothing uses them.
2. **M7, the ratio chart's band on Status.** Check how the chart treats a run made with weaker oxygen: the band and reference line are for pure oxygen, so such a point sits outside the band by design. Show the captions the safety designer writes for this, and add a browser test with one run at 70% oxygen.
3. **B2, sorb recorded as used.** Show the safety designer's new alert where Part 8 specifies (at least the step card of Assembly step 8, the summary, and the build sheet), with its severity from the wording module. Add a browser test.
4. **B7, cell expiry on the printed date.** After the implementer's change, check every expiry badge and date on Cells, Status, Today, and the cell form, and recapture them.
5. **Strings changed by Part 8.** Update every browser test and screenshot that quotes a changed string, and recapture the affected screens at the three sizes.
6. **B3, calibration after a gap.** After the implementer's Part 7 of the engine brief lands: (a) after a gap, the recheck card offers Survival's calibration step only a redo (reopen it and run it again), never a confirmation, and shows the step's `reverify` text; (b) reopening Assembly step 13 or 14 shows steps 13 to 15 back at pending together; (c) completing a later step of that sequence while an earlier one is pending shows the engine's new rejection in the caution treatment, naming the earlier step. Its words go in `src/app/words.ts` for the safety review. Add a browser test for each.

## Documentation

`documentation/flows.md`: each screen, what it reads and writes, and the day flow.

## Screens for sign-off

Capture every screen at 375 by 812, 768 by 1024, and 1440 by 1024 into the git-ignored `private/screens/` directory, with a short index of what each shows.

## Acceptance

```bash
npm run check
npm run check:deploy
npm run test:ui
```

No em dashes or en dashes. Report what you changed, what you ran, the screenshot paths, what you could not verify, and every assumption.
