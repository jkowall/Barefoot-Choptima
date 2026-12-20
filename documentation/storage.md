# Local storage

Runs, cells, drafts, and settings are kept on the device in IndexedDB, through the repository in `src/storage/`. The engine stays pure: storage injects the wall clock and random bytes, and the engine's rules decide how data merges.

**Local storage is not a backup.** Clearing site data, uninstalling the app, a browser's storage eviction, or losing the device removes everything stored here. The JSON export is the only copy the diver can keep elsewhere until sync arrives in phase 3.

## Database

- Name `barefoot-choptima`, schema version 1. `src/storage/schema.ts` holds the stores and the migration list: entry `n` upgrades version `n` to `n + 1` inside the version-change transaction, and existing entries never change.
- A database created by a newer app version opens with the typed error `newer-database`; nothing is read or changed.
- Another tab that upgrades the schema makes this connection close, so the upgrade is never blocked by a stale tab.

| Store | Key | Index | Holds |
| --- | --- | --- | --- |
| `runRecords` | run id | | `RunRecord`: the mutable run header and tombstone |
| `runEvents` | event id | `runId` | `RunEvent`: the append-only run log |
| `cellRecords` | cell id | | `CellRecord`: the mutable facts about a cell |
| `cellEvents` | event id | `cellId` | `CellEvent`: the append-only cell log |
| `settings` | `"settings"` | | `Settings`: pressure unit, idle-gap threshold, generation, linearity thresholds |
| `drafts` | `[runId, stepId]` | `runId` | `StepDraft`: what the diver typed for a step but has not completed |
| `device` | `"device"` | | `DeviceMeta`: this installation's device id and the last clock stamp it issued or observed |

## Records and versioning

Every value is stored in an envelope `{ v, value }`. `v` is the record format version (1 in this build).

- Every record is validated when it is read and when it is imported (`src/storage/codec.ts`): its shape, its ids (UUIDv7), its stamps (`parseHlc`), and its instants (`isInstant`).
- A record that fails is reported as `invalid-record` with the store and every bad key. A record with a newer `v` is reported as `newer-record`. The read fails as a whole, so the app never shows a partial list as if it were complete. The record is never dropped, repaired, or overwritten: a write that would replace it fails with the same error.
- A `run.completed` or `run.abandoned` event may carry the cell check thresholds the run ended with (engine.md 5.15 and 6.8). They are stored, exported, and imported unchanged. Each must be a finite number above 0 and at most 1; a stored event with malformed thresholds is an `invalid-record` like any other.
- A record handed to the repository that fails validation is rejected as `invalid-input`, with the problems listed, and nothing is written.
- Keys the codec does not know are kept as they are, in storage, in the export, and on import. The codec checks the keys it knows and copies nothing out, so an event's content, and its canonical JSON, is the same on every device that holds it. Whether unknown keys should be rejected is decided together with sync.
- Every operation runs in one transaction. A failure aborts it, so nothing is left half written.

## Merging

- **Events** are keyed by id. Appending the same event again is harmless: one record, reported as `present`. An event whose id is already stored with different content is rejected as `conflicting-event` (engine.md 3.2), and the stored event is kept.
- **Cell events** follow the same storage rule. If two different cell events sharing an id still reach the cell fold (for example both in one list handed to it), the fold settles it the way the run fold does: the lower stamp is kept, then the lower canonical JSON. The cell fold does not report it yet, because `CellState` has no anomaly list.
- **Records** (run records, cell records, drafts, settings) merge last write wins by their `updated` stamp. A stored record with an equal or later stamp is kept. The exception is the tombstone, below.

## Deleting

Deleting a run is the diver removing their own data, and it is the one case where events leave the device (engine.md 1.3).

- `deleteRun(runId)` writes the run's tombstone and removes the run's events and drafts in one transaction. The tombstone keeps the run id, a new stamp, and `deleted: true`; its header is emptied. Deleting a deleted run changes nothing.
- `deleteCell(cellId)` does the same for a cell: its tombstone, with serial, sensor type, notes, and dates emptied, and the removal of its cell events.
- A tombstone is final. A stored tombstone is never replaced by a record that is not deleted, whatever the stamps, and a tombstone replaces a record that is not deleted whatever the stamps, so every device that learns of it ends with the same record. Between two tombstones the later stamp wins.
- Writing or importing a tombstone for a run or cell this device holds removes its events (and a run's drafts) in the same transaction.
- An event of a deleted run or cell is not stored: `appendEvent` and `appendCellEvent` report `skipped-deleted`, and an import counts it. A draft of a deleted run is not stored either.
- The tombstone itself stays, so the deletion reaches other devices and an older export cannot bring the run back.
- Run summaries (kind, generation, start, status, progress, open steps, anomaly count) are folded from the stored log each time runs are listed, so they cannot drift from it. Progress needs the content version the run started with; a run whose content this app does not hold is listed without it.

## The clock

- The device id is created once, from 16 random bytes, and kept in the `device` store.
- Every new stamp comes from `nextHlc` on the last stamp this device issued or observed, and that stamp is saved in the same transaction. The clock therefore never goes backwards across reloads, even when the wall clock does.
- Appending an event or writing a record with a later stamp, and importing, call `observeHlc` on the highest stamp seen. Every command then stamps after everything already stored, as engine.md 5.13 requires.
- Because the clock follows the highest stamp it observes, an import that holds a stamp more than 24 hours (`IMPORT_CLOCK_TOLERANCE_MS`) ahead of this device's wall clock is rejected before anything is written (see Import). Without that limit, one document from a device with a wrong date, or a crafted file, would move this clock ahead for good.
- `commandContext(threshold)` returns what a command needs in one call: the instant, a fresh stamp, a fresh UUIDv7, and the idle-gap threshold.

## Export

`exportAll()` returns one JSON document:

```json
{
  "format": "barefoot-choptima-export",
  "version": 1,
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

- Records appear without their storage envelopes. `settings` is absent when none were saved.
- The JSON export is the exact record: every value as stored, nothing escaped or reformatted.
- A deleted run or cell appears only as its tombstone. None of its events, drafts, or values are exported.
- `sourceDeviceId` is for the record only. Importing never adopts it, so two devices never share an id.

`exportRunsCsv()` returns CSV (RFC 4180, CRLF line ends) with one row per recorded value, exactly as typed. Columns: `run_id`, `checklist_id`, `generation`, `run_status`, `run_started_at`, `step_id`, `official_number`, `completed_at`, `completion`, `field_id`, `role`, `value_kind`, `value`, `unit`, `cell_id`.

- Every completion in the log is exported. `completion` is `standing` for the completion that stands, `superseded` for one replaced by a reopen or a later completion, and `not-applied` for one the fold reported as an anomaly. Nothing in the record is hidden.
- `value` is the stored string: a number as typed (`09,0` stays `09,0`), a choice's option id, a text as typed, or `on`/`off` for a toggle.
- **Formula guard.** A spreadsheet runs a cell that starts with `=`, `+`, `-`, `@`, a tab, or a carriage return as a formula. In every cell of the CSV, not only `value`, such a cell gets a leading apostrophe, unless it parses as a plain decimal (`parseDecimal`): a number as typed, a negative one included, is never changed. This is the one place the CSV differs from the stored text; the JSON export is the exact record.
- Fields that hold a comma, a quote, a line break, or a leading or trailing space are quoted. Nothing else is changed, so a spreadsheet may still reformat a value when it opens the file.
- A deleted run has no row.
- `role` and `official_number` come from the content and are empty when this app does not hold the run's content version.

## Import

`importAll(document)` merges an export by the rules above.

- The document is validated in full first. A malformed document or record is rejected as `invalid-import` with every problem listed. A newer version is rejected as `newer-import`. Two different events that share an id within the document are rejected as `conflicting-event`.
- A document that holds any stamp (an event's `hlc`, or a record's, draft's, or settings' `updated`) more than 24 hours ahead of this device's wall clock is rejected as `invalid-import`, naming each such stamp, before anything is written.
- Records merge first, so a tombstone in the document takes effect before its run's events are considered. Events and drafts of a run or cell deleted here or in the document are not stored.
- The merge is all or nothing. A conflicting event, or an unreadable record already stored, aborts it and nothing is written.
- The report counts events added, events already present, events skipped because their run or cell is deleted, drafts skipped for the same reason, records written, and records kept because the stored copy won the merge.
- After an import the clock has observed the highest stamp in the document.

## What local storage is not

- It is not a backup. See the top of this page.
- It is not synced. Each device holds its own data until phase 3.
- It is not shared between browsers or profiles on the same device.
