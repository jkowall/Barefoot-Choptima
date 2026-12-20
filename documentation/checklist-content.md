# Checklist content: owner's proofread

This document is for proofreading the four checklists against the manufacturer's documents. It shows this project's wording, the values, the fields, and the timers for every step, for both unit generations. It does not contain the manufacturer's text. Open the official document beside it and compare step by step:

- First generation: [O2ptima CM user manual, Rev D, August 2022](https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf), and the standalone [Assembly checklist, August 2024](https://diverite.com/wp-content/uploads/2024/08/O2ptima-CM-Assembly-Checklist.pdf).
- Second generation: [O2ptima CM user manual, second generation, Rev E, November 2026](https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf).

The manufacturer's current checklist and manual are authoritative. This app is unofficial and never replaces them or training.

**What to check on each row:** the step sits at the same number or position as in the official list; it asks for the same actions, no more and no fewer; every number and unit matches; nothing reads as reassurance or as a verdict. The last two columns are this project's own wording with no official counterpart: read each timer label and each re-verification text for what it asks the diver to assert.

**One step is not in the printed list it sits in.** The Post Dive power-down step on a second generation unit was added by this app on the owner's decision of 19 December 2026 (decision D19). Its row is marked "Added by this app" and shows the sentence the diver reads about where it comes from. It has no line in the printed second generation list to compare with. Compare it with the post-dive section of the second generation manual.

**How this document stays true.** The tables in section 3 are generated from the data in `src/checklists/`. A test (`src/checklists/docs.test.ts`) fails when a step's wording, a field label, a hint, a timer, a timer label, a re-verification text, or the mark and origin note of an added step in the data is missing from this document, and when the document shows a re-verification text, a timer label, or an added-step mark the data does not hold.

**Versions.** Nothing has been released. Every checklist is at structure version 1 and text version 1, and the hashes shown in section 3 were pinned again after the lead's review and the owner's decision of 19 December 2026. Until the first public release, version 1 may be pinned again when content changes. From the first public release on, the manifest in `src/checklists/manifest.ts` is append-only: any change to wording or values raises a version and needs a new proofread.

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

Each row shows the action on the first line and the detail below it. Field lines give the label, the field id, what is typed, whether it is required, the expected range and where the range comes from, the cell binding, and the hint shown under the box. The timer column gives the official minimum and the name the app shows for the timer. The last column says whether the step is confirmed again after an idle gap and shows the text the diver reads then (section 8). A step this app added shows "(added)" beside its position, and its wording starts with the mark and the origin note the diver sees.

### Assembly

- **Gen 1** (`assembly.gen1`): tracks [O2ptima CMCL Assembly Guide Checklist, August 2024](https://diverite.com/wp-content/uploads/2024/08/O2ptima-CM-Assembly-Checklist.pdf). Structure version 1 (`4d067f476ecb`), text version 1 (`160ca7a14219`).
- **Gen 2** (`assembly.gen2`): tracks [O2ptima CM User Manual, 2nd Gen, Rev E, November 2026](https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf). Structure version 1 (`9ce590fa587f`), text version 1 (`533cd213d8e0`).
- **Title:** Assembly
- **Purpose line:** The full build, start to finish. For training, for a return after time away, or for every build if you prefer the long list.
- **Standing reminders:** "Run Preflight before every dive, without exception."

#### Assembly: "Preparation" (`preparation`, a pause point added by this project), Gen 1 and Gen 2

| Official step | Step id | Wording (action, then detail) | Fields and values | Timer minimum and label | Re-verification after an idle gap |
| --- | --- | --- | --- | --- | --- |
| 1 | `disinfect-loop` | Disinfect the loop parts, unless you did it before storage.<br>Use Steramine, then rinse. Parts: canister, lid, loop hoses, DSV, counterlungs. Let them dry. |  |  |  |
| 2 | `fill-cylinders` | Fill any cylinder that needs it.<br>Oxygen. Bailout and diluent. |  |  |  |
| 3 | `analyze-gas` | Analyze every gas and record it.<br>Measure oxygen and helium content. A carbon monoxide check is also recommended. | **Oxygen cylinder: O2 %** (`oxygen-o2`): number, %; required; role `oxygen-o2-percent`.<br>**Bailout 1 (diluent): O2 %** (`diluent-o2`): number, %; required; role `diluent-o2-percent`.<br>**Bailout 1 (diluent): He %** (`diluent-he`): number, %; optional; role `diluent-he-percent`.<br>**Bailout 2: O2 %** (`bailout2-o2`): number, %; optional; role `bailout2-o2-percent`.<br>**Bailout 2: He %** (`bailout2-he`): number, %; optional; role `bailout2-he-percent`. |  |  |
| 4 | `cells-in-air` | Turn on the handset and record each cell in air.<br>Check the oxygen cell display with the cells in ambient air. Expected for Analytical Industries cells: 10 to 14 mV. | **Cell 1** (`cell-1-mv`): number, mV; required; expected 10 to 14 mV (manufacturer); cell 1 in air; role `cell-mv`. Hint: "10 to 14 mV for Analytical Industries cells. Type the decimal when the display shows one."<br>**Cell 2** (`cell-2-mv`): number, mV; required; expected 10 to 14 mV (manufacturer); cell 2 in air; role `cell-mv`. Hint: "10 to 14 mV for Analytical Industries cells. Type the decimal when the display shows one."<br>**Cell 3C (controller)** (`cell-3c-mv`): number, mV; required; expected 10 to 14 mV (manufacturer); cell 3C in air; role `cell-mv`. Hint: "10 to 14 mV for Analytical Industries cells. Type the decimal when the display shows one."<br>**Cell 3H (HUD)** (`cell-3h-mv`): number, mV; optional; expected 10 to 14 mV (manufacturer); cell 3H in air; role `cell-mv`. Hint: "Optional. For a HUD-side display that shows millivolts. 10 to 14 mV for Analytical Industries cells. Type the decimal when the display shows one." |  |  |
| 5 | `battery-voltages` | Fire the solenoid and record both battery voltages.<br>Switch to the low setpoint so the oxygen solenoid fires. External minimum: 7.6 V. Internal minimum: depends on the battery type. Then return the setpoint to 0.19. | **External battery** (`external-volts`): number, V; required; expected at least 7.6 V (manufacturer); role `battery-external-volts`. Hint: "Minimum 7.6 V."<br>**Internal battery** (`internal-volts`): number, V; required; role `battery-internal-volts`. Hint: "Minimum depends on the battery type." |  |  |
| 6 | `hud-check` | Turn on the HUD and check it.<br>It operates. Every LED works. The orientation is correct. |  |  |  |

#### Assembly: "Scrubber canister" (`scrubber`, a pause point added by this project), Gen 1 and Gen 2

| Official step | Step id | Wording (action, then detail) | Fields and values | Timer minimum and label | Re-verification after an idle gap |
| --- | --- | --- | --- | --- | --- |
| 7 | `inspect-canister` | Examine the canister, head, and lid.<br>No damage. No debris. |  |  |  |
| 8 | `scrubber-record` | Record the scrubber.<br>EAC or sorb, and the sorb type. New or used, and the minutes already used. | **Scrubber** (`kind`): choice: EAC (`eac`) or Sorb (`sorb`); required; role `scrubber-kind`.<br>**Sorb type** (`sorb-type`): text, up to 60 characters; required; shown when `kind` is `sorb`; role `scrubber-sorb-type`.<br>**Condition** (`condition`): choice: New (`new`) or Used (`used`); required; role `scrubber-condition`.<br>**Minutes used** (`minutes-used`): number, minutes; required; shown when `condition` is `used`; role `scrubber-minutes-used`. |  |  |
| 9 | `load-scrubber` | Load the scrubber canister.<br>Sorb: pack the canister. EAC: check the cartridge for damage, mark or note its direction, then install it.<br>*When `kind` is `eac`:* Check the EAC, mark its direction, and install it.<br>Look for damage on the cartridge. Mark or note which way it goes in.<br>*When `kind` is `sorb`:* Pack the canister with sorb. |  |  |  |
| 10 | `bore-plug` | Inspect the bore plug.<br>It is installed. It faces the correct way. |  |  |  |
| 11 | `install-head` | Prepare the head seals, then install the head on the canister.<br>Where they need it, lubricate the flat seal and the O-rings on the head. Confirm the premix tube has its O-ring. |  |  |  |
| 12 | `install-lid` | Prepare the lid, then install it on the canister.<br>The water trap is fitted in the lid. Where they need it, lubricate the flat seal and the O-rings on the lid. |  |  |  |

#### Assembly: "Oxygen calibration" (`calibration`, a pause point added by this project), Gen 1 and Gen 2

| Official step | Step id | Wording (action, then detail) | Fields and values | Timer minimum and label | Re-verification after an idle gap |
| --- | --- | --- | --- | --- | --- |
| 13 | `oxygen-flush` | Set up for calibration, then flush with oxygen.<br>Setup: calibration caps fitted, oxygen hose connected, controller on. Keep flushing until the PPO2 readings stop moving. |  |  | Marked, until `cells-in-oxygen` is no longer pending.<br>After an idle gap: Flush with oxygen again until the PPO2 readings stop moving. Confirm once they are steady with the calibration caps still fitted. |
| 14 | `calibrate` | Run the calibration on the controller and on the HUD. |  |  | Marked.<br>After an idle gap: Check the PPO2 on the controller and on the HUD with oxygen at the cells. Confirm only if both read the PPO2 you expect for that oxygen. If either is off, or you cannot check now, reopen this step and calibrate again. |
| 15 | `cells-in-oxygen` | Record each cell in oxygen.<br>Read the millivolts while the canister is full of oxygen. Expected for Analytical Industries cells: 50 to 62 mV. Check that the readings hold steady. | **Cell 1** (`cell-1-mv`): number, mV; required; expected 50 to 62 mV (manufacturer); cell 1 in oxygen; role `cell-mv`. Hint: "50 to 62 mV for Analytical Industries cells. Type the decimal when the display shows one."<br>**Cell 2** (`cell-2-mv`): number, mV; required; expected 50 to 62 mV (manufacturer); cell 2 in oxygen; role `cell-mv`. Hint: "50 to 62 mV for Analytical Industries cells. Type the decimal when the display shows one."<br>**Cell 3C (controller)** (`cell-3c-mv`): number, mV; required; expected 50 to 62 mV (manufacturer); cell 3C in oxygen; role `cell-mv`. Hint: "50 to 62 mV for Analytical Industries cells. Type the decimal when the display shows one."<br>**Cell 3H (HUD)** (`cell-3h-mv`): number, mV; optional; expected 50 to 62 mV (manufacturer); cell 3H in oxygen; role `cell-mv`. Hint: "Optional. For a HUD-side display that shows millivolts. 50 to 62 mV for Analytical Industries cells. Type the decimal when the display shows one."<br>**Cell 1 slow to respond** (`cell-1-slow`): mark; optional; cell 1 in oxygen; role `cell-slow-response`.<br>**Cell 2 slow to respond** (`cell-2-slow`): mark; optional; cell 2 in oxygen; role `cell-slow-response`.<br>**Cell 3C slow to respond** (`cell-3c-slow`): mark; optional; cell 3C in oxygen; role `cell-slow-response`.<br>**Cell 3H slow to respond** (`cell-3h-slow`): mark; optional; cell 3H in oxygen; role `cell-slow-response`. |  |  |

#### Assembly: "Loop and oxygen supply" (`loop`, a pause point added by this project), Gen 1 and Gen 2

| Official step | Step id | Wording (action, then detail) | Fields and values | Timer minimum and label | Re-verification after an idle gap |
| --- | --- | --- | --- | --- | --- |
| 16 | `water-trap-tubes` | Fit a water trap tube into each counterlung.<br>Exhale side: the black machined tube. |  |  |  |
| 17 | `mount-canister` | Put the assembled canister in position, then fasten it to the counterlungs. |  |  |  |
| 18 | `inspect-loop-parts` | Inspect the breathing loop parts.<br>DSV. Mushroom valves. Mouthpiece. Loop hoses. Fittings. O-rings. |  |  |  |
| 19 | `dsv-stereo-check` | Join the DSV and the loop hoses, then do a stereo check.<br>The check confirms which way the gas flows. |  |  |  |
| 20 | `connect-loop-hoses` | Attach the loop hoses to the counterlungs, then recheck the fittings.<br>Every loop fitting is tight. |  |  |  |
| 21 | `route-cables` | *Gen 1:* Run the controller and HUD cables to the electronics canisters.<br>Plug each one in. Tuck the spare length into the counterlung pockets.<br>*Gen 2:* Run the controller and HUD cables to the electronics canisters.<br>Plug each one in. Tuck the spare length into the counterlung pocket. |  |  |  |
| 22 | `oxygen-supply` | Connect the oxygen supply to the head and the oxygen MAV.<br>Solenoid supply hose: onto the fitting on the head. Manual add feed: onto the oxygen MAV. Inline shutoff: on, and locked open with the lock clip. |  |  | Marked.<br>After an idle gap: Look at the oxygen supply now. Solenoid supply hose: on the fitting on the head. Manual add feed: on the oxygen MAV. Inline shutoff: on, with the lock clip in place. Confirm only if all three hold. If anything has changed, reopen this step and do it again. |
| 23 | `cover-and-cylinder` | Close the canister cover, then mount the oxygen cylinder.<br>Cover: clipped and tight. Cylinder: mounted, regulator attached, oxygen hose on the Y block. |  |  |  |

#### Assembly: "Tests and final checks" (`tests`, a pause point added by this project), Gen 1 and Gen 2

| Official step | Step id | Wording (action, then detail) | Fields and values | Timer minimum and label | Re-verification after an idle gap |
| --- | --- | --- | --- | --- | --- |
| 24 | `negative-test` | Run a negative pressure test with the ADV turned off.<br>Hold the test for at least 30 seconds. |  | 30 s<br>Timer label: **Negative pressure test** | Marked.<br>After an idle gap: Looking at the unit cannot show that the loop still holds. Confirm only if the unit has not been moved, opened, or left unattended since the negative test. Otherwise reopen this step and run the test again. |
| 25 | `positive-test` | Run a positive pressure test with the counterlung exhaust valve closed.<br>Hold the test for at least 2 minutes. |  | 120 s (2 min)<br>Timer label: **Positive pressure test** | Marked.<br>After an idle gap: Looking at the unit cannot show that the loop still holds. Confirm only if the unit has not been moved, opened, or left unattended since the positive test. Otherwise reopen this step and run the test again. |
| 26 | `oxygen-on` | Open the oxygen cylinder and record its pressure. | **Oxygen cylinder pressure** (`oxygen-pressure`): number, bar or psi, the diver's unit; required; role `oxygen-cylinder-pressure`. |  |  |
| 27 | `leak-down` | Close the oxygen cylinder, then do a leak-down check. | **Pressure at start** (`start-pressure`): number, bar or psi, the diver's unit; optional; role `leakdown-start-pressure`.<br>**Pressure at end** (`end-pressure`): number, bar or psi, the diver's unit; optional; role `leakdown-end-pressure`. |  |  |
| 28 | `prebreathe` | Set up, then prebreathe for 5 minutes.<br>First: oxygen cylinder open again, counterlung exhaust valve open, setpoint 0.5. During the prebreathe, confirm the solenoid operates correctly. This is an oxygen-control check. |  | 300 s (5 min)<br>Timer label: **Prebreathe: oxygen-control check** | Marked.<br>After an idle gap: Check now: oxygen cylinder open, counterlung exhaust valve open, controller on. Confirm only if all three hold and the unit has not been opened or left unattended since the prebreathe. Otherwise reopen this step and prebreathe again. |
| 29 | `computer-gases` | Check the gases and the mode in each computer.<br>Each computer has the right onboard gas and bailout gases set up and selected. Each computer is in CC mode. |  |  |  |
| 30 | `bailout-regulators` | Check the bailout regulators, then install them.<br>Hoses. Mouthpieces. Hose fittings tight. |  |  |  |

### Survival

- **Gen 1** (`survival.gen1`): tracks [O2ptima CM User Manual, Rev D, August 2022](https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf). Structure version 1 (`338c552e79bd`), text version 1 (`aa8237202bba`).
- **Gen 2** (`survival.gen2`): tracks [O2ptima CM User Manual, 2nd Gen, Rev E, November 2026](https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf). Structure version 1 (`0c2b185af073`), text version 1 (`e8b4fa5db95c`).
- **Title:** Survival
- **Purpose line:** The short list of critical checks before every dive, for a diver current on the unit. Repeat it before each dive of the day.
- **Standing reminders:** none

#### Survival: "Critical checks" (`checks`, the manufacturer's group), Gen 1 and Gen 2

| Position | Step id | Wording (action, then detail) | Fields and values | Timer minimum and label | Re-verification after an idle gap |
| --- | --- | --- | --- | --- | --- |
| 1 | `scrubber-installed` | Confirm the scrubber parts are installed correctly.<br>Scrubber media. Bore plug. Premix tube O-ring. |  |  |  |
| 2 | `cylinder-contents` | Confirm the gas and the pressure in the diluent and oxygen cylinders. |  |  | Marked.<br>After an idle gap: Read the diluent and oxygen cylinder pressures again now. Confirm only if neither cylinder has been changed and neither has lost pressure. Otherwise reopen this step and do it again. |
| 3 | `valves-and-pressure-checks` | Check the DSV mushroom valves, then test the loop both ways.<br>A positive check. A negative check. |  |  | Marked.<br>After an idle gap: Looking at the unit cannot show that the loop still holds. Confirm only if the unit has not been moved, opened, or left unattended since the positive and negative checks. Otherwise reopen this step and do it again. |
| 4 | `voltages-and-cells-air` | Record both battery voltages and each cell in air. | **Internal battery** (`internal-volts`): number, V; required; role `battery-internal-volts`. Hint: "Minimum depends on the battery type."<br>**External battery** (`external-volts`): number, V; required; expected at least 7.6 V (manufacturer); role `battery-external-volts`. Hint: "Minimum 7.6 V."<br>**Cell 1** (`cell-1-mv`): number, mV; required; expected 10 to 14 mV (manufacturer); cell 1 in air; role `cell-mv`. Hint: "10 to 14 mV for Analytical Industries cells. Type the decimal when the display shows one."<br>**Cell 2** (`cell-2-mv`): number, mV; required; expected 10 to 14 mV (manufacturer); cell 2 in air; role `cell-mv`. Hint: "10 to 14 mV for Analytical Industries cells. Type the decimal when the display shows one."<br>**Cell 3C (controller)** (`cell-3c-mv`): number, mV; required; expected 10 to 14 mV (manufacturer); cell 3C in air; role `cell-mv`. Hint: "10 to 14 mV for Analytical Industries cells. Type the decimal when the display shows one."<br>**Cell 3H (HUD)** (`cell-3h-mv`): number, mV; optional; expected 10 to 14 mV (manufacturer); cell 3H in air; role `cell-mv`. Hint: "Optional. For a HUD-side display that shows millivolts. 10 to 14 mV for Analytical Industries cells. Type the decimal when the display shows one." |  |  |
| 5 | `oxygen-flush-and-calibration` | Flush with oxygen, record each cell, and confirm calibration.<br>Calibration is confirmed on the HUD and on the controller. | **Cell 1** (`cell-1-mv`): number, mV; required; expected 50 to 62 mV (manufacturer); cell 1 in oxygen; role `cell-mv`. Hint: "50 to 62 mV for Analytical Industries cells. Type the decimal when the display shows one."<br>**Cell 2** (`cell-2-mv`): number, mV; required; expected 50 to 62 mV (manufacturer); cell 2 in oxygen; role `cell-mv`. Hint: "50 to 62 mV for Analytical Industries cells. Type the decimal when the display shows one."<br>**Cell 3C (controller)** (`cell-3c-mv`): number, mV; required; expected 50 to 62 mV (manufacturer); cell 3C in oxygen; role `cell-mv`. Hint: "50 to 62 mV for Analytical Industries cells. Type the decimal when the display shows one."<br>**Cell 3H (HUD)** (`cell-3h-mv`): number, mV; optional; expected 50 to 62 mV (manufacturer); cell 3H in oxygen; role `cell-mv`. Hint: "Optional. For a HUD-side display that shows millivolts. 50 to 62 mV for Analytical Industries cells. Type the decimal when the display shows one."<br>**Cell 1 slow to respond** (`cell-1-slow`): mark; optional; cell 1 in oxygen; role `cell-slow-response`.<br>**Cell 2 slow to respond** (`cell-2-slow`): mark; optional; cell 2 in oxygen; role `cell-slow-response`.<br>**Cell 3C slow to respond** (`cell-3c-slow`): mark; optional; cell 3C in oxygen; role `cell-slow-response`.<br>**Cell 3H slow to respond** (`cell-3h-slow`): mark; optional; cell 3H in oxygen; role `cell-slow-response`. |  | Marked.<br>After an idle gap: Check the PPO2 on the HUD and on the controller with oxygen in the loop. Confirm only if both read the PPO2 you expect for that oxygen. Confirming keeps the cell readings already recorded. If either is off, or to record the cells again, reopen this step and do it again. |
| 6 | `preflight-next` | Before you dive, run Preflight. |  |  |  |

### Preflight

- **Gen 1** (`preflight.gen1`): tracks [O2ptima CM User Manual, Rev D, August 2022](https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf). Structure version 1 (`469d8b31548f`), text version 1 (`820ede6bf834`).
- **Gen 2** (`preflight.gen2`): tracks [O2ptima CM User Manual, 2nd Gen, Rev E, November 2026](https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf). Structure version 1 (`0e248a736f33`), text version 1 (`ee630ec1fa5e`).
- **Title:** Preflight
- **Purpose line:** Geared up and about to enter the water. Run it before every dive.
- **Standing reminders:** Gen 1: "Do a bubble check on every dive." "Know your PO2 at all times." Gen 2: none

#### Preflight: "Before entry" (`entry`, the manufacturer's group), Gen 1 and Gen 2

| Position | Step id | Wording (action, then detail) | Fields and values | Timer minimum and label | Re-verification after an idle gap |
| --- | --- | --- | --- | --- | --- |
| 1 | `gas-on` | Turn on the gas and verify it.<br>Cylinders on. Inline shutoffs on. Pressures verified. |  |  | Marked.<br>After an idle gap: Check the gas again now. Cylinders on. Inline shutoffs on. Pressures verified. Confirm only when all three hold. |
| 2 | `adv-and-mavs` | Confirm the ADV works and check the manual add valves. |  |  | Marked.<br>After an idle gap: Test the ADV and the manual add valves again now. Confirm only if each one works. |
| 3 | `handsets-and-hud` | Check each handset and the HUD. |  |  | Marked.<br>After an idle gap: Check each handset and the HUD again now. Confirm once you have checked each one. |
| 4 | `prebreathe` | Prebreathe the loop.<br>Setpoint verified. PO2 confirmed. This is an oxygen-control check. |  |  | Marked.<br>After an idle gap: Prebreathe the loop again now. Verify the setpoint. Confirm the PO2. Then confirm this step. |
| 5 | `bcd-and-drysuit` | Test that the BCD and dry suit work. |  |  | Marked.<br>After an idle gap: Test the BCD and the dry suit again now. Confirm only if both work. |
| 6 | `bailout` | Don the bailout and verify it works.<br>Check the bailout pressures. |  |  | Marked.<br>After an idle gap: Check the bailout again now: donned, working, pressures checked. Confirm only when all three hold. |

### Post Dive

- **Gen 1** (`postDive.gen1`): tracks [O2ptima CM User Manual, Rev D, August 2022](https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf). Structure version 1 (`8de6a3394f56`), text version 1 (`566278357f7b`).
- **Gen 2** (`postDive.gen2`): tracks [O2ptima CM User Manual, 2nd Gen, Rev E, November 2026](https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf). Structure version 1 (`242ee3bbd4be`), text version 1 (`d97eba0d0385`).
- **Title:** Post Dive
- **Purpose line:** After every dive, once you are out of the water. Then once more at the end of the diving day.
- **Standing reminders:** none

#### Post Dive: "Right after the dive" (`after-dive`, the manufacturer's group), Gen 1 only

| Position | Step id | Wording (action, then detail) | Fields and values | Timer minimum and label | Re-verification after an idle gap |
| --- | --- | --- | --- | --- | --- |
| 1 | `close-dsv` | Shut the DSV. |  |  | Marked.<br>After an idle gap: Look at the DSV now. Confirm only if it is still shut. If it was opened, reopen this step and shut it again. |
| 2 | `setpoint-low` | Lower the setpoint to 0.19 PO2. |  |  |  |
| 3 | `battery-voltages` | Read the battery voltages. | **External battery** (`external-volts`): number, V; optional; role `battery-external-volts`.<br>**Internal battery** (`internal-volts`): number, V; optional; role `battery-internal-volts`. |  |  |
| 4 | `oxygen-and-dive-time` | Record the oxygen pressure remaining and the total dive time.<br>This record is for working out scrubber usage. | **Oxygen pressure remaining** (`oxygen-pressure`): number, bar or psi, the diver's unit; required; role `oxygen-pressure-remaining`.<br>**Total dive time** (`dive-time`): number, minutes; required; role `dive-time-minutes`. |  |  |
| 5 | `close-valves` | Shut the cylinder valves, then bleed down the system.<br>Wait until you have left the water and taken the unit off. Never before. Bleed down through the manual add valves. |  |  | Marked.<br>After an idle gap: Check every cylinder valve now. Confirm only if each one is still shut. If one was opened, reopen this step and do it again. |
| 6 | `power-off` | Power down the HUD and the controller.<br>Dry the HUD electrical contacts first. |  |  | Marked.<br>After an idle gap: Look at the HUD and the controller now. Wet contacts can switch the electronics back on. Confirm only if both are still off. If either is on, reopen this step and do it again. |

#### Post Dive: "Right after the dive" (`after-dive`, the manufacturer's group), Gen 2 only

| Position | Step id | Wording (action, then detail) | Fields and values | Timer minimum and label | Re-verification after an idle gap |
| --- | --- | --- | --- | --- | --- |
| 1 | `close-dsv` | Shut the DSV. |  |  | Marked.<br>After an idle gap: Look at the DSV now. Confirm only if it is still shut. If it was opened, reopen this step and shut it again. |
| 2 | `cylinder-contents` | Confirm the gas and the pressure in the diluent and oxygen cylinders. |  |  |  |
| 3 | `setpoint-low` | Lower the setpoint to 0.19 PO2. |  |  |  |
| 4 | `battery-voltages` | Read the battery voltages. | **External battery** (`external-volts`): number, V; optional; role `battery-external-volts`.<br>**Internal battery** (`internal-volts`): number, V; optional; role `battery-internal-volts`. |  |  |
| 5 | `oxygen-and-dive-time` | Record the oxygen pressure remaining and the total dive time.<br>This record is for working out scrubber usage. | **Oxygen pressure remaining** (`oxygen-pressure`): number, bar or psi, the diver's unit; required; role `oxygen-pressure-remaining`.<br>**Total dive time** (`dive-time`): number, minutes; required; role `dive-time-minutes`. |  |  |
| 6 | `close-valves` | Shut the cylinder valves, then bleed down the system.<br>Wait until you have left the water and taken the unit off. Never before. Bleed down through the manual add valves. |  |  | Marked.<br>After an idle gap: Check every cylinder valve now. Confirm only if each one is still shut. If one was opened, reopen this step and do it again. |
| 7 (added) | `power-off` | **Added by this app.** The printed Gen 2 list has no such item, but the post-dive section of the same manual describes it and the Gen 1 list has it.<br>Switch off the controller and the HUD.<br>Wet contacts can switch them back on. Check that both stay off. |  |  | Marked.<br>After an idle gap: Look at the controller and the HUD now. Wet contacts can switch the electronics back on. Confirm only if both are still off. If either is on, reopen this step and do it again. |

#### Post Dive: "End of the day" (`end-of-day`, the manufacturer's group), Gen 1 and Gen 2

| Position | Step id | Wording (action, then detail) | Fields and values | Timer minimum and label | Re-verification after an idle gap |
| --- | --- | --- | --- | --- | --- |
| 1 | `rinse-unit` | Rinse the whole unit in fresh water, soak it, or both. |  |  |  |
| 2 | `remove-electronics` | Disconnect the HUD and the controller and take them off the unit. |  |  |  |
| 3 | `scrubber-out` | Discard the scrubber media, or take out the EAC.<br>Planning to reuse it: record the scrubber usage and seal it airtight. |  |  |  |
| 4 | `disassemble-loop` | Take the loop apart.<br>Parts to remove: DSV, loop hoses, counterlungs, scrubber end cap, scrubber canister. |  |  |  |
| 5 | `wipe-head` | Dry the inside of the electronics head.<br>Wipe it with a clean towel. Then leave it to air dry. |  |  |  |
| 6 | `flush-loop-parts` | Flush the inside of every loop part under warm running water.<br>Not the electronics head. |  |  |  |
| 7 | `soak-loop-parts` | Soak the loop parts in Steramine solution.<br>Loop hoses. DSV. Scrubber canister. Scrubber end cap and water trap assembly. |  |  |  |
| 8 | `sanitize-counterlungs` | Disinfect the inside of the counterlungs.<br>Pour in Steramine solution. Shake. Drain. |  |  |  |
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
| "Slow to respond" marks, one per cell, optional | Assembly step 15; Survival position 5 | The manuals say a cell that responds slowly is replaced. The mark records the observation at the step where it is seen. |
| Leak-down start and end pressures, optional | Assembly step 27 | The official step has no blank. The brief asked for these as optional fields. |
| Voltage and cell fields on Survival | Survival positions 4 and 5 | The official items say to check these values and give no blanks. The app records them, with the same ranges and bindings as Assembly. |
| Optional voltage fields on Post Dive | Post Dive, `battery-voltages` | The official item says to check the voltages and gives no blank. No range is attached, because the Post Dive list states none. |
| Structured scrubber fields | Assembly step 8 | The official step is a line of blanks. The app records the kind, the sorb type, the condition, and the minutes used as separate fields. |
| Wording variants by scrubber kind | Assembly step 9 | The official step covers sorb and EAC in one line. The app shows the part that applies once the kind is recorded in step 8, and both parts before that. |
| Hints that restate a range or a minimum | Cell fields and the external battery field | So the value is beside the box where it is typed. The values are the official list's. |
| The words shown for a value outside its expected range | Every field with a range: the cell fields and the external battery field, in Assembly and Survival | The official lists state the ranges and have no words for a value outside one. The app flags the value and records it as typed. The words and where each is shown are in section 7.1. |
| "Type the decimal when the display shows one." | Every cell millivolt field, in Assembly and Survival | The cell check divides the oxygen reading by the air reading. Readings typed in whole millivolts are too coarse for its 3% threshold; tenths are not (`documentation/cells.md`, section 3.7). The hint asks for what the display shows and names no screen, so it holds for any handset. See decision D17. |
| "This is an oxygen-control check." | Assembly step 28; Preflight position 4 | Required by the project's safety rules, so the prebreathe is never read as a scrubber or CO2 test. |
| Five pause points in Assembly | Sections `preparation`, `scrubber`, `calibration`, `loop`, `tests` | The official list has no groups. The pause points never reorder or renumber a step. |
| Section titles and purpose lines | Every list | Navigation, and the manufacturer's intent from section 2. |
| Pressure in the diver's unit | Assembly steps 26 and 27; Post Dive | The official blank in step 26 is in bar. The app records bar or psi, as set by the diver, and never converts a stored value. |
| Timers | Assembly steps 24, 25, and 28 | The minimums are the official ones: 30 seconds, 2 minutes, 5 minutes. The countdown itself is the app's. |
| Timer labels | Assembly steps 24, 25, and 28 | The name shown on the timer display and in a notification. The prebreathe label carries the words "oxygen-control check", so a notification read on its own is never taken for a scrubber or CO2 test. |
| The power-down step on a second generation unit | Post Dive, Gen 2, last in `after-dive` | The printed second generation list has no item for switching the electronics off. The post-dive section of the same manual describes it, the HUD it describes has wet contacts that switch it on, and the first generation list has the item. The owner decided on 19 December 2026 to add it (decision D19). It is the only step in any list that the manufacturer's list for that generation does not have. |
| The mark "Added by this app" and the origin note | Wherever the added step is shown | The project's rules require a step the official list does not have to be marked as added by this app wherever it is shown, with where it comes from. The words for the mark are one exported constant (`ADDED_STEP_MARK`), so no screen writes them, and they are the same in every text pack. The origin note is the step's own sentence in the text pack. |
| Re-verification after an idle gap, and the text shown for it | Section 8 | An app design choice, not a manufacturer rule. Every text is this project's wording and has no official counterpart. The texts add no number. |

### 7.1 Words for a value outside its expected range

A number typed into a field that has an expected range is compared with the range. A value outside it raises a flag, is recorded exactly as typed, and never blocks the step (`documentation/engine.md`, section 5, rule 9). The official lists state the ranges and have no words for a value outside one, so the words of the flag are this project's and have no official counterpart. They are in `src/engine/rangeMessages.ts`. A test (`src/engine/rangeMessages.test.ts`) fails when a line in the tables below differs from the code, and when the content holds a range that the first table of lines does not show.

**What the words do.** They state the fact (below or above), the range, where the range comes from, and that the value is recorded as typed. They do not say what the value means for the unit, they call nothing failed, and they give no instruction. The numbers are the content's own, joined with the unit and never rounded or converted. The typed value is not repeated in the line, because the screen shows it beside the line. Every line has the severity `alert`, the red treatment: a value outside its range is one of the states the color rules keep red for.

**The forms, and where each one is for.**

| Form | Where it is for |
| --- | --- |
| The full line | Beside the field while the value is typed. Beside the recorded value of a completed step, also when the step is shown again after an idle gap. In the run summary. |
| The short line | The row of a completed step in the list of steps, after the field's label. It has no colon and no closing period, so it reads after a label and a colon. |
| The range alone | For a screen that names a field's range by itself. No screen does today. |

**Not on the screens yet.** On 19 December 2026 the screens still take the words of the flag from screen code (`src/app/words.ts`): "Below the expected range: 10 to 14 mV, from the manufacturer's checklist. Recorded as typed.", in every place the table above names, the row in the list of steps included. They switch to this module in the next part of the screen work, and this paragraph goes then. Three things differ from those words:

- "Recorded as typed." is now "The value is recorded as typed." The flag also shows while the value is being typed, before anything is recorded, so the sentence is in the present tense and names its subject.
- A range this app chose read "a default this app chose". It now reads "set by this app, not by the manufacturer". That says outright that the manufacturer does not state the range, and it does not suggest a setting the diver can change. No content has such a range today.
- The row in the list of steps showed the full line. It now has a short line of its own.

**Every line the content can raise today.** The content has three ranges, all stated by the manufacturer's Assembly list: 10 to 14 mV for a cell in air, 50 to 62 mV for a cell in oxygen, and at least 7.6 V for the external battery. Survival carries the same three (section 7). A value equal to a bound raises no flag. The external battery has a minimum only, so no value there is above its range.

| Field | Typed value | Full line | Short line |
| --- | --- | --- | --- |
| A cell in air: Assembly step 4, Survival position 4 | Below 10 mV | Below the expected range: 10 to 14 mV, from the manufacturer's checklist. The value is recorded as typed. | Below the expected range (10 to 14 mV) |
| The same fields | Above 14 mV | Above the expected range: 10 to 14 mV, from the manufacturer's checklist. The value is recorded as typed. | Above the expected range (10 to 14 mV) |
| A cell in oxygen: Assembly step 15, Survival position 5 | Below 50 mV | Below the expected range: 50 to 62 mV, from the manufacturer's checklist. The value is recorded as typed. | Below the expected range (50 to 62 mV) |
| The same fields | Above 62 mV | Above the expected range: 50 to 62 mV, from the manufacturer's checklist. The value is recorded as typed. | Above the expected range (50 to 62 mV) |
| External battery: Assembly step 5, Survival position 4 | Below 7.6 V | Below the expected range: at least 7.6 V, from the manufacturer's checklist. The value is recorded as typed. | Below the expected range (at least 7.6 V) |

The range alone reads "10 to 14 mV", "50 to 62 mV", and "at least 7.6 V".

**Forms no content uses today.** The content's types allow a range with an upper bound only and a range this app chose, so the words for both exist and need the same proofread. The numbers in these two rows are made up for the example and belong to no step.

| Case | Full line | Short line |
| --- | --- | --- |
| An upper bound only | Above the expected range: at most 20 min, from the manufacturer's checklist. The value is recorded as typed. | Above the expected range (at most 20 min) |
| A range this app chose | Below the expected range: 1 to 2 V, set by this app, not by the manufacturer. The value is recorded as typed. | Below the expected range (1 to 2 V) |

**One limit of "from the manufacturer's checklist".** The content records where a range comes from as the manufacturer or this app, and no more. All three ranges are printed in the manufacturer's Assembly list. The Survival list prints no numbers, so on a Survival run the line names a checklist of the manufacturer's that is not the list being run. It is question Q9 in section 10.2.

## 8. Re-verification: marks, scope, texts, and reasons

After the diver returns from an idle gap longer than the threshold they set, the run holds until every completed step marked here is either confirmed again or reopened (`documentation/engine.md`, section 8). The text the diver reads for each step is in the last column of the tables in section 3.

**The rule for marking.** A step is marked when it leaves the unit in a state that can change while it sits (a valve position, gas on or off, a sealed loop, a canister full of oxygen, calibration, electronics on or off) and that later steps or the dive rely on. A step that only records an observation is not marked, because a confirmation cannot make an old reading current.

**What a confirmation records.** A confirmation only: the time, on the step. It never replaces a recorded value or a timer record. A diver who repeats a test reopens the step and completes it again, and that completion records the new values and the new timer run. Every text on a step that holds a value or a timer says so by naming the reopen.

**What each text asks the diver to assert.** There are three kinds.

| Kind | The text says | Steps |
| --- | --- | --- |
| A state that can be seen | What to look at now. Confirm only if it still holds. If it changed, reopen the step and do it again. | Assembly 22 and the state left by 28; Survival `cylinder-contents`; Post Dive `close-dsv`, `close-valves`, `power-off` |
| A test result that cannot be seen | Looking at the unit cannot show that the result still holds. Confirm only if the unit has not been moved, opened, or left unattended since the test. Otherwise reopen the step and run it again. | Assembly 24, 25, and the test part of 28; Survival `valves-and-pressure-checks` |
| A check that is done again | What to do again now, and to confirm once it is done. | Assembly 13; the calibration checks (Assembly 14, Survival `oxygen-flush-and-calibration`); all six Preflight steps |

The second kind is the lead's ruling for the timed tests: a loop that held cannot be confirmed by looking, so the only honest confirmation is that nothing has disturbed the unit. "Left unattended" is the diver's own judgment. The stricter reading, that any gap means running the test again, is always available through the reopen.

### Assembly

| Step | Marked | Scope | Reason |
| --- | --- | --- | --- |
| 13 `oxygen-flush` | yes | Until step 15, `cells-in-oxygen`, is no longer pending | The flush fills the canister with oxygen for the calibration (step 14) and the oxygen readings (step 15). A capped canister holds its oxygen only for a while, and before the calibration no reading on the handset can show how much is left. So the text has the diver flush again. Once step 15 is recorded the flush has done its job: the loop is then built up and opened to air on purpose, and a prompt about the flush would describe a state that no longer exists. |
| 14 `calibrate` | yes | The whole run | Calibration drifts with time and temperature. The text has the diver check the PPO2 on the controller and the HUD with oxygen at the cells, which is how the manufacturer's Survival list confirms a calibration. Air is not named as a check gas: a reading near 0.21 moves too little to show a drift. When the diver cannot put oxygen at the cells, the text sends them to reopen the step. |
| 22 `oxygen-supply` | yes | The whole run | It leaves the inline shutoff on and locked open and the supply hoses connected. The prebreathe and the dive rely on that. All of it can be seen. |
| 24 `negative-test` | yes | The whole run | A loop that held can stop holding once the unit is moved, bumped, or opened. The result cannot be seen. |
| 25 `positive-test` | yes | The whole run | The same. |
| 28 `prebreathe` | yes | The whole run | It leaves the oxygen on, the exhaust valve open, and the controller on. All three can change while the unit sits and can be seen. That the solenoid operated cannot be seen, so the text also asks that the unit was not opened or left unattended, and otherwise sends the diver to prebreathe again. The text names no setpoint: the official list does not say what the setpoint is left at after the prebreathe. |
| 26 `oxygen-on` | no | | Step 27 closes this valve on purpose, and the leak-down check in step 27 is itself the check of the pressure recorded here. Nothing relies on the state between the two steps. A mark that ended at step 27 would prompt the diver about a valve they are about to close, and a confirmation cannot make the recorded pressure current. |
| 27 `leak-down` | no | | It leaves the oxygen off, and step 28 turns it back on. After step 28 a prompt would describe the wrong valve position, and a diver who ran the check again at that point would close the oxygen after the step that opens it for the dive. A mark that ended at step 28 would end for a reason that has nothing to do with whether the result still holds. The mark on step 28 covers the oxygen supply after a gap, and Preflight verifies the gas and the pressures before every dive. |
| 4, 5, 15 (readings) | no | | Recorded observations. |
| All other steps | no | | Assembly work that does not change by sitting. |

The lead decided steps 26 and 27, for the reasons above (decision D15).

When steps 13 and 14 both await re-verification, the engine lists the most recently completed first, so the calibration check is shown above the flush. Each text stands on its own: the calibration text needs oxygen at the cells, and the flush text is how the diver gets it.

### Survival

| Step | Marked | Reason |
| --- | --- | --- |
| `cylinder-contents` | yes | Pressures change with a leak or an open valve, and a cylinder can be swapped. Both can be seen on the gauges and the cylinders. |
| `valves-and-pressure-checks` | yes | A sealed loop can stop holding. The result cannot be seen. |
| `oxygen-flush-and-calibration` | yes | Calibration drifts with time and temperature. The step also holds the oxygen readings, so its text says that confirming keeps the readings already recorded and that recording them again means reopening the step. |
| `scrubber-installed`, `voltages-and-cells-air`, `preflight-next` | no | An installed part does not change by sitting; readings are observations; the last item is a pointer. |

### Preflight

All six steps are marked. Every Preflight item is a state at the moment of entry: gas on, shutoffs on, the ADV and manual add valves working, electronics on, the loop prebreathed with the PO2 confirmed, the BCD and dry suit working, the bailout on and working. After a gap long enough to pass the threshold, none of it can be assumed, so every text tells the diver to do the check again now. Preflight has no fields and no timers, so nothing recorded is at stake and no text needs the reopen.

### Post Dive

| Step | Marked | Reason |
| --- | --- | --- |
| `close-dsv` | yes | A closed DSV can be opened again while the unit sits. |
| `close-valves` | yes | Gas off is a valve state. |
| `power-off` (Gen 1, and Gen 2 where it is the added step) | yes | Wet contacts can switch the electronics back on. Both manuals say so in their prose. The added step is marked like the first generation step, on the same reason: the state it leaves can change while the unit sits, and it can be seen. |
| `cylinder-contents` (Gen 2), `setpoint-low`, `battery-voltages`, `oxygen-and-dive-time` | no | Observations, and a setting that does not change by itself. |
| End-of-day steps | no | Cleaning and storage work. |

### Known limits

- A gap between steps 27 and 28 leaves the leak-down result unconfirmed. Step 27 is unmarked for the reasons above, and the pressures are verified again in Preflight.
- The calibration check needs oxygen at the cells. Between steps 16 and 23 the loop is open or holds an unknown mix, so the diver flushes again or reopens step 14.
- No text can make a diver run a test again. The text states when a confirmation is honest; the record shows a confirmation or a reopen, with its time.

## 9. Where the contracts could not express the content

These were the requests from the first delivery. The lead changed the contracts for the first, the third, and the fifth. No contract was edited by the content work, and nothing was worked around.

1. **A re-verify prompt and its scope. Adopted.** `StepDefinition.reverifyUntil` names the later step that ends a mark, and `StepText.reverify` holds what the diver reads. Assembly step 13 uses both. Steps 26 and 27 stay unmarked for the reasons in section 8.
2. **Section size. Decided.** The brief asks for sections of fewer than 10 steps. The manufacturer's end-of-day group has 12 items and stays whole (decision D14). The test for section size applies to the app's own pause points only.
3. **A step the official list does not have. Adopted.** `StepDefinition.origin` marks a step as the manufacturer's (the default) or as added by this app, and `StepText.originNote` holds the sentence that says where an added step comes from. The second generation Post Dive power-down step uses both, on the owner's decision (D19). An added step carries no official number. The tests hold that for the content, and that a step has an origin note exactly when it is added.
4. **Two items on one printed line.** The second generation Post Dive prints two checkbox items on its first line. They are two steps here, and only this document records that they share a line.
5. **A label for a timer. Adopted.** `StepText.timerLabel` names each timer.
6. **Standing reminders belong to one checklist.** The first generation manual prints its two standing lines directly under its Preflight list. They are attached to Preflight (decision D3).
7. **The unit of the official blank.** Assembly step 26's blank is in bar. A pressure field has no fixed unit by design, so the wording does not name one.

Cell contract requests are in `documentation/cells.md`, section 9. They were adopted too.

## 10. Decisions and open questions

### 10.1 Decided, and the owner can overrule

Each line says what the content does. The lead decided D1 to D16 and D18 after reviewing the first delivery against the manufacturer's pages. D17 and D20 were added by the safety designer in the follow-up and are for the lead's review. D19 is the owner's own decision and is recorded here with its date.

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
| D17 | The decimal hint on cell fields | Every cell millivolt field carries "Type the decimal when the display shows one." | The lead asked for it to be considered. `documentation/cells.md`, section 3.7, has the numbers. |
| D18 | Versions | Every version stays at 1, and the hashes were pinned again. | Nothing has been released. |
| D19 | The power-down step on a second generation unit. **Decided by the owner on 19 December 2026.** This was question Q1. | The second generation Post Dive list ends its after-dive group with the power-down step, as a marked addition: `origin: "app"`, no official number, the mark "Added by this app", and an origin note. The six printed items keep their printed order. The step is marked for re-verification like the first generation step. | The printed second generation list has no such item, checked on the page. The post-dive section of the same manual has the diver switch off the controller and the HUD and see that the wet switch does not bring them back on, and it describes a HUD with wet contacts that switch it on. The first generation list has the item, in that position. |
| D20 | The wording of the added step | Its own wording, not the first generation step's: "Switch off the controller and the HUD." with the detail "Wet contacts can switch them back on. Check that both stay off." It does not tell the diver to dry the HUD contacts. | The first generation list says to dry the contacts and then switch off. The second generation manual's post-dive section says to switch off and to see that the electronics stay off, and it does not mention drying. An added step states only what its own manual states. |

### 10.2 For the owner

Each has what the content does now and a recommendation.

- **Q1. Answered.** The owner decided on 19 December 2026 that the second generation Post Dive list carries the power-down step as a marked addition. It is decision D19, and its wording is D20. One part of the lead's recommendation is still open and is the owner's to do or drop: asking Dive Rite whether the item was left out of the second generation list on purpose.
- **Q2. The cylinder contents item on the first line of the second generation Post Dive list.** The second generation list prints an item to confirm the gas and the pressure in the diluent and oxygen cylinders on the same line as the DSV item. Its meaning matches a Survival item and it has no counterpart in Rev D. Two readings are possible. It may be a paste error in the manual. Or it may be there for the diluent: the post-dive section of both manuals has the diver note the pressure left in the oxygen and the diluent cylinders, and the printed lists record the oxygen pressure only. *Now:* kept as printed, as a step with no field. *Recommendation:* ask Dive Rite which is intended. If it is there for the diluent pressure, the owner decides whether the step gets a field for it.
- **Q3. Which unit the August 2024 Assembly list is for.** It names none and matches Rev D word for word. *Now:* Gen 1 Assembly tracks the standalone list, as the newest document with that text; Gen 2 Assembly tracks the second generation manual, which is newer and differs by one word. *Recommendation:* confirm with Dive Rite whether the standalone list also applies to second generation units.
- **Q4. What closing the exhaust valve means on a second generation unit.** Both lists say to have it closed for the positive test and open for the prebreathe, and the second generation manual describes a pull dump valve. *Now:* the wording follows the list for both generations, in the steps and in the re-verification text of step 28. *Recommendation:* ask Dive Rite what the step means on a second generation unit.
- **Q5. The five Assembly pause points and their names.** *Recommendation:* review the split: 1 to 6, 7 to 12, 13 to 15, 16 to 23, 24 to 30.
- **Q6. The purpose lines** (section 2) drive the Today screen's suggestions. *Recommendation:* review the wording.
- **Q7. The reading words on Survival and Post Dive.** The official items say to check the voltages and readings; the app's wording says to record or read them, because the app has fields there. *Recommendation:* review.
- **Q8. The re-verification texts, the timer labels, and the words on the added step.** They are this project's wording, with no official text to compare against. The re-verification texts tell a diver when a confirmation is honest. The mark "Added by this app" and the origin note tell a diver that one step is not in the printed list for their unit. *Now:* as shown in section 3, for the reasons in section 8. *Recommendation:* proofread each one as a diver would read it at the unit. Two points to rule on: whether "moved, opened, or left unattended" is the right test for a loop test and a prebreathe, and whether the calibration check names oxygen only.
- **Q9. The words for a value outside its expected range** (section 7.1). They are this project's wording, with no official text to compare against, and they are shown in red. *Now:* as listed in section 7.1. *Recommendation:* proofread each line as a diver would read it beside the value. Four points to rule on: whether "The value is recorded as typed." says the right thing while the value is still being typed; whether "from the manufacturer's checklist" is right on a Survival run, where the numbers are the Assembly list's and the Survival list prints none; whether the battery line, whose range is a minimum, reads well as "Below the expected range: at least 7.6 V"; and the words for a range this app chose, which no content uses today.

## 11. Not verified

- The PDF pages, except three. The comparison used text extracts. Three rendered pages of the second generation manual were viewed: the page with the revision table, the page with the Survival and Preflight lists, and the page with the Post Dive list. They settle decisions D1, D2, and D4. Every other page, in every document, was read as text only: layout, artwork, and anything printed as an image could not be seen.
- Whether the lists in the source files are the manufacturer's current ones on the day of release. The app links to the official documents; the owner should recheck the links and revisions before release.
- Any hardware claim in section 5.2 beyond what the manuals' prose says.
- How long a capped canister holds its oxygen, and how fast a calibration drifts. Neither is sourced. The re-verification texts for steps 13 and 14 do not depend on a figure: they have the diver flush again and check against oxygen.
- Whether a controller left on through an idle gap is still on. The step 28 text has the diver look.
- The basis of the added power-down step was read in the text extract of the second generation manual: its description of the HUD and its post-dive section. Those two passages were not viewed as rendered pages. The lead reports the same reading.
- Whose wet contacts switch what, beyond what the manuals say. The earlier form of this paragraph said that the controller had not been checked. It was checked on 19 December 2026. Both manuals say the HUD has wet contacts that switch it on, and both name a DiveCAN Petrel 3 as the controller. The [Petrel 3 DiveCAN controller manual](https://diverite.com/wp-content/uploads/2025/01/Petrel-3-Manual.pdf) (section 2.1, "Turning On", page 10) says the controller switches itself on when it is under water, and that the buttons of the Petrel 3 act as its wet contacts. So on a unit with that controller both devices have wet contacts. The lead confirmed the sentence in the text of the manual. Not verified: any hardware, the same pages as rendered, and a unit fitted with a different handset. The added step's wording says "wet contacts" and has the diver check both devices. It did not depend on the answer, and it does not change.
