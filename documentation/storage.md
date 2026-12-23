# Local storage

Runs, cells, drafts, and settings are kept on the device in IndexedDB, through the repository in `src/storage/`. The engine stays pure: storage injects the wall clock and random bytes, and the engine's rules decide how data merges.

**Local storage is not a backup.** Clearing site data, uninstalling the app, a browser's storage eviction, or losing the device removes everything stored here. The JSON export is the only copy the diver can keep elsewhere. Sync ([Sync](sync.md)) is no backup either: a deletion reaches every synced copy.

## Database

- Name `barefoot-choptima`, schema version 5. Version 2 adds the `reminders` store. Version 4 adds the stores of What sync keeps, below; a build before it would write records without queueing them for sync, so the raised version closes the database for it as version 3 did. Version 4 also notes, in the device record, the last stamp the device had given by then (`wholeUntil`): every one up to it is of a record written whole (sync.md 9.5). Version 5 adds nothing: no release used version 4, but previews of it did, and the first of them made two of those stores with a key that could not hold two changes under one id, stamp, and device, so it makes these again and keeps what they held. Version 3 changes no store: it closes the database for a build that does not know what a run's entries say of what their device held (engine.md 4.13), one still open in another tab after an update for example, since an entry added by it would leave a whole run reading as incomplete. Such a build's writes then fail and say so, and it cannot open the database again; nothing stored is lost, and the current build reads all of it. So a release cannot be rolled back to one that uses an earlier version. An older database is upgraded in place and keeps every record. `src/storage/schema.ts` holds the stores and the migration list: entry `n` upgrades version `n` to `n + 1` inside the version-change transaction, and existing entries never change.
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
- A draft holds in `cells`, by field, the id of the cell that was in service at a reading's position when the reading was typed, empty when none was. A reading typed for another cell than the one there now is not offered or recorded (flows.md, Drafts). Nor is one from before the field, in a draft of version 0.1.0 or a file of it: which cell it was a reading of is not known, so it is typed again. What such a draft holds for other fields stands.
- A draft carries `seen`, the ids of the events spending the step's typed values (its completions, and the reopenings that name it in `alsoReopened`) in the run's log as the tab held it when the values were typed. **A draft is spent when the log holds such an event that `seen` does not name:** the step was completed or reset since, here, in another tab, or by an import, whatever that event's stamp. One rule decides it everywhere: `writeDraft` does not store such a draft, checked in the same transaction, `listDrafts` never returns one, and an import neither stores nor keeps one. A draft's own stamp is taken when its queued write runs, which can be after such an event, and an imported event may carry an earlier stamp than the draft, so stamps alone cannot tell. A draft without `seen`, as version 0.1.0 wrote every one, is spent by any such event: 0.1.0 could store readings typed before a reset under a later stamp, and nothing in the draft tells them from readings typed after. The cost is that readings typed in 0.1.0 for a step completed once and reopened, and not yet completed again, are asked for again after the update. Ids, not a count: a list that holds one event twice, or another event in the place of one, must not pass for the events stored. The result is `written: false`; the runner says what it had seen for every draft, and when a write is not stored it clears the step's values from the screen, or shows the other tab's later draft that stands, says so, and reads the run again.
- `appendEvent` deletes, in the transaction that stores the event, every stored draft of the steps the event spends, whatever their stamps. A stamp is taken before the write, so another tab can save readings under a later stamp than the event's and still have typed them before it. A tab that has not heard of the event yet is refused by the rule above.
- `startRun(events, settle)` stores a run's start, the acknowledgements given for it, and its header in one transaction, or none of them, so a run never stands without an acknowledgement it was started on, or with the header of settings it was not judged by. `settle` is given the runs, cells, and settings as this transaction finds them, and returns the header, or nothing when the start no longer holds; the result is then `stale`, as it is when the run exists already. The app starts every list that way (`src/app/start.ts`, `src/app/startBasis.ts`): what the diver was shown or confirmed is worked out again from the stored records and the clock, so nothing another tab or an import changed in between is passed over, or acknowledged unseen.
- `appendEvent` with a revision also asks again, in its transaction, whether the run is owed a return (engine.md 8.2), by the threshold in the stored settings, the stored obligation, and both the event's time and the clock at that moment. A command can wait for storage after it was checked, and another tab can find a return due, or change the threshold, meanwhile. If the return is due and the event is not one that may be recorded then, nothing is stored but the obligation, and the result is `return-due`. A note is stored, and the obligation with it.
- Which runs are owed a return is kept in the `device` store, one entry per run (`return-due:` and the run id) holding the clock stamp of the last work the return was found due after (`keepReturnDue`, `listReturnsDue`). It is this installation's alone: never exported, imported, or synced. Each entry is its own, so two tabs that find two runs due keep both. A return, the end of the run, and its deletion remove the entry in the same transaction.
- `changeRunHeader(runId, changes)` reads the run's stored header and log and writes the changed fields in one transaction. Once the log holds the run's end it writes nothing and returns `ended`, so what was typed before a finish and saved late never changes a finished run's record. For a run whose records no longer fit together it does the same and returns `unresolved`. An import is another matter: it keeps the run record with the later stamp, as for every record, so a detail changed on another device can still arrive for a run finished here. Fields not named keep what is stored.
- An import judges the file's drafts and the stored ones alike, against the log as merged: a draft whose step an event spends that it does not name is not stored, or is removed. An export older than a reset stored here thus brings no reading back. Stored drafts that are spent are removed first, so a draft the file brings that is not spent takes its place, whatever the two stamps.
- `appendEvent(event, basedOn)` with `basedOn`, the revision of the run's log that the event was built from (`RunRevision`: its latest stamp and its event count), stores the event only if the stored log is still at that revision, checked in the same transaction as the write; the count catches an import that added an event stamped before the latest one; otherwise it stores nothing and returns `stale`. The app passes it for every command, so a command checked against a tab's copy of the run is never appended after another tab changed the run. For a command that names the cells in service, such as a step that reads them, `basedOn` also holds the version of the cells (`cells`, from `cellsRevision`: what every cell record says, the id and stamp of every cell event, and which changes to a cell are held), and nothing is stored when that moved on: the outcome is `cells-stale`. `readCells` reads the records and the events in one transaction, so what a screen holds is one version. A count would not do here, since one import can take a deleted cell's events away and add as many of another's. Nor would the records' stamps: a merge can change a field and leave the stamp, and a record that is sent again gets a new stamp and says what it did. `appendCellEvent(event, basedOn, holds)` and `deleteCell(cellId, basedOn)` check the same version, so an action on a cell is only stored on the cells the screen showed. `holds` is asked last, in the same transaction: the app uses it to ask whether a cell has expired since its install was confirmed, by the date the entry carries and by the date it is stored on. `startRun`, and `appendCellEvent` with `basedOn`, store nothing under a device id that this device has given up meanwhile (sync.md 9.5) and return `stale`, as `appendEvent` does. Without `basedOn`, as for an import, nothing is checked.
- A `step.reopened` event may carry `alsoReopened`, the other steps the same reopening returned to pending (engine.md 4.5 and 8.7: Assembly's flush, calibration, and oxygen readings are reopened together, and with them every later completed or skipped step that applies, and every pending step in that range, so its timer stops and its drafts are spent). When present it must be a non-empty list of non-empty step ids, none repeated and none equal to the event's own `stepId`; any other form is an `invalid-record`, or `invalid-input` when handed to the repository. The engine writes the field only in that form and leaves it out when it would be empty. An event without it, from an older build or an export, is valid exactly as before and folds exactly as before. The field is stored, exported, and imported unchanged. A build from before the field would keep it as an unknown key (below) and fold the event as a reopening of its own step only; no such build has been released, as version 0.1.0, the first release, already writes and reads the field.
- Any run event may carry `after`, the ids of the events its device held that no other one it held named (engine.md 4.13 and 5.16). The engine writes it on every event, empty on a run's start. When present it must be a list of UUIDv7 ids with none repeated and none the event's own; any other form is an `invalid-record`, or `invalid-input` when handed to the repository. An event without it is valid, and version 0.1.0, which is released, wrote every event without it; one that follows an event with it from the same device is stored too, and makes the run incomplete (engine.md 5.17). `run.resumed` may lack `gapSeconds`, when no clock measured the gap (engine.md 8.1). The field is stored, exported, and imported unchanged, and storage adds it to no stored or imported event. Fields that development builds wrote before it (`knownResets`, `closedSteps`, and the like) are unknown keys, kept and read by nothing.
- A record handed to the repository that fails validation is rejected as `invalid-input`, with the problems listed, and nothing is written.
- Keys the codec does not know are kept as they are, in storage, in the export, and on import. The codec checks the keys it knows and copies nothing out, so an event's content, and its canonical JSON, is the same on every device that holds it. Sync keeps them too, and a field that changes what a record means comes with a new record format version ([Sync](sync.md), section 8).
- Every operation runs in one transaction. A failure aborts it, so nothing is left half written.

## Merging

- **Events** are keyed by id. Appending the same event again is harmless: one record, reported as `present`. An event whose id is already stored with different content is rejected as `conflicting-event` (engine.md 3.2), and the stored event is kept.
- **Cell events** follow the same storage rule. If two different cell events sharing an id still reach the cell fold (for example both in one list handed to it), the fold settles it the way the run fold does: the lower stamp is kept, then the lower canonical JSON. The cell fold does not report it yet, because `CellState` has no anomaly list.
- **Records** (run records, cell records, reminders, settings) merge field by field, last write wins by each field's own stamp ([Sync](sync.md), section 4; `src/storage/merge.ts`). A record without field stamps, as 0.1.0 wrote, was written whole, so its `updated` is the stamp of every field: of the values it holds, and of the removal of each it lacks. The diver name in the settings record and a run's diver, location, and buddy never leave the device in a synced record (the name is shared by itself, sync.md section 13); their stamps are kept apart (`fieldStamps.deviceOnly`), and an import merges them by those like the rest. The exception is the tombstone, below. **Drafts** merge as a whole by their `updated` stamp; a stored one with an equal or later stamp is kept.
- **Local writes.** Every write of such a record reads and changes the stored one in one transaction, and stamps only the fields whose value it changes (sync.md 4.3). The cell form and the reminder form pass the version they opened with: when the stored one holds another value or stamp by then, nothing is written and the form says so.
- **Rule 8.7 across devices.** A merge keeps every event, and the fold applies them in stamp order, whichever device made them. Readings typed but not recorded are spent by a reopening that names their step (Records and versioning, above).
- **Clashes.** A merge can bring together entries of two devices that each went on with a run without the other's. The merge stores them all; engine.md rule 5.17 lists them, and the app shows such a run as unresolved and never counts it as a finished list. A file that holds part of a run is stored too, and the run reads as incomplete until the rest arrives, when an entry it holds names one it lacks. A part that ends before the missing entries, or a part of a run that version 0.1.0 recorded, can go unnoticed (engine.md 5.17, "What it does not cover"). Storage decides nothing here.
- **Sync** merges by these rules too, with one difference: a pulled version this device cannot apply is held and shown instead of failing the merge ([Sync](sync.md)).

## Deleting

Deleting a run is the diver removing their own data, and it is the one case where events leave the device (engine.md 1.3).

- `deleteRun(runId)` writes the run's tombstone and removes the run's events and drafts in one transaction. The tombstone keeps the run id, a new stamp, and `deleted: true`; its header is emptied. Deleting a deleted run changes nothing.
- `deleteCell(cellId)` does the same for a cell: its tombstone, with serial, sensor type, notes, and dates emptied, and the removal of its cell events. Its installs go with them, so a cell that one of them took out of service is in service again; the delete confirmation names that cell (flows.md, Cells). Importing a cell's tombstone does the same with no confirmation. A pulled cell tombstone is applied the same way, and the app names each cell that went back in service ([Sync](sync.md), section 5). The readings the cell took stay in their runs with its id, because a run's events never change; the statistics show them in their position's series (`positionSeries` takes the set of cell ids that exist).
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
- `commandContext(runId?)` returns what a command needs in one call: the instant, a fresh stamp, a fresh UUIDv7, and the idle-gap threshold, read in the same transaction, or its default (`DEFAULT_IDLE_GAP_SECONDS`) when none is stored. `startContexts(count)` does the same for a start.
- `readAll()` reads everything the app shows in one transaction, and `readRun(runId)` one run with its record and what sync says of it, so a page that sync stores meanwhile never shows half applied.

## Export

`exportAll()` returns one JSON document:

```json
{
  "format": "barefoot-choptima-export",
  "version": 3,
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

- **Version 2** holds the same lists as version 1. Its events may carry `after`, which says what their device held. Version 0.1.0 does not read it, so it could take a build whose calibration was done again on another device for a finished one. It refuses a version 2 file as one from a newer version instead, and imports nothing from it.
- **Version 3** holds the same lists. Its records carry field stamps, and its settings may hold one threshold or signal alone, or no idle-gap threshold, which a build for version 2 refuses to store. This build still reads versions 1 and 2, whole. It also carries `partialRuns` when it holds a run that its own device did not show as whole: for each, why, with the random ids of the accounts it concerns; `held`, the changes from the server that the device could not apply, as they came; and `secondVersions`, the other versions of events it holds two of (sync.md 8.6). An import takes all of it over, so a run or a cell reads there as it did on the device that wrote the file. A run's log may hold `run.linked` entries (engine.md 4.14).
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

- `reminders` (added in phase 2) holds every reminder, tombstones included. A document without the key imports as having none, and an older build ignores the key. On import, reminders merge like cell records.
- A run record's header may hold `surfacePressure`, the surface pressure in millibar exactly as typed (at most 12 characters), added in phase 2 and optional, so an older record still reads.

## What sync keeps

Seven stores, added in version 4, hold what a syncing device needs beside the records. None of them is synced. `src/storage/syncTypes.ts` has their shapes and `src/storage/sync.ts` the operations, each one transaction.

| Store | Key | Holds |
| --- | --- | --- |
| `sync` | `"state"`, and one entry for each notice | The account this device last synced with (a random id), the cursor, the first sync's step, how many responses were applied, when everything had last arrived and been sent, and the notices of cells deleted on another device. `"shared"`: the settings the Barefoot apps share, with their times and what waits to be sent (sync.md 13) |
| `outbox` | kind, id, stamp | Versions waiting to be sent, each as the exact text that will be sent |
| `unsent` | kind, id, stamp | Versions that are not sent, with their size and why: too large, refused, conflicting, or an event of a run that another account has more of, which waits until the run is whole here |
| `held` | kind, id, stamp, pushing device, and a number that tells apart two that share them | Pulled changes this device cannot apply, as pulled, with why and from which accounts |
| `secondVersions` | kind, id, stamp, pushing device, and a number as above | A second version of an event held here, with the accounts it came from. The folds read both |
| `exchanged` | account, kind, id | Which events the server of an account has, and of each deleted record the latest tombstone, with its stamp |
| `runMarks` | run id | Why a run can read as whole here and not be: a pull under way, or what a file said (sync.md 8.6) |

- A device that never started syncing keeps nothing in `sync`, `outbox`, `unsent`, or `exchanged`. An import can still leave `runMarks`, `held`, and `secondVersions`, taken from the file.
- From the first sync on, a write adds its outbox entry in the transaction that stores the record (sync.md 9.1). So does an import, for the events and deletions it added and for one new version of each record it changed.
- Before the first event of 0.1.0 that it may vouch for goes out, a device adds the linking entries (sync.md 8.4), in the same transaction as their outbox entries.
- `listRunHolds` gives, for each run, what keeps it from counting that its entries do not show: entries held, a pull under way, entries of 0.1.0 that nothing covers, or an entry with two versions.
- Deleting a run, a cell, or a reminder removes its entries from `outbox`, `unsent`, `held`, `secondVersions`, and `runMarks`, in the same transaction.

## Import

`importAll(document)` merges an export by the rules above.

- The document is validated in full first. A malformed document or record is rejected as `invalid-import` with every problem listed. A newer version is rejected as `newer-import`. Two different events that share an id within the document are rejected as `conflicting-event`.
- Every stamp counts for the bands above: an event's `hlc`, and a record's, draft's, or settings' `updated`. A refused document gives `{ code: "future-stamps", latestMs, count, overridable }`, a different error from `invalid-import`, so a screen can offer the way through. `count` is the number of stamps more than 24 hours ahead.
- Records merge first, so a tombstone in the document takes effect before its run's events are considered. Events and drafts of a run or cell deleted here or in the document are not stored.
- A draft that does not name, in `seen`, every completion of its step and every `step.reopened` event that names its step in `alsoReopened` (engine.md rule 8.7: recalibrating takes the unit apart, so readings typed for a later step no longer describe it), in the events as merged, is spent (Records and versioning, above). A reopening spends nothing for its own `stepId`, which was completed or skipped. For a completion: the completion recorded the values, and the runner deletes the draft then. Such a draft in the document is not stored, and one already stored for a run the document touches is removed, so an older export never brings back readings that reopening the step would offer again. A draft typed after the completion, once the step was reopened, names it and is kept. `listDrafts` never returns a spent draft either, which also covers a crash between a completion and the deletion of its draft. The runner deletes drafts with `deleteSupersededDrafts(runId, stepIds)`, which reads the run's events in the same transaction and deletes only the drafts they spend, so a tab that learns of a completion late never deletes a draft typed after it; it returns the drafts that stay.
- The merge is all or nothing. A conflicting event, or an unreadable record already stored, aborts it and nothing is written.
- The report counts events added, events already present, events skipped because their run or cell is deleted, drafts skipped for the same reason, spent drafts not stored or removed (`draftsSuperseded`), records written, and records kept because the stored copy won the merge.
- After an import the clock has observed the highest stamp in the document.

## Settings

One record, keyed `"settings"`, merged field by field (Merging, above). Each threshold and each signal is a field of its own. No default is stored: readers apply the exported defaults. Every field added after the first record format is optional, so an older record still reads.

| Field | Rule | Default for readers |
| --- | --- | --- |
| `pressureUnit` | `bar` or `psi` | chosen by the app |
| `idleGapThresholdSeconds` | optional, whole number from 600 to 86,400 (`IDLE_GAP_MIN_SECONDS`, `IDLE_GAP_MAX_SECONDS`) | `DEFAULT_IDLE_GAP_SECONDS` in storage |
| `generation` | optional, `gen1` or `gen2` | none |
| `rig` | optional, the [rig setup](rig.md) in use, its optional name, and up to nine others, validated by `isRig` in `src/rig/config.ts`. The `bcd` field accepts `wing`, `halcyon`, `jacket`, `backInflate` or `sidemount`. | matched independent steel LP50 doubles, generic backplate and wing, cartridge, black bag, AL13, standard LP, Petrel 3 and LED HUD |
| `linearityThresholds` | optional `{ betweenCells, absolute }`, each optional, a number above 0 and at most 1 | `DEFAULT_LINEARITY_THRESHOLDS` in the engine |
| `diverName` | optional text, no surrounding space, at most 80 characters | none |
| `unitSerial` | optional text, no surrounding space, at most 40 characters | none |
| `staleBuildThresholdSeconds` | optional whole number from 3,600 to 604,800 | `DEFAULT_STALE_BUILD_SECONDS` (86,400) |
| `signals` | optional `{ sound, vibration }`, each an optional boolean | `DEFAULT_SIGNALS` (both on) |
| `acknowledgement` | optional `{ at, noticeVersion }`: an instant and a whole number of at least 1 | none: the app decides which notice version is current |
| `theme` | optional, `dark`, `light-hc`, or `system`. Choosing dark removes the field. | dark |
| `cellOrderLeadDays` | optional whole number from 1 to 365 (`CELL_ORDER_LEAD_MIN_DAYS`, `CELL_ORDER_LEAD_MAX_DAYS`) | none: no cell order reminder |

- The codec checks every field when the record is written, read, and imported, and names the field in the problem. A record with a field out of bounds is refused like any other invalid record. Text that is not trimmed is refused, not trimmed: the writer trims it.
- `diverName` and `unitSerial` go on the printed build sheet. They are personal data. The name stays on this device and in the diver's own exports until the diver starts syncing: then it is shared with the diver's other devices and the other Barefoot apps through the account (sync.md section 13). The serial stays here too until the diver starts syncing this device: then it goes to the diver's other devices by way of the server, in the settings and in each run's record (sync.md 2.5).
- Both exports carry the settings in the JSON document. The CSV of runs does not include settings.

## What local storage is not

- It is not a backup. See the top of this page.
- A device syncs only after the diver starts it there.
- It is not shared between browsers or profiles on the same device.
