# Running a list

The runner is where you work through a list. It shows one step at a time, records what you type, and keeps a log of everything you do. The procedure stays with the manufacturer's manual, which every list links to. The optional **Show 3D** button shows the step in focus on the [3D model](../rig.md), with a short motion illustration for ten Assembly steps. The model is approximate, cannot verify assembly, and completes nothing.

## The four lists

| List | What the app says it is for | Steps |
| --- | --- | --- |
| Assembly | The full build, start to finish. For training, for a return after time away, or for every build if you prefer the long list. | 30, in five pause-point sections |
| Survival | The short list of critical checks before every dive, for a diver current on the unit. | 6 |
| Preflight | Geared up and about to enter the water. Run it before every dive. | 6 |
| Post Dive | After every dive, once you are out of the water, then once more at the end of the diving day. | 18 on Gen 1, 19 on Gen 2, in two sections |

The step counts for the manufacturer's lists are the same in both generations. The Gen 2 Post Dive list has one more step that the manufacturer's list does not have. See [Steps and fields added by this app](#steps-and-fields-added-by-this-app). Assembly keeps the official numbers 1 to 30. The other lists have no official numbers, so their steps show by position.

The full wording, values, and fields of every step are in the proofread sheet, [Checklist content](../checklist-content.md). That sheet describes this project's wording for comparison with the manufacturer's documents, and it holds no manufacturer text.

## One step in focus

The step card shows the list and section, the place in the list, the official step number where there is one, the action in large type, its detail, its fields, and its timer. The header shows progress as "n of m done or skipped".

Each step is completed on its own. There is no way to complete several steps at once, and no "complete all". Buttons read "Complete step 12", "Skip", and "Add a note". "All steps" opens an overview of every step with its state, and "Back to the step" returns.

Completing or skipping moves you to the next step that applies and is still pending. A step can depend on an earlier answer. If an answer changes after a later step was completed, that step is marked stale: "An earlier answer changed after this step was completed". Reopen it and complete it again so its record matches.

In Assembly, steps 13 to 15 (the oxygen flush, the calibration, and the cell readings in oxygen) go in order. The app refuses a later one of the three while an earlier one is still pending, and names the step to do first.

## Typed readings and range flags

A step with a reading needs the value typed before it can be completed. The button stays unavailable, with the reason beside it, until the values are in: "Type a value for [fields] to complete this step."

- Numbers are typed as text and stored exactly as typed. The app never rounds, pads, converts, or reformats what you type. Display formatting does not change the stored value.
- Type the number as the display shows it: digits and one decimal point or comma. Type the decimal on a cell millivolt reading when your display shows one.
- Pressures are recorded in the unit you chose and never converted.

A value outside its expected range shows a flag at once. The value is still recorded exactly as typed. Both ends of a range belong to it, so a value equal to the minimum or the maximum raises no flag. The flag says where the range comes from: whether the manufacturer's Assembly list prints that range for that reading, or whether this app applies it. Where this app applies a range, the flag says so. A flag is not a verdict.

## Timers

Three Assembly steps have timers: the negative pressure test (step 24, minimum 30 seconds), the positive pressure test (step 25, minimum 2 minutes), and the prebreathe (step 28, minimum 5 minutes). The minimums are the official ones. The countdown and the labels are the app's.

- "Start the timer" begins the step. The timer shows the time remaining to the minimum, then the time past it. It stays gold when the minimum is reached.
- Completing is unavailable until the minimum is reached: "Available when the minimum is reached. To finish before it, use Finish early."
- When the minimum is reached, the app plays a tone and vibrates, if the device can and your [Settings](settings.md) allow. These work only while the app is showing. A web page cannot signal from a locked phone or from the background.
- A timer keeps time from the clock, so it survives a reload and cannot stall. You can let it run past the minimum; the app never shortens the minimum.
- "Restart" and "Stop the timer" act at once under 10 seconds. After 10 seconds they ask first, naming how long it has run and saying that time will not count toward the minimum.

::: info The prebreathe is an oxygen-control check
The app labels the prebreathe timer as an oxygen-control check. It is not a CO2 test and not a scrubber test, and the app never describes it as either. The note on the step says that a prebreathe does not reliably reveal a scrubber fault.
:::

### Finishing a timed test early

"Finish early" opens "Finish the timer early". It asks for a reason and writes an override, with your reason, to the run log. The button reads "Record the override and complete". The run summary and the build sheet show every override, with how long the timer had run against its minimum.

## Skip, reopen, and notes

- **Skip** needs a reason of at least 3 characters. The step is marked skipped, and the reason is saved exactly as written. Reasons are limited to 500 characters.
- **Reopen to correct** returns a completed or skipped step to pending. Its earlier completion stays in the run log. A reason is optional. Completing it again records the new values, and the build sheet says how many times the step was completed. In Assembly, reopening step 13 or 14 returns all three of steps 13 to 15 to pending, so the flush, the calibration, and the oxygen readings are done again in order.
- **Add a note** adds a note to the run, exactly as written, with the time. Notes are limited to 2,000 characters. A note can still be added after a run is finished.

## Pause points

When a section has no pending step left and the next step is in another section, the runner stops at a pause point. It says how many steps in the section were completed or skipped and what comes next, and offers a button to continue. Assembly has five sections, which the app added so there are places to pause: Preparation, Scrubber canister, Oxygen calibration, Loop and oxygen supply, and Tests and final checks. They never reorder or renumber a step.

## The return after an idle gap

If a run sits idle longer than your idle-gap setting, the runner holds it. The default is 30 minutes. You can change it in [Settings](settings.md) from 10 minutes to 24 hours.

The screen "This run sat idle" shows how long it sat and how many steps need a recheck. Nothing can be recorded until you press "Record the return". Then the steps listed under "Recheck before you continue" are handled one at a time:

- A step without a timer is either confirmed again ("Confirm step 12 again") or reopened to redo it. Confirming records a confirmation only, with the time. It never replaces a recorded value. It cannot show whether you actually did the check again, and the step text asks you to look or check again now before you confirm.
- A step with a timer is never confirmed. Its only action is "Reopen step 24 to run it again". You run the timed test again from the start. No text in the app states a condition under which an earlier timed test still counts.
- Survival's oxygen flush and calibration step has no timer and is never confirmed either. It is reopened and done again, so its cell readings and its calibration come from after the gap.
- In Assembly, the two pressure tests (steps 24 and 25) are listed only while step 26 is still pending, so a repeat keeps the official order with the oxygen closed. The prebreathe is not listed. Reopening the flush (step 13) or the calibration (step 14) returns steps 13 to 15 to pending, as it does at any other time.

The recheck is this app's addition. The manufacturer's lists have no such step, and the screen says so. A reload in the middle of a return brings you back to the same place.

## Step notes: "Why"

Many steps have a "Why" control. Opening it shows "Why this matters": a short explanation of what the step protects against, in this app's own words, with its sources listed. It opens on request, never has to be read to complete a step, and records nothing.

The note says this is the app's explanation and not the manufacturer's text. It says why a step matters and never how to do it. It never reassures and may say what a step cannot rule out. For the proofread sheet of every note and its sources, see [Step notes](../step-notes.md).

## Steps and fields added by this app

The app marks anything the manufacturer's list for your generation does not have, wherever it is shown, with the words "Added by this app".

- **One added step.** On a second generation unit, the Post Dive section "Right after the dive" has a power-down step after the six printed items. The printed list has no such item, and the first generation list does. The step shows its mark and a sentence saying where it comes from.
- **Added fields.** A field is added when the official item prints no blank for the value, for example the fourth cell position 3H, the "slow to respond" marks, the leak-down pressures at Assembly step 27, and the fields on Survival and Post Dive. The mark sits beside the field's label. A step in which every field is added says so once.
- **Added ranges.** Where this app applies a range the manufacturer's Assembly list does not print for a reading, the flag says so.
- **Pause points, timer labels, and rechecks** are also this app's.

[Checklist content](../checklist-content.md) lists every addition and why it is there.

## Finishing a list

When every step that applies is done or skipped, the runner shows "Every step is done or skipped". "Finish [list]" records the end of the list and the cell check thresholds in use. A finished list cannot be continued, but notes can still be added. The summary is covered in [History and build sheets](history.md).

"Abandon the run" is a neutral button, never gold. Its confirmation has no gold button and opens with focus on Cancel. An abandoned run is kept on this device, marked abandoned, with every step recorded so far. It cannot be continued.

## Run details

Above the list of steps, a closed "Run details" group holds four optional fields: Diver, Unit serial, Location, and Buddy, prefilled from the run's header. They are kept on this device and in your exports, and sent nowhere. They are editable while the run is active and read only once it ends.

## When something is not recorded

A refused action reads "Not recorded" with the reason. A failed write reads "Not saved": the action was not saved on this device, so nothing was recorded, and you should try again.

For the rules behind all of this, see [Run engine](../engine.md).
