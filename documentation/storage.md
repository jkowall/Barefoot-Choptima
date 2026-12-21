# Local storage

Runs, cells, drafts, and settings are kept on the device in IndexedDB, through the repository in `src/storage/`. The engine stays pure: storage injects the wall clock and random bytes, and the engine's rules decide how data merges.

**Local storage is not a backup.** Clearing site data, uninstalling the app, a browser's storage eviction, or losing the device removes everything stored here. The JSON export is the only copy the diver can keep elsewhere until sync arrives in phase 3.

## Database

- Name `barefoot-choptima`, schema version 2. Version 2 adds the `reminders` store; a version 1 database is upgraded in place and keeps every record. `src/storage/schema.ts` holds the stores and the migration list: entry `n` upgrades version `n` to `n + 1` inside the version-change transaction, and existing entries never change.
- A database created by a newer app version opens with the typed error `newer-database`; nothing is read or changed.
- Another tab that upgrades the schema makes this connection close, so the upgrade is never blocked by a stale tab.

| Store | Key | Index | Holds |
| --- | --- | --- | --- |
| `runRecords` | run id | | `RunRecord`: the mutable run header and tombstone |
| `runEvents` | event id | `runId` | `RunEvent`: the append-only run log |
| `cellRecords` | cell id | | `CellRecord`: the mutable facts about a cell |
| `cellEvents` | event id | `cellId` | `CellEvent`: the append-only cell log |
| `settings` | `"settings"` | | `Settings`: the diver's settings (see Settings below) |
| `drafts` | `[runId, stepId]` | `runId` | `StepDraft`: what the diver typed for a step but has not completed |
| `device` | `"device"` | | `DeviceMeta`: this installation's device id and the last clock stamp it issued or observed |
| `reminders` | reminder id | | `ReminderRecord`: a maintenance reminder the diver set ([Maintenance reminders](reminders.md)); last write wins by stamp, a tombstone final, with its title and notes emptied |

## Records and versioning

Every value is stored in an envelope `{ v, value }`. `v` is the record format version (1 in this build).

- Every record is validated when it is read and when it is imported (`src/storage/codec.ts`): its shape, its ids (UUIDv7), its stamps (`parseHlc`), its instants (`isInstant`), and a cell's dates. A cell date must be one the cell form and the expiry math accept (`parseCalendarDate`, `parseYearMonth`): a date that does not exist, such as `2026-02-30`, is refused, because the expiry math would ignore it and lose that expiry clock.
- A record that fails is reported as `invalid-record` with the store and every bad key. A record with a newer `v` is reported as `newer-record`. The read fails as a whole, so the app never shows a partial list as if it were complete. The record is never dropped, repaired, or overwritten: a write that would replace it fails with the same error.
- A `run.completed` or `run.abandoned` event may carry the cell check thresholds the run ended with (engine.md 5.15 and 6.8). They are stored, exported, and imported unchanged. Each must be a finite number above 0 and at most 1; a stored event with malformed thresholds is an `invalid-record` like any other.
- `writeDraft(draft, seenSpends)` with `seenSpends`, the ids of the events spending the step's typed values (its completions, and the reopenings that name it in `alsoReopened`) in the run's log as the tab held it when the values were typed, does not store the draft if the stored log holds such an event whose id is not on that list, checked in the same transaction: the step was completed or reset since, here, in another tab, or by an import, whatever that event's stamp. A draft's own stamp is taken when its queued write runs, which can be after such an event, and an imported event may carry an earlier stamp than the draft, so stamps alone cannot tell. Ids, not a count: a list that holds one event twice, or another event in the place of one, must not pass for the events stored. The result is `written: false`; the runner passes it for every draft, and when a write is not stored it clears the step's values from the screen, or shows the other tab's later draft that stands, says so, and reads the run again.
- An import does not store a draft from the file whose step the merged log spends by an event the file does not hold, compared by event id: the file's device had not seen it, so the draft was typed before it, whatever its stamp (an export older than a reset stored here, brought in again). A file may hold an event twice, so a count of the file's events would not tell.
- An import also spends a draft stored here before it when an event new to this device completes its step or names it in `alsoReopened`, whatever the stamps: no tab here had heard of that event. A draft the file brings for that step, judged against the merged events, takes its place.
- `appendEvent(event, basedOn)` with `basedOn`, the revision of the run's log that the event was built from (`RunRevision`: its latest stamp and its event count, or null for a run with no events), stores the event only if the stored log is still at that revision, checked in the same transaction as the write; the count catches an import that added an event stamped before the latest one; otherwise it stores nothing and returns `stale`. The app passes it for every command, so a command checked against a tab's copy of the run is never appended after another tab changed the run. Without `basedOn`, as for an import, nothing is checked.
- A `step.reopened` event may carry `alsoReopened`, the other steps the same reopening returned to pending (engine.md 4.5 and 8.7: Assembly's flush, calibration, and oxygen readings are reopened together, and with them every later completed or skipped step that applies, and every pending step in that range, so its timer stops and its drafts are spent). When present it must be a non-empty list of non-empty step ids, none repeated and none equal to the event's own `stepId`; any other form is an `invalid-record`, or `invalid-input` when handed to the repository. The engine writes the field only in that form and leaves it out when it would be empty. An event without it, from an older build or an export, is valid exactly as before and folds exactly as before. The field is stored, exported, and imported unchanged. A build from before the field would keep it as an unknown key (below) and fold the event as a reopening of its own step only; no such build has been released, as version 0.1.0, the first release, already writes and reads the field.
- A `step.completed`, `step.skipped`, `timer.started`, or `step.reverified` event may carry `knownResets`, the ids of the resets of its step that the run held where it was recorded, sorted (engine.md 4.13 and 5.16). The engine writes it for Assembly's step 13 and every later step, an empty list included. When present it must be a list of UUIDv7 ids with none repeated; any other form is an `invalid-record`, or `invalid-input` when handed to the repository. On another event type it is an unknown key (below). An event without it is valid, and version 0.1.0, which is released, wrote every such event without it. It applies while every reset of its step before it was made on its own device, by the device ids in the stamps, and is anomaly `reset-unknown` once another device's reset has named the step (engine.md 4.13), so a run 0.1.0 recorded on one device reads as 0.1.0 showed it. Storage adds the field to no stored or imported event. `resetsSeen`, the count that development builds wrote before `knownResets` replaced it, is an unknown key, kept and read by nothing. A `step.reverified` event may also carry `confirmedHlc`, the stamp of the completion it confirms (engine.md 5.17), which must be a clock stamp; version 0.1.0 wrote none. Both fields are stored, exported, and imported unchanged.
- Four more optional event fields say what the device held when it recorded the event (engine.md 5.17 and 7.6), and version 0.1.0 wrote none of them. `timerStartedHlc` on a `step.completed` event is the clock stamp of the timer start its `timer` records, and is invalid without a `timer`. `awaitingRecheck` on a `run.resumed` event is a list of step ids, which may be empty. `closedSteps` on a `run.completed` event and `dependedOn` on a `step.completed` event are each an object of clock stamps by step id. Each is stored, exported, and imported unchanged, and storage adds none to an event.
- A record handed to the repository that fails validation is rejected as `invalid-input`, with the problems listed, and nothing is written.
- Keys the codec does not know are kept as they are, in storage, in the export, and on import. The codec checks the keys it knows and copies nothing out, so an event's content, and its canonical JSON, is the same on every device that holds it. Sync keeps them too, and a field that changes what a record means comes with a new record format version ([Sync](sync.md), section 8).
- Every operation runs in one transaction. A failure aborts it, so nothing is left half written.

## Merging

- **Events** are keyed by id. Appending the same event again is harmless: one record, reported as `present`. An event whose id is already stored with different content is rejected as `conflicting-event` (engine.md 3.2), and the stored event is kept.
- **Cell events** follow the same storage rule. If two different cell events sharing an id still reach the cell fold (for example both in one list handed to it), the fold settles it the way the run fold does: the lower stamp is kept, then the lower canonical JSON. The cell fold does not report it yet, because `CellState` has no anomaly list.
- **Records** (run records, cell records, drafts, settings) merge last write wins by their `updated` stamp. A stored record with an equal or later stamp is kept. The exception is the tombstone, below.
- **Rule 8.7 across devices.** A merge keeps every event, and the fold applies them in stamp order. A completion, skip, timer start, or confirmation of Assembly's step 13 or a later step that its device recorded before it had seen a reopening of step 13 or 14 sorting before it is not applied (engine.md 4.13): the fold lists it as anomaly `reset-not-seen`, and the reopening is not undone. One that names a reopening the merged log lacks waits for it (`reset-missing`), and one without `knownResets`, which version 0.1.0 wrote, is not applied either after a reopening another device made (`reset-unknown`); after its own device's reopenings it is, since that device held them. Readings typed but not recorded are spent by such a reopening (Records and versioning, above).
- **Clashes.** A merge can also bring together events that no command would have issued against the merged log, such as a step completed on two devices or a run finished on one while the other reopened a step. The merge stores them all; engine.md rule 5.17 lists them, and the app shows such a run as unresolved and never counts it as a finished list. Storage decides nothing here.
- **Sync** merges by these rules too, with two differences: mutable records merge field by field, and a pulled version this device cannot apply is held and shown instead of failing the merge ([Sync](sync.md)). There is no sync client yet.

## Deleting

Deleting a run is the diver removing their own data, and it is the one case where events leave the device (engine.md 1.3).

- `deleteRun(runId)` writes the run's tombstone and removes the run's events and drafts in one transaction. The tombstone keeps the run id, a new stamp, and `deleted: true`; its header is emptied. Deleting a deleted run changes nothing.
- `deleteCell(cellId)` does the same for a cell: its tombstone, with serial, sensor type, notes, and dates emptied, and the removal of its cell events. Its installs go with them, so a cell that one of them took out of service is in service again; the delete confirmation names that cell (flows.md, Cells). Importing a cell's tombstone does the same with no confirmation. Sync will apply a pulled cell tombstone the same way, and will name each cell that went back in service ([Sync](sync.md), section 5). The readings the cell took stay in their runs with its id, because a run's events never change; the statistics show them in their position's series (`positionSeries` takes the set of cell ids that exist).
- A tombstone is final. A stored tombstone is never replaced by a record that is not deleted, whatever the stamps, and a tombstone replaces a record that is not deleted whatever the stamps, so every device that learns of it ends with the same record. Between two tombstones the later stamp wins.
- Writing or importing a tombstone for a run or cell this device holds removes its events (and a run's drafts) in the same transaction.
- An event of a deleted run or cell is not stored: `appendEvent` and `appendCellEvent` report `skipped-deleted`, and an import counts it. The app treats `skipped-deleted` as nothing recorded, never as a success; so is an edit of a cell whose stored record is a tombstone. A draft of a deleted run is not stored either.
- The tombstone itself stays, so the deletion reaches other devices and an older export cannot bring the run back.
- Run summaries (kind, generation, start, status, progress, open steps, anomaly count) are folded from the stored log each time runs are listed, so they cannot drift from it. Progress needs the content version the run started with; a run whose content this app does not hold is listed without it.

## The clock

- The device id is created once, from 16 random bytes, and kept in the `device` store.
- Every new stamp comes from `nextHlc` on the last stamp this device issued or observed, and that stamp is saved in the same transaction. The clock therefore never goes backwards across reloads, even when the wall clock does.
- Appending an event or writing a record with a later stamp, and importing, call `observeHlc` on the highest stamp seen. Every command then stamps after everything already stored, as engine.md 5.13 requires.
- Because the clock follows the highest stamp it observes, an import whose stamps are ahead of this device's wall clock moves the clock ahead for good. Imports are therefore taken in three bands, by how far the document's latest stamp is ahead of the wall clock:
  - **Up to 24 hours** (`IMPORT_CLOCK_TOLERANCE_MS`): imported as usual. Clocks on different devices drift and time zones are set wrong; a day covers that.
  - **Past 24 hours and up to 10 years** (`IMPORT_CLOCK_LIMIT_MS`, 10 years of 365.25 days): refused with `future-stamps` and `overridable: true`, and nothing is written. Importing again with `allowFutureStamps: true` goes through. This band keeps a diver's own export recoverable when the device that made it had the wrong date, or when this device's clock is behind.
  - **Past 10 years**: always refused, with `overridable: false`, whatever the option. No real device date is that far off, and a stamp near the clock's maximum (year 2286) would leave this device unable to issue a stamp, so no step could be recorded.
- After an import accepted with `allowFutureStamps`, the clock has observed the latest stamp. Until the real time passes it, this device stamps every new event and record just after that time, so new records sort after the imported ones. Their instants (`at`) still come from the wall clock. The report says how many stamps were ahead (`futureStampsAccepted`).
- `commandContext(threshold)` returns what a command needs in one call: the instant, a fresh stamp, a fresh UUIDv7, and the idle-gap threshold.

## Export

`exportAll()` returns one JSON document:

```json
{
  "format": "barefoot-choptima-export",
  "version": 2,
  "exportedAt": "2026-12-19T12:00:00.000Z",
  "sourceDeviceId": "k3j9...",
  "runRecords": [],
  "runEvents": [],
  "cellRecords": [],
  "cellEvents": [],
  "settings": {},
  "drafts": []
}
```

- **Version 2** holds the same lists as version 1. Its events may carry the fields that say what the state they were recorded against held (`knownResets`, `confirmedHlc`, `timerStartedHlc`, `awaitingRecheck`, `closedSteps`, `dependedOn`). Version 0.1.0 folds events without those rules, so it could take a build whose calibration was done again on another device for a finished one. It refuses a version 2 file as one from a newer version instead, and imports nothing from it. This build still reads version 1, whole.
- Records appear without their storage envelopes. `settings` is absent when none were saved.
- The JSON export is the exact record: every value as stored, nothing escaped or reformatted.
- A deleted run or cell appears only as its tombstone. None of its events, drafts, or values are exported.
- `sourceDeviceId` is for the record only. Importing never adopts it, so two devices never share an id.

`exportRunsCsv()` returns CSV (RFC 4180, CRLF line ends) with one row per recorded value, exactly as typed. Columns: `run_id`, `checklist_id`, `generation`, `run_status`, `run_started_at`, `step_id`, `official_number`, `completed_at`, `completion`, `field_id`, `role`, `value_kind`, `value`, `unit`, `cell_id`, `run_records`.

- Every completion in the log is exported. `completion` is `standing` for the completion that stands, `superseded` for one replaced by a reopen or a later completion, and `not-applied` for one the fold reported as an anomaly. Nothing in the record is hidden.
- `run_records` says whether the run's records count, by the rule the app uses (`runStanding`, engine.md 5.17): `clear`, `conflict`, `unchecked`, or `incomplete`. `run_status` and `completion` stay what the events say, so a `completed` run counts as a finished list only when its records are `clear`.
- `value` is the stored string: a number as typed (`09,0` stays `09,0`), a choice's option id, a text as typed, or `on`/`off` for a toggle.
- **Formula guard.** A spreadsheet runs a cell that starts with `=`, `+`, `-`, `@`, a tab, or a carriage return as a formula. In every cell of the CSV, not only `value`, such a cell gets a leading apostrophe, unless it parses as a plain decimal (`parseDecimal`): a number as typed, a negative one included, is never changed. This is the one place the CSV differs from the stored text; the JSON export is the exact record.
- Fields that hold a comma, a quote, a line break, or a leading or trailing space are quoted. Nothing else is changed, so a spreadsheet may still reformat a value when it opens the file.
- A deleted run has no row.
- `role` and `official_number` come from the content and are empty when this app does not hold the run's content version.

- `reminders` (added in phase 2) holds every reminder, tombstones included. A document without the key imports as having none, and an older build ignores the key. On import, reminders merge last write wins like cell records.
- A run record's header may hold `surfacePressure`, the surface pressure in millibar exactly as typed (at most 12 characters), added in phase 2 and optional, so an older record still reads.

## Import

`importAll(document)` merges an export by the rules above.

- The document is validated in full first. A malformed document or record is rejected as `invalid-import` with every problem listed. A newer version is rejected as `newer-import`. Two different events that share an id within the document are rejected as `conflicting-event`.
- Every stamp counts for the bands above: an event's `hlc`, and a record's, draft's, or settings' `updated`. A refused document gives `{ code: "future-stamps", latestMs, count, overridable }`, a different error from `invalid-import`, so a screen can offer the way through. `count` is the number of stamps more than 24 hours ahead.
- Records merge first, so a tombstone in the document takes effect before its run's events are considered. Events and drafts of a run or cell deleted here or in the document are not stored.
- A draft typed before a later completion of its step, or before a later `step.reopened` event that names its step in `alsoReopened` (engine.md rule 8.7: recalibrating takes the unit apart, so readings typed for a later step no longer describe it), in the events as merged, is spent. A reopening spends nothing for its own `stepId`, which was completed or skipped. For a completion: the completion recorded the values, and the runner deletes the draft then. Such a draft in the document is not stored, and one already stored for a run the document touches is removed, so an older export never brings back readings that reopening the step would offer again. A draft typed after the completion, once the step was reopened, is newer and is kept. `listDrafts` never returns a spent draft either, which also covers a crash between a completion and the deletion of its draft. The runner deletes drafts with `deleteSupersededDrafts(runId, stepIds)`, which reads the run's events in the same transaction and deletes only the drafts they spend, so a tab that learns of a completion late never deletes a draft typed after it; it returns the drafts that stay.
- The merge is all or nothing. A conflicting event, or an unreadable record already stored, aborts it and nothing is written.
- The report counts events added, events already present, events skipped because their run or cell is deleted, drafts skipped for the same reason, spent drafts not stored or removed (`draftsSuperseded`), records written, and records kept because the stored copy won the merge.
- After an import the clock has observed the highest stamp in the document.

## Settings

One record, keyed `"settings"`, last write wins by `updated` as a whole record. If the older of two records wins on a device, a field set only in the newer one is lost there; that is accepted for one diver on a few devices with imports. [Sync](sync.md) specifies a merge field by field, for this record and the other mutable records, which the sync client brings to imports too. No default is stored: readers apply the exported defaults. Every field added after the first record format is optional, so an older record still reads.

| Field | Rule | Default for readers |
| --- | --- | --- |
| `pressureUnit` | `bar` or `psi` | chosen by the app |
| `idleGapThresholdSeconds` | whole number from 600 to 86,400 (`IDLE_GAP_MIN_SECONDS`, `IDLE_GAP_MAX_SECONDS`) | chosen by the app |
| `generation` | optional, `gen1` or `gen2` | none |
| `rig` | optional, one [equipment preview](rig.md) validated by `isRig` in `src/rig/config.ts`. The `bcd` field accepts `wing`, `halcyon`, `jacket`, `backInflate` or `sidemount`. | matched independent steel LP50 doubles, generic backplate and wing, cartridge, black bag, AL13, standard LP, Petrel 3 and LED HUD |
| `linearityThresholds` | optional, each a number above 0 and at most 1 | `DEFAULT_LINEARITY_THRESHOLDS` in the engine |
| `diverName` | optional text, no surrounding space, at most 80 characters | none |
| `unitSerial` | optional text, no surrounding space, at most 40 characters | none |
| `staleBuildThresholdSeconds` | optional whole number from 3,600 to 604,800 | `DEFAULT_STALE_BUILD_SECONDS` (86,400) |
| `signals` | optional `{ sound, vibration }`, two booleans | `DEFAULT_SIGNALS` (both on) |
| `acknowledgement` | optional `{ at, noticeVersion }`: an instant and a whole number of at least 1 | none: the app decides which notice version is current |
| `theme` | optional, `dark`, `light-hc`, or `system`. Choosing dark removes the field. | dark |
| `cellOrderLeadDays` | optional whole number from 1 to 365 (`CELL_ORDER_LEAD_MIN_DAYS`, `CELL_ORDER_LEAD_MAX_DAYS`) | none: no cell order reminder |

- The codec checks every field when the record is written, read, and imported, and names the field in the problem. A record with a field out of bounds is refused like any other invalid record. Text that is not trimmed is refused, not trimmed: the writer trims it.
- `diverName` and `unitSerial` go on the printed build sheet. They are personal data: they stay on this device and in the diver's own exports, and are sent nowhere.
- Both exports carry the settings in the JSON document. The CSV of runs does not include settings.

## What local storage is not

- It is not a backup. See the top of this page.
- It is not synced. Each device holds its own data until phase 3.
- It is not shared between browsers or profiles on the same device.
