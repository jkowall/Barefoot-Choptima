# Running a list

The runner is where you work through a list. It shows one step at a time, records what you type, and keeps a log of everything you do. How a step is done is for the manufacturer's manual and your training, which are the authority. Every list links to the official document. Each step shows the parts it is about on the [3D model](../rig.md), with a short motion illustration at 19 of the steps. The model is approximate, cannot verify assembly, and completes nothing.

## The four lists

| List | What the app says it is for | Steps |
| --- | --- | --- |
| Build (Assembly in the manual) | The full build, start to finish. For training, for a return after time away, or for every build if you prefer the long list. | 30, in five pause-point sections |
| Quick check (Survival in the manual) | The short list of critical checks before every dive, for a diver current on the unit. | 6 |
| Preflight | Geared up and about to enter the water. Run it before every dive. | 6 |
| Post Dive | After every dive, once you are out of the water, then once more at the end of the diving day. | 18 on Gen 1, 19 on Gen 2, in two sections |

The step counts for the manufacturer's lists are the same in both generations. The Gen 2 Post Dive list has one more step that the manufacturer's list does not have. See [Steps and fields added by this app](#steps-and-fields-added-by-this-app). A Build keeps the official numbers 1 to 30. The other lists have no official numbers, so their steps show by position.

The full wording, values, and fields of every step are in the proofread sheet, [Checklist content](../checklist-content.md). That sheet describes this project's wording for comparison with the manufacturer's documents, and it holds no manufacturer text.

## One step in focus

The 3D model at the top, or on the right in a wide window, shows the parts the step is about, or the whole unit when the step is about no part of it. The parts are gold, with their names under the model. It is an illustration only: it shows equipment, never the state of your own. Drag across it to turn it. Where a step has a motion, **Play** runs it again and the slider holds it at any point. On a phone, the button at the end of the names enlarges the model, with its slider and camera buttons, and the same button shrinks it. A still picture of the same parts stands there while the model loads, and stays on a device that cannot draw it. Under the model, a strip has one mark for each step of the list, by section: a tall mark for the step in focus, a broken one for a step that was skipped or needs a redo or a recheck, and a thin one for a step still to come.

The step shows the list and section, the place in the list, the official step number where there is one, the action in large type, its detail, its fields, and its timer. In a wide window the next two steps are named under it.

Each step is completed on its own. There is no way to complete several steps at once, and no "complete all". Buttons read "Complete step 12", "Skip", and "Add a note". "Back", beside the main button, opens the step before the one on screen, also from the page between two sections and from the last one. Going back only looks: a completed step shows what you recorded, "Next step" brings you forward again, and nothing is recorded or lost, what you typed so far included. To change a completed step, use "Reopen to correct" there. "All steps" opens a list of every step with its state, and "Back to the step" returns. "Today" leaves the run open and goes back to Today. A timer that is running keeps running.

Completing or skipping moves you to the next step that applies and is still pending. A step can depend on an earlier answer. If an answer changes after a later step was completed, that step is marked stale: "An earlier answer changed after this step was completed". Reopen it and complete it again so its record matches.

In a Build, steps 13 to 15 (the oxygen flush, the calibration, and the cell readings in oxygen) cannot be completed out of order. The app refuses a later one of the three while an earlier one is still pending, and names the step to do first. Skipping is not ordered: a skipped earlier step does not hold a later one back. Other steps are taken in list order only because the runner offers the next pending step first. The app does not refuse a step for being out of order, and it does not know the state of the unit.

## Typed readings and range flags

A required reading must be typed before the step can be completed. The button stays unavailable, with the reason beside it, until the values are in: "Type a value for [fields] to complete this step." An optional reading may be left blank, such as cell 3H, the leak-down pressures, and the Post Dive battery readings.

- Numbers are typed as text and stored exactly as typed. The app never rounds, pads, converts, or reformats what you type. Display formatting does not change the stored value.
- Type the number as the display shows it: digits with at most one decimal point or comma. Type the decimal on a cell millivolt reading when your display shows one.
- Pressures are recorded in the unit chosen in [Settings](settings.md), exactly as typed. The official Assembly list's blank at step 26 is in bar, and the app records the unit you chose. A change of unit applies to values you type from then on, including in a run that is already open. Values already recorded keep their unit and are never converted.

A value outside its expected range shows a flag at once. The value is still recorded exactly as typed. Both ends of a range belong to it, so a value equal to the minimum or the maximum raises no flag. The full flag, beside the field, keeps the range's condition and says where the range comes from. For example, a cell millivolt range is for Analytical Industries cells, and on a Quick check the range is the manufacturer's Assembly range, applied by this app. Where this app applies a range the manufacturer's list does not print for that reading, the flag says so. A flag is not a verdict.

## Gas analysis on Build step 3

Each cylinder has its own readings and messages. The reason for a caution stays visible. Open **Why it matters** for more detail. The summary and printable build sheet show the cautions again, including on earlier runs.

- The oxygen cylinder shows a calibration caution below 100% O₂. Below 70%, it also identifies the controller calibration limit in [Dive Rite's manual](https://manuals.diverite.com/manuals/o2ptima-cm/basic-operation-use/oxygen-sensor-calibration/).
- For diluent and bailout, the app cautions below 18% O₂, with a stronger warning below 16% about loss of consciousness when breathing the gas directly near the surface. Above 21% it flags the risk of oxygen toxicity at depth. These are [app cautions](../engine.md#gas-analysis). A cylinder analysis alone cannot establish whether a mix is breathable at any depth or what is in the loop.
- Percentages must be from 0 through 100. The oxygen cylinder requires more than 0% O₂. If you enter helium, the same cylinder needs an O₂ reading and the two percentages cannot exceed 100% together. The remaining percentage is an estimate of nitrogen by difference. Leaving helium blank gives no estimate.

## Timers

Three Build steps have timers: the negative pressure test (step 24, minimum 30 seconds), the positive pressure test (step 25, minimum 2 minutes), and the prebreathe (step 28, minimum 5 minutes). The official list gives minimum durations for the two pressure tests and a 5-minute prebreathe. The app turns each into a timer minimum, and the 300-second minimum on the prebreathe is the app's completion rule. The countdown and the labels are the app's.

- "Start the timer" begins the step. The timer shows the time remaining to the minimum, then the time past it. It stays gold when the minimum is reached.
- Completing is unavailable until the minimum is reached: "Available when the minimum is reached. To finish before it, use Finish early."
- When the minimum is reached, the app plays a tone and vibrates, if the device can and your [Settings](settings.md) allow. In this version these run only while the app is open and active, and the app sends no background or lock-screen notification.
- A timer keeps time from the clock, so it survives a reload and cannot stall, but a signal can still be missed, so watch the timer. You can let it run past the minimum; the app never shortens the minimum.
- "Restart" and "Stop the timer" act at once under 10 seconds. After 10 seconds they ask first, naming how long it has run and saying that time will not count toward the minimum.

::: info The prebreathe is an oxygen-control check
The app labels the prebreathe timer as an oxygen-control check. It is not a CO2 test and not a scrubber test, and the app never describes it as either. The note on the step says that a prebreathe does not reliably reveal a scrubber fault.
:::

### Finishing a timed test early

"Finish early" opens "Finish the timer early". It asks for a reason and writes an override, with your reason, to the run log. The button reads "Record the override and complete". The run summary and the build sheet show every override, with how long the timer had run against its minimum.

## Skip, reopen, and notes

- **Skip** needs a reason of at least 3 characters. The step is marked skipped, and the reason is saved exactly as written. Reasons are limited to 500 characters.
- **Reopen to correct** returns a completed or skipped step to pending. Its earlier completion stays in the run log. A reason is optional. Completing it again records the new values, and the build sheet says how many times the step was completed. In a Build, reopening step 13 or 14 returns steps 13 to 15 and every completed or skipped step after step 15 that applies to pending, because calibrating again takes the assembled unit apart. A timer running on a later step stops, and readings you typed for those steps but did not record are cleared. The run continues from step 13, and no step after step 15 takes values, can be completed, or has its timer started until steps 13 to 15 are done again. Step 15 takes its readings only after steps 13 and 14 are done. The reopen dialog says which steps come back before you confirm. Reopening step 15 alone reopens only step 15, and confirming step 14 after an idle gap reopens nothing.
- **Add a note** adds a note to the run, exactly as written, with the time. Notes are limited to 2,000 characters. A note can still be added after a run is finished.

## Pause points

When a section has no pending step left and the next step is in another section, the runner stops at a pause point. It says how many steps in the section were completed or skipped and what comes next, and offers a button to continue. A Build has five sections, which the app added so there are places to pause: Preparation, Scrubber canister, Oxygen calibration, Loop and oxygen supply, and Tests and final checks. They never reorder or renumber a step.

## The return after an idle gap

If a run sits idle longer than your idle-gap setting, the runner holds it. The default is 30 minutes. You can change it in [Settings](settings.md) from 10 minutes to 24 hours.

A run whose last entry was made on another device is held the same way, however quickly you took it over: two devices' clocks can differ, so the app cannot tell how long the run sat, and says "Not known". The same holds when this device's clock was set back. Once the app has seen that a return is due, it keeps asking for it, even if the clock is corrected afterwards. Adding a note does not end a gap.

The screen "This run sat idle" shows how long it sat and how many steps need a recheck. Nothing can be recorded until you press "Record the return", but the run can still be abandoned during the hold. A timer that has reached its minimum does not by itself let a step through the hold, and a timer that is still running is left as it is. After you record the return, the steps listed under "Recheck before you continue" are handled one at a time:

- A step without a timer is either confirmed again (for example "Confirm step 22 again" in a Build) or reopened to redo it. Confirming records a confirmation only, with the time. It never replaces a recorded value. It cannot show whether you actually did the check again, and the step text asks you to look or check again now before you confirm.
- A step with a timer is never confirmed. Its only action is "Reopen step 24 to run it again". You run the timed test again from the start. Like any step that is not done, it can also be skipped with a reason, and the reason stays on the run's record. No text in the app states a condition under which an earlier timed test still counts.
- The Quick check's oxygen flush and calibration step has no timer and is never confirmed either. It is reopened and done again, unless you skip it with a reason: the flush, the cell readings, and the calibration check on the HUD and the controller, so the readings and the calibration check come from after the gap. That means checking the calibration again, and recalibrating if the check calls for it, not necessarily a new calibration.
- In a Build, the two pressure tests (steps 24 and 25) are marked for a recheck only while step 26 is not yet completed or skipped. The prebreathe (step 28) is not marked. After a gap the runner takes pending steps in list order, as on a first pass. It does not check where the oxygen stands, and it enforces no order of the tests beyond that. Reopening the flush (step 13) or the calibration (step 14) returns steps 13 to 15 and every completed or skipped step after step 15 that applies to pending, as it does at any other time. Confirming step 14 reopens nothing.

A refused confirmation reads "Not recorded". It means only that nothing was recorded, not that the step or the unit changed.

The recheck is this app's addition. The manufacturer's lists have no such step, and the screen says so. A reload in the middle of a return brings you back to the same place.

## Step notes: "Why"

Many steps have a "Why" control. Opening it shows "Why this matters": a short explanation of what the step protects against, in this app's own words, with its sources listed. It opens on request, never has to be read to complete a step, and records nothing.

The note says this is the app's explanation and not the manufacturer's text. It says why a step matters and never how to do it. It never reassures and may say what a step cannot rule out. For the proofread sheet of every note and its sources, see [Step notes](../step-notes.md).

## Steps and fields added by this app

The app marks anything the manufacturer's list for your generation does not have, wherever it is shown, with the words "Added by this app".

- **One added step.** On a second generation unit, the Post Dive section "Right after the dive" has a power-down step after the six printed items. The printed list has no such item, and the first generation list does. The step shows its mark and a sentence saying where it comes from.
- **Added fields.** A field is added when the official item prints no blank for the value, for example the fourth cell position 3H, the leak-down pressures at Build step 27, and the fields on a Quick check and Post Dive. The mark sits beside the field's label. A step in which every field is added says so once.
- **Added or applied ranges.** On a Quick check, which prints no ranges, the app applies the manufacturer's Assembly ranges to the same readings, and the flag says so. Where no official list prints a range for a reading (cell 3H), the app applies one, and the flag says so.
- **Pause points, timer labels, and rechecks** are also this app's.

[Checklist content](../checklist-content.md) lists every addition and why it is there.

## Finishing a list

When every step that applies is done or skipped, the runner shows "Every step is done or skipped". "Finish [list]" records the end of the list and the cell check thresholds in use. A finished list cannot be continued, but notes can still be added. The summary is covered in [History and build sheets](history.md).

"Abandon the run" is a neutral button, never gold. Its confirmation has no gold button and opens with focus on Cancel. An abandoned run is kept on this device, marked abandoned, with every step recorded so far. It cannot be continued.

## Run details

Above the list of steps, a closed "Run details" group holds four optional fields: Diver, Unit serial, Location, and Buddy, prefilled from the run's header. They are kept on this device and in your exports. Diver, Location, and Buddy are sent nowhere. The serial syncs with the run on a device that syncs. They are editable while the run is active and read only once it ends.

## When something is not recorded

A refused action reads "Not recorded" with the reason. A failed write reads "Not saved": the action was not saved on this device, so nothing was recorded, and you should try again.

For the rules behind all of this, see [Run engine](../engine.md).
