# Brief: run engine, cell math, and local storage (phase 1)

**Role:** implementer (Opus 5.5, high). **Status:** open. Two parts, done in order; part 2 needs `documentation/cells.md` to exist.

## Outcome

The rules in `documentation/engine.md` and `documentation/cells.md` exist as pure, tested TypeScript, and runs, cells, and settings persist locally in IndexedDB.

## Read first

`AGENTS.md`, `documentation/engine.md`, `src/checklists/types.ts`, `src/engine/types.ts`, `src/engine/cells/types.ts`. For part 2 also `documentation/cells.md` and `src/engine/cells/messages.ts`.

## Owned paths

- `src/engine/**` except `types.ts`, `cells/types.ts`, `cells/messages.ts`, `cells/messages.test.ts`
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
- `views.ts`: what screens need, derived from a definition and a state: ordered steps with status, the next step, progress counts, outstanding and stale steps, the values a completion would record, expected-range flags for a set of values, timer status at a given instant, the idle gap, and the wording that applies to a step (text variants).

Tests, in the same directory:

- Every numbered rule in sections 3 to 8 has at least one test that names it.
- Property tests with `fast-check`: any permutation and any duplication of an event set folds to a deeply equal state; a fold of the union of two devices' logs equals the fold in either merge order.
- A full Assembly run for each generation, driven through the commands against the real content in `src/checklists/`, including the three timed steps, an early finish with an override, a reopened and corrected step, a skipped step, and the stale rule.
- A test that the public API exports no function that completes more than one step.
- `parseDecimal` accepts and rejects exactly what section 6 says, and no stored value is ever rewritten (entering "11.50" stores "11.50").

## Part 2: cells and storage

Cells, in `src/engine/cells/`, all pure:

- `fold.ts`: cell state from cell events in canonical order. Installing a cell at a position displaces the cell that held it, which becomes a spare. A retired cell stays retired.
- `expiry.ts`, `dateCode.ts`, `linearity.ts`: exactly as `documentation/cells.md` specifies, including its edge cases. Copy its numeric test vectors into tests.
- `readings.ts`: the cell readings in a folded run (fields with the `cell-mv` role, using the cell id recorded with each value), and the input to the linearity check for a run, including the analyzed oxygen fraction found by role.

Storage, in `src/storage/`:

- IndexedDB through a small internal promise wrapper. No runtime dependency. Schema version 1 with a migration hook: stores for run records, run events (indexed by run), cell records, cell events (indexed by cell), settings, step drafts (what the diver has typed but not completed), and device metadata (device id, last clock stamp).
- A repository API the app calls: append and list events, read and write records, list runs with a summary (kind, generation, started, status, progress) kept in step with the log, drafts, settings, the device id, and a clock that never goes backwards across reloads.
- Every record is validated when read. A malformed or newer-version record produces a typed error the app can show; it is never dropped, repaired, or overwritten silently. Follow the codec pattern in the sibling Barefoot Dive repository's `src/storage/`.
- Appending an event twice is harmless (same id, one record).
- Export: one versioned JSON document of everything, and CSV of runs (one row per recorded value, values exactly as typed). Import of that JSON merges by the rules of the engine (events by id, records last write wins).
- Tests with `fake-indexeddb`, including a reload in the middle of a run and an import into a store that already holds part of the data.
- `documentation/storage.md`: stores, keys, versioning, export format, and what local storage is not (it is not a backup).

## Acceptance

```bash
npm run check
```

No em dashes or en dashes. Report what you changed, what you ran, what you could not verify, every assumption, and every place a spec rule was unclear.
