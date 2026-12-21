# Sync merge rules

How a device merges the record versions it pulls from the sync transport with the records it holds, so that every device holding the same versions holds the same records. The transport is in [Backend](backend.md): the server stores every version it is sent and resolves none. These rules live with the client.

**Status:** specification for phase 3. There is no sync client yet, and `SYNC_ENABLED` is `"false"`. One part already runs: the fold rule that keeps a recalibration in force across devices ([Engine](engine.md) rules 4.13 and 5.16), which holds for imports today. Everything else here is built by the sync client brief, which owns `src/sync/`, `src/storage/repository.ts`, `schema.ts`, and `idb.ts`, and by the Worker changes listed in section 10. Section 11 is the review gate before sync is turned on.

## 1. Principles

1. **The set decides, not the order.** Every rule below is a function of the set of versions a device holds. Merging is commutative, associative, and idempotent: pulling the same versions in another order, in other pages, or twice, gives the same records.
2. **The import merge is the model.** Sync merges record for record as `importAll` does ([Storage](storage.md), Merging, Deleting, Import), with two differences, each explained where it applies: mutable records merge field by field (section 4), and a version the device cannot apply is held instead of failing the whole pull (section 6).
3. **Nothing is rewritten.** A merge never edits, re-stamps, or reformats an event, never rounds or converts a value, and never changes a version's stamp. A body travels byte for byte.
4. **Nothing is dropped silently.** A pulled version that this device cannot apply is held, counted, and shown (sections 6 and 7). It is never deleted, and never overwritten by a later pull, except as section 6.5 says.
5. **Sync is optional.** The app is fully usable with no account. Local storage stays the device's own copy, and it is still not a backup.

## 2. What syncs

| Transport `kind` | Local store | `id` | `hlc` | `deleted` | `body` |
| --- | --- | --- | --- | --- | --- |
| `runRecord` | `runRecords` | the run id | the record's `updated` | the record's `deleted` | the envelope, or none for a tombstone |
| `runEvent` | `runEvents` | the event id | the event's `hlc` | always `false` | the envelope |
| `cellRecord` | `cellRecords` | the cell id | the record's `updated` | the record's `deleted` | the envelope, or none for a tombstone |
| `cellEvent` | `cellEvents` | the event id | the event's `hlc` | always `false` | the envelope |
| `settings` | `settings` | `settings` | the record's `updated` | always `false` | the envelope |
| `reminder` | `reminders` | the reminder id | the record's `updated` | the record's `deleted` | the envelope, or none for a tombstone |

1. **The body** is the JSON text of the storage envelope, `{"v":1,"value":{...}}`, with the record exactly as stored, unknown keys included (section 8). The receiving device parses it and never stores the text in place of the record.
2. **`reminder` is a new kind.** The Worker's `SYNC_KINDS` does not list it yet (section 10).
3. **Tombstones carry no body,** as the transport requires. The receiving device builds the tombstone from the transport fields, in the form the deleting device writes: a run's with its four header texts empty, a cell's with serial, sensor type, and notes empty and no dates, and a reminder's with title and notes empty, no last-done date, an interval of 1 day, and 0 notice days. `deleteReminder` keeps the old interval today; the sync client brief changes it to write this fixed form, so every device holds the same tombstone.
4. **Not synced:** drafts, the device record, sync's own state (the cursor, the outbox, held versions, the account it last synced with), the last export time, and anything a dive log comparison reads (it is never stored).
5. **Fields that stay on the device.** The app tells the diver today that some fields are sent nowhere: Diver name and Unit serial in first run and Settings (`FIRST_RUN.personalHint`), and Location and Buddy in a run's details (`RUN_DETAILS.optionalHint`). Until the owner decides otherwise, these stay on the device: the settings fields `diverName` and `unitSerial`, and the run header fields `diver`, `unitSerial`, `location`, and `buddy` (the header's diver and serial are filled from the settings, so they carry the same data). A pushed body leaves the optional settings fields out and carries the header fields as empty strings. A merge never takes a pulled value for them and gives them no stamp (section 4). `surfacePressure` syncs.
6. **Wording that changes before sync is turned on.** First run's setup line (`FIRST_RUN.setupIntro`, "These choices are stored on this device; this app sends them nowhere") and the privacy page ("All of it stays there and is sent nowhere") stop being true for a device that syncs. Both are reworded, and proofread by the owner, before `SYNC_ENABLED` is turned on (section 11).

## 3. Events: set union

1. Run events and cell events merge as a set keyed by event id, as an import merges them. A pulled event already stored with the same content (canonical JSON) is `present` and changes nothing.
2. A pulled event whose id is stored with other content is a device bug. It is not stored in place of the stored one, and it is held as `conflicting` (section 6). The device folds the run with both events, the stored one and the held one, so `foldRun` settles them by rule 3.2 and lists `conflicting-id`, and every device holding both computes the same state. A cell event conflict is settled the same way by `foldCells`, which has no anomaly list, so the Account group shows it (section 7).
3. An event of a run or cell this device holds a tombstone for is not stored and is not held: the deletion decided it (section 5).
4. Pulled events spend drafts exactly as an import's new events do (Storage, Import): a pulled event new to this device that completes a step, or a reset that names it in `alsoReopened`, spends the draft stored here for that step, whatever the stamps, because no tab here had heard of it. Drafts do not sync, so there is no pulled draft to judge.

## 4. Mutable records: last write wins, field by field

Run records, cell records, reminders, and settings are mutable. Today an import keeps the whole record with the later `updated` stamp. Across devices that loses data without a word: an edit of one field on one device, stamped later than an edit of another field on another device that had not arrived yet, brings back the old value of that other field. The fields where that matters are a cell's dates, which set its expiry clocks, the cell check thresholds, the idle-gap threshold, and a reminder's interval and last-done date, which set when it is due. So sync merges each field on its own, last write wins by that field's stamp, with the device id inside the stamp as the tiebreak, and the import merge moves to the same rule.

1. **Fields.** A run record's fields are the keys of its `header`. A cell record's and a reminder's are every top-level key but `id`, `updated`, `deleted`, and `fieldUpdated`. The settings' are every top-level key but `updated` and `fieldUpdated`. Keys this build does not know are fields too, so a newer build's field merges here without being understood. The fields that stay on the device (section 2.5) are not merged.
2. **Field stamps.** Each mutable record gains an optional `fieldUpdated`: a map from field name to the stamp of the write that last set that field, or left it out. A field with no entry takes the record's `updated`, so a record from before the map merges as a whole, as it does today. The codec checks that every entry is a stamp (`parseHlc`) and none is later than `updated`.
3. **A local write** of a mutable record takes a fresh stamp `s` as its `updated`. Each field whose value changed (canonical JSON, a missing field counted as different from any value) gets `fieldUpdated[f] = s`; every other field keeps its stamp, written into the map from the stored record. The repository does this in its write functions, so no screen sets a stamp.
4. **A merge of a stored record and a pulled one**, both valid and of a format this build reads:
   - A tombstone is final, as today: if either is a tombstone, the result is the tombstone, and between two tombstones the later `updated` wins.
   - Otherwise each field takes the value, or the absence, of the side with the later stamp for it. Two different values under one stamp can only come from a device bug; the one whose canonical JSON sorts first wins (absence sorting before any value), so the choice never depends on which side is stored.
   - The result's `fieldUpdated` holds the winning stamp of every field, and its `updated` is the later of the two `updated` stamps.
   - The result is validated with the codec before it is stored. If it fails, the stored record is kept and the pulled version is held as `invalid` (section 6).
5. Each field's result is the maximum over every version of that field by one total order, so the merge is commutative, associative, and idempotent, and a merged record never needs to be pushed (section 9.3).
6. **Settings** merge by this rule like the others. Whether `theme` and `signals` should stay on each device instead (a phone in sunlight mode at the dive site would switch a tablet too) is the owner's decision; until it is made, they sync.
7. **Example.** One device records a reminder as done today; another, which had not heard of that, shortens the reminder's interval a minute later. Whole-record last write wins would keep the shorter interval with the old last-done date, or the new date with the old interval, depending on the stamps. Field by field, both changes stand on every device.

## 5. Deleting

1. **A tombstone is final,** as engine.md rule 1.3 and Storage, Deleting say. Applying a pulled run tombstone removes the run's events, drafts, and held versions in the same transaction. A pulled cell tombstone removes the cell's events and held versions. A pulled reminder tombstone replaces the reminder.
2. **The outbox loses them too.** When a tombstone is written here or pulled, every outbox entry for that run's or cell's events, and for earlier versions of the record, is removed in the same transaction. Only the tombstone is pushed.
3. **A run deleted on another device while it is open here.** The runner says the run was deleted on another device and that nothing more is recorded for it, as it does today for another tab (`runDeletedBody`), and records nothing.
4. **The cell tombstone question.** Deleting a cell removes its install events, so a cell that one of those installs took out of service is in service again (Storage, Deleting). On the deleting device the confirmation names that cell. A device that pulls the tombstone gets the same result, every device ends with the same cell states, and the tombstone stays final: a later event for the deleted cell, from any device, is not stored. What a pull adds is the notice. The client compares cell states (`foldCells`) before and after it applies a pulled cell tombstone, and for every cell whose status or position changed shows a caution on Today and on Cells, until the diver dismisses it: the cell deleted on another device, the cell now in service again and its position, with the same meaning as the delete confirmation's callout (the deletion removed the install that took it out; if it really came out of the unit, take it out of service there). If this device held events for the deleted cell that no other device had, the notice says those were removed with it.
5. **The server's copies.** The transport keeps every version it was sent, so a deleted run's events stay on the server until the account is deleted. For the deletion to reach the server, the Worker deletes, when it stores a tombstone, the earlier versions of that record and every event version of that run or cell, and stores no later event version for it (section 10). Until that change exists, the privacy policy has to say that copies of deleted records stay on the server until the account is deleted. Which of the two holds when sync is turned on is the owner's decision.

## 6. Checking what is pulled

Each pulled change goes through these checks, in order. A change that fails one is **held**: kept on this device with the change as pulled (kind, id, stamp, the pushing device, the deleted flag, and the body text byte for byte), its reason, and when it was first held. A held change is never applied, never pushed, and never deleted by the client except as 6.5 says.

1. **Kind.** A kind this build does not know is held as `unknown-kind`.
2. **Shape.** A tombstone must be of a kind that has tombstones (`runRecord`, `cellRecord`, `reminder`) and carry no body; anything else must carry a body that parses as a JSON object `{ v, value }` with `v` a whole number of at least 1. A `v` above this build's record format version is held as `newer-format`. A malformed change, or a `value` the codec refuses for its kind, is held as `invalid`.
3. **Agreement.** The transport fields must agree with the body: `id` with the value's id (`settings` for the settings), `hlc` with the value's `hlc` or `updated`, and `deleted` with a record's `deleted`. A change where they differ is held as `invalid`.
4. **Clock.** The bands of an import (Storage, The clock), applied to each change by its stamp (no field stamp of a mutable record may be later than its `updated`), measured against this device's wall clock:
   - **Up to 24 hours ahead:** applied as usual.
   - **Past 24 hours and up to 10 years ahead:** held as `clock-ahead`. It is applied by itself at a later sync once it is no longer more than 24 hours ahead, or at once if the diver accepts it, as an import's `allowFutureStamps` does: this device's clock then follows it, and every new stamp sorts after it.
   - **Past 10 years ahead:** held as `clock-far-ahead`, and never applied, whatever the diver chooses, because a stamp near the clock's limit would leave this device unable to record a step.
5. **When a held change leaves.** `clock-ahead` is tried again at every sync. `newer-format` and `unknown-kind` are tried again after the app is updated. `invalid` and `conflicting` stay held. A held change leaves when it is applied, or when the run or cell it names is deleted, here or by a pulled tombstone; the name is read from the body's `runId` or `cellId` when the body parses. Nothing else removes one.
6. A record that passes is merged by section 4, an event by section 3. A held reset does not weaken rule 4.13: the entries this device makes meanwhile sort before it, and it resets their steps once it is applied.

## 7. What the client shows

The words are written with the sync client and proofread by the owner. What they must say:

1. **Held changes.** While any change is held, the Account group in Settings shows a caution with the count for each reason and what it means: from a newer version of the app (update the app on this device); clock more than a day ahead (check the date and time on this device and on the others; with the way to accept them, saying that this device's clock will follow them); clock far ahead (they cannot be applied); unreadable (this app cannot read them); conflicting (two different versions of one record). It says that the records on this device may not include those changes. Today carries one caution line that leads there.
2. **A run with held changes.** When a held change names a run, the runner, the run's entry in History, and its build sheet say, in the caution treatment, that the run has changes from another device that this device has not applied, so what it shows may be out of date. This does not block the run. The Cells screen does the same for a held cell record or cell event.
3. **A pull that changes the open run.** When a pull adds events to the run open in the runner, the runner reads the run again. If the pull brought in a reset, or a reset made this device's own entries not count (new `reset-not-seen` anomalies), the runner says so in the caution treatment and names the steps that are pending again, before anything more is recorded. Readings typed here for those steps are spent (section 3.4) and cleared from the screen, as an import spends them.
4. **Anomalies** are listed with the run as today (`SUMMARY.anomalyWords`). `reset-not-seen` has its line.
5. **Severity.** Every message here is a caution (violet). None is red, since none is a failed or out-of-range reading, and none is green.

## 8. Unknown keys

1. Keys the codec does not know are kept, in storage, in exports, and in sync bodies, as they are today (Storage, Records and versioning). Sync does not reject them: an event's content, and so its canonical JSON, must be the same on every device that holds it, or rule 3.2 would see two events where there is one.
2. A pulled body is untrusted input. It is validated by the codec before anything reads it, and its text is shown only as text.
3. **A field that changes what an event or record means is a format change.** If a later build adds a field that the fold, a view, or a merge must honor, it raises the record format version `v`, so an older build holds those records as `newer-format` and shows that, rather than applying them without the field and showing a different state from the newer device. `resetsSeen` (rule 4.13) and `alsoReopened` (rule 8.7) need no bump: no build was released before them, so every build that syncs knows both. `fieldUpdated` needs none either, for the same reason.

## 9. Pushing

1. **The outbox.** Every write that stores a version this device made, or that an import brought in, adds its key (kind, id, stamp) to the outbox in the same transaction. A version that came from a pull never enters it.
2. **A sync call.** One tab syncs at a time (a lock across tabs). It first pulls with an empty push until `more` is false, applying each page in one transaction that also stores the new cursor, so a page is never half applied and the cursor never goes back. Then it pushes the outbox in batches within the transport's limits (200 changes, 1 MiB a request, 64 KiB a body), and removes from the outbox only the keys of a push the server answered with 200. A retried push is harmless. A 409 means this device reused a stamp: the client stops syncing, keeps the outbox, and shows the error; it never re-stamps a version to get past it. After the writes, the tab posts its change message, so other tabs read again.
3. **What the client never pushes:**
   - drafts, the device record, sync's own state, or held changes;
   - a version it pulled, or a merge result: only versions it made, or that an import brought in, each under its own stamp;
   - an event of a deleted run or cell, or any version of such a record but its tombstone;
   - the fields that stay on the device (section 2.5);
   - a version whose body its own codec refuses, or whose transport fields disagree with its body;
   - a version under a stamp it did not have when it was stored: a stamp is never changed for sync;
   - anything to an account other than the one this device last synced with, until the diver chooses. A sign-in to a different account asks first whether to add this device's records to that account. This needs the session endpoint to return the account's random id (section 10).
4. **The first sync with an account** pulls to the end first, then pushes every stored event and, for each mutable record, a version written fresh for the occasion: a new `updated` stamp, with every field and field stamp unchanged, so it can never collide with a version pushed before. Tombstones go too. Signing out keeps every record on the device and ends syncing; the next sign-in to the same account goes on from the cursor.

## 10. Changes outside the client

These are needed before `SYNC_ENABLED` is turned on, and are not part of the merge rules' own code.

- **Worker:** add `reminder` to `SYNC_KINDS`; return the account's random id from `GET /api/auth/session`; and, unless the owner chooses the policy statement in section 5.5, a `parent` column (the run id of a run event, the cell id of a cell event) with which storing a tombstone deletes the record's earlier versions and its events' versions, and refuses to store a later event version under a deleted parent. A new migration; a released migration is never edited.
- **Storage** (the sync client brief): the `fieldUpdated` map and its codec check, the field-by-field merge in the import as well, the fixed reminder tombstone, and new stores for the outbox, held changes, and sync's state, in a schema migration.
- **Words:** the lines in section 2.6, the messages in section 7, and the privacy policy, [Permissions](permissions.md), and the store privacy labels for what an account holds.

## 11. Before sync is turned on

`SYNC_ENABLED` stays `"false"` until all of these hold. Turning it on is the owner's step.

1. The sync client implements this page, with tests: property tests that the field-by-field merge is commutative, associative, and idempotent and that a merged record passes the codec; tests for every reason a change is held and for when it leaves; and a two-device test through the Worker's D1 stand-in (`worker/testing/`) that covers a recalibration on one device and entries on the other, a deleted run and a deleted cell, a clock a day ahead, and a newer format.
2. The engine's rule 4.13 property tests keep passing: the fold of two devices' merged logs is the same in either order, and an entry is refused exactly when a reset of its step that sorts before it had not reached its device (`src/engine/commands.test.ts`, `src/engine/fold.test.ts`, `src/engine/realContent.test.ts`).
3. `npm run check`, `npm run check:deploy`, and `npm run test:ui` pass.
4. An independent read-only review by a different model family (`AGENTS.md`, Model and effort policy) of this page, rule 4.13, the sync client, and the Worker changes, with its findings fixed by the lead. While Fable is out of credits, the safety design here also needs the Astra review that rule names.
5. The owner has proofread every new line of wording: the `reset-not-seen` anomaly line, the messages in section 7, the reworded lines in section 2.6, and the privacy policy.
6. The owner has decided: which fields stay on the device (section 2.5), whether `theme` and `signals` sync (section 4.6), the server's copies of deleted records (section 5.5), and whether a run ended before a reopening made elsewhere needs more than its anomaly (section 12).
7. Sign-in is on, since sync needs it (Backend, Turning it on).

## 12. The recalibration rule across devices

Reopening Assembly's step 13 or 14 is a reset: one `step.reopened` event that names steps 13 to 15 and every later step it returns to pending in `alsoReopened` (engine.md rule 8.7, owner's decision of 20 December 2026). Rule 8.7 binds the commands of one device. Across devices, the engine keeps it with rule 4.13:

1. Every completion, skip, timer start, and confirmation of a step a reset can reach (Assembly's step 13 and every later step) records `resetsSeen`, how many resets of that step its device's copy of the run held (rule 5.16).
2. The fold counts the resets it applies on every step they name, and does not apply such an entry when its count differs from the step's count at that point. The entry is listed as anomaly `reset-not-seen`, the reset is not undone, and a run ended while a step the reset returned to pending is still pending reads as completed with open steps (rule 5.12).
3. Every reset a device held sorts before what it records next (rule 5.13), and a merge only adds events, so equal counts mean the device had seen every reset of the step that sorts before its entry. A reset made on another device and not yet seen makes the counts differ, whichever of the resets carries the later stamp, so two devices with clocks apart cannot slip an entry past a reset. An entry stamped before a reset applies, and the reset then returns its step to pending.
4. Sync needs nothing more for it. The client applies pulled events as they are, never strips or recomputes `resetsSeen`, and never re-stamps an event.
5. **What it does not cover.** An event recorded before the field existed (no build with such events was released) folds as before. A run that ended, by its stamps, before a reopening made on another device keeps its end: the reopening is one of the events after the end (rule 4.3), not applied and listed as an anomaly, and the record shows the run as completed with that anomaly. A reopening of step 15 alone resets nothing (rule 8.7), so a later step completed on another device stands.
