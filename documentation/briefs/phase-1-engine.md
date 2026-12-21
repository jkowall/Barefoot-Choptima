# Brief: run engine, cell math, and local storage (phase 1)

**Role:** implementer (Opus 5.5, high). **Status:** open. Three parts, done in order; part 2 needs `documentation/cells.md` and the checklist content to exist.

## Outcome

The rules in `documentation/engine.md` and `documentation/cells.md` exist as pure, tested TypeScript, runs, cells, and settings persist locally in IndexedDB, and the Status dashboard has the series and counts it shows.

## Read first

`AGENTS.md`, `documentation/engine.md`, `src/checklists/types.ts`, `src/engine/types.ts`, `src/engine/cells/types.ts`. For part 2 also `documentation/cells.md` and `src/engine/cells/messages.ts`.

## Owned paths

- `src/engine/**` except `types.ts`, `cells/types.ts`, `cells/messages.ts`, `cells/messages.test.ts`, `stats/messages.ts`, `stats/messages.test.ts`
- `src/storage/**`
- `documentation/storage.md`

## Do not touch

`src/checklists/**` (read only), `src/styles/**`, `src/ui/**`, `src/App.tsx`, `package.json`, configuration, and the contract files above. If a contract or a spec rule is wrong, ambiguous, or cannot be implemented as written, stop and report the exact change needed. Do not work around it.

## Part 1: engine core

All pure. No React, DOM, storage, `Date.now()`, or `Math.random()` inside these modules: time, ids, and randomness are parameters.

- `hlc.ts`: `nextHlc`, `observeHlc`, parsing, per section 2.
- `ids.ts`: UUIDv7 from a millisecond time and injected random bytes, plus a device id generator.
- `values.ts`: `parseDecimal` and the condition, visibility, and applicability rules of section 6.
- `fold.ts`: `foldRun(events)` per sections 3 and 4.
- `commands.ts`: one function per command in section 5, each returning the event to append or a typed error. No function completes more than one step.
- `views.ts`: what screens need, derived from a definition and a state: ordered steps with status, the next step, progress counts, outstanding and stale steps, completed steps that no longer apply, steps awaiting re-verification, whether an ended run has open steps, the values a completion would record, expected-range flags for a set of values, timer status at a given instant, the idle gap, and the wording that applies to a step (text variants).
- `checkDefinition(definition, text)`: every content violation under rule 6.7.

Tests, in the same directory:

- Every numbered rule in sections 3 to 8 has at least one test that names it.
- Property tests with `fast-check`: any permutation and any duplication of an event set folds to a deeply equal state; a fold of the union of two devices' logs equals the fold in either merge order.
- The same scenarios against small synthetic definitions kept in a test helper, so part 1 does not wait for the real content: timed steps, an early finish with an override, a reopened and corrected step, a skipped step, a scoped run, the stale rule, and a resume with re-verification.
- A test that the public API exports no function that completes more than one step.
- `parseDecimal` accepts and rejects exactly what section 6 says, and no stored value is ever rewritten (entering "11.50" stores "11.50").

## Part 2: cells and storage

First, the fixes from the lead's review of part 1, each with tests that cite the rule:

- Rule 5.13: `RunState.lastHlc` (set by the fold) and the `stamp-not-later` rejection in every command on an existing run.
- Rule 5.4: `completeStep` rejects a `skipped` step with `not-pending`; it must be reopened first.
- Rule 3.2: anomaly `conflicting-id` when two different events share an id.
- Rule 6.7: `checkDefinition` reports an expected range on a pressure field; a step with no text; a field or a choice option with no label; a marked step with no `reverify` text; a timed step with no `timerLabel`; and a `reverifyUntil` that sits on an unmarked step or does not name a later step of the same checklist.
- Rule 8.4: `stepsToReverify` leaves out a step whose `reverifyUntil` step does not apply or is no longer `pending`.
- Rules 4.3, 5.15, and 6.8: `completeRun` and `abandonRun` record the cell check thresholds, the fold keeps them on the run, and one function in `src/engine/cells/readings.ts` returns the thresholds a run's check uses: the recorded pair for an ended run, otherwise the pair the caller passes. Every place that computes a run's check goes through it. `LinearityThresholds` now lives in `src/engine/types.ts` and `src/engine/cells/types.ts` re-exports it.

For rules 5.13 and 3.2 you may edit `src/engine/types.ts`, and only to add `lastHlc: Hlc` to `RunState` and `"conflicting-id"` to `FoldAnomaly["reason"]`. The other contracts are final: `src/checklists/types.ts` and `src/engine/cells/types.ts` changed after part 1 (optional cell ids, flags by position, `notMeasured`, `thresholds`, and `resolution` on the linearity result, `reverifyUntil`, `reverify`, `timerLabel`), so read them again.

The safety designer is revising the content and the cell wording at the same time (`src/checklists/**`, `src/engine/cells/messages.ts`, `src/engine/stats/messages.ts`, `documentation/cells.md`). Until that lands, `checkDefinition` on the shipped checklists reports missing `reverify` texts and timer labels. Write the test that expects no violations, leave it failing for that reason only, and say so in the report.

Against the real content first: a full Assembly run for each generation driven through the commands, including the three timed steps, and `checkDefinition` on every checklist in the registry.

Cells, in `src/engine/cells/`, all pure:

- `fold.ts`: cell state from cell events in canonical order. Installing a cell at a position displaces the cell that held it, which becomes a spare. A retired cell stays retired.
- `expiry.ts`, `dateCode.ts`, `linearity.ts`: exactly as `documentation/cells.md` specifies, including its edge cases. Copy its numeric test vectors into tests.
- `readings.ts`: the cell readings in a folded run (fields with the `cell-mv` role, with the cell id recorded with each value when a cell was registered in that position, and without one otherwise), and the input to the linearity check for a run, including the analyzed oxygen percentage found by role, as typed.
- The linearity check works with no registered cells: readings pair by position when both carry the same cell id or neither carries one.

Storage, in `src/storage/`:

- IndexedDB through a small internal promise wrapper. No runtime dependency. Schema version 1 with a migration hook: stores for run records, run events (indexed by run), cell records, cell events (indexed by cell), settings, step drafts (what the diver has typed but not completed), and device metadata (device id, last clock stamp).
- A repository API the app calls: append and list events, read and write records, list runs with a summary (kind, generation, started, status, progress) kept in step with the log, drafts, settings, the device id, and a clock that never goes backwards across reloads.
- Every record is validated when read and when imported: shape, ids (UUIDv7), stamps (`parseHlc`), and instants (`isInstant`). A malformed or newer-version record produces a typed error the app can show; it is never dropped, repaired, or overwritten silently. Follow the codec pattern in the sibling Barefoot Planner repository's `src/storage/`.
- The clock: every new stamp comes from `nextHlc` on the last stamp this device issued or observed, and importing or merging events calls `observeHlc` on the highest stamp seen, so rule 5.13 always holds.
- Appending an event twice is harmless (same id, one record).
- Export: one versioned JSON document of everything, and CSV of runs (one row per recorded value, values exactly as typed). Import of that JSON merges by the rules of the engine (events by id, records last write wins).
- Tests with `fake-indexeddb`, including a reload in the middle of a run and an import into a store that already holds part of the data.
- `documentation/storage.md`: stores, keys, versioning, export format, and what local storage is not (it is not a backup).

## Part 3: statistics

For the Status dashboard, in `src/engine/stats/`, all pure. The input is the diver's runs (each a folded `RunState` with its `ChecklistDefinition`) and the cell records and states. Deleted runs are left out. Values from abandoned runs are real observations: they are included, and each point says which run it came from so the screen can mark it.

- `series.ts`: the values recorded under a field role across runs, oldest first. Each point carries the instant the step was completed, the run id, the value exactly as typed with its unit, the parsed number for the chart position, and the cell id when there is one. For pressure roles a second function gives chart positions in one unit (1 bar = 14.5037738 psi); the typed value and its unit stay on the point.
- `cells.ts`: for one cell, one point per run that recorded it: the air reading, the oxygen reading, the ratio when the two pair under `documentation/cells.md`, the oxygen fraction and the thresholds that run's check used (rule 6.8), the kinds of flag that check raised for this cell, and the position the cell sat in. It follows the cell by id through every position it held. Readings recorded with no registered cell form one series per position instead, so a diver who has entered no cells still sees charts.
- `activity.ts`: runs by list and status, the latest completed run of each list, the number of dives and the total dive minutes from Post Dive, and per run the counts of skipped steps, timers finished early, and values outside their expected range.
- `scrubber.ts`: the scrubber kind and the minutes entered at the latest completed build, and the dive minutes logged since that build ended. Facts only: no limit, no time remaining, no judgment.

Nothing in this module produces a verdict, a threshold, or a projection; drift estimates are phase 2. Tests build their runs through the engine commands and include a cell that moved between positions, entries in both bar and psi, an abandoned run, and a run made under each generation.

## Part 4: follow-up after the lead's review

Parts 2 and 3 are reviewed. The cell math, the fold, the statistics, and the storage layer match their specifications. These items remain. The first three are defects in what the specification asked for, so they are the lead's, not yours.

1. **A deleted run must be gone.** Today a deleted run keeps its events, `exportAll` exports them, and `exportRunsCsv` prints its values. `documentation/engine.md` rule 1.3 now says what deleting means. Implement it:
   - One repository operation deletes a run: it writes the tombstone and removes the run's events and drafts in one transaction. The same for a cell record and its cell events.
   - A tombstone is final: `putLatestIn` never replaces a deleted record with one that is not deleted, whatever the stamps.
   - `appendEvent`, `appendCellEvent`, and `importAll` do not store an event whose run or cell is deleted. The import report counts them (`eventsSkippedDeleted`). Importing a tombstone for a run this device holds removes that run's events and drafts.
   - `exportAll` carries tombstones and no event or draft of a deleted run. `exportRunsCsv` has no row for one.
   - Tests: delete then export (both formats) shows nothing of the run but its tombstone; an older export imported after a delete does not bring the run back; a tombstone imported onto a device that holds the run removes it; a later non-deleted record does not undo a tombstone.
2. **A CSV cell must not run as a formula.** A text value, or any field of a crafted import, can start with `=`, `+`, `-`, `@`, a tab, or a carriage return, and a spreadsheet runs it. In the CSV only: a cell that starts with one of those and does not parse as a plain decimal (`parseDecimal`) gets a leading apostrophe. A number as typed, a negative one included, is never changed. Apply it to every cell, not only the value column. `documentation/storage.md` says so, and says the JSON export is the exact record. Tests for each leading character, for a negative number, and for a crafted step id.
3. **An import must not push the clock into the far future.** `observeHlc` follows any stamp, so one bad document (a device whose date was wrong, or a crafted file) moves this device's clock years ahead for good, up to the point where no stamp can be issued and no step can be recorded. `importAll` rejects a document that holds a stamp more than 24 hours ahead of this device's clock, as `invalid-import`, naming the stamp, before anything is written. Export the tolerance as a constant. Tests on both sides of the limit.
4. **Rule 6.7, added steps.** `checkDefinition` reports a step whose `origin` is `app` when it has an official number or its text has no `originNote`. Two new violation codes, with tests. The types are in `src/checklists/types.ts`.
5. **A displaced cell's history.** When an install takes another cell out of its position, that cell's history gains a `cell.removed` entry at the install's instant with `displacedBy` set to the installed cell's id (new optional field on `CellHistoryEntry`). Today it becomes a spare with nothing in its history to say why.
6. **Day numbers.** `dayNumber` uses `Date.UTC`, which maps years 0 to 99 onto 1900 to 1999. Use plain calendar arithmetic, so the function is exact for every year the date pattern accepts.
7. **`documentation/storage.md`.** Say what happens to keys the codec does not know: they are kept as they are, so an event's content is the same on every device, and whether to reject them is decided with sync. Say that an id shared by two different cell events is settled the way the run fold settles it and is not reported yet.

Decided, no change needed: thresholds are required in the command input; import is all or nothing; no default settings are stored; a retired cell stays retired; points from active and abandoned runs carry their run's status.

## Part 5: after Part 4

Part 4 is reviewed and committed. Your reading of rule 1.3 was right, and the rule now says it: a tombstone wins in both directions. Three items remain: two from questions Part 4 raised, and one the first screens raised.

1. **An import with a time ahead of this device's clock must stay recoverable.** Part 4 refuses any document holding a stamp more than 24 hours ahead. That protects the clock. It also strands a diver whose device had the wrong date when the records were made, because their own export can then never be restored, and it blocks a device whose own clock is behind. Keep the default and add a deliberate way through:
   - `importAll(document, options?)`, with `options.allowFutureStamps`.
   - Let *ahead* be the highest stamp's time minus this device's wall clock. Up to `IMPORT_CLOCK_TOLERANCE_MS` (24 hours): imported as today. Past it and up to a new `IMPORT_CLOCK_LIMIT_MS` (10 years): refused unless `allowFutureStamps` is true. Past the limit: always refused. No real device date is that far off, and a stamp near the clock's maximum would leave it unable to issue stamps.
   - The refusal is its own error, not `invalid-import`, so a screen can tell it apart and offer the way through: `{ code: "future-stamps", latestMs, count, overridable }`, with nothing written.
   - An import that goes through with the option reports how many stamps were ahead (`futureStampsAccepted`). The clock observes the highest stamp, as today.
   - Tests: the three bands at their exact edges; the option changes nothing past the limit; a refused import writes nothing and leaves the clock unchanged; an accepted one moves the clock, and the next stamp is later than every imported stamp.
   - `documentation/storage.md`: the three bands, why the limit exists, and what follows an accepted import (this device stamps new records after that time until the real time passes it).
2. **Readings of a deleted cell must not vanish from the statistics.** Deleting a cell removes its record and its events. The readings it took stay in their runs, because a run's events never change, and they still carry its id. Today no series selects them: the cell is gone, and `positionSeries` takes only readings with no cell id. Give `positionSeries` the set of cell ids that exist, and have it also take readings whose cell id is not in that set. Such a point carries no `cellId`, like any other position point. Pairing inside a run is unchanged: it still goes by the ids the run recorded. Say in `recordedCellIds` that an id it returns can belong to a deleted cell. Tests: a run read with a cell whose id is not in the set appears in its position's series with the values as typed; with the id in the set the result is what it is today.
3. **Settings the screens need.** The first screens had nowhere to store five things, so they hard-code them. Add them to `Settings` in `src/storage/types.ts`, every one optional, so a record written before this change still reads and the app keeps compiling while its screens catch up. No default is stored: export the defaults as constants and let readers apply them.
   - `diverName` and `unitSerial`: text as typed, trimmed of surrounding space, at most 80 and 40 characters. They go on the printed build sheet. They are personal data: they stay on this device and in the diver's own exports, and `documentation/storage.md` says so.
   - `staleBuildThresholdSeconds`: a whole number from 3,600 (1 hour) to 604,800 (7 days). Default 86,400, exported as `DEFAULT_STALE_BUILD_SECONDS`.
   - `signals`: `{ sound: boolean; vibration: boolean }`. Default both true, exported.
   - `acknowledgement`: `{ at: Instant; noticeVersion: number }`, the diver's acceptance of the first-run notice. `noticeVersion` is a whole number of at least 1. The app decides which version is current.
   - The idle-gap threshold already exists. State its bounds where it is validated, 600 to 86,400 seconds, to match the screens.
   - The codec validates each field on import with the bounds above and names the field in the problem. A settings record with a field out of bounds is refused, as any other invalid record is. Both exports carry the fields; the CSV of runs does not change.
   - Settings stay last-write-wins by `updated` as a whole record. Say in `documentation/storage.md` that an older record winning would drop a field set on the other device, and that this is accepted for one diver on a few devices.
   - Tests: a record with none of the new fields round-trips unchanged; each field round-trips; each bound at its edge and one past it; unknown fields are still refused or kept as the codec does today (say which).

## Part 6: a timed step is run again after a gap, never confirmed

Part 5 is reviewed and committed. An independent wording review found that the texts shown for re-verification let a diver keep an earlier loop test or prebreathe on the diver's own account of the time between. No source gives a condition under which an earlier test still counts, so the app must not offer one. The lead's ruling, which the owner may overrule: after an idle gap, a step with a timer is reopened and run again. The content's texts already say so (content brief, Part 6). This part makes the engine hold the rule, so no screen and no other client can confirm such a step.

The event model does not change: no event type is added, removed, or reshaped.

1. **The view.** In `stepsToReverify`, a step that has a `timer` in the definition stays listed until it is completed again after the latest resume. Its `reverifiedHlc` is ignored. A `step.reverified` event for such a step, from an older build, an import, or another device, therefore never clears it, and every device computes the same list from the same events in any order.
2. **The command.** `reverifyStep` on a listed step that has a timer is rejected with a new error, `{ code: "must-run-again", stepId }`. For every other listed step it behaves as today. `reopenStep` on a listed step works as today and removes it from the list; it is not blocked by outstanding re-verification, and a test holds that.
3. **A view for the screen.** Export `reverificationKind(definition, stepId)`, returning `"confirm"` or `"run-again"`, so a screen never derives the rule from the definition itself.
4. **`documentation/engine.md`, section 8.** Rule 4 says that a timed step ignores a re-verification. Rule 5 names the new error. Rule 6 says why: a timed test shows what held when it ran, and only running it again shows what holds now.
5. **Tests.** A timed step completed before a resume is listed; `reverifyStep` on it fails with `must-run-again`; a forged `step.reverified` event for it leaves it listed; reopening it removes it; completing it again after the resume keeps it off the list; the commands that outstanding re-verification blocks are still blocked while it is listed. Extend the convergence property test with a `step.reverified` event on a timed step. An untimed listed step is confirmed as before.
6. **One line outside your paths.** `commandErrorText` in `src/app/words.ts` switches over every error code, so the build fails until it names the new one. Add the one case there, with these words and nothing else: "This step has a timer. Reopen it and run it again." (The screens later changed them to "After an idle gap this step is not confirmed again. Reopen it and run it again.", since Survival's calibration has no timer.) Change nothing else in `src/app/`. The screens take the new view in their own next part.

Run this part only when no other agent is editing `src/app/`: the lead dispatches it after the screen pass in progress is committed.

## Part 7: calibration after a gap, and the calibration sequence

The second independent wording review found that reopening Assembly step 14 alone can skip the oxygen flush of step 13, and that Survival's calibration step can be confirmed after a gap while keeping cell readings from before it. The safety designer's specification is `documentation/engine.md`, section 8, rules 4, 5, and 7, and the wording already says what the screens will show (`src/checklists/text/originalAssembly.ts` and `originalSurvival.ts`, the `reverify` texts). Build it from that specification. Where the specification and the code disagree, or the specification leaves a choice open, say so in your report rather than guess.

1. **Content flags.** `src/checklists/types.ts` gains the two declarations the specification names: an ordered calibration sequence for Assembly (`oxygen-flush`, `calibrate`, `cells-in-oxygen`, both generations) and `reverifyRequiresRedo` on Survival's `oxygen-flush-and-calibration` (both generations). The engine reads them from the content and hardcodes no step id. The manifest is append-only: this changes structure, so raise the Assembly and Survival structure versions again and append their hashes in `src/checklists/manifest.ts`, as `documentation/checklist-content.md` says. Text versions do not change.
2. **Re-verification.** `reverificationKind` returns `"run-again"` for a step marked `reverifyRequiresRedo`, so `reverifyStep` rejects it with `must-run-again` and `stepsToReverify` keeps it listed until it is reopened or completed again after the latest resume, whatever `step.reverified` events say (rules 4 and 5).
3. **The sequence.** `reopenStep` on `oxygen-flush` or `calibrate` returns every completed or skipped step of the sequence to `pending` in one `step.reopened` event that names the extra steps, so `foldRun` stays content-free and one event stays one change. `completeStep` on a later step of the sequence is rejected while an earlier one is `pending`, with a new rejection code that names the earlier step. Reopening `cells-in-oxygen` alone reopens only it.
4. **Storage.** The event codec in `src/storage/` accepts the new optional field on `step.reopened` and still rejects anything else unknown. An event without it, from an older build or an export, folds exactly as before.
5. **Tests.** Unit tests for each rule above, in both generations, including: a reopen of step 14 after a gap reopens 13 and 15 too; step 15 cannot complete before 14; Survival's step is never confirmed after a gap, even with a `step.reverified` event from another device; and the existing property tests (any order or duplication of events converges) cover runs that use the new field.
6. **Documents.** `documentation/engine.md` (correct the specification where the build differs, with the reason) and `documentation/storage.md` (the event shape).

Paths for this part: `src/engine/**` except the message modules and their tests named in Part 8, `src/storage/**`, `src/checklists/types.ts`, `src/checklists/assembly.ts`, `src/checklists/survival.ts`, `src/checklists/manifest.ts`, `src/checklists/content.test.ts`, `documentation/engine.md`, `documentation/storage.md`. Not yours: `src/checklists/text/**` and `src/checklists/notes/**` (wording), `src/app/**`, `src/ui/**`, `tests/ui/**` (the GUI agent shows the new rejection and the redo-only recheck next), and the Part 8 files.

Acceptance: `npx tsc --noEmit`, `npx eslint src/engine src/storage src/checklists`, and `npx vitest run src/engine src/storage src/checklists`, with no failure in your paths. Browser tests that quote changed strings are the GUI agent's; do not run Playwright.

## Part 8: the message tests and the alert wording pin, after the wording pass

The wording pass changed the cell, range, and statistics messages (`src/engine/cells/messages.ts`, `src/engine/rangeMessages.ts`, `src/engine/stats/messages.ts`) but could not touch their tests, so they quote the old strings (about 180 failures). The new wording is the owner's to proofread; your job is to make the tests check it, not to change it.

1. Update `src/engine/cells/messages.test.ts`, `src/engine/rangeMessages.test.ts`, and `src/engine/stats/messages.test.ts` to the new strings. Keep every behavioral assertion: severity from the message module, "possible" in every flag, the causes in order, the replace-before-diving line in every flag action, thresholds beside flags, no verdict word, and the check reach never overstated (a clean result reads "No flag up to 1.0 bar" only at 100% oxygen; check the rounded figure at 98.5%, 95%, and 70%). Where a test pinned behavior the wording pass changed on purpose (the reach rounding, the Survival range origin, the new range conditions), test the new behavior and say so in your report. Two of those changes are the owner's decisions of 20 December 2026: the causes title reads "Possible causes, in order to check", and the reach in a clean headline rounds down to a tenth of a bar, never up.
2. The alert wording pin does not yet cover the strings the wording pass added: `USED_SORB_ALERT`, the expiry basis with a label date (`describeExpiry` with its fourth argument), and the range wording with a condition and with `appliedFromAssembly`. Add them to the corpus in `src/engine/alertWording.test.ts` (`USED_SORB_ALERT` beside the marks it sits with in `src/checklists/text/sharedText.ts`), and add it to the list of what the alert wording covers in the header of `src/engine/alertWording.ts`. The pin is at version 3 after the wording pass (version 2 is the cell page's "Not checked"). Raise `ALERT_WORDING_VERSION` to 4 and append the new hash; the manifest is append-only, so no entry is edited.
3. If a string in a message module is wrong (a broken sentence, a dash, a verdict word, a value its sources do not state), report it with the line; do not edit the module.

Paths for this part: the four test files above and `src/engine/alertWording.ts`. Not yours: every other file, including the message modules themselves.

Acceptance: `npx tsc --noEmit`, `npx eslint src/engine`, and `npx vitest run src/engine/cells/messages.test.ts src/engine/rangeMessages.test.ts src/engine/stats/messages.test.ts src/engine/alertWording.test.ts`, all passing.

## Part 9: reopening calibration late, and Today after a dive

Two owner decisions of 20 December 2026, after the third independent wording review.

1. **Reopening calibration reopens the later steps too.** Assembly step 13 sets up the canister with the calibration caps, and step 17 puts the canister on the counterlungs, so calibrating again after step 17 takes the assembled unit apart. Today a reopening of step 13 or 14 returns only steps 13 to 15 to pending, and the later assembly, pressure tests and prebreathe stay recorded as done. From now on, reopening a step of the content's `redoSequence` other than its last also returns every completed or skipped step after the sequence's last step to pending, in list order, in the same one `step.reopened` event (`alsoReopened`). Declare it in the content, both generations, so the engine hardcodes no step id: an optional flag on `ChecklistDefinition` beside `redoSequence`, documented in `src/checklists/types.ts`. Reopening step 15, or any step outside the sequence, is unchanged. A step that does not apply or is still pending is left as it is. Confirming step 14 in the idle-gap recheck is unchanged: a confirmation reopens nothing. The reopen dialog names what comes back: change `RUNNER.reopenAlso` in `src/app/words.ts` (only that entry) so that, when later steps come back, it says how many and from which step on, instead of listing every label, and keep today's sentence when none do. The runner then takes the steps in list order as it already does.
   - **Follow-up from the pull request's review (20 December 2026):** the same reopening also names the pending steps of the sequence and after it, so a timer running on one stops and readings typed for one before the reopening are spent (`documentation/engine.md`, section 8, rule 7; `documentation/storage.md`). After a gap, a reopening from the recheck puts the earliest reopened step in focus.
2. **No Preflight shortcut right after a dive.** After the after-dive items on a build that is not stale, `suggestNext` offers Assembly and the end-of-day items beside the suggested Survival, not Preflight. Its reason line is unchanged. Update the table in the function's comment.

Tests: unit tests in both generations (a reopening of step 14 with steps 16 to 28 done returns them all to pending in one event; a reopening with only steps up to 15 done returns 13 and 15 to pending and names the later steps, which stay pending; step 15 reopens alone; a confirmation in the recheck reopens nothing; folding an older event without the later steps gives the same state as before), the suggestion table, the preview of what a reopening returns, and the browser tests that assert the reopen dialog or the after-dive alternatives.

Documents: `documentation/engine.md` (section 8, rule 7, and wherever the sequence is described), `documentation/checklist-content.md` (the Assembly structure versions and a decision entry for this rule), and `documentation/flows.md` (the reopen dialog and the suggestion table).

Paths for this part: `src/checklists/types.ts`, `src/checklists/assembly.ts`, `src/checklists/manifest.ts`, `src/checklists/content.test.ts`, `src/checklists/manifest.test.ts`, `src/engine/**` except the message modules (`cells/messages.ts`, `rangeMessages.ts`, `stats/messages.ts`), their tests and `alertWording.*`, `src/storage/**`, `src/app/suggest.ts`, `src/app/suggest.test.ts`, `src/app/runner/**`, `src/app/words.ts` (only `RUNNER.reopenAlso`), `tests/ui/**`, and the three documents above. Not yours: `src/checklists/text/**`, `src/checklists/notes/**`, the message modules, every other entry in `src/app/words.ts`, the user guide, `AGENTS.md`.

Acceptance: `npx tsc --noEmit`, `npx eslint src`, `npx vitest run`, and `npx playwright test` for the browser specs you change, all passing.

## Acceptance

```bash
npm run check
```

While another agent is editing files outside the owned paths, `npm run check` can fail there. Then run `npx tsc --noEmit`, `npx vitest run src/engine src/storage`, and `npx eslint src/engine src/storage`, and report any failure outside the owned paths without fixing it.

No em dashes or en dashes. Report what you changed, what you ran, what you could not verify, every assumption, and every place a spec rule was unclear.
