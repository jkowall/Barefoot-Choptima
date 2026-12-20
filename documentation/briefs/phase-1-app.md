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

1. All run changes go through engine commands. The app never builds events itself and never completes more than one step per action.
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
13. Deleting a run or a cell removes it from this device for good, through the repository's delete operation. The confirmation says so in those words: the recorded values are removed and this cannot be undone. Nothing of a deleted run appears in History, Status, or an export. A deleted cell's record and history are removed; the readings it took stay in their runs, the confirmation says that too, and Status shows them by position.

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
- What is due: in-service and spare cells that are expired or close to expiry, cells marked suspect, and in-service cells with no dates. A retired cell is never due.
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

## Part 2: cells, Status, history, settings, and export

**Cells.** The four positions with the cell in each, spares, and retired cells. Add and edit a cell (serial, type, manufacture month, label date, date unpackaged); typing a serial offers the manufacture month from its date code as a suggestion to confirm against the label. Install at a position, remove, mark suspect with a reason, clear, retire with a reason. Each cell shows its expiry and which clock set it, its history, its readings exactly as typed, and the latest cell check with the standing note about what a surface check cannot show. The checklists work with no cells entered; readings are then recorded without a cell.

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

**Settings.** Unit generation, pressure unit, diver name and unit serial, the idle-gap threshold (10 minutes to 24 hours, default 30 minutes) and the stale-build threshold (1 hour to 7 days, default 24 hours), each labeled as the diver's own choice because no published validity window exists, the two cell check thresholds with their defaults and sources, sound and vibration, export of everything as JSON, export of runs as CSV, import of a JSON export, whether the browser has granted persistent storage, and About: version, the unofficial notice, the license, and project links. Changing the unit generation affects new runs only.

**Import.** An import is all or nothing, and the screen shows the counts the repository reports. When the file holds a time more than 24 hours ahead of this device's clock, the repository refuses it. The screen says so, shows the latest time in the file, and tells the diver to check the date and time on this device first. Where the repository reports that the refusal can be overridden, the screen offers that behind a confirmation that says what follows: this device stamps new records after that time until the real time passes it.

Tests for part 2: add four cells, run two builds where one cell reads 6% low in oxygen, and see the outlier flag with its threshold; Status charts that cell's readings with the values as typed, and keeps its line after it moves to another position; a cell inside 30 days of expiry appears on Today; the build sheet shows values exactly as typed; export, clear the browser storage, import, and find the same runs and cells.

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
