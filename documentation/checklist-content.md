# Checklist content: owner's proofread

This document is for proofreading the four checklists against the manufacturer's documents. It shows this project's wording, the values, the fields, and the timers for every step, for both unit generations. It does not contain the manufacturer's text. Open the official document beside it and compare step by step:

- First generation: [O2ptima CM user manual, Rev D, August 2022](https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf), and the standalone [O2ptima CMCL Assembly Guide Checklist, August 2024](https://diverite.com/wp-content/uploads/2024/08/O2ptima-CM-Assembly-Checklist.pdf) (a standalone checklist document, distinct from the user manual).
- Second generation: [O2ptima CM user manual, second generation, Rev E, November 2026](https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf).

The manufacturer's current checklist and manual are authoritative. This app is unofficial and never replaces them or training.

**What to check on each row:** the step sits at the same number or position as in the official list; it asks for the same actions, no more and no fewer; every number and unit matches; nothing reads as reassurance or as a verdict. The last two columns are this project's own wording with no official counterpart: read each timer label and each re-verification text for what it asks the diver to assert.

**One step is not in the printed list it sits in.** The Post Dive power-down step on a second generation unit was added by this app on the owner's decision of 19 December 2026 (decision D19). Its row is marked "Added by this app" and shows the sentence the diver reads about where it comes from. It has no line in the printed second generation list to compare with. Compare it with the post-dive section of the second generation manual.

**Some fields are not in the printed list either.** A field the official item prints no blank for is marked in the data, and its line in section 3 reads `marked "Added by this app"` after the field id. Where every field of a step is added, the cell opens with the one sentence that says so. The rule, the audit of every field, and the words are in section 7.

**How this document stays true.** The tables in section 3 are generated from the data in `src/checklists/`. A test (`src/checklists/docs.test.ts`) fails when a step's wording, a field label, a hint, a timer, a timer label, a re-verification text, or the mark and origin note of an added step in the data is missing from this document, when the document shows a re-verification text, a timer label, or an added-step mark the data does not hold, and when the document and the data disagree about which fields are added.

**Names.** The app shows Assembly as "Build" and Survival as "Quick check" (`LIST_NAMES` in `src/app/words.ts`; owner's decision, 22 December 2026), with the manual's names in small print. The content, the stored records, and this document keep the manual's names, and "a build" here means either of the two.

**Versions.** Nothing has been released. The manifest in `src/checklists/manifest.ts` is append-only: any change to wording, to a value, or to a mark of origin raises a version, appends a hash, and needs a new proofread. The independent wording review of 19 December 2026 read version 1 of every list; a second review and wording fix passes on 20 December 2026 led to the current versions: Assembly is at structure version 6 and text version 6; Survival is at structure version 4 and text version 4; Preflight is at structure version 1 and text version 3; Post Dive is at structure version 2 and text version 3. No released build has shown an earlier version, so replaced content is not kept in the code: its hashes stay in the manifest as the record of what was reviewed. Decision D18 has the reason.

**Step notes.** The "Why" note a diver can open on a step is a separate layer with its own versions and its own proofread sheet: [step-notes.md](step-notes.md).

## 1. Summary

| List | Gen 1 steps | Gen 2 steps | Sections (steps) | Timed steps | Same structure in both generations |
| --- | --- | --- | --- | --- | --- |
| Assembly | 30 | 30 | `preparation` (6), `scrubber` (6), `calibration` (3), `loop` (8), `tests` (7) | 3 | yes |
| Survival | 6 | 6 | `checks` (6) | 0 | yes |
| Preflight | 6 | 6 | `entry` (6) | 0 | yes |
| Post Dive | 18 | 19: the 18 printed items and 1 added step | `after-dive` (6; Gen 2: 6 and 1 added), `end-of-day` (12) | 0 | `end-of-day` yes, `after-dive` no |

- Assembly keeps the official numbers 1 to 30 in order. The other three lists are not numbered by the manufacturer, so their steps carry no official number and are shown by position.
- Structure is shared between generations only where the official lists are the same: all of Assembly, Survival, and Preflight, and the end-of-day group of Post Dive. Wording differs between generations in two places: Assembly step 21, and the Post Dive power-down step.
- Every step is the manufacturer's except one. The count of manufacturer steps in each list equals the official count: 30, 6, 6, and 18, in both generations. The one added step is the power-down step in the second generation Post Dive list.
- Date, location, and buddy are the run header, not steps.

## 2. When each list is run

Both manuals say the same thing about when each list is meant to be used. In this project's words:

| List | The manufacturer's intent | Where the app says it |
| --- | --- | --- |
| Assembly | The complete build. For divers in training, and for anyone coming back to the unit after a break who wants the detailed list. Some divers use it for every build and keep the copies as a dive log. | The Assembly purpose line. |
| Survival | The short list of critical checks, for a diver who knows the unit thoroughly and is diving it actively. It is run before every dive, and again before each further dive on the same day. | The Survival purpose line. |
| Preflight | Once geared up, right before getting in the water, on every dive. The manual suggests keeping a copy attached to the unit. | The Preflight purpose line, and the standing reminder at the end of Assembly. |
| Post Dive | After the dive. It has two groups: items done right after every dive once out of the water, and items done at the end of the diving day. | The Post Dive purpose line and its two sections. |

Assembly and Survival overlap on purpose: the manual describes them as two ways to do the same pre-dive checks, one long and one short. Neither replaces Preflight. The last Survival item and the Assembly reminder both send the diver to Preflight.

For the Today screen this means: a build is either Assembly or Survival; Preflight follows before every entry; the after-dive group follows every dive; the end-of-day group runs once.

## 3. The lists

Each row shows the action on the first line and the detail below it. Field lines give the label, the field id, the mark of a field this app added, what is typed, whether it is required, the expected range and where the range comes from, the cell binding, and the hint shown under the box. After a range, "(manufacturer)" means the governing checklist prints that range for that reading, "(app, from Assembly)" means the governing checklist (Survival) prints no range and this app applies the Assembly checklist's range for that reading, and "(app)" means no official list prints a range for that reading (cell 3H) and this app applies it (section 7.1). The timer column gives the official minimum and the name the app shows for the timer. The last column says whether the step is rechecked after an idle gap (confirmed again or reopened and run again) and shows the text the diver reads then (section 8). A step this app added shows "(added)" beside its position, and its wording starts with the mark and the origin note the diver sees.

### Assembly

- **Gen 1** (`assembly.gen1`): tracks [O2ptima CMCL Assembly Guide Checklist, August 2024](https://diverite.com/wp-content/uploads/2024/08/O2ptima-CM-Assembly-Checklist.pdf). Structure version 6 (`fa9ef03ec3b0`), text version 6 (`a374b2885e72`). This link points to the standalone Assembly checklist, distinct from the Rev D user manual.
- **Gen 2** (`assembly.gen2`): tracks [O2ptima CM User Manual, 2nd Gen, Rev E, November 2026](https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf). Structure version 6 (`7c4dd2d7fce8`), text version 6 (`454568f387a1`).
- **Title:** Assembly
- **Purpose line:** The full build, start to finish. For training, for a return after time away, or for every build if you prefer the long list.
- **Standing reminders:** "Run Preflight before every dive, without exception."

#### Assembly: "Preparation" (`preparation`, a pause point added by this project), Gen 1 and Gen 2

| Official step | Step id | Wording (action, then detail) | Fields and values | Timer minimum and label | Re-verification after an idle gap |
| --- | --- | --- | --- | --- | --- |
| 1 | `disinfect-loop` | Sanitize and rinse the breathing loop components if skipped before storage.<br>Use Steramine on the canister and its lid, along with the DSV, loop hoses, and counterlungs, then rinse each piece and wait for it to dry. |  |  |  |
| 2 | `fill-cylinders` | Fill any cylinder that needs it.<br>Oxygen. Bailout and diluent. |  |  |  |
| 3 | `analyze-gas` | Analyze the oxygen, diluent, and bailout gases, and record the results.<br>Analyze the oxygen, diluent, and any bailout gases carried. The record holds O2 for the oxygen cylinder, and O2 and He for diluent and a second bailout gas. A carbon monoxide check is also recommended. | **Oxygen cylinder: O2 %** (`oxygen-o2`): number, %; required; role `oxygen-o2-percent`.<br>**Bailout 1 (diluent): O2 %** (`diluent-o2`): number, %; required; role `diluent-o2-percent`.<br>**Bailout 1 (diluent): He %** (`diluent-he`): number, %; optional; role `diluent-he-percent`.<br>**Bailout 2: O2 %** (`bailout2-o2`): number, %; optional; role `bailout2-o2-percent`.<br>**Bailout 2: He %** (`bailout2-he`): number, %; optional; role `bailout2-he-percent`. |  |  |
| 4 | `cells-in-air` | Turn on the handset, check each cell in air, and record the readings.<br>Check the oxygen cell display with the cells in ambient air. Expected for Analytical Industries cells: 10 to 14 mV. | **Cell 1** (`cell-1-mv`): number, mV; required; expected 10 to 14 mV (manufacturer); cell 1 in air; role `cell-mv`. Hint: "10 to 14 mV for Analytical Industries cells. App recording aid: type the decimal when the display shows one."<br>**Cell 2** (`cell-2-mv`): number, mV; required; expected 10 to 14 mV (manufacturer); cell 2 in air; role `cell-mv`. Hint: "10 to 14 mV for Analytical Industries cells. App recording aid: type the decimal when the display shows one."<br>**Cell 3C (controller)** (`cell-3c-mv`): number, mV; required; expected 10 to 14 mV (manufacturer); cell 3C in air; role `cell-mv`. Hint: "10 to 14 mV for Analytical Industries cells. App recording aid: type the decimal when the display shows one."<br>**Cell 3H (HUD)** (`cell-3h-mv`), marked "Added by this app": number, mV; optional; expected 10 to 14 mV (app); cell 3H in air; role `cell-mv`. Hint: "Optional. For a HUD-side display that shows millivolts. 10 to 14 mV for Analytical Industries cells, applied to cell 3H by this app. App recording aid: type the decimal when the display shows one." |  |  |
| 5 | `battery-voltages` | Fire the solenoid, check both battery voltages, and record them.<br>Switch to the low setpoint so the oxygen solenoid fires. External minimum: 7.6 V. Internal minimum: depends on the battery type. Then return the setpoint to 0.19. | **External battery** (`external-volts`): number, V; required; expected at least 7.6 V (manufacturer); role `battery-external-volts`. Hint: "Minimum 7.6 V while the solenoid fires."<br>**Internal battery** (`internal-volts`): number, V; required; role `battery-internal-volts`. Hint: "Minimum depends on the battery type." |  |  |
| 6 | `hud-check` | Turn on the HUD and check it.<br>It operates. Every LED works. The orientation is correct. |  |  |  |

#### Assembly: "Scrubber canister" (`scrubber`, a pause point added by this project), Gen 1 and Gen 2

| Official step | Step id | Wording (action, then detail) | Fields and values | Timer minimum and label | Re-verification after an idle gap |
| --- | --- | --- | --- | --- | --- |
| 7 | `inspect-canister` | Examine the canister, head, and lid.<br>No damage. No debris. |  |  |  |
| 8 | `scrubber-record` | Record the scrubber.<br>EAC or sorb, and the sorb type. New or used, and the minutes already used. | **Scrubber** (`kind`): choice: EAC (`eac`) or Sorb (`sorb`); required; role `scrubber-kind`.<br>**Sorb type** (`sorb-type`): text, up to 60 characters; required; shown when `kind` is `sorb`; role `scrubber-sorb-type`.<br>**Condition** (`condition`): choice: New (`new`) or Used (`used`); required; role `scrubber-condition`.<br>**Minutes used** (`minutes-used`): number, minutes; required; shown when `condition` is `used`; role `scrubber-minutes-used`. |  |  |
| 9 | `load-scrubber` | Load the scrubber canister.<br>Sorb: pack the canister. EAC: check the cartridge for damage, mark or note its direction, then install it.<br>*When `kind` is `eac`:* Check the EAC, mark or note its direction, and install it.<br>Look for damage on the cartridge. Mark or note which way it goes in.<br>*When `kind` is `sorb`:* Pack the canister with sorb. |  |  |  |
| 10 | `bore-plug` | Inspect the bore plug.<br>It is installed. It faces the correct way. |  |  |  |
| 11 | `install-head` | Prepare the head seals, then install the head on the canister.<br>Where they need it, lubricate the flat seal and the O-rings on the head. Confirm the premix tube has its O-ring. |  |  |  |
| 12 | `install-lid` | Prepare the lid, then install it on the canister.<br>The water trap is fitted in the lid. Where they need it, lubricate the flat seal and the O-rings on the lid. |  |  |  |

#### Assembly: "Oxygen calibration" (`calibration`, a pause point added by this project), Gen 1 and Gen 2

| Official step | Step id | Wording (action, then detail) | Fields and values | Timer minimum and label | Re-verification after an idle gap |
| --- | --- | --- | --- | --- | --- |
| 13 | `oxygen-flush` | Set up for calibration, then flush with oxygen.<br>Setup: calibration caps fitted, oxygen hose connected, controller on. Keep flushing until the PPO2 readings stop moving. |  |  | Marked, until `cells-in-oxygen` is no longer pending.<br>After an idle gap: Flush with oxygen again until the PPO2 readings stop moving. Confirm once they are steady with the calibration caps still fitted. To record a new flush, reopen step 13; reopening step 13 or step 14 returns steps 13 to 15 and any finished step after step 15 to pending. |
| 14 | `calibrate` | Run the calibration on the controller and on the HUD. |  |  | Marked.<br>After an idle gap: Check the PPO2 on the controller and on the HUD with oxygen at the cells. Confirm only if each reads the PPO2 expected for that device and gas; confirming step 14 keeps the calibration made before the gap and reopens nothing. Otherwise, or if you cannot check now, reopen step 13 for a new flush or reopen step 14; reopening step 13 or step 14 returns steps 13 to 15 and any finished step after step 15 to pending. |
| 15 | `cells-in-oxygen` | Check and record each cell in oxygen.<br>Read the millivolts while the canister is full of oxygen. Expected for Analytical Industries cells: 50 to 62 mV. Check that the readings hold steady. | **Cell 1** (`cell-1-mv`): number, mV; required; expected 50 to 62 mV (manufacturer); cell 1 in oxygen; role `cell-mv`. Hint: "50 to 62 mV for Analytical Industries cells. App recording aid: type the decimal when the display shows one."<br>**Cell 2** (`cell-2-mv`): number, mV; required; expected 50 to 62 mV (manufacturer); cell 2 in oxygen; role `cell-mv`. Hint: "50 to 62 mV for Analytical Industries cells. App recording aid: type the decimal when the display shows one."<br>**Cell 3C (controller)** (`cell-3c-mv`): number, mV; required; expected 50 to 62 mV (manufacturer); cell 3C in oxygen; role `cell-mv`. Hint: "50 to 62 mV for Analytical Industries cells. App recording aid: type the decimal when the display shows one."<br>**Cell 3H (HUD)** (`cell-3h-mv`), marked "Added by this app": number, mV; optional; expected 50 to 62 mV (app); cell 3H in oxygen; role `cell-mv`. Hint: "Optional. For a HUD-side display that shows millivolts. 50 to 62 mV for Analytical Industries cells, applied to cell 3H by this app. App recording aid: type the decimal when the display shows one."<br>**Cell 1 slow to respond** (`cell-1-slow`), marked "Added by this app": mark; optional; cell 1 in oxygen; role `cell-slow-response`.<br>**Cell 2 slow to respond** (`cell-2-slow`), marked "Added by this app": mark; optional; cell 2 in oxygen; role `cell-slow-response`.<br>**Cell 3C slow to respond** (`cell-3c-slow`), marked "Added by this app": mark; optional; cell 3C in oxygen; role `cell-slow-response`.<br>**Cell 3H slow to respond** (`cell-3h-slow`), marked "Added by this app": mark; optional; cell 3H in oxygen; role `cell-slow-response`. |  |  |

#### Assembly: "Loop and oxygen supply" (`loop`, a pause point added by this project), Gen 1 and Gen 2

| Official step | Step id | Wording (action, then detail) | Fields and values | Timer minimum and label | Re-verification after an idle gap |
| --- | --- | --- | --- | --- | --- |
| 16 | `water-trap-tubes` | Fit a water trap tube into each counterlung.<br>Exhale side: the black machined tube. |  |  |  |
| 17 | `mount-canister` | Put the assembled canister in position, then fasten it to the counterlungs. |  |  |  |
| 18 | `inspect-loop-parts` | Examine the breathing loop components before assembling the loop.<br>Check the loop hoses along with their fittings and O-rings, as well as the DSV, its mouthpiece, and the mushroom valves. |  |  |  |
| 19 | `dsv-stereo-check` | Join the DSV and the loop hoses, then do a stereo check.<br>The check confirms which way the gas flows. |  |  |  |
| 20 | `connect-loop-hoses` | Attach the loop hoses to the counterlungs, then recheck the fittings.<br>Every loop fitting is tight. |  |  |  |
| 21 | `route-cables` | *Gen 1:* Run the controller and HUD cables to the electronics canisters.<br>Plug each one in. Tuck the spare length into the counterlung pockets.<br>*Gen 2:* Run the controller and HUD cables to the electronics canisters.<br>Plug each one in. Tuck the spare length into the counterlung pocket. |  |  |  |
| 22 | `oxygen-supply` | Connect the oxygen supply to the head and the oxygen MAV.<br>Solenoid supply hose: onto the fitting on the head. Manual add feed: onto the oxygen MAV. Inline shutoff: on, and locked open with the lock clip. |  |  | Marked.<br>After an idle gap: Look at the oxygen supply now. Solenoid supply hose: on the fitting on the head. Manual add feed: on the oxygen MAV. Inline shutoff: on, with the lock clip in place. Confirm only if all three hold. If anything has changed, reopen this step and do it again. |
| 23 | `cover-and-cylinder` | Close the canister cover, then mount the oxygen cylinder.<br>Cover: clipped and tight. Cylinder: mounted, regulator attached, oxygen hose on the Y block. |  |  |  |

#### Assembly: "Tests and final checks" (`tests`, a pause point added by this project), Gen 1 and Gen 2

| Official step | Step id | Wording (action, then detail) | Fields and values | Timer minimum and label | Re-verification after an idle gap |
| --- | --- | --- | --- | --- | --- |
| 24 | `negative-test` | Run a negative pressure test with the ADV turned off.<br>Hold the test for at least 30 seconds. |  | 30 s<br>Timer label: **Negative pressure test** | Marked, until `oxygen-on` is no longer pending.<br>After an idle gap: The negative pressure test showed whether the loop held when it was run. It shows nothing about the unit now. Reopen this step and run the test again. |
| 25 | `positive-test` | Run a positive pressure test with the counterlung exhaust valve closed.<br>Hold the test for at least 2 minutes. |  | 120 s (2 min)<br>Timer label: **Positive pressure test** | Marked, until `oxygen-on` is no longer pending.<br>After an idle gap: The positive pressure test showed whether the loop held when it was run. It shows nothing about the unit now. Reopen this step and run the test again. |
| 26 | `oxygen-on` | Open the oxygen cylinder and record its pressure. | **Oxygen cylinder pressure** (`oxygen-pressure`): number, bar or psi, the diver's unit; required; role `oxygen-cylinder-pressure`. Hint: "The manufacturer's Assembly checklist prints bar for this blank. This app records the pressure in the unit chosen in Settings, exactly as typed." |  |  |
| 27 | `leak-down` | Close the oxygen cylinder, then do a leak-down check. | *Every field in this step is added by this app: the manufacturer's checklist has no blank for these values.*<br>**Pressure at start** (`start-pressure`), marked "Added by this app": number, bar or psi, the diver's unit; optional; role `leakdown-start-pressure`.<br>**Pressure at end** (`end-pressure`), marked "Added by this app": number, bar or psi, the diver's unit; optional; role `leakdown-end-pressure`. |  |  |
| 28 | `prebreathe` | Set up, then prebreathe for 5 minutes.<br>First: oxygen cylinder open again, counterlung exhaust valve open, setpoint 0.5. During the prebreathe, confirm the solenoid operates correctly. This is an oxygen-control check. |  | 300 s (5 min)<br>Timer label: **Prebreathe: oxygen-control check** | Not marked (section 8, decision D26). |
| 29 | `computer-gases` | Check the gases and the mode in each computer.<br>Each computer has the right onboard gas and bailout gases set up and selected. Each computer is in CC mode. |  |  |  |
| 30 | `bailout-regulators` | Check the bailout regulators, then install them.<br>Hoses. Mouthpieces. Hose fittings tight. |  |  |  |

### Survival

- **Gen 1** (`survival.gen1`): tracks [O2ptima CM User Manual, Rev D, August 2022](https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf). Structure version 4 (`c1e914b44511`), text version 4 (`7874103e4443`).
- **Gen 2** (`survival.gen2`): tracks [O2ptima CM User Manual, 2nd Gen, Rev E, November 2026](https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf). Structure version 4 (`5c0875650be8`), text version 4 (`151e489faa5b`).
- **Title:** Survival
- **Purpose line:** The short list of critical checks before every dive, for divers thoroughly familiar with the unit and actively diving it. Repeat it before each dive of the day.
- **Standing reminders:** none

#### Survival: "Critical checks" (`checks`, the manufacturer's group), Gen 1 and Gen 2

| Position | Step id | Wording (action, then detail) | Fields and values | Timer minimum and label | Re-verification after an idle gap |
| --- | --- | --- | --- | --- | --- |
| 1 | `scrubber-installed` | Confirm the scrubber parts are installed correctly.<br>Scrubber media. Bore plug. Premix tube O-ring. |  |  |  |
| 2 | `cylinder-contents` | Confirm the gas and the pressure in the diluent and oxygen cylinders. |  |  | Marked.<br>After an idle gap: Check the gas and the pressure in the diluent and oxygen cylinders again now. Then confirm this step. |
| 3 | `valves-and-pressure-checks` | Check the DSV mushroom valves, then run positive and negative checks.<br>Positive and negative loop pressure checks. |  |  | Marked.<br>After an idle gap: Check the DSV mushroom valves and run positive and negative loop pressure checks again now. Then confirm this step. |
| 4 | `voltages-and-cells-air` | Check internal and external battery voltages and each cell in air, then record them. | *Every field in this step is added by this app: the manufacturer's checklist has no blank for these values.*<br>**Internal battery** (`internal-volts`), marked "Added by this app": number, V; required; role `battery-internal-volts`. Hint: "Minimum depends on the battery type, from the Assembly list (applied by this app)."<br>**External battery** (`external-volts`), marked "Added by this app": number, V; required; expected at least 7.6 V (app, from Assembly); role `battery-external-volts`. Hint: "Minimum 7.6 V while the solenoid fires, from the Assembly list (applied by this app)."<br>**Cell 1** (`cell-1-mv`), marked "Added by this app": number, mV; required; expected 10 to 14 mV (app, from Assembly); cell 1 in air; role `cell-mv`. Hint: "10 to 14 mV for Analytical Industries cells, from the Assembly list (applied by this app). App recording aid: type the decimal when the display shows one."<br>**Cell 2** (`cell-2-mv`), marked "Added by this app": number, mV; required; expected 10 to 14 mV (app, from Assembly); cell 2 in air; role `cell-mv`. Hint: "10 to 14 mV for Analytical Industries cells, from the Assembly list (applied by this app). App recording aid: type the decimal when the display shows one."<br>**Cell 3C (controller)** (`cell-3c-mv`), marked "Added by this app": number, mV; required; expected 10 to 14 mV (app, from Assembly); cell 3C in air; role `cell-mv`. Hint: "10 to 14 mV for Analytical Industries cells, from the Assembly list (applied by this app). App recording aid: type the decimal when the display shows one."<br>**Cell 3H (HUD)** (`cell-3h-mv`), marked "Added by this app": number, mV; optional; expected 10 to 14 mV (app); cell 3H in air; role `cell-mv`. Hint: "Optional. For a HUD-side display that shows millivolts. 10 to 14 mV for Analytical Industries cells, applied to cell 3H by this app. App recording aid: type the decimal when the display shows one." |  |  |
| 5 | `oxygen-flush-and-calibration` | Flush with oxygen, check and record each cell, and confirm calibration.<br>Calibration is confirmed on the HUD and on the controller. | *Every field in this step is added by this app: the manufacturer's checklist has no blank for these values.*<br>**Cell 1** (`cell-1-mv`), marked "Added by this app": number, mV; required; expected 50 to 62 mV (app, from Assembly); cell 1 in oxygen; role `cell-mv`. Hint: "50 to 62 mV for Analytical Industries cells, from the Assembly list (applied by this app). App recording aid: type the decimal when the display shows one."<br>**Cell 2** (`cell-2-mv`), marked "Added by this app": number, mV; required; expected 50 to 62 mV (app, from Assembly); cell 2 in oxygen; role `cell-mv`. Hint: "50 to 62 mV for Analytical Industries cells, from the Assembly list (applied by this app). App recording aid: type the decimal when the display shows one."<br>**Cell 3C (controller)** (`cell-3c-mv`), marked "Added by this app": number, mV; required; expected 50 to 62 mV (app, from Assembly); cell 3C in oxygen; role `cell-mv`. Hint: "50 to 62 mV for Analytical Industries cells, from the Assembly list (applied by this app). App recording aid: type the decimal when the display shows one."<br>**Cell 3H (HUD)** (`cell-3h-mv`), marked "Added by this app": number, mV; optional; expected 50 to 62 mV (app); cell 3H in oxygen; role `cell-mv`. Hint: "Optional. For a HUD-side display that shows millivolts. 50 to 62 mV for Analytical Industries cells, applied to cell 3H by this app. App recording aid: type the decimal when the display shows one."<br>**Cell 1 slow to respond** (`cell-1-slow`), marked "Added by this app": mark; optional; cell 1 in oxygen; role `cell-slow-response`.<br>**Cell 2 slow to respond** (`cell-2-slow`), marked "Added by this app": mark; optional; cell 2 in oxygen; role `cell-slow-response`.<br>**Cell 3C slow to respond** (`cell-3c-slow`), marked "Added by this app": mark; optional; cell 3C in oxygen; role `cell-slow-response`.<br>**Cell 3H slow to respond** (`cell-3h-slow`), marked "Added by this app": mark; optional; cell 3H in oxygen; role `cell-slow-response`. |  | Marked (run again; never confirmed).<br>After an idle gap: The earlier oxygen flush, cell readings, and calibration check show what held when they were done. Reopen this step to flush with oxygen, check and record each cell, and confirm calibration on the HUD and the controller again. |
| 6 | `preflight-next` | Before you dive, run Preflight. |  |  |  |

### Preflight

- **Gen 1** (`preflight.gen1`): tracks [O2ptima CM User Manual, Rev D, August 2022](https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf). Structure version 1 (`469d8b31548f`), text version 3 (`0a5a37da7634`).
- **Gen 2** (`preflight.gen2`): tracks [O2ptima CM User Manual, 2nd Gen, Rev E, November 2026](https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf). Structure version 1 (`0e248a736f33`), text version 3 (`04137249fd0c`).
- **Title:** Preflight
- **Purpose line:** Geared up and about to enter the water. Run it before every dive.
- **Standing reminders:** Gen 1: "Do a bubble check on every dive." "Know your PO2 at all times." Gen 2: none

#### Preflight: "Before entry" (`entry`, the manufacturer's group), Gen 1 and Gen 2

| Position | Step id | Wording (action, then detail) | Fields and values | Timer minimum and label | Re-verification after an idle gap |
| --- | --- | --- | --- | --- | --- |
| 1 | `gas-on` | Turn on the gas and verify it.<br>Cylinders on. Inline shutoffs on. Pressures verified. |  |  | Marked.<br>After an idle gap: Check the gas again now. Cylinders on. Inline shutoffs on. Pressures verified. Confirm only when all three hold. |
| 2 | `adv-and-mavs` | Confirm the ADV works and check the manual add valves. |  |  | Marked.<br>After an idle gap: Test the ADV and the manual add valves again now. Confirm only if each one works. |
| 3 | `handsets-and-hud` | Confirm each handset and the HUD are on and operating. |  |  | Marked.<br>After an idle gap: Check each handset and the HUD again now. Confirm only if each one is on and operating. |
| 4 | `prebreathe` | Prebreathe the loop.<br>Setpoint verified. PO2 confirmed. This is an oxygen-control check. |  |  | Marked.<br>After an idle gap: Prebreathe the loop again now. Verify the setpoint. Confirm the PO2. Then confirm this step. |
| 5 | `bcd-and-drysuit` | Test each BCD or dry suit system you wear and confirm its functions work. |  |  | Marked.<br>After an idle gap: Test each BCD or dry suit system you wear again now. Confirm only if its functions work. |
| 6 | `bailout` | Don the bailout and verify it works.<br>Check the bailout pressures. |  |  | Marked.<br>After an idle gap: Check the bailout again now: donned, working, pressures checked. Confirm only when all three hold. |

### Post Dive

- **Gen 1** (`postDive.gen1`): tracks [O2ptima CM User Manual, Rev D, August 2022](https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf). Structure version 2 (`cc88d02666d3`), text version 3 (`107ef56b4444`).
- **Gen 2** (`postDive.gen2`): tracks [O2ptima CM User Manual, 2nd Gen, Rev E, November 2026](https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf). Structure version 2 (`3a7a3ba030ce`), text version 3 (`2ae8f637ee61`).
- **Title:** Post Dive
- **Purpose line:** After each dive, once clear of the water. Then once more when the diving day finishes.
- **Standing reminders:** none

#### Post Dive: "Right after the dive" (`after-dive`, the manufacturer's group), Gen 1 only

| Position | Step id | Wording (action, then detail) | Fields and values | Timer minimum and label | Re-verification after an idle gap |
| --- | --- | --- | --- | --- | --- |
| 1 | `close-dsv` | Shut the DSV. |  |  | Marked.<br>After an idle gap: Look at the DSV now. Confirm only if it is still shut. If it was opened, reopen this step and shut it again. |
| 2 | `setpoint-low` | Lower the setpoint to 0.19 PO2. |  |  |  |
| 3 | `battery-voltages` | Check the battery voltages.<br>Recording the readings here is optional. | *Every field in this step is added by this app: the manufacturer's checklist has no blank for these values.*<br>**External battery** (`external-volts`), marked "Added by this app": number, V; optional; role `battery-external-volts`.<br>**Internal battery** (`internal-volts`), marked "Added by this app": number, V; optional; role `battery-internal-volts`. |  |  |
| 4 | `oxygen-and-dive-time` | Record the oxygen pressure remaining and the total dive time.<br>This record is for working out scrubber usage. | *Every field in this step is added by this app: the manufacturer's checklist has no blank for these values.*<br>**Oxygen pressure remaining** (`oxygen-pressure`), marked "Added by this app": number, bar or psi, the diver's unit; required; role `oxygen-pressure-remaining`.<br>**Total dive time** (`dive-time`), marked "Added by this app": number, minutes; required; role `dive-time-minutes`. |  |  |
| 5 | `close-valves` | Once out of the water with the unit removed, shut the cylinder valves and bleed down.<br>Never close the cylinder valves while in the water or wearing the unit. Bleed down through the manual add valves. |  |  | Marked.<br>After an idle gap: Check every cylinder valve now. Confirm only if each one is still shut. If one was opened, reopen this step and do it again. |
| 6 | `power-off` | Dry the HUD electrical contacts, then power down the HUD and controller. |  |  | Marked.<br>After an idle gap: Look at the HUD and the controller now. Wet contacts can switch the electronics back on. Confirm only if both are still off. If either is on, reopen this step and do it again. |

#### Post Dive: "Right after the dive" (`after-dive`, the manufacturer's group), Gen 2 only

| Position | Step id | Wording (action, then detail) | Fields and values | Timer minimum and label | Re-verification after an idle gap |
| --- | --- | --- | --- | --- | --- |
| 1 | `close-dsv` | Shut the DSV. |  |  | Marked.<br>After an idle gap: Look at the DSV now. Confirm only if it is still shut. If it was opened, reopen this step and shut it again. |
| 2 | `cylinder-contents` | Confirm the gas and the pressure in the diluent and oxygen cylinders. |  |  |  |
| 3 | `setpoint-low` | Lower the setpoint to 0.19 PO2. |  |  |  |
| 4 | `battery-voltages` | Check the battery voltages.<br>Recording the readings here is optional. | *Every field in this step is added by this app: the manufacturer's checklist has no blank for these values.*<br>**External battery** (`external-volts`), marked "Added by this app": number, V; optional; role `battery-external-volts`.<br>**Internal battery** (`internal-volts`), marked "Added by this app": number, V; optional; role `battery-internal-volts`. |  |  |
| 5 | `oxygen-and-dive-time` | Record the oxygen pressure remaining and the total dive time.<br>This record is for working out scrubber usage. | *Every field in this step is added by this app: the manufacturer's checklist has no blank for these values.*<br>**Oxygen pressure remaining** (`oxygen-pressure`), marked "Added by this app": number, bar or psi, the diver's unit; required; role `oxygen-pressure-remaining`.<br>**Total dive time** (`dive-time`), marked "Added by this app": number, minutes; required; role `dive-time-minutes`. |  |  |
| 6 | `close-valves` | Once out of the water with the unit removed, shut the cylinder valves and bleed down.<br>Never close the cylinder valves while in the water or wearing the unit. Bleed down through the manual add valves. |  |  | Marked.<br>After an idle gap: Check every cylinder valve now. Confirm only if each one is still shut. If one was opened, reopen this step and do it again. |
| 7 (added) | `power-off` | **Added by this app.** The printed Gen 2 list has no such item, but the post-dive section of the same manual describes it and the Gen 1 list has it.<br>Switch off the controller and the HUD.<br>Wet contacts can switch them back on. Check that both stay off. |  |  | Marked.<br>After an idle gap: Look at the controller and the HUD now. Wet contacts can switch the electronics back on. Confirm only if both are still off. If either is on, reopen this step and do it again. |

#### Post Dive: "End of the day" (`end-of-day`, the manufacturer's group), Gen 1 and Gen 2

| Position | Step id | Wording (action, then detail) | Fields and values | Timer minimum and label | Re-verification after an idle gap |
| --- | --- | --- | --- | --- | --- |
| 1 | `rinse-unit` | Rinse the whole unit in fresh water, soak it, or both. |  |  |  |
| 2 | `remove-electronics` | Disconnect the HUD and the controller and take them off the unit. |  |  |  |
| 3 | `scrubber-out` | Discard granular scrubber media, or remove the EAC.<br>Planning to reuse an EAC cartridge: record the scrubber usage and seal the cartridge airtight. Granular absorbent is not reused. |  |  |  |
| 4 | `disassemble-loop` | Break down the breathing loop into its removable parts.<br>Take the scrubber canister and its end cap off the unit, along with the counterlungs, the loop hoses, and the DSV. |  |  |  |
| 5 | `wipe-head` | Dry the inside of the electronics head.<br>Wipe it with a clean towel. Then leave it to air dry. |  |  |  |
| 6 | `flush-loop-parts` | Flush the inside of every loop part except the electronics head with warm water.<br>Use running warm water. Keep the electronics head out of the flush. |  |  |  |
| 7 | `soak-loop-parts` | Soak the loop parts, except the electronics head and counterlungs, in Steramine.<br>Place the loop hoses, the DSV, the scrubber canister, and the scrubber end cap with its water trap assembly into Steramine solution. |  |  |  |
| 8 | `sanitize-counterlungs` | Sanitize the interior of each counterlung with Steramine.<br>Add Steramine solution to each counterlung, shake it, and drain it. |  |  |  |
| 9 | `rinse-loop-parts` | Rinse every loop part thoroughly with fresh water.<br>Counterlungs too, on the inside. Then shake or blow out the water left behind. |  |  |  |
| 10 | `hang-to-dry` | Dry the hoses and counterlungs hanging upside down. |  |  |  |
| 11 | `dry-before-storage` | Store nothing until it is completely dry. |  |  |  |
| 12 | `long-term-storage` | For long-term storage, take out the batteries.<br>Once dry, seal every part in a plastic bag or a bin. |  |  |  |

## 4. Post Dive: which items sit in which section

Post Dive is one checklist per generation with two sections that mirror the manufacturer's two groups. The app runs each section as its own scoped run (`documentation/engine.md` rules 5.3 and 6.6): `after-dive` after each dive, `end-of-day` once.

| Section | Gen 1 | Gen 2 |
| --- | --- | --- |
| `after-dive`, "Right after the dive" | `close-dsv`, `setpoint-low`, `battery-voltages`, `oxygen-and-dive-time`, `close-valves`, `power-off` | `close-dsv`, `cylinder-contents`, `setpoint-low`, `battery-voltages`, `oxygen-and-dive-time`, `close-valves`, then `power-off`, added by this app |
| `end-of-day`, "End of the day" | The 12 cleaning and storage steps, `rinse-unit` to `long-term-storage` | The same 12 steps |

The oxygen pressure remaining and the total dive time are required fields in `after-dive`, so they are recorded once per dive. The battery voltages are optional fields there.

**The added step.** The second generation `after-dive` section holds the six printed items in their printed order and then `power-off`, which the printed second generation list does not have. The owner decided on 19 December 2026 to add it (decision D19). It sits last, after `close-valves`, where the first generation list has it. In the data it carries `origin: "app"` and no official number, and its text carries an origin note. The section itself is still the manufacturer's group. The step is part of every second generation after-dive run, like any other step: it is completed on its own, it can be skipped only the way any step can, and it is marked for re-verification.

## 5. Differences between Gen 1 and Gen 2

### 5.1 In the four lists

| List | Difference |
| --- | --- |
| Assembly | The same 30 steps, in the same order, with the same values. One word differs: step 21 stows the spare cable in the counterlung pockets (first generation lists) or pocket (second generation list). The wording follows each. |
| Survival | None. The same six items. |
| Preflight | The six items are the same. The first generation manual prints two standing lines directly under its Preflight list (a bubble check, and knowing the PO2). The second generation manual's Preflight page prints none, checked on the page, so the Gen 2 reminder list is empty. See decision D2. |
| Post Dive, right after the dive | The first generation list has six items and ends with drying the HUD contacts and switching off the HUD and the controller. The printed second generation list has no such item, checked on the page. It has instead a checkbox item to confirm the gas and the pressure in the diluent and oxygen cylinders, printed on the same line as the first item. The app's second generation list has the six printed items and then the power-down step as a marked addition, with its own wording (decisions D1, D19, and D20, and question Q2). |
| Post Dive, end of the day | None. The same 12 items. |

### 5.2 In the hardware, as the manuals describe it

These come from the manuals' prose, not from the lists. They change no value in any list. They are recorded here because the wording has to fit both units.

- **Counterlung exhaust valve.** The first generation manual describes an adjustable valve that is turned to open or close. The second generation manual describes a pull dump valve that vents on its own. Both Assembly lists still tell the diver to have the valve closed for the positive test (step 25) and open for the prebreathe (step 28). See question Q4.
- **Cable stowage.** Pouches inside the counterlung outer bags on the first generation; a pouch at the base of the outer bags on the second. This is the step 21 difference.
- **External battery.** The first generation manual gives run time for an alkaline 9 V battery; the second for a lithium 9 V battery. The 7.6 V minimum in step 5 is the same in both lists.
- **Loop hoses.** The second generation manual gives 10 inches as the standard length.

## 6. Differences between the manufacturer's own documents

1. **Three Assembly lists.** The first generation manual (Rev D), the standalone August 2024 list, and the second generation manual each carry the Assembly list. Compared step by step: all three have the same 30 steps and the same values (10 to 14 mV, 7.6 V, a setpoint of 0.19, 50 to 62 mV, 30 seconds, 2 minutes, a setpoint of 0.5, 5 minutes). In step 5 the diver switches to the low setpoint so the solenoid fires, reads the voltages, and then sets 0.19. The 0.19 is the value set at the end of the step; the list does not call it the low setpoint. The Rev D list and the standalone list are the same text. The second generation list differs from them in one word of step 21, in the spelling of the word for the prebreathe in step 28, and in the line order of step 5 in the text extract, which looks like page layout and not content.
2. **Which unit the standalone list is for.** The August 2024 list does not name a generation. It matches the first generation list word for word, including the plural in step 21. See question Q3.
3. **Millivolt ranges.** Both manuals' technical specifications give wider ranges for the cells (8 to 14 mV in air and 40 to 65 mV in oxygen, at sea level) than the Assembly list does (10 to 14 mV and 50 to 62 mV). The app uses the Assembly list's ranges on the cell fields, because the list is what the diver follows at that step. See decision D11.
4. **Dates in the second generation manual.** The copyright page prints April 2026. The revision table's last row is Rev E, dated November 2026, with the same description as Rev D. The back page prints November 2026. The source revision in the app reads "Rev E, November 2026", from the revision table. The text never calls itself second generation; only the file name does. See decision D4.
5. **Post Dive list against the manual's own prose.** In both manuals, the section on what to do after a dive tells the diver to switch off the controller and the HUD and to make sure the wet contacts do not switch them back on. The first generation list has that item. The printed second generation list does not. The owner decided on 19 December 2026 that the app's second generation list carries the step as a marked addition (decision D19). The first generation list also has the diver dry the HUD contacts first. Neither manual's prose says that.
6. **Cleaning.** The manuals' cleaning section gives a contact time of at least 1 minute for the disinfectant and warns against leaving parts in it for long. The Post Dive list states neither, so the app states neither. See decision D13.
7. **Loop volume.** The second generation manual's overview gives 6.5 liters. Its technical specifications, and the first generation manual throughout, give 6 liters. No list uses this value.
8. **Controller model.** The second generation manual names the Petrel 3 as the controller and, in one place, refers to a Petrel 2. No list depends on it. The [Petrel 3 DiveCAN controller manual](https://diverite.com/wp-content/uploads/2025/01/Petrel-3-Manual.pdf) was read for how the handset shows millivolts; what it shows is in `documentation/cells.md`, sections 3.7 and 5.
9. **The oxygen pressure and dive time item in Post Dive.** The official item ties the record to scrubber usage. It does not say how each value is used. The detail line says what the record is for and no more. See decision D16.

Nothing in the three source files, the three rendered pages, or the controller manual reads as an instruction to an assistant or tool. They were treated as reference data only.

## 7. App additions

Everything below is added by this project and is not in an official list.

| Addition | Where | Why |
| --- | --- | --- |
| A fourth cell field, 3H, optional | Assembly steps 4 and 15; Survival positions 4 and 5 | The official list records three readings. The controller shows cells 1, 2, and 3C. Cell 3H feeds the HUD only, so it is optional, for a diver with a HUD-side display that shows millivolts. |
| The expected range on cell 3H | The same four fields | The official Assembly list prints its ranges beside the three readings it records. This app applies the same numbers to the fourth cell. The range on a 3H field is therefore marked as the app's, and a flag on it reads "applied to this reading by this app, not by the manufacturer" (decision D21, section 7.1). |
| "Slow to respond" marks, one per cell, optional | Assembly step 15; Survival position 5 | The manuals say a cell that responds slowly is replaced. The mark records the observation at the step where it is seen. |
| Leak-down start and end pressures, optional | Assembly step 27 | The official step has no blank. The brief asked for these as optional fields. |
| Voltage and cell fields on Survival | Survival positions 4 and 5 | The official items say to check these values and give no blanks. The app records them, with the same bindings as Assembly. The ranges on cells 1, 2, and 3C and on the external battery are the ones the Assembly list prints for those readings, and a flag there names the Assembly list. |
| Optional voltage fields on Post Dive | Post Dive, `battery-voltages` | The official item says to check the voltages and gives no blank. No range is attached, because the Post Dive list states none. |
| Fields for the oxygen pressure remaining and the total dive time | Post Dive, `oxygen-and-dive-time` | The official item says to note both values and prints no blank for either. The app has a required field for each, because the item asks for the values. |
| Structured scrubber fields | Assembly step 8 | The official step is a line of blanks. The app records the kind, the sorb type, the condition, and the minutes used as separate fields. Each field stands for a blank the official step prints, so none of the four is marked as added. |
| The mark "Added by this app" on a field, and the sentences that say where it comes from | Every field listed under "Which fields are added" below | The rule for an added step now reaches fields: a diver sees only the screen, and there a field this app added would look like part of the official step. The words are exported constants, so no screen writes them: the mark `ADDED_FIELD_MARK`, "Added by this app", which is the step's mark, so a diver learns one phrase; `ADDED_FIELD_NOTE`, "The manufacturer's checklist has no blank for this value.", for a screen that says where one added field comes from; and `ALL_FIELDS_ADDED_NOTE`, "Every field in this step is added by this app: the manufacturer's checklist has no blank for these values.", shown once for a step in which every field is added. The screens show these marks and notes through `src/app/content.ts`. |
| Wording variants by scrubber kind | Assembly step 9 | The official step covers sorb and EAC in one line. The app shows the part that applies once the kind is recorded in step 8, and both parts before that. |
| Hints that restate a range or a minimum | Cell fields and the external battery field | So the value is beside the box where it is typed. The values are the official list's. |
| The words shown for a value outside its expected range | Every field with a range: the cell fields and the external battery field, in Assembly and Survival | The official lists state the ranges and have no words for a value outside one. The app flags the value and records it as typed. The words and where each is shown are in section 7.1. |
| "App recording aid: type the decimal when the display shows one." | Every cell millivolt field, in Assembly and Survival | The cell check divides the oxygen reading by the air reading. Readings typed in whole millivolts are too coarse for its 3% threshold; tenths are not (`documentation/cells.md`, section 3.7). The prefix explicitly separates this app recording aid from manufacturer guidance. See decision D17. |
| "This is an oxygen-control check." | Assembly step 28; Preflight position 4 | Required by the project's safety rules, so the prebreathe is never read as a scrubber or CO2 test. |
| Five pause points in Assembly | Sections `preparation`, `scrubber`, `calibration`, `loop`, `tests` | The official list has no groups. The pause points never reorder or renumber a step. |
| Section titles and purpose lines | Every list | Navigation, and the manufacturer's intent from section 2. |
| Pressure in the diver's unit | Assembly steps 26 and 27; Post Dive | The official blank in step 26 is in bar. The app records bar or psi, as set by the diver, exactly as typed, and never converts a stored value. A change of unit applies to values typed from then on, open runs included, and a change of generation applies to runs started afterwards. |
| Timers | Assembly steps 24, 25, and 28 | The official list gives minimum durations for the two pressure tests (30 seconds and 2 minutes) and a 5-minute prebreathe. The app turns each into a timer minimum, and the 300-second prebreathe minimum is the app's completion rule. The countdown itself is the app's. |
| Timer labels | Assembly steps 24, 25, and 28 | The name shown on the timer display and in a notification. The prebreathe label carries the words "oxygen-control check", so a notification read on its own is never taken for a scrubber or CO2 test. |
| The power-down step on a second generation unit | Post Dive, Gen 2, last in `after-dive` | The printed second generation list has no item for switching the electronics off. The post-dive section of the same manual describes it, the HUD it describes has wet contacts that switch it on, and the first generation list has the item. The owner decided on 19 December 2026 to add it (decision D19). It is the only step in any list that the manufacturer's list for that generation does not have. |
| The mark "Added by this app" and the origin note | Wherever the added step is shown | The project's rules require a step the official list does not have to be marked as added by this app wherever it is shown, with where it comes from. The words for the mark are one exported constant (`ADDED_STEP_MARK`), so no screen writes them, and they are the same in every text pack. The origin note is the step's own sentence in the text pack. |
| Re-verification after an idle gap, and the text shown for it | Section 8 | An app design choice, not a manufacturer rule. Every text is this project's wording and has no official counterpart. The texts add no number. |

**Which fields are added.** `FieldDefinition.origin` is "app" on a field the official item prints no blank for, and absent on a field that stands for a printed blank. Every field of every list, in both generations, was compared with the governing document on 19 December 2026. The two generations are the same in this. A test (`src/checklists/content.test.ts`) pins both columns, so a new field has to be placed in one of them.

| List and step | Added: the official item prints no blank | Not added: the field stands for a printed blank |
| --- | --- | --- |
| Assembly 3, `analyze-gas` | none | All five. The item prints an oxygen blank for the oxygen cylinder, and an oxygen blank and a helium blank each for bailout 1 and bailout 2. |
| Assembly 4, `cells-in-air` | Cell 3H | Cells 1, 2, and 3C: the item prints three numbered blanks. |
| Assembly 5, `battery-voltages` | none | Both. The item prints a blank for the external and for the internal voltage. |
| Assembly 8, `scrubber-record` | none | All four. The kind stands for the EAC blank and the sorb blank, the sorb type for the type blank, the condition for the new blank and the used blank, and the minutes used for the minutes blank. |
| Assembly 15, `cells-in-oxygen` | Cell 3H, and the four "slow to respond" marks | Cells 1, 2, and 3C: the item prints three numbered blanks. |
| Assembly 26, `oxygen-on` | none | The pressure: the item prints a blank for it. |
| Assembly 27, `leak-down` | Both pressures. The item prints no blank. | none |
| Survival, `voltages-and-cells-air` and `oxygen-flush-and-calibration` | Every field: both voltages, the cells in air, the cells in oxygen, and the "slow to respond" marks. The Survival list prints no blank at all. | none |
| Preflight | The list has no field. | |
| Post Dive, `battery-voltages` | Both voltages. The Post Dive list prints no blank at all. | none |
| Post Dive, `oxygen-and-dive-time` | Both fields. The item says to note both values and prints no blank. | none |

Date, location, and buddy are blanks in the header of the official Assembly list. They are the run header here (`RunRecord` in `src/engine/types.ts`), not fields of a step, so the content has nothing to mark for them.

Two marks of origin exist, and both follow the governing checklist. The field's mark says whether the official item has a blank for the value. The range's mark says whether the governing checklist prints that range for that reading, with `appliedFromAssembly: true` marking the Survival fields where this app applies the Assembly checklist's range. A Survival field for cell 1 has `origin: "app"` on both the field and the range, with `appliedFromAssembly: true` on the range.

The hint on cell 3H opens "Optional. For a HUD-side display that shows millivolts." It was checked for the review: it is conditional on such a display and says nothing about what the standard HUD shows. It is unchanged. What the owner's own HUD shows is still a question for the owner.

### 7.1 Words for a value outside its expected range

A number typed into a field that has an expected range is compared with the range. A value outside it raises a flag, is recorded exactly as typed, and never blocks the step (`documentation/engine.md`, section 5, rule 9). The official lists state the ranges and have no words for a value outside one, so the words of the flag are this project's and have no official counterpart. They are in `src/engine/rangeMessages.ts`, and the screens take the words and the severity from that module. A test (`src/engine/rangeMessages.test.ts`) fails when a line in the tables below differs from the code, when the content holds a range that the first table of lines does not show, and when a line credits a range to a list that does not print it.

**What the words do.** They state the fact (below or above), the range and its checklist condition (`for Analytical Industries cells` or `while the solenoid fires at Assembly step 5`), where the range comes from, and that typed values are kept as written without rounding or conversion. They do not say what the value means for the unit, they call nothing failed, and they give no instruction. The numbers are the content's own, joined with the unit and never rounded or converted. The typed value is not repeated in the line, because the screen shows it beside the line. Every line has the severity `alert`, the red treatment: a value outside its range is one of the states the color rules keep red for.

**Where a range comes from.** The content marks every range with `origin` and, on Survival, `appliedFromAssembly`, and the words follow those fields.

| Mark on the range | What it means | The words in the full line |
| --- | --- | --- |
| `origin: "manufacturer"` | The governing checklist itself (Assembly) prints this range for this reading (cells 1, 2, and 3C in air and oxygen, and external battery). | "from the manufacturer's Assembly checklist" |
| `origin: "app"`, `appliedFromAssembly: true` | The governing checklist (Survival) prints no ranges; the manufacturer's Assembly checklist prints this range for the same reading, and this app applies it to Survival. | "from the manufacturer's Assembly checklist and applied to this Quick check reading by this app" |
| `origin: "app"` (no `appliedFromAssembly`) | No official list prints a range for this reading (cell 3H), and this app applies one. | "applied to this reading by this app, not by the manufacturer" |

**The forms, and where each one is for.**

| Form | Where it is for |
| --- | --- |
| The full line | Beside the field while the value is typed. Beside the recorded value of a completed step, also when the step is shown again after an idle gap. In the run summary and build sheet. |
| The short line | The row of a completed step in the list of steps, after the field's label. It has no colon and no closing period, so it reads after a label and a colon, and keeps the range's condition and where it comes from beside the numbers. |
| The range alone | For a screen that names a field's range by itself. No screen does today. |

**Every line the content can raise today.** The content has eight combinations of a range, its condition, and its origin: three printed on Assembly (`manufacturer`), the same three applied to the Quick check by this app (`app`, `appliedFromAssembly: true`), and the two cell ranges applied to cell 3H (`app`). A value equal to a bound raises no flag. The external battery has a minimum only, so no value there is above its range.

| Field | Typed value | Full line | Short line |
| --- | --- | --- | --- |
| Cell 1, 2, or 3C in air: Assembly step 4 | Below 10 mV | Below the expected range: 10 to 14 mV (for Analytical Industries cells), from the manufacturer's Assembly checklist. Typed values are kept as written, without rounding or conversion. | Below the expected range (10 to 14 mV; for Analytical Industries cells; manufacturer's Assembly checklist) |
| The same fields | Above 14 mV | Above the expected range: 10 to 14 mV (for Analytical Industries cells), from the manufacturer's Assembly checklist. Typed values are kept as written, without rounding or conversion. | Above the expected range (10 to 14 mV; for Analytical Industries cells; manufacturer's Assembly checklist) |
| Cell 1, 2, or 3C in oxygen: Assembly step 15 | Below 50 mV | Below the expected range: 50 to 62 mV (for Analytical Industries cells), from the manufacturer's Assembly checklist. Typed values are kept as written, without rounding or conversion. | Below the expected range (50 to 62 mV; for Analytical Industries cells; manufacturer's Assembly checklist) |
| The same fields | Above 62 mV | Above the expected range: 50 to 62 mV (for Analytical Industries cells), from the manufacturer's Assembly checklist. Typed values are kept as written, without rounding or conversion. | Above the expected range (50 to 62 mV; for Analytical Industries cells; manufacturer's Assembly checklist) |
| External battery: Assembly step 5 | Below 7.6 V | Below the expected range: at least 7.6 V (while the solenoid fires at Assembly step 5), from the manufacturer's Assembly checklist. Typed values are kept as written, without rounding or conversion. | Below the expected range (at least 7.6 V; while the solenoid fires at Assembly step 5; manufacturer's Assembly checklist) |
| Cell 1, 2, or 3C in air: Survival position 4 | Below 10 mV | Below the expected range: 10 to 14 mV (for Analytical Industries cells), from the manufacturer's Assembly checklist and applied to this Quick check reading by this app. Typed values are kept as written, without rounding or conversion. | Below the expected range (10 to 14 mV; for Analytical Industries cells; manufacturer's Assembly checklist, applied to the Quick check by this app) |
| The same fields | Above 14 mV | Above the expected range: 10 to 14 mV (for Analytical Industries cells), from the manufacturer's Assembly checklist and applied to this Quick check reading by this app. Typed values are kept as written, without rounding or conversion. | Above the expected range (10 to 14 mV; for Analytical Industries cells; manufacturer's Assembly checklist, applied to the Quick check by this app) |
| Cell 1, 2, or 3C in oxygen: Survival position 5 | Below 50 mV | Below the expected range: 50 to 62 mV (for Analytical Industries cells), from the manufacturer's Assembly checklist and applied to this Quick check reading by this app. Typed values are kept as written, without rounding or conversion. | Below the expected range (50 to 62 mV; for Analytical Industries cells; manufacturer's Assembly checklist, applied to the Quick check by this app) |
| The same fields | Above 62 mV | Above the expected range: 50 to 62 mV (for Analytical Industries cells), from the manufacturer's Assembly checklist and applied to this Quick check reading by this app. Typed values are kept as written, without rounding or conversion. | Above the expected range (50 to 62 mV; for Analytical Industries cells; manufacturer's Assembly checklist, applied to the Quick check by this app) |
| External battery: Survival position 4 | Below 7.6 V | Below the expected range: at least 7.6 V (while the solenoid fires at Assembly step 5), from the manufacturer's Assembly checklist and applied to this Quick check reading by this app. Typed values are kept as written, without rounding or conversion. | Below the expected range (at least 7.6 V; while the solenoid fires at Assembly step 5; manufacturer's Assembly checklist, applied to the Quick check by this app) |
| Cell 3H in air: Assembly step 4, Survival position 4 | Below 10 mV | Below the expected range: 10 to 14 mV (for Analytical Industries cells), applied to this reading by this app, not by the manufacturer. Typed values are kept as written, without rounding or conversion. | Below the expected range (10 to 14 mV; for Analytical Industries cells; applied by this app, not the manufacturer) |
| The same fields | Above 14 mV | Above the expected range: 10 to 14 mV (for Analytical Industries cells), applied to this reading by this app, not by the manufacturer. Typed values are kept as written, without rounding or conversion. | Above the expected range (10 to 14 mV; for Analytical Industries cells; applied by this app, not the manufacturer) |
| Cell 3H in oxygen: Assembly step 15, Survival position 5 | Below 50 mV | Below the expected range: 50 to 62 mV (for Analytical Industries cells), applied to this reading by this app, not by the manufacturer. Typed values are kept as written, without rounding or conversion. | Below the expected range (50 to 62 mV; for Analytical Industries cells; applied by this app, not the manufacturer) |
| The same fields | Above 62 mV | Above the expected range: 50 to 62 mV (for Analytical Industries cells), applied to this reading by this app, not by the manufacturer. Typed values are kept as written, without rounding or conversion. | Above the expected range (50 to 62 mV; for Analytical Industries cells; applied by this app, not the manufacturer) |

The range alone reads "10 to 14 mV", "50 to 62 mV", and "at least 7.6 V".

**A form no content uses today.** The content's types allow a range with an upper bound only, so the words for it exist and need the same proofread. The 20 min figure and the origin phrase in this row are both made up to exercise the template form; no checklist step and no manufacturer document has this range.

| Case | Full line | Short line |
| --- | --- | --- |
| An upper bound only | Above the expected range: at most 20 min, from the manufacturer's Assembly checklist. Typed values are kept as written, without rounding or conversion. | Above the expected range (at most 20 min; manufacturer's Assembly checklist) |

### 7.2 Alert for used granular absorbent (`USED_SORB_ALERT`)

Owner ruling of 20 December 2026: Assembly step 8 (`scrubber-record`) keeps both condition choices (`new` and `used`) for both scrubber kinds as the official list prints them, and shows a red (`alert` severity) alert whenever `sorb` and `used` are recorded together. Both manuals, in "How to Pack the Scrubber", call for fresh absorbent on every dive and rule out reusing granular absorbent. The app records the selection without blocking completion.

- **Export:** `USED_SORB_ALERT` in `src/checklists/text/sharedText.ts` (re-exported from `src/checklists/index.ts`).
- **Severity:** `alert` (red treatment, with explicit icon/shape and label so color never carries meaning alone).
- **Wording:** "Used granular absorbent is selected for this step. The manufacturer's manual calls for fresh absorbent on every dive and rules out reusing granular absorbent. This app records the selection as entered and does not block it."
- **Where screens show it (specification for the GUI pass):**
  1. **Assembly step 8 (`scrubber-record`)**: directly under the Condition field while `kind` is `sorb` and `condition` is `used` (during entry, when viewing a completed step, and when revisiting the step). Never blocks completion.
  2. **Run summary**: in the Flags section (and beside the scrubber values) whenever the standing completion of step 8 recorded `scrubber-kind = "sorb"` and `scrubber-condition = "used"`.
  3. **Build sheet (History and printable sheet)**: on step 8 and in the flags summary whenever the standing completion recorded `sorb` and `used`.

## 8. Re-verification: marks, scope, texts, and reasons

After the diver returns from an idle gap longer than the threshold they set, the run holds until every completed step marked here is resolved: untimed steps that allow confirmation are confirmed again or reopened, while listed timed steps and Survival's `oxygen-flush-and-calibration` are reopened and run again (`documentation/engine.md`, section 8). The text the diver reads for each step is in the last column of the tables in section 3.

**The rule for marking.** A step is marked when it leaves the unit in a state that can change while it sits (a valve position, gas on or off, a sealed loop, a canister full of oxygen, calibration, electronics on or off) and that later steps or the dive rely on. A step that only records an observation is not marked, because a confirmation cannot make an old reading current.

**What a confirmation records.** A confirmation only: the time, on the step. It never replaces a recorded value or a timer record. A diver who repeats a test reopens the step and completes it again, and that completion records the new values and the new timer run. Every text on a step that holds a value or a timer names the reopen. A step whose re-verification kind is `"run-again"` (a listed timed step, or Survival's `oxygen-flush-and-calibration`) is never confirmed at all: the engine refuses it (`must-run-again`), and the step stays listed until it is reopened or completed again (`documentation/engine.md`, section 8, rules 4 to 7).

**What each text asks of the diver.** There are three kinds.

| Kind | The text says | Steps |
| --- | --- | --- |
| A state that is seen now | What to look at now. Confirm only if it holds. If it changed, reopen the step and do it again. | Assembly 22; Post Dive `close-dsv`, `close-valves`, `power-off` |
| A check that is done again now | What to do again now, and then to confirm. Where the check has a result to read, confirm only if it reads as expected. | Assembly 13; Assembly 14 (`calibrate`); Survival `cylinder-contents` and `valves-and-pressure-checks`; all six Preflight steps |
| A step that is reopened and run again | That the earlier result shows what held when it was run, and that the step is reopened and redone. The text has no confirmation and no condition. | Assembly 24 and 25, while step 26 is pending; Survival `oxygen-flush-and-calibration` |

**No earlier test stands on the diver's account of the gap.** This is the lead's ruling on the independent wording review of 19 December 2026, and the owner may overrule it. Until then the texts for the negative test, the positive test, the prebreathe, and the Survival loop checks let a diver keep the earlier result if the unit had not been moved, opened, or left unattended, and the Survival cylinder text did the same if no cylinder had been changed or had lost pressure. No source gives such a test. The app was supplying its own basis for treating a life-support test as still valid, and the reviewer rated it the top finding. Now no text of this app states a condition under which an earlier loop test or prebreathe still counts:

- **The two Assembly pressure tests** say what the test showed when it was run, that it shows nothing about the unit now, and that the step is reopened and run again. The engine holds the same rule, so the text stands beside a reopen action alone.
- **The Survival loop checks and the Survival cylinder check** are not timed. Their texts have the diver do the check again now and then confirm, as the Preflight texts do, with nothing about what happened to the unit in the gap.
- **Calibration after a gap.** In Assembly, step 14 (`calibrate`) distinguishes checking an existing calibration (confirm only if the controller and HUD each read the PPO2 expected for that device and gas, recognizing that the controller and LED HUD can use different pressure references) from redoing calibration: reopening step 14 reopens steps 13, 14, and 15 together so the diver flushes with oxygen, calibrates, and records fresh oxygen millivolts in order, and every completed or skipped step after step 15 that applies returns to pending too, because calibrating again takes the assembled unit apart; a timer running on a later step stops, and readings typed but not yet recorded for those steps are cleared (decision D29; `documentation/engine.md`, section 8, rule 7). The three keep that order on a first pass too: the app refuses a later one while an earlier one is pending, and reopening step 13 does the same as reopening step 14. Reopening step 15 alone reopens only it, and confirming step 14 after a gap reopens nothing. In Survival, step 5 (`oxygen-flush-and-calibration`) combines the oxygen flush, cell readings, and calibration confirmation into one step; after a gap it is reopened and redone (`run-again`), never confirmed while retaining earlier cell readings. Redoing it means flushing, recording each cell, and checking the calibration again, and recalibrating if the check calls for it, not necessarily a new calibration.

**Which timed steps are rechecked.** The owner decided on 20 December 2026 (decision D26) that steps 24 and 25 are rechecked only while step 26 is pending, and that step 28 is not rechecked. Every manufacturer list runs both pressure tests before step 26 opens the oxygen cylinder, and none repeats them once it is open. Before this decision, a gap past step 28 reopened steps 24, 25, and 28, so the diver repeated both tests with the oxygen open and the setpoint at 0.5, an order no manufacturer document gives. Now a repeat is offered only while step 26 is still pending (neither completed nor skipped). The content records no state of the oxygen, and after a gap the runner takes pending steps in list order, as on a first pass. The prebreathe is not rechecked: no manufacturer list repeats it, and Preflight has its own before every dive.

### Assembly

| Step | Marked | Scope | Reason |
| --- | --- | --- | --- |
| 13 `oxygen-flush` | yes | Until step 15, `cells-in-oxygen`, is no longer pending | The flush fills the canister with oxygen for the calibration (step 14) and the oxygen readings (step 15). A capped canister holds its oxygen only for a while, and before the calibration no reading on the handset can show how much is left. So the text has the diver flush again. Once step 15 is recorded the flush has done its job: the loop is then built up and opened to air on purpose, and a prompt about the flush would describe a state that no longer exists. If calibration is redone, steps 13 to 15 reopen together with every later completed or skipped step that applies (`documentation/engine.md`, section 8, rule 7). |
| 14 `calibrate` | yes | The whole run | Calibration drifts with time and temperature. The text has the diver check the PPO2 on the controller and the HUD with oxygen at the cells, and confirm only if each reads what is expected for that device and gas (recognizing that the controller and LED HUD can differ slightly in ambient-pressure reference). Air is not named as a check gas: a reading near 0.21 moves too little to show a drift. When either is off or the diver cannot check now, reopening step 14 reopens steps 13, 14, and 15 together, and every later completed or skipped step that applies, so the diver flushes, calibrates, and records fresh oxygen readings in order. |
| 22 `oxygen-supply` | yes | The whole run | It leaves the inline shutoff on and locked open and the supply hoses connected. The prebreathe and the dive rely on that. All of it can be seen. |
| 24 `negative-test` | yes | Until step 26, `oxygen-on`, is no longer pending | A timed test. It shows what held while it ran, and only running it again shows what holds now. The step is reopened and the test run again while step 26 is still pending. Once step 26 is completed or skipped, no manufacturer list repeats the test (decision D26). |
| 25 `positive-test` | yes | Until step 26, `oxygen-on`, is no longer pending | The same. |
| 26 `oxygen-on` | no | | Step 27 closes this valve on purpose, and the leak-down check in step 27 is itself the check of the pressure recorded here. Nothing relies on the state between the two steps. A mark that ended at step 27 would prompt the diver about a valve they are about to close, and a confirmation cannot make the recorded pressure current. |
| 27 `leak-down` | no | | It leaves the oxygen off, and step 28 turns it back on. After step 28 a prompt would describe the wrong valve position, and a diver who ran the check again at that point would close the oxygen after the step that opens it for the dive. A mark that ended at step 28 would end for a reason that has nothing to do with whether the result still holds. Preflight verifies the gas and the pressures before every dive. |
| 28 `prebreathe` | no | | No manufacturer list repeats this prebreathe, and Preflight, which both manuals say to complete before every dive, has its own (decision D26). |
| 4, 5, 15 (readings) | no | | Recorded observations. |
| All other steps | no | | Assembly work that does not change by sitting. |

The lead decided steps 26 and 27, for the reasons above (decision D15). The owner decided steps 24, 25, and 28 on 20 December 2026 (decision D26).

When steps 13 and 14 both await re-verification, the engine lists the most recently completed first, so the calibration check is shown above the flush. Each text stands on its own: the calibration text needs oxygen at the cells, and the flush text is how the diver gets it.

### Survival

| Step | Marked | Reason |
| --- | --- | --- |
| `cylinder-contents` | yes | Pressures change with a leak or an open valve, and a cylinder can be swapped. The text has the diver check the gas and the pressure again now. |
| `valves-and-pressure-checks` | yes | A check of the loop shows what held when it was done. The item has no timer, so the step is confirmed, and its text has the diver do both checks again first. |
| `oxygen-flush-and-calibration` | yes (run again) | Calibration drifts with time and temperature, and the official Survival item combines the oxygen flush, cell millivolt check, and calibration confirmation. After an idle gap, the step is reopened and redone (`run-again`), never confirmed while keeping earlier cell readings. |
| `scrubber-installed`, `voltages-and-cells-air`, `preflight-next` | no | An installed part does not change by sitting; readings are observations; the last item is a pointer. |

### Preflight

All six steps are marked. Every Preflight item is a state at the moment of entry: gas on, shutoffs on, the ADV and manual add valves working, electronics on, the loop prebreathed with the PO2 confirmed, the BCD and dry suit working, the bailout on and working. After a gap long enough to pass the threshold, none of it can be assumed, so every text tells the diver to do the check again now. Preflight has no fields and no timers, so nothing recorded is at stake and no text needs the reopen.

### Post Dive

| Step | Marked | Reason |
| --- | --- | --- |
| `close-dsv` | yes | A closed DSV can be opened again while the unit sits. |
| `close-valves` | yes | Gas off is a valve state. |
| `power-off` (Gen 1, and Gen 2 where it is the added step) | yes | Wet contacts can switch the electronics back on. Both manuals say so in their prose. The added step is marked like the first generation step, on the same reason: the state it leaves can change while the unit sits, and it can be seen. |
| `cylinder-contents` (Gen 2), `setpoint-low`, `battery-voltages`, `oxygen-and-dive-time` | no | Observations, and a surface setpoint setting (automatic controller switches happen on dive start or configured depth crossings). |
| End-of-day steps | no | Cleaning and storage work. |

### Known limits

- A gap between steps 27 and 28 leaves the leak-down result unconfirmed. Step 27 is unmarked for the reasons above, and the pressures are verified again in Preflight.
- The calibration check needs oxygen at the cells. Between steps 16 and 23 the loop is open or holds an unknown mix, so the diver flushes again or reopens step 14.
- A timed step cannot be confirmed after a gap: the engine refuses it. An untimed check can be confirmed without being done again. Its text says to do the check again now and then confirm, and the record shows a confirmation or a reopen, with its time. It cannot show whether the check was done.
- A gap after step 26 reopens no pressure test, and a gap after step 28 reopens none of steps 24 to 28. No manufacturer list repeats the tests once the oxygen is on, and this app states no procedure for doing so. Preflight, which both manuals say to complete before every dive, has its own prebreathe but no pressure test. The owner decided this on 20 December 2026 (decision D26).

## 9. Where the contracts could not express the content

These were the requests from the first delivery. The lead changed the contracts for the first, the third, and the fifth. No contract was edited by the content work, and nothing was worked around.

1. **A re-verify prompt and its scope. Adopted.** `StepDefinition.reverifyUntil` names the later step that ends a mark, and `StepText.reverify` holds what the diver reads. Assembly step 13 uses both. Steps 26 and 27 stay unmarked for the reasons in section 8.
2. **Section size. Decided.** The brief asks for sections of fewer than 10 steps. The manufacturer's end-of-day group has 12 items and stays whole (decision D14). The test for section size applies to the app's own pause points only.
3. **A step the official list does not have. Adopted.** `StepDefinition.origin` marks a step as the manufacturer's (the default) or as added by this app, and `StepText.originNote` holds the sentence that says where an added step comes from. The second generation Post Dive power-down step uses both, on the owner's decision (D19). An added step carries no official number. The tests hold that for the content, and that a step has an origin note exactly when it is added.
4. **Two items on one printed line.** The second generation Post Dive prints two checkbox items on its first line. They are two steps here, and only this document records that they share a line.
5. **A label for a timer. Adopted.** `StepText.timerLabel` names each timer.
6. **Standing reminders belong to one checklist.** The first generation manual prints its two standing lines directly under its Preflight list. They are attached to Preflight (decision D3).
7. **The unit of the official blank.** Assembly step 26's blank is in bar. A pressure field has no fixed unit by design, so the wording does not name one.
8. **A field the official item has no blank for. Adopted on 19 December 2026.** `FieldDefinition.origin` marks a field as added by this app, with the meaning the mark has on a step. Section 7 has the audit and the words.
9. **Which list prints a range.** `ExpectedRange.origin` is `"manufacturer"` only where the governing checklist prints the range (Assembly cells 1, 2, 3C and external battery). On Survival, where the printed list gives no numbers, `origin: "app"` is paired with `appliedFromAssembly: true` so the flag names the Assembly checklist and says this app applies it to the Survival reading. Cell 3H carries `origin: "app"` without `appliedFromAssembly`. Every range also carries `condition` stating its manufacturer condition (Analytical Industries cells, or while the solenoid fires at Assembly step 5) (section 7.1).
10. **Keeping a replaced version.** A run records the versions it was made with, and it opens only while the app holds them. `src/checklists/released.ts` lists every released version, and a change to a list keeps what it replaces there, beside the new one. A push to `main` is live at once, so this holds for every change that merges. `released.test.ts` enforces it.

Cell contract requests are in `documentation/cells.md`, section 9. They were adopted too.

## 10. Decisions and open questions

### 10.1 Decided, and the owner can overrule

Each line says what the content does. The lead decided D1 to D16 and D18 after reviewing the first delivery against the manufacturer's pages. D17 and D20 were added by the safety designer in the follow-up and are for the lead's review. D19, D26, D27, and D29 are the owner's own decisions and are recorded here with their dates. D21 to D25 follow the lead's rulings on the independent wording reviews, and D28 records the subsequent wording fix pass of 20 December 2026. Where a ruling left the choice open, the choice is the safety designer's and is for the lead's review, and the line says so.

| | Subject | What the content does | Basis |
| --- | --- | --- | --- |
| D1 | Second generation Post Dive, first line | Two separate steps, in the printed order: the DSV item, then the cylinder contents item. | Checked on the page: the line prints two checkbox items. |
| D2 | Second generation Preflight, standing lines | The Gen 2 reminder list is empty. | Checked on the page: none are printed. |
| D3 | Where the first generation standing lines attach | Preflight only. | They sit directly under its Preflight list. |
| D4 | The second generation manual's revision | "Rev E, November 2026". | The revision table ends at Rev E, dated November 2026, and the back page prints November 2026. The copyright page prints April 2026. |
| D5 | Helium fields | Both helium fields are optional, and so are the Bailout 2 fields. | A diver on air or nitrox diluent would otherwise have to type a zero. |
| D6 | Battery minimum on Post Dive | No range on the Post Dive voltage fields. | The Post Dive list states no minimum. |
| D7 | Survival has no gas analysis item | A Survival run has no analyzed oxygen value. The cell check assumes 100% oxygen and says so. | The official list has no such item. |
| D8 | "Slow to respond" marks on Survival | One optional mark per cell on the Survival item that flushes with oxygen, as on Assembly step 15. | The observation is made at that step. |
| D9 | Step 26 unit | The diver's unit, bar or psi. | A stored value is never converted. |
| D10 | 0.19 | Written with a leading zero. The same value. | The list prints it without one. |
| D11 | Cell millivolt ranges | The Assembly list's ranges (10 to 14 mV, 50 to 62 mV), not the wider technical specification ranges. | The list is what the diver follows at that step. |
| D12 | All six Preflight steps are re-verified | In effect a long gap means running Preflight again. | Section 8. |
| D13 | Disinfectant contact time | Not in the app. | The manual's cleaning prose gives it; the Post Dive list does not. |
| D14 | The end-of-day group | Kept whole: 12 steps in one section. | It is the manufacturer's group. |
| D15 | Assembly steps 13, 26, and 27 | Step 13 is marked until step 15 is no longer pending. Steps 26 and 27 are not marked. | Section 8. |
| D16 | Post Dive, oxygen pressure and dive time | The detail reads "This record is for working out scrubber usage." | The official item ties the record to scrubber usage and does not say how each value is used. |
| D17 | The decimal hint on cell fields | Every cell millivolt field carries "App recording aid: type the decimal when the display shows one." | The lead asked for it to be considered, and the second wording review separated the app recording aid from manufacturer guidance. `documentation/cells.md`, section 3.7, has the numbers. |
| D18 | Versions | Superseded on 19 December 2026. Before: every version stayed at 1 and the hashes were pinned again, because nothing was released. Now: a content change raises a version and appends a hash, released or not. Assembly is at structure version 6 and text version 6, Survival at structure version 4 and text version 4, Preflight at structure version 1 and text version 3, and Post Dive at structure version 2 and text version 3. | The project's rule ties a version bump to any change of step wording, values, or alert wording, in the same change. |
| D19 | The power-down step on a second generation unit. **Decided by the owner on 19 December 2026.** This was question Q1. | The second generation Post Dive list ends its after-dive group with the power-down step, as a marked addition: `origin: "app"`, no official number, the mark "Added by this app", and an origin note. The six printed items keep their printed order. The step is marked for re-verification like the first generation step. | The printed second generation list has no such item, checked on the page. The post-dive section of the same manual has the diver switch off the controller and the HUD and see that the wet switch does not bring them back on, and it describes a HUD with wet contacts that switch it on. The first generation list has the item, in that position. |
| D20 | The wording of the added step | Its own wording, not the first generation step's: "Switch off the controller and the HUD." with the detail "Wet contacts can switch them back on. Check that both stay off." It does not tell the diver to dry the HUD contacts. | The first generation list says to dry the contacts and then switch off. The second generation manual's post-dive section says to switch off and to see that the electronics stay off, and it does not mention drying. An added step states only what its own manual states. |
| D21 | Where a range comes from | Updated on 20 December 2026: `origin: "manufacturer"` is used only where the governing checklist prints the range (Assembly cells 1, 2, 3C and external battery). On Survival, where the official list prints no numbers, those fields carry `origin: "app"` and `appliedFromAssembly: true`, so the flag names the Assembly checklist and says this app applies it to the Survival reading. Cell 3H carries `origin: "app"` without `appliedFromAssembly`. Every range carries its checklist `condition` (Analytical Industries cells, or while the solenoid fires at Assembly step 5). | Satisfies both numerical provenance and the governing-list audit. Section 7.1. |
| D22 | Fields the official item has no blank for | Marked `origin: "app"`: cell 3H and the "slow to respond" marks wherever they appear, the leak-down pressures, every Survival field, and all four Post Dive fields. Not marked: Assembly steps 3, 5, 8, and 26, and cells 1, 2, and 3C on steps 4 and 15. | The lead's ruling, and the audit in section 7. The Post Dive oxygen pressure and dive time are marked by the rule as written, although the official item asks for both values: question Q10. |
| D23 | A timed test after an idle gap | A listed timed step is run again, never confirmed (which ones are listed is D26). No text states a condition under which an earlier loop test or prebreathe still counts. The Survival loop checks and cylinder check are done again and then confirmed. Survival's `oxygen-flush-and-calibration` is also reopened and redone (never confirmed while keeping earlier cell readings), and reopening Assembly step 14 reopens steps 13 to 15 together (and, since decision D29, every later completed or skipped step that applies). | The lead's rulings on both independent wording reviews. Section 8. |
| D24 | Assembly step 3 | The action reads "Analyze the oxygen, diluent, and bailout gases, and record the results." The detail instructs the diver to analyze all cylinders carried and specifies that the record holds O2 for the oxygen cylinder and O2 and He for diluent and a second bailout gas, without asking for helium in the oxygen cylinder. | Matches the official step 3 blanks (O2 only for oxygen; O2 and He for Bailout 1 (Diluent) and Bailout 2) and "Gas Analyzation" without imposing an unsupported analysis. |
| D25 | The words for a cell flag's causes | The title "Possible causes, in order to check" is part of the message, and each cause is a noun phrase. A cell marked slow to respond is reported as the diver's mark and the manual's rule, with no verdict. | Updated on 20 December 2026 to frame the order as a diagnostic checking order rather than an empirical ranking. `documentation/cells.md`, section 7.1. |
| D26 | Which timed steps are rechecked after an idle gap. **Decided by the owner on 20 December 2026.** | Steps 24 and 25 are marked until step 26, `oxygen-on`, is no longer pending. Step 28 is not marked and has no re-verification text. | Every manufacturer list runs both pressure tests before step 26 opens the oxygen, and none repeats them once it is open or repeats the Assembly prebreathe. Preflight, which both manuals say to complete before every dive, has its own prebreathe. Before this decision a gap past step 28 reopened steps 24, 25, and 28, so both tests were repeated with the oxygen open and the setpoint at 0.5, an order no manufacturer document gives. Section 8. |
| D27 | Used granular absorbent on Assembly step 8. **Decided by the owner on 20 December 2026.** | Keep both condition choices (`new` and `used`) for both scrubber kinds, and show `USED_SORB_ALERT` (`alert` severity) when `sorb` and `used` are recorded together without blocking completion. Post Dive `scrubber-out` scopes reuse to an EAC cartridge. | Both manuals prohibit reusing granular absorbent ("How to Pack the Scrubber"). Section 7.2. |
| D28 | Wording fix pass (20 December 2026) | Assembly step 3 detail matches the official blanks (O2 for oxygen; O2 and He for diluent and a second bailout gas); Preflight step 5 applies to each BCD or dry suit system worn; Post Dive `sanitize-counterlungs` restores add, shake, and drain without an extra coating criterion; Assembly `disinfect-loop` and `inspect-loop-parts` details, Post Dive `disassemble-loop` detail, and Post Dive `purpose` were reworded to eliminate runs of six or more consecutive words matching Dive Rite text. | Aligns step wording with official items and enforces original phrasing across all changed strings. |
| D29 | Reopening calibration after later steps are done. **Decided by the owner on 20 December 2026.** | Reopening Assembly step 13 or 14 returns steps 13 to 15 and every later step that applies and is completed or skipped to pending, in list order, in one `step.reopened` event. The same event also names every pending step from 13 on, so a running timer stops and readings typed but not recorded for those steps are spent; a completed or skipped later step that does not apply is left as it is. While step 13, 14, or 15 is pending, no later step can be completed and no later timer started (both added on 20 December 2026 after review of the change). Reopening step 15, or any other step, reopens it alone, and confirming step 14 in the recheck after a gap reopens nothing. Declared in the content as `redoReopensLaterSteps` on both generations, which moved Assembly to structure version 6 with no change to its text. | Step 13 sets the canister up with the calibration caps, and step 17 fastens it to the counterlungs, so calibrating again after step 17 takes the assembled unit apart. Before this decision the later assembly, pressure tests, and prebreathe stayed recorded as done for a unit that had been taken apart. `documentation/engine.md`, section 8, rule 7. |

### 10.2 For the owner

Each has what the content does now and a recommendation.

- **Q1. Answered.** The owner decided on 19 December 2026 that the second generation Post Dive list carries the power-down step as a marked addition. It is decision D19, and its wording is D20. One part of the lead's recommendation is still open and is the owner's to do or drop: asking Dive Rite whether the item was left out of the second generation list on purpose.
- **Q2. The cylinder contents item on the first line of the second generation Post Dive list.** The second generation list prints an item to confirm the gas and the pressure in the diluent and oxygen cylinders on the same line as the DSV item. Its meaning matches a Survival item and it has no counterpart in Rev D. Two readings are possible. It may be a paste error in the manual. Or it may be there for the diluent: the post-dive section of both manuals has the diver note the pressure left in the oxygen and the diluent cylinders, and the printed lists record the oxygen pressure only. *Now:* kept as printed, as a step with no field. *Recommendation:* ask Dive Rite which is intended. If it is there for the diluent pressure, the owner decides whether the step gets a field for it.
- **Q3. Which unit the August 2024 Assembly list is for.** It names none and matches Rev D word for word. *Now:* Gen 1 Assembly tracks the standalone list, as the newest document with that text; Gen 2 Assembly tracks the second generation manual, which is newer and differs by one word. *Recommendation:* confirm with Dive Rite whether the standalone list also applies to second generation units.
- **Q4. What closing the exhaust valve means on a second generation unit.** Both lists say to have it closed for the positive test and open for the prebreathe, and the second generation manual describes a pull dump valve. *Now:* the wording follows the list for both generations. Step 28 has no re-verification text (decision D26). *Recommendation:* ask Dive Rite what the step means on a second generation unit.
- **Q5. The five Assembly pause points and their names.** *Recommendation:* review the split: 1 to 6, 7 to 12, 13 to 15, 16 to 23, 24 to 30.
- **Q6. The purpose lines** (section 2) drive the Today screen's suggestions. *Recommendation:* review the wording.
- **Q7. The reading words on Survival and Post Dive.** The official items say to check the voltages and readings. The app's wording now keeps "check" on Survival positions 4 and 5 (alongside recording the values into the app's fields) and on Post Dive `battery-voltages` (where recording is optional). Those fields are marked as added by this app (section 7). *Recommendation:* review.
- **Q8. The re-verification texts, the timer labels, and the words on the added step.** They are this project's wording, with no official text to compare against. The mark "Added by this app" and the origin note tell a diver that one step is not in the printed list for their unit. *Now:* as shown in section 3, for the reasons in section 8. *Recommendation:* proofread each one as a diver would read it at the unit. Of the two points this question asked the owner to rule on, one is ruled and one is open:
  - **Ruled by the lead on 19 December 2026, and the owner may overrule:** whether "moved, opened, or left unattended" is the right test for a loop test and a prebreathe. It is not a test this app offers any more. A timed test is run again after a gap, and the Survival loop checks are done again and then confirmed (decision D23). The texts to proofread are the two Assembly pressure test texts (steps 24 and 25) and the Survival texts for `cylinder-contents` and `valves-and-pressure-checks`.
  - **Still with the owner:** whether the calibration check names oxygen only.
- **Q9. The words for a value outside its expected range** (section 7.1). They are this project's wording, with no official text to compare against, and they are shown in red. *Now:* as listed in section 7.1. On 20 December 2026 the wording was updated so Assembly ranges carry `origin: "manufacturer"`, Survival ranges borrowed from Assembly carry `origin: "app"` with `appliedFromAssembly: true` ("from the manufacturer's Assembly checklist and applied to this Quick check reading by this app"), cell 3H carries `origin: "app"`, every flag states the checklist condition ("for Analytical Industries cells" or "while the solenoid fires at Assembly step 5"), and the closing line reads "Typed values are kept as written, without rounding or conversion." (decision D21). *Recommendation:* proofread each line as a diver would read it beside the value. Points still to rule on: whether the battery line, whose range is a minimum, reads well as "Below the expected range: at least 7.6 V"; and whether "applied to this reading by this app, not by the manufacturer" reads clearly on cell 3H.
- **Q10. The mark on the Post Dive oxygen pressure and dive time fields.** The official item says to note both values and prints no blank. The rule marks a field as added when the official item has no blank for the value, so both fields carry "Added by this app", although recording the values is what the manufacturer asks. The same holds for the Survival fields, whose items say to check the values. *Now:* marked, with the sentence "Every field in this step is added by this app: the manufacturer's checklist has no blank for these values." *Recommendation:* confirm, or rule that a field is added only where the official item does not ask for the value. The words say that the blank is missing, not that the value is the app's idea, and the owner should read them with that in mind.
- **Q11. The words on an added field** (section 7). "Added by this app", "The manufacturer's checklist has no blank for this value.", and the sentence for a whole step. They are this project's wording, and the screens now show the added-step and added-field marks and notes (`src/app/content.ts`). The second string was not asked for by the ruling: it is there so that a mark on one field can say where it comes from, as the mark on a step does. *Recommendation:* proofread, and drop the second string if it is not wanted.

## 11. Not verified

- The PDF pages, except three. The comparison used text extracts. Three rendered pages of the second generation manual were viewed: the page with the revision table, the page with the Survival and Preflight lists, and the page with the Post Dive list. They settle decisions D1, D2, and D4. Every other page, in every document, was read as text only: layout, artwork, and anything printed as an image could not be seen.
- Whether the lists in the source files are the manufacturer's current ones on the day of release. The app links to the official documents; the owner should recheck the links and revisions before release.
- Any hardware claim in section 5.2 beyond what the manuals' prose says.
- How long a capped canister holds its oxygen, and how fast a calibration drifts. Neither is sourced. The re-verification texts for steps 13 and 14 do not depend on a figure: they have the diver flush again and check against oxygen.
- Whether a controller left on through an idle gap is still on. No Assembly text asks: step 28 is not rechecked after a gap (decision D26), and Preflight checks the electronics before every dive.
- Whether the loop should be tested again when an assembly is interrupted after the oxygen is on. The manuals give the tests in the order of the list and say nothing about an interruption, so the app asks for no test after step 26 (decision D26).
- The changes of 20 December 2026 have had no subsequent independent review. The second review by another model family read the versions before this pass. The safety designer who wrote them also checked them against the extracts, which is not a second reading.
- The audit of which fields stand for a printed blank used the text extracts of the three documents. A blank printed as artwork, or laid out so that the extract loses it, could not be seen.
- The basis of the added power-down step was read in the text extract of the second generation manual: its description of the HUD and its post-dive section. Those two passages were not viewed as rendered pages. The lead reports the same reading.
- Whose wet contacts switch what, beyond what the manuals say. The earlier form of this paragraph said that the controller had not been checked. It was checked on 19 December 2026. Both manuals say the HUD has wet contacts that switch it on, and both name a DiveCAN Petrel 3 as the controller. The [Petrel 3 DiveCAN controller manual](https://diverite.com/wp-content/uploads/2025/01/Petrel-3-Manual.pdf) (section 2.1, "Turning On", page 10) says the controller switches itself on when it is under water, and that the buttons of the Petrel 3 act as its wet contacts. So on a unit with that controller both devices have wet contacts. The lead confirmed the sentence in the text of the manual. Not verified: any hardware, the same pages as rendered, and a unit fitted with a different handset. The added step's wording says "wet contacts" and has the diver check both devices. It did not depend on the answer, and it does not change.
