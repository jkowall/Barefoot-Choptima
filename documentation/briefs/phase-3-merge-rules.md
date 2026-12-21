# Brief: sync merge rules and the recalibration rule across devices (phase 3)

**Role:** safety-designer (Fable 5.2, xhigh). **Status:** open.

## Goal

Write the sync merge rules as a spec in `documentation/sync.md`, and close the known limit in `documentation/engine.md` rule 5.12: a completion of Assembly's step 15 or a later step, made on a device that had not seen a reopening of step 13 or 14, must not fold as completed after that reopening. The sync client is built from this spec in a later brief, so the spec must be complete enough to implement without the conversation.

## Context

- `AGENTS.md`: Run behavior (rule 8.7 and the recalibration bullet), Architecture rules (the server stores versions and resolves none; merge rules live with the client), Protected areas (engine event model, sync merge rules), Model and effort policy.
- `documentation/engine.md` (rules 1 to 8, especially 3.1, 3.2, 4.5, 4.12, 5.12, 5.13, 8.7), `documentation/storage.md` (Merging, Deleting, The clock, drafts and `seenSpends`), `documentation/backend.md` (Sync transport), `documentation/architecture.md` (Sync), `documentation/reminders.md`, `ROADMAP.md` phase 3.
- The import merge in `src/storage/repository.ts` is the merge that exists today. The sync merge should reuse it record for record unless the spec says why not.
- PR 9's review raised the clash: "If another device completes step 15 without seeing this calibration reset, its later-stamped completion is applied after the reset during import... Record which reset dependent completions observed and reconcile that during merge/folding, so clock order alone cannot restore invalidated work." The owner deferred it to phase 3 sync.

## Suggested design for the recalibration rule (the lead's; change it if you find a flaw, and say why)

The fold stays content-free (rule 1.5). A reopening that carries `alsoReopened` is a reset. Commands that complete, skip, or start the timer of a step in a content redo range (the `redoSequence`, and the later steps when `redoReopensLaterSteps` is set) write a new optional field naming the latest reset of that step in the state they were checked against, or a fixed marker for none. In the fold, `StepState` remembers the latest reset that named the step; an event carrying the field that does not name that reset is not applied and is reported as a new `FoldAnomaly` reason. An event without the field (every event made before this change) folds exactly as before, so no stored or exported run changes what it shows (rule 8.8 spirit: an ended run's display never changes); that residual limit for old exports is documented. Check the cases: the completion stamped before the reset (the reset names pending steps, so it is already reset), two concurrent resets, a completion after both that saw only one, a run completed on the unaware device, and a timer started on it.

## Owned paths

- `documentation/sync.md` (new): record kinds and what syncs (runs, run events, cells, cell events, settings, reminders; drafts and the device record do not), per kind the merge (set union for events, last write wins by `updated` with the device id inside the stamp as tiebreak, tombstones final, the cell tombstone question storage.md leaves open), clock handling for pulled versions (observe, the 24-hour and 10-year bands of imports, and what sync does with a version past them), validation of pulled bodies with the codec (an invalid or newer record is never dropped or overwritten silently; say what the client shows), unknown keys, the recalibration rule, what the client must not push, and the review gate before `SYNC_ENABLED` is turned on.
- `src/engine/types.ts`, `src/engine/fold.ts`, `src/engine/commands.ts`, `src/engine/views.ts` if needed, and their tests. Property tests: the new rule keeps permutation and duplication invariance, and the fold of two devices' merged logs is the same in either order.
- `src/storage/codec.ts` and `src/storage/codec.test.ts`, only to validate the new field.
- `src/app/words.ts`, only the one line for the new anomaly reason, and its test.
- `src/engine/alertWording.ts` if the pin covers that wording (bump its version as the pin requires).
- `documentation/engine.md`, `documentation/storage.md`, `documentation/architecture.md`, `ROADMAP.md`: only the lines about rule 5.12, the cross-device limit, and the merge rules.

## Do not touch

`src/storage/repository.ts`, `schema.ts`, `idb.ts` (the sync client brief owns them next), `worker/**`, `src/app/**` except the one words line, `src/sync/**`, `src/auth/**`, `src/checklists/**`, `package.json`, configuration. If something there must change for the rule to hold, put it in the spec and in your report.

## Acceptance commands

- `npm run check`
- `npm run docs:build`
- `git diff --check`, and no em or en dashes in changed files

Node 24: `export PATH=/opt/node24/bin:$PATH`. Do not commit or push.

## Out of scope

The sync client, the outbox, Worker changes, sign-in screens, and turning anything on.
