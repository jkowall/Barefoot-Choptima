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
- Every record is validated when read and when imported: shape, ids (UUIDv7), stamps (`parseHlc`), and instants (`isInstant`). A malformed or newer-version record produces a typed error the app can show; it is never dropped, repaired, or overwritten silently. Follow the codec pattern in the sibling Barefoot Dive repository's `src/storage/`.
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

## Acceptance

```bash
npm run check
```

While another agent is editing files outside the owned paths, `npm run check` can fail there. Then run `npx tsc --noEmit`, `npx vitest run src/engine src/storage`, and `npx eslint src/engine src/storage`, and report any failure outside the owned paths without fixing it.

No em dashes or en dashes. Report what you changed, what you ran, what you could not verify, every assumption, and every place a spec rule was unclear.
