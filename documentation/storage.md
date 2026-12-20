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
- Every operation runs in one transaction. A failure aborts it, so nothing is left half written.

## Merging

- **Events** are keyed by id. Appending the same event again is harmless: one record, reported as `present`. An event whose id is already stored with different content is rejected as `conflicting-event` (engine.md 3.2), and the stored event is kept.
- **Records** (run records, cell records, drafts, settings) merge last write wins by their `updated` stamp. A stored record with an equal or later stamp is kept.
- Run summaries (kind, generation, start, status, progress, open steps, anomaly count) are folded from the stored log each time runs are listed, so they cannot drift from it. Progress needs the content version the run started with; a run whose content this app does not hold is listed without it.

## The clock

- The device id is created once, from 16 random bytes, and kept in the `device` store.
- Every new stamp comes from `nextHlc` on the last stamp this device issued or observed, and that stamp is saved in the same transaction. The clock therefore never goes backwards across reloads, even when the wall clock does.
- Appending an event or writing a record with a later stamp, and importing, call `observeHlc` on the highest stamp seen. Every command then stamps after everything already stored, as engine.md 5.13 requires.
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
- `sourceDeviceId` is for the record only. Importing never adopts it, so two devices never share an id.

`exportRunsCsv()` returns CSV (RFC 4180, CRLF line ends) with one row per recorded value, exactly as typed. Columns: `run_id`, `checklist_id`, `generation`, `run_status`, `run_started_at`, `step_id`, `official_number`, `completed_at`, `completion`, `field_id`, `role`, `value_kind`, `value`, `unit`, `cell_id`.

- Every completion in the log is exported. `completion` is `standing` for the completion that stands, `superseded` for one replaced by a reopen or a later completion, and `not-applied` for one the fold reported as an anomaly. Nothing in the record is hidden.
- `value` is the stored string: a number as typed (`09,0` stays `09,0`), a choice's option id, a text as typed, or `on`/`off` for a toggle. Fields that hold a comma, a quote, a line break, or a leading or trailing space are quoted. Nothing else is changed, so a spreadsheet may still reformat a value when it opens the file.
- `role` and `official_number` come from the content and are empty when this app does not hold the run's content version.

## Import

`importAll(document)` merges an export by the rules above.

- The document is validated in full first. A malformed document or record is rejected as `invalid-import` with every problem listed. A newer version is rejected as `newer-import`. Two different events that share an id within the document are rejected as `conflicting-event`.
- The merge is all or nothing. A conflicting event, or an unreadable record already stored, aborts it and nothing is written.
- The report counts events added, events already present, records written, and records kept because the stored copy was as new or newer.
- After an import the clock has observed the highest stamp in the document.

## What local storage is not

- It is not a backup. See the top of this page.
- It is not synced. Each device holds its own data until phase 3.
- It is not shared between browsers or profiles on the same device.
