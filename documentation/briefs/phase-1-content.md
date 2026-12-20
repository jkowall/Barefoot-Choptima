# Brief: checklist content and the cell specification (phase 1)

**Role:** safety-designer (Fable 5.2, xhigh). **Status:** open.

## Outcome

The four checklists exist as data for Gen 1 and Gen 2 units, in original wording, with tests that pin them. The cell math and its alert wording are specified precisely enough to implement and test.

## Read first

`AGENTS.md` (the safety and content rules bind everything here), `documentation/engine.md`, `src/checklists/types.ts`, `src/engine/types.ts`, `src/engine/cells/types.ts`.

## Owned paths

- `src/checklists/**` except `src/checklists/types.ts`
- `src/engine/cells/messages.ts` and `src/engine/cells/messages.test.ts`
- `documentation/checklist-content.md`
- `documentation/cells.md`

## Do not touch

Everything else, including `src/checklists/types.ts`, `src/engine/types.ts`, `src/engine/cells/types.ts`, `documentation/engine.md`, `package.json`, and configuration. If a contract is wrong or cannot express the content, stop and report the exact change needed instead of editing it or working around it.

## Content rules

1. **Never reproduce the manufacturer's sentences.** Every step is written fresh: one short imperative `action`, with what to look for, values, and cautions in `detail`. Do not paraphrase clause by clause; say what the diver does in plain words. Technical nouns and part names are facts and are used as needed.
2. **Identical values.** Every number, unit, minimum, and range the official list states appears with the same value. Add none, drop none, round none.
3. **Same order, same numbering.** Assembly keeps the official step numbers 1 to 30 in order. Sections are pause points of fewer than 10 steps and never reorder steps. Lists the manufacturer does not number use `officialNumber: null`.
4. **One meaning per step.** Do not merge two official steps or split one. Where an official step holds several actions, keep them in one step.
5. **No verdicts, no reassurance.** The prebreathe step is an oxygen-control check and is never described as a CO2 or scrubber test.
6. Text the app adds beyond the official list (a field the official list has no blank for, a hint) is allowed only where this brief names it, and is listed as an app addition in `documentation/checklist-content.md`.
7. Record which manufacturer document and revision each checklist tracks in its `source`.

## Structure decisions already made

- Date, location, and buddy are the run header, not steps.
- Cell millivolt fields: positions 1, 2, and 3C are required, because the controller shows those three and the official list records three readings. Position 3H is optional, for divers whose HUD-side monitor shows millivolts. Every cell field carries a `cell` binding and the `cell-mv` role.
- One optional `toggle` per position at the oxygen reading step, role `cell-slow-response`.
- External battery voltage carries the manufacturer's minimum as an expected range. Internal battery voltage has no range, because the official list says the minimum depends on the battery type.
- Scrubber: kind (EAC or sorb), sorb type (text, shown for sorb), condition (new or used), minutes used (shown for used). Step wording that differs between EAC and sorb uses `variants`.
- Fields that apply only to some configurations (a second bailout gas) are optional. Fields the official list gives a blank for and that apply to every diver are required.
- Leak-down start and end pressures are optional app additions on the leak-down step.
- Timed steps carry the official minimums.
- Post Dive: oxygen pressure remaining and total dive time are required fields; battery voltages are optional fields.
- Survival records the voltages and the cell readings its items call for, with the same bindings and ranges as Assembly.
- Preflight has no typed fields. It must stay fast enough to run at the water on every entry.
- `reverifyOnResume` marks the steps whose state can change while a run sits idle (gas on or off, loop sealed, calibration, pressure tests). Give the reason for each choice in `documentation/checklist-content.md`.

## Deliverables

1. **Structure:** one `ChecklistDefinition` per list and generation under `src/checklists/`. Share structure between generations only where the official lists are the same, and say so in the documentation.
2. **Text:** the `original` text pack.
3. **Registry:** `src/checklists/index.ts` exporting lookups by kind and generation and by id, the text lookup, and a function that returns the `ContentRef` for a checklist and pack.
4. **Manifest:** `src/checklists/manifest.ts` with, per checklist, an append-only history of `{ version, hash }` for structure and for each text pack. The hash is SHA-256 over a canonical JSON form (sorted keys).
5. **Tests** in `src/checklists/`: step counts per list and generation; Assembly numbers 1 to 30 in order; unique step and field ids; every step, field, option, and section has text and no text is orphaned; conditions point at an earlier choice field and a real option; cell roles have bindings; no expected range on a pressure field; timer minimums; the current hash equals the last manifest entry and versions strictly increase. Changing content without a version bump must fail.
6. **`documentation/checklist-content.md`:** for the owner's proofread. Per list and generation: official number or position, step id, this project's wording, fields, values, timers. Do not include the manufacturer's text; the owner compares against the official document. Then: differences between Gen 1 and Gen 2, differences between the manufacturer's own documents, app additions, the `reverifyOnResume` reasons, and open questions for the owner.
7. **`documentation/cells.md`:** the cell specification. Expiry clocks and date arithmetic, the serial date code, the linearity math, thresholds and their sources, edge cases, what the checks cannot show, and numeric test vectors an implementer can copy into tests. Check the lead's math in the prompt and say where you disagree.
8. **`src/engine/cells/messages.ts`:** pure functions that turn `CellExpiry`, `ExpiryLevel`, `LinearityFlag`, and `LinearityResult` into the words shown to the diver, with tests. Every flag says "possible", names likely causes in order, shows its threshold, and repeats that a suspect cell is replaced before diving. A result with no flags reads "No flag up to 1.0 bar" and is never called good, passed, or OK.

## Acceptance

```bash
npm run check
```

No em dashes or en dashes in any file. Report what you changed, what you ran, what you could not verify, and every assumption.

## Part 2: follow-up after the lead's review

The first delivery is committed. The lead compared every step with the three manufacturer lists and found the same actions and values. This part applies the review, the contract changes it led to, and the wording for the Status dashboard.

**Added to the owned paths:** `src/engine/stats/messages.ts` and `src/engine/stats/messages.test.ts`, and nothing else in `src/engine/stats/`. The contracts on disk are final for this part; do not edit them. The engine implementer works in `src/engine/**` at the same time.

**First, restore a clean type check.** The contracts changed as `documentation/cells.md` section 9 asked:

- `CellReading.cellId` and `CellRatio.cellId` are optional. A diver with no registered cells still gets the check, by position.
- `LinearityFlag.positions` replaces `cellIds`.
- `LinearityResult` carries `notMeasured`, `thresholds`, and `resolution`. `describeLinearityResult` takes them from the result; the options argument goes away.

In `documentation/cells.md`: readings pair when both carry the same cell id or neither carries one; one with and one without is not measured. Flags and vectors name positions. Add vectors for a run with no registered cells and for a cell registered between the two readings. Mark section 9 as adopted.

**Re-verification wording and scope.** `StepText.reverify` is what the diver reads when a step is re-verified after an idle gap, and `StepDefinition.reverifyUntil` ends a mark once a later step is no longer pending.

- Write a `reverify` text for every marked step in every list and generation. It says what the diver asserts by confirming: the state to check now, or what to do again. A re-verification records a confirmation only; values and timer records are not replaced. A diver who repeats a test reopens the step. For the timed tests, say when confirming is appropriate and when the step is reopened and run again.
- Mark Assembly step 13 with `reverifyUntil` naming the oxygen readings step. Decide steps 26 and 27 and record the reasons.
- Tests: a marked step has `reverify` text and an unmarked step has none; `reverifyUntil` names a later step of the same checklist and sits only on a marked step.

**Timer labels.** `StepText.timerLabel` names each timer for the timer display and for notifications. The prebreathe label carries the words "oxygen-control check". Tests: a timed step has a label, an untimed step has none, and no label mentions CO2 or the scrubber.

**Review findings.**

1. The second generation manual's revision. Its revision table ends at Rev E dated November 2026, its back page prints November 2026, and its copyright page prints April 2026. Use "Rev E, November 2026".
2. Checked on the manual's pages: the second generation Post Dive list prints two checkbox items on its first line and has no power-down item; the second generation Preflight page has no standing lines. The first generation standing lines sit directly under its Preflight list.
3. `documentation/checklist-content.md` calls 0.19 the low setpoint in two places. The official step switches to the low setpoint to fire the solenoid and then sets 0.19. The step wording is right; fix the document.
4. Post Dive, the oxygen pressure and dive time item: the official line does not say both values are used for scrubber usage. Keep the detail neutral.
5. The handset. The controller's manual shows its millivolt screen with one decimal in its example, and its calibration screen and calibration history with whole millivolts ([Petrel 3 DiveCAN controller manual](https://diverite.com/wp-content/uploads/2025/01/Petrel-3-Manual.pdf)). Update section 10 and section 3.7 of `documentation/cells.md`, add a mixed-precision example, and consider a field hint that asks for the decimal the handset shows. That manual also states the controller's own calibration limits in millivolts; name them in section 5 as a separate set of numbers this math does not use.
6. Every cell low against expected: the calibration in the same run used the same flush. If the flush was incomplete or the oxygen weaker than recorded, the calibration is off too. Decide whether the action should name the calibration, and record the reasoning.
7. Open questions. Split section 10 of `documentation/checklist-content.md` into what the lead decided (the owner can overrule) and what needs the owner. Decided: items 1, 4, and 19 as verified; item 5 as above; items 7, 8, 9, 10, 12, 13, 15, and 16 kept as they are; item 14 stays out of the app. For the owner: the power-down step on a second generation unit and the cylinder contents item beside it (the lead recommends carrying the first generation step into the second generation list as a marked addition once the owner agrees), which unit the standalone Assembly list is for, what closing the exhaust valve means on a second generation unit, the pause points, the purpose lines, and the reading words on Survival and Post Dive.
8. The end-of-day group stays whole. The step origin field waits for the owner's answer on the power-down step.
9. Nothing has been released. Re-pin the version 1 hashes and keep every version at 1. Say in `src/checklists/manifest.ts` that version 1 may be re-pinned until the first public release and that the manifest is append-only from then on.
10. The proofread document shows the `reverify` texts and the timer labels, and its test covers them.

**Status dashboard wording.** `src/engine/stats/messages.ts`: the standing notes and captions the Status dashboard shows, as pure constants and functions with tests under the same rules as the cell wording. The dashboard reports and never judges.

- Cell charts: what moves a millivolt reading between builds besides the cell, for the air chart and for the oxygen chart; that a steady line is not a verdict and that cells also fail without warning; the caption for a point whose run used a lower analyzed oxygen fraction. The ratio chart uses `describeRatioBand` and `SURFACE_CHECK_NOTE`.
- Electronics: the caption for the external battery minimum line, which is the Assembly step's minimum and is read while the solenoid fires; the internal battery has no line because its minimum depends on the battery type.
- Gas: values are shown as typed, and pressures in different units are converted only to place points.
- Scrubber: the app tracks no limit and shows no time remaining.
- Activity: the counts of skipped steps, early-finished timers, and out-of-range values are counts of what was recorded, not a score.

**Acceptance for this part:**

```bash
npx tsc --noEmit
npx vitest run src/checklists src/engine/cells/messages.test.ts src/engine/stats/messages.test.ts
npx eslint src/checklists src/engine/cells src/engine/stats
```

`npm run check` may fail in files the implementer is editing. Report any failure outside the owned paths; do not fix it.

## Part 3: the power-down step on a second generation unit

The owner decided on 19 December 2026: the second generation Post Dive list gets the power-down step, as a marked addition. This answers question Q1. Do it in the same pass as Part 2, so the hashes are pinned once.

The lead checked the second generation manual: its HUD has wet contacts that switch it on, and its post-dive prose tells the diver to switch off the controller and the HUD and to make sure the wet switch does not bring them back on. Its printed list has no such item. The addition rests on that prose and on the first generation list.

1. **Structure.** The after-dive section of `POST_DIVE_GEN2` ends with `power-off`, after `close-valves`, the position it has in the first generation list. Same step id, marked for re-verification like the first generation step, with `origin: "app"` (a new optional field on `StepDefinition`) and `officialNumber: null`. The six printed items keep their order. The section stays `origin: "manufacturer"`.
2. **Text.** The second generation text gains its own entry for the step. Check the wording against how the second generation manual describes switching its electronics off; do not assume the first generation wording fits. The entry carries a `reverify` text and an `originNote` (a new optional field on `StepText`): one sentence saying the printed second generation list has no such item, that the same manual's post-dive section describes it, and that the first generation list has it.
3. **The mark's label.** Export the words for the mark beside the other shared words, so no screen writes them.
4. **Tests.** The second generation after-dive section has seven steps: six from the manufacturer and one added. Every step with `origin: "app"` has `officialNumber: null` and an `originNote`. No other checklist has an added step. The count of manufacturer steps in each list still equals the official count.
5. **`documentation/checklist-content.md`.** Q1 moves to the decisions, with the date and the owner as the decider. Sections 4, 5.1, 7, 8, and 9 (item 3) follow, and the Post Dive table shows the step with its mark. Q2 stays open.

Step notes ("why this matters") are a separate piece of work with its own brief, `phase-1-step-notes.md`. Do not start it here.

## Part 4: a retired cell's expiry is information

Part 2 left one point open: an expired cell that is retired still returns an alert. The lead's ruling: for a retired cell, `describeExpiry` returns the severity `note` at every level. The text still states the date and whether it has passed.

Why: red marks a state the diver must act on. A retired cell is out of the unit for good, every retired cell expires in time, and a list of retired cells that turns red over the years teaches the diver to look past red. An expired spare stays an alert, because a spare can be installed.

Update the test, section 7.4 of `documentation/cells.md`, and the list for the owner's proofread. No other severity changes.

## Part 5: range flag words, and two corrections

Part 4 and the step notes are reviewed and committed. Three items, all small.

1. **Range flag words.** The first screens wrote the words for a value outside its expected range in screen code (`rangeText`, `rangeFlagText`, and `RANGE_ORIGIN` in `src/app/words.ts`). Today a flag reads "Below the expected range: 10 to 14 mV, from the manufacturer's checklist. Recorded as typed." Words about a reading belong to a wording module and to the owner's proofread, at the level this role works at. Add `src/engine/rangeMessages.ts` with its test. Screens import it by its path, as they do the other messages modules, so do not edit `src/engine/index.ts` or anything in `src/app/`.
   - One function takes a `RangeFlag` (`src/engine/views.ts`) and the unit the value was recorded in. It returns the severity and the words in two forms: the full line shown beside a field and in a summary, and a short line for a row in a list of steps, where the screen adds the field's label and the row is narrow.
   - One function returns the range alone, for example "10 to 14 mV", "at least 7.6 V", "at most 62 mV".
   - The severity is `alert`. A value outside its range is one of the states red is for.
   - The words state the fact, the range, where the range comes from (`manufacturer` or `app`, as the content's `ExpectedRange` says), and that the value is recorded as typed. They do not say what the value means for the unit, do not call anything failed, and give no instruction.
   - The numbers are the content's own, written as the content writes them. The function joins them with the unit and formats nothing.
   - Start from the existing words. Change them where they break a rule or read badly.
   - Add the strings to the owner's proofread list in `documentation/checklist-content.md`, with where each is shown.
   The screens switch to the module in their next part. You do not edit them.
2. **A retired cell has no action line.** Part 4 left this open and you flagged it: an expired retired cell still reads "Replace this cell before diving." in the neutral treatment. The ruling: for a retired cell, `describeExpiry` returns an empty `action` at every level. A retired cell is out of the unit, so there is nothing to replace, order, or plan. The headline, the date, the basis, and the missing-date lines do not change. Update the test (status changes the severity and the action line, and nothing else), section 7.4 of `documentation/cells.md`, and remove the paragraph that holds the open question.
3. **The controller's wet contacts.** `documentation/checklist-content.md` says that whether the controller has wet contacts of its own was not checked. Your notes work answered it: the Petrel 3 DiveCAN manual, section 2.1, says its buttons act as wet contacts, and the lead confirmed the sentence in the manual's text. Correct that paragraph. The added step's wording does not change.

Acceptance for this part: `npx tsc --noEmit`, `npx vitest run src/checklists src/engine`, `npx eslint src/checklists src/engine`. Another agent may be editing `src/storage/`, `src/engine/stats/`, and `src/app/` at the same time: report a failure there without fixing it.

## Part 6: the independent wording review

Part 5 is reviewed and committed. An independent reviewer from another model family then compared all of the wording with the manufacturer's documents and the note sources: 120 official items, 108 notes, and 43 message templates. It found no missing, extra, or reordered step, no wrong value, and no wrong section or page reference. Its findings are below as the lead's rulings. Where a ruling says "decide", decide, and give the reason in your report.

Another agent is editing `src/app/**`, `src/ui/**`, `src/styles/**`, `src/gallery/**`, `src/platform/**`, and `tests/ui/**` while you work. Do not touch those paths, and report a failure there without fixing it. Keep every exported name that exists today, and add rather than rename: the screens import `describeExpiry`, `SLOW_RESPONSE_NOTE`, `describeRangeFlag`, and the rest by name.

### 1. A range names the list that prints it

All three ranges are printed in the manufacturer's Assembly list. The Survival list prints no number, and the Survival fields carry the same ranges as this app's addition. So on a Survival run "from the manufacturer's checklist" credits the range to a list that does not print it. You raised this as Q9, and the reviewer rates it a blocker.

- The words for a manufacturer range name the Assembly checklist, on every list.
- Decide how the words follow the data: a field on the range that names the list stating it, or words that name the Assembly list with a test that fails when the content holds a manufacturer range the Assembly list does not print. Take the smaller change that cannot go stale silently.
- No line may credit a range to a list that does not print it. A test holds that for every range in the content.
- Update section 7.1 and Q9 of the proofread document. Q9 becomes: ruled by the lead, for the owner to confirm. Leave the dated paragraph "Not on the screens yet" as it is: the lead removes it.

### 2. A field the official item has no blank for is marked in the data

The proofread document lists every addition in its section 7, but a diver sees only the screen, and there a field this app added looks like part of the official step. The rule for an added step now reaches fields.

- `FieldDefinition` gains `origin?: "manufacturer" | "app"`, with the meaning it has on a step: absent or "manufacturer" means the official item has a blank for this value, and "app" means it does not.
- Audit every field of every list, in both generations, against the governing document, and mark each one the official item has no blank for. The review names these: the 3H fields, the slow-to-respond marks, the leak-down pressures, every field on Survival, and the voltage fields on Post Dive. Check the rest yourself: the header fields, the scrubber fields of Assembly step 8 one by one, and the dive-time fields.
- Export the words a screen will show: one mark for a field, and one sentence for a step in which every field is added. Use the words of the step mark for the field mark unless you have a reason not to, so a diver learns one phrase. The screens show them in a later part; you do not edit them.
- The proofread document shows the mark on each added field in its step tables, and a test fails when the document and the data disagree about which fields are added.
- The 3H range: the Assembly list prints the range for the three cells it records, and this app applies it to a fourth. Decide which origin that range carries and what its flag line then says, so that the line is true. Write the decision down.
- The 3H hint stays conditional on a display that shows millivolts. Check that it asserts nothing about the standard HUD. What the owner's own HUD shows is still an open question to the owner.

### 3. A timed test is run again after a gap, never confirmed

The lead's ruling, which the owner may overrule. It answers the first point of Q8. The reviewer's top finding is that the re-verification texts for the negative test, the positive test, the prebreathe, and the Survival loop checks let a diver keep an earlier result when the unit was "not moved, opened, or left unattended". No source gives that test, so the app was supplying its own basis for treating a life-support test as still valid.

- No text of this app states a condition under which an earlier loop test or prebreathe still counts.
- The three timed Assembly steps: the text says what the test showed when it was run, that it shows nothing about the unit now, and that the step is reopened and the test run again. No "confirm only if". The engine will refuse to confirm a timed step after a gap; that is the implementer's follow-up, so write the text to stand beside a reopen action alone.
- The Survival loop checks are not timed. Their text has the diver do the checks again now and then confirm, as the Preflight texts do, with no condition about what happened to the unit.
- Read every other re-verification text for the same fault. A text that has the diver observe a state now ("look at the DSV now; confirm only if it is still shut") is sound: the diver looks again. A text that lets an earlier test stand on the diver's account of the time between is not. The calibration text has the diver check the PPO2 against oxygen now, as the manufacturer's own Survival item does, so it stays, and the second point of Q8 stays with the owner.
- Remove a helper nothing uses. Update section 8 of the proofread document and Q8.

### 4. Notes

A notes version bump, by the rule.

- `close-valves`: the second sentence sets the closed-valve fact beside a hypoxia statement that the controller manual makes about breathing at the 0.19 setpoint. Neither source says that a shut oxygen valve leads to that warning. Find a public source that itself connects a shut oxygen supply with hypoxia on the loop and cite the place that says so, or remove the sentence. Do not keep the pairing.
- `flush-loop-parts`: the manual keeps the head out of the flush and gives no reason. The note takes a warning from another context and a fact from the cell maker and offers them as the reason. Say what each source says, and say that the manual gives no reason if the note speaks of the exclusion. That pattern is the fix wherever a source is silent on why.
- `close-dsv`: no absolute. The manual has the DSV shut to prevent water entering the loop. The note says no more than that.
- `wipe-head`: remove the sentence a diver can follow as a procedure, the one about pressing on the cell face.
- Wording too close to a source: the reviewer names `assembly/fill-cylinders`, `inspect-loop-parts`, `dsv-stereo-check`, `bailout-regulators`, `preflight/bailout`, and in Post Dive `battery-voltages`, `disassemble-loop`, `sanitize-counterlungs`, `hang-to-dry`, and `dry-before-storage`. Compare each with its source passage and rewrite away from the source's own clauses while keeping the claim. Report each before and after.
- Then read every note once more for the two faults the review found: two sourced facts placed so that they imply a reason no source gives, and an absolute.

### 5. Cell messages

- `SLOW_RESPONSE_NOTE` says a slow cell "is suspect". The mark is the diver's own observation and the rule is the manual's, so the message relays those two and gives no verdict of its own: the diver marked the cell slow to respond, and what the manual has done with a cell that responds slowly, stated in the scope the manual states it. Check the manual's sentence before you write. The severity stays as it is unless the new words call for another; say which and why.
- The cause lines are full sentences that state a condition as fact ("The cell's output is limited in oxygen"). They are qualified only by the headline's "Possible" and by a title, "Likely causes, most likely first", that today lives in screen code. Move that title into the message module, on the message that carries the causes, so no screen writes it and none can show the causes without it. Then decide whether the cause lines should also be reworded so that one read alone cannot pass for a finding about the diver's cell, for example as noun phrases. Report the decision either way.
- The clean headline gives the reach the check had, which is 1.0 bar only on pure oxygen at sea level. That is more honest than a fixed number, and the lead is widening the rule in `AGENTS.md` to say so. Update the module's header comment and `documentation/cells.md` where they state the fixed phrase. No string changes.

### 6. Step wording

- Assembly step 3 says to analyze every gas. The official item names its entries, and the fields cover those. Scope the action to what the official item names.
- The pressure unit, the decimal hint, the leak-down fields, and the Post Dive voltage fields need no new wording: section 7 lists each one, and ruling 2 marks the fields.

### Acceptance for this part

`npx tsc --noEmit`, `npx vitest run src/checklists src/engine`, `npx eslint src/checklists src/engine`, `git diff --check`, and the dash sweep. Follow the content version and notes version rules in `AGENTS.md`. Report, for each ruling: the strings before and after, the files changed, what you ran, what you could not verify, every assumption, and the list of strings the owner now has to proofread.

## Part 7: two follow-ups from the lead's review of Part 6

Part 6 is reviewed and committed. The lead accepts the six rulings, both additions, the bump-and-append reading of the version rules, and the further note changes you reported. Two items remain. Item 2 is done: the implementer built the pin in `src/engine/alertWording.ts`, and it also covers the Status captions in `src/engine/stats/messages.ts`. Item 1 remains for the safety designer. Do not touch `src/app/**`, `src/ui/**`, `src/styles/**`, or `tests/ui/**`: another agent works there.

### 1. The calibration notes keep the stale-baseline consequence

The owner's own example for step notes is calibration: one baseline, every PPO2 worked out from it as a straight line, so a cell whose output has changed since the baseline was taken reads wrong. Part 6 removed that last clause from `assembly/calibrate`, with the sentence that set it beside the manual's instruction. The fault was the juxtaposition, and the consequence can stay. Restore it in `assembly/calibrate` and in `survival/oxygen-flush-and-calibration`, in a sentence of its own that does not read as the manual's reason:

- what a public source says about a cell's output changing over its life, cited at the place it says so (`cells-in-air` already cites a source for a used-up cell putting out less);
- the arithmetic that follows from the linear model the note already states: a reading worked out from a baseline taken before that change is off in proportion to the change.

Add no interval, no frequency, and no claim about how often this causes errors. No public source has been found for the owner's three-month figure or for the "most common mystery error" claim, and both stay out. If no public source carries the first point, report that and leave the two notes as they are. A notes version bump, by the rule.

### 2. Pin the alert wording

`AGENTS.md` ties a change to alert wording to a version bump in the same change, and nothing enforces it: the cell messages, the range words, and the mark strings in `text/sharedText.ts` sit outside both manifests and are held only by tests that quote strings. Add a version and an append-only hash pin for them, built like the content manifest, with a test that fails when any of that wording changes until the version is raised and an entry appended, and a header comment that states the rule. The pin covers every string those modules can produce, templates included, so a change to a template fails the test as surely as a change to a fixed string. You choose how to enumerate them; say how in the report.

A run does not record this version. Recording it would change the event model, which is a separate decision for the owner. Say in the module headers and in `documentation/cells.md` that a past run's flags are worked out again from its recorded values and thresholds, and are shown in the current words.

### Acceptance for this part

As for Part 6: `npx tsc --noEmit`, `npx vitest run src/checklists src/engine`, `npx eslint src/checklists src/engine`, `git diff --check`, and the dash sweep. Report the strings before and after, the files changed, what you ran, what you could not verify, every assumption, and the strings the owner now has to proofread.

## Part 8: the second independent wording review

A second independent review ran on 20 December 2026 (Codex `gpt-6.3-astra` at effort ultra, read-only) over the wording as of commit 8273772 and every change since the first review. The report is `private/reviews/wording-review-2026-12-20-astra.md`: read it, and never quote or paraphrase it in a public file. Finding ids below are the report's.

It found no field-origin mismatch in either direction (88 fields), no surviving condition under which an earlier timed test counts, no missing, extra, or reordered step, no changed value, and no new unsupported severity. It raised 7 blockers, 19 major, 24 minor, and 4 documentation findings. The lead's rulings follow. Where you disagree with a ruling after checking the source, report instead of applying it. The version rules hold as before: bump and append the content manifest, the notes manifest, and the alert wording pin in the same change; every change goes on the owner's proofread list.

Do Part 7 item 1 together with M15 below: they touch the same two notes.

### Owner rulings

- **B1, repeating the loop tests after a gap past step 28.** The engine reopened steps 24, 25, and 28, so the pressure tests were repeated with the oxygen cylinder open and the setpoint at 0.5, while the manufacturer's order runs them before step 26 turns the oxygen on. Owner ruling (20 December 2026, replacing the same day's ruling to ask Dive Rite first): no manufacturer list repeats the pressure tests once the oxygen is on, so the app no longer does. Steps 24 and 25 are rechecked only while step 26 is pending, and step 28 is not rechecked, because Preflight has its own prebreathe before every dive. The lead made the change (Assembly structure and text at version 3) and wrote the reasons into `checklist-content.md` (section 8, decision D26) and `AGENTS.md`. Check those reasons and the two remaining pressure test texts against the sources, and report any disagreement. The release no longer waits for Dive Rite.
- **B7, the expiry boundary of a cell's label date.** Both manuals say a sensor is discarded once its "Do not use after" date is reached. The cell math treats the label date as usable through its end (the next day for a full date, the first day of the next month for a month). Owner ruling (20 December 2026): the cell is due on the printed date: a full date on that day, a month-only label on the first day of that month. Show the label as typed beside the computed date. Update `cells.md` (Clock B, sections 1.1 and 1.4) and the expiry wording; the implementer changes `labelExpiry` in `src/engine/cells/expiry.ts` and its tests from your specification.
- **B2, whether sorb keeps both condition choices.** Owner ruling (20 December 2026): keep both choices, as the official item prints them for both kinds, and show a red alert when sorb and used are recorded together.

### 1. Blockers

- **B2, granular reuse.** Both manuals say to use fresh absorbent for every dive and never to reuse granular absorbent (How to Pack the Scrubber). (a) Post Dive `scrubber-out`: say that the reuse it mentions is of an EAC cartridge. (b) When Assembly step 8 records sorb and used together, show a message that relays that rule. It is a new alert wording entry, with alert severity (the owner's ruling). The app records; it does not block. Specify where it shows (the step, the summary, the build sheet) for the GUI agent.
- **B3, calibration after a gap.** A calibration is redone only after a fresh flush, and the oxygen readings are taken again after it. Specify the mechanism in `documentation/engine.md` for the implementer (for example, steps 13 to 15 reopen together when any of them must be redone after a gap), and word the recheck texts to match. Survival's `oxygen-flush-and-calibration` recheck asks for the flush and the readings again, never a confirmation of the readings already recorded.
- **B4, the `oxygen-supply` note.** Take out the response to a failure. Say what the manual oxygen path is for, within what the cited section says, and nothing a diver could follow during a failure.
- **B5, the calibration explanation in cell messages.** Make it conditional on what the run recorded: in Assembly the calibration happened in this run; in Survival the diver confirmed a calibration the app did not see. No message prescribes a corrective procedure. The high-side whole-set actions stay consistent with the causes they list, the analysis included.
- **B6, two cells that disagree.** Remove the clearance by repeat. Treat a suspect cell as the manual does (it is replaced before diving), consistently across the message.

### 2. Major

- **M1:** the Survival range words name the Assembly checklist as the source of the range and say that this app applies it to the Survival reading. Keep `origin` as D21 defines it, or add a field: your call, recorded in `checklist-content.md`.
- **M2:** the clean result and the standing note follow the computed reach (oxygen fraction times ambient pressure) and never round up past it. "About 1.0 bar" applies only to pure oxygen at sea level. Reconcile `cells.md` sections 5, 7.1, and 8.
- **M3:** screens, routed to the GUI brief.
- **M4:** every message and caption distinguishes the oxygen fraction entered, the fraction used, and a fraction assumed.
- **M5:** the verification words name the device each reading comes from. Cell 3H is read on the HUD side.
- **M6:** claims are limited to the cells measured and to the statistic the check uses.
- **M7:** the Status ratio band is described as the reference for pure oxygen. A point from a run with weaker oxygen is expected outside it, and the gas effect alone is not given as the cause of a point.
- **M8:** range words carry their applicability (Analytical Industries cells) and the measurement condition the checklist gives (the external battery under solenoid load at Assembly step 5).
- **M9:** the resume and recheck words, and the build sheet, separate a timed step (run again) from an untimed one (confirm or reopen). A historical completion reads as historical.
- **M10:** the gas analysis action names the diluent.
- **M11:** where the manufacturer's item says check, the action says check, and the recording follows it.
- **M12:** Preflight wording states the functional outcome. Check the drysuit applicability against the manual, and add no exemption the manual does not give.
- **M13:** prerequisites and exceptions sit in the action line, not only in the detail: the unit out of the water before the valves are closed, the head excluded from flushing and from soaking, and drying before power-off in Gen 1.
- **M14:** the effect of moisture on a cell is qualified as the manual's sensor appendix qualifies it, and the head-cleaning reason stays apart from any implication about the sensor face.
- **M15:** with Part 7 item 1: separate the linear model, what a two-point check can show, and its limits.
- **M16:** correct the endpoint attributed to the Popa study, and keep the experiment apart from the Post Dive rule, whose reason the manual does not give.
- **M17:** Today's suggestions keep the manual's qualification for Survival (users thoroughly familiar with the unit and active) and the Preflight requirement before every entry.
- **M18:** the code counts dive time from the latest completed Assembly (`src/engine/stats/scrubber.ts`), where the scrubber is packed, and the words "Latest Assembly" match it. Correct the module's header comment and `cells.md` section 7.5, which say "build".
- **M19:** reconcile the delete and import words with `documentation/storage.md` (deletion records, the union of events, the newer record by stamp, the readings of a deleted cell). Words only; if storage behaves differently from `storage.md`, report it.

### 3. Minor and documentation

Apply L1, L2, L4, L6 to L21, L23, L24, and D1 to D4 as the report describes each, with these notes:

- **L3:** no change. The pressure unit is a deliberate setting (D9). Check that every display of a pressure names its unit.
- **L5:** propose wording for the run rule in `AGENTS.md` that says which readings it covers, for the owner's decision. Do not change whether a field is required without that decision.
- **L21:** check each claim against the code and the CSP before changing it. "Sent nowhere" holds for what the diver types, since no network request carries it. Keep claims that hold.
- **L22:** no change. Settings renders the unofficial notice (`src/app/settings/Settings.tsx`).
- **L23:** reword the closest passages with independent sentence construction, keeping part names and order.

### Paths for this part

Yours: `src/checklists/**`, `src/engine/cells/messages.ts`, `src/engine/rangeMessages.ts`, `src/engine/stats/messages.ts`, the header comment of `src/engine/stats/scrubber.ts`, `src/engine/alertWording.ts` (version and hash), the string values in `src/app/words.ts` (a new key only where a ruling needs one; report each), `documentation/checklist-content.md`, `step-notes.md`, `cells.md`, and the B1 and B3 rules in `documentation/engine.md`. Not yours: the rest of `src/app/**`, `src/ui/**`, `src/styles/**`, `tests/ui/**`, and the engine code: the implementer builds B1 and B3 from your specification, and the GUI agent then updates the screens and browser tests.

### Acceptance for this part

As for Part 6, plus `npx vitest run src/app/words.test.ts`. Report, per finding: the strings before and after, or why nothing changed; the version bumps; what you ran; and what you could not verify.
