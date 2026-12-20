# Checklist content: owner's proofread

This document is for proofreading the four checklists against the manufacturer's documents. It shows this project's wording, the values, the fields, and the timers for every step, for both unit generations. It does not contain the manufacturer's text. Open the official document beside it and compare step by step:

- First generation: [O2ptima CM user manual, Rev D, August 2022](https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf), and the standalone [Assembly checklist, August 2024](https://diverite.com/wp-content/uploads/2024/08/O2ptima-CM-Assembly-Checklist.pdf).
- Second generation: [O2ptima CM user manual, second generation](https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf).

The manufacturer's current checklist and manual are authoritative. This app is unofficial and never replaces them or training.

**What to check on each row:** the step sits at the same number or position as in the official list; it asks for the same actions, no more and no fewer; every number and unit matches; nothing reads as reassurance or as a verdict.

**How this document stays true.** The tables in section 3 are generated from the data in `src/checklists/`. A test (`src/checklists/docs.test.ts`) fails when a step's wording, a field label, a hint, or a timer in the data is missing from this document. Any change to wording or values needs a version bump in `src/checklists/manifest.ts` and a new proofread.

## 1. Summary

| List | Gen 1 steps | Gen 2 steps | Sections (steps) | Timed steps | Same structure in both generations |
| --- | --- | --- | --- | --- | --- |
| Assembly | 30 | 30 | `preparation` (6), `scrubber` (6), `calibration` (3), `loop` (8), `tests` (7) | 3 | yes |
| Survival | 6 | 6 | `checks` (6) | 0 | yes |
| Preflight | 6 | 6 | `entry` (6) | 0 | yes |
| Post Dive | 18 | 18 | `after-dive` (6), `end-of-day` (12) | 0 | `end-of-day` yes, `after-dive` no |

- Assembly keeps the official numbers 1 to 30 in order. The other three lists are not numbered by the manufacturer, so their steps carry no official number and are shown by position.
- Structure is shared between generations only where the official lists are the same: all of Assembly, Survival, and Preflight, and the end-of-day group of Post Dive. Wording differs between generations in one place only, Assembly step 21.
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

Each row shows the action on the first line and the detail below it. Field lines give the label, the field id, what is typed, whether it is required, the expected range and where the range comes from, and the cell binding. "Re-verify on resume" marks steps confirmed again after an idle gap (section 8).

### Assembly

- **Gen 1** (`assembly.gen1`): tracks [O2ptima CMCL Assembly Guide Checklist, August 2024](https://diverite.com/wp-content/uploads/2024/08/O2ptima-CM-Assembly-Checklist.pdf). Structure version 1 (`0fb0fca2b28d`), text version 1 (`22572817e7bb`).
- **Gen 2** (`assembly.gen2`): tracks [O2ptima CM User Manual, 2nd Gen, April 2026](https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf). Structure version 1 (`cb1a84432d95`), text version 1 (`705b095e23df`).
- **Title:** Assembly
- **Purpose line:** The full build, start to finish. For training, for a return after time away, or for every build if you prefer the long list.
- **Standing reminders:** "Run Preflight before every dive, without exception."

#### Assembly: "Preparation" (`preparation`, a pause point added by this project), Gen 1 and Gen 2

| Official step | Step id | Wording (action, then detail) | Fields and values | Timer minimum | Re-verify on resume |
| --- | --- | --- | --- | --- | --- |
| 1 | `disinfect-loop` | Disinfect the loop parts, unless you did it before storage.<br>Use Steramine, then rinse. Parts: canister, lid, loop hoses, DSV, counterlungs. Let them dry. |  |  |  |
| 2 | `fill-cylinders` | Fill any cylinder that needs it.<br>Oxygen. Bailout and diluent. |  |  |  |
| 3 | `analyze-gas` | Analyze every gas and record it.<br>Measure oxygen and helium content. A carbon monoxide check is also recommended. | **Oxygen cylinder: O2 %** (`oxygen-o2`): number, %; required; role `oxygen-o2-percent`.<br>**Bailout 1 (diluent): O2 %** (`diluent-o2`): number, %; required; role `diluent-o2-percent`.<br>**Bailout 1 (diluent): He %** (`diluent-he`): number, %; optional; role `diluent-he-percent`.<br>**Bailout 2: O2 %** (`bailout2-o2`): number, %; optional; role `bailout2-o2-percent`.<br>**Bailout 2: He %** (`bailout2-he`): number, %; optional; role `bailout2-he-percent`. |  |  |
| 4 | `cells-in-air` | Turn on the handset and record each cell in air.<br>Check the oxygen cell display with the cells in ambient air. Expected for Analytical Industries cells: 10 to 14 mV. | **Cell 1** (`cell-1-mv`): number, mV; required; expected 10 to 14 mV (manufacturer); cell 1 in air; role `cell-mv`. Hint: "10 to 14 mV for Analytical Industries cells."<br>**Cell 2** (`cell-2-mv`): number, mV; required; expected 10 to 14 mV (manufacturer); cell 2 in air; role `cell-mv`. Hint: "10 to 14 mV for Analytical Industries cells."<br>**Cell 3C (controller)** (`cell-3c-mv`): number, mV; required; expected 10 to 14 mV (manufacturer); cell 3C in air; role `cell-mv`. Hint: "10 to 14 mV for Analytical Industries cells."<br>**Cell 3H (HUD)** (`cell-3h-mv`): number, mV; optional; expected 10 to 14 mV (manufacturer); cell 3H in air; role `cell-mv`. Hint: "Optional. For a HUD-side display that shows millivolts. 10 to 14 mV for Analytical Industries cells." |  |  |
| 5 | `battery-voltages` | Fire the solenoid and record both battery voltages.<br>Switch to the low setpoint so the oxygen solenoid fires. External minimum: 7.6 V. Internal minimum: depends on the battery type. Then return the setpoint to 0.19. | **External battery** (`external-volts`): number, V; required; expected at least 7.6 V (manufacturer); role `battery-external-volts`. Hint: "Minimum 7.6 V."<br>**Internal battery** (`internal-volts`): number, V; required; role `battery-internal-volts`. Hint: "Minimum depends on the battery type." |  |  |
| 6 | `hud-check` | Turn on the HUD and check it.<br>It operates. Every LED works. The orientation is correct. |  |  |  |

#### Assembly: "Scrubber canister" (`scrubber`, a pause point added by this project), Gen 1 and Gen 2

| Official step | Step id | Wording (action, then detail) | Fields and values | Timer minimum | Re-verify on resume |
| --- | --- | --- | --- | --- | --- |
| 7 | `inspect-canister` | Examine the canister, head, and lid.<br>No damage. No debris. |  |  |  |
| 8 | `scrubber-record` | Record the scrubber.<br>EAC or sorb, and the sorb type. New or used, and the minutes already used. | **Scrubber** (`kind`): choice: EAC (`eac`) or Sorb (`sorb`); required; role `scrubber-kind`.<br>**Sorb type** (`sorb-type`): text, up to 60 characters; required; shown when `kind` is `sorb`; role `scrubber-sorb-type`.<br>**Condition** (`condition`): choice: New (`new`) or Used (`used`); required; role `scrubber-condition`.<br>**Minutes used** (`minutes-used`): number, minutes; required; shown when `condition` is `used`; role `scrubber-minutes-used`. |  |  |
| 9 | `load-scrubber` | Load the scrubber canister.<br>Sorb: pack the canister. EAC: check the cartridge for damage, mark or note its direction, then install it.<br>*When `kind` is `eac`:* Check the EAC, mark its direction, and install it.<br>Look for damage on the cartridge. Mark or note which way it goes in.<br>*When `kind` is `sorb`:* Pack the canister with sorb. |  |  |  |
| 10 | `bore-plug` | Inspect the bore plug.<br>It is installed. It faces the correct way. |  |  |  |
| 11 | `install-head` | Prepare the head seals, then install the head on the canister.<br>Where they need it, lubricate the flat seal and the O-rings on the head. Confirm the premix tube has its O-ring. |  |  |  |
| 12 | `install-lid` | Prepare the lid, then install it on the canister.<br>The water trap is fitted in the lid. Where they need it, lubricate the flat seal and the O-rings on the lid. |  |  |  |

#### Assembly: "Oxygen calibration" (`calibration`, a pause point added by this project), Gen 1 and Gen 2

| Official step | Step id | Wording (action, then detail) | Fields and values | Timer minimum | Re-verify on resume |
| --- | --- | --- | --- | --- | --- |
| 13 | `oxygen-flush` | Set up for calibration, then flush with oxygen.<br>Setup: calibration caps fitted, oxygen hose connected, controller on. Keep flushing until the PPO2 readings stop moving. |  |  |  |
| 14 | `calibrate` | Run the calibration on the controller and on the HUD. |  |  | yes |
| 15 | `cells-in-oxygen` | Record each cell in oxygen.<br>Read the millivolts while the canister is full of oxygen. Expected for Analytical Industries cells: 50 to 62 mV. Check that the readings hold steady. | **Cell 1** (`cell-1-mv`): number, mV; required; expected 50 to 62 mV (manufacturer); cell 1 in oxygen; role `cell-mv`. Hint: "50 to 62 mV for Analytical Industries cells."<br>**Cell 2** (`cell-2-mv`): number, mV; required; expected 50 to 62 mV (manufacturer); cell 2 in oxygen; role `cell-mv`. Hint: "50 to 62 mV for Analytical Industries cells."<br>**Cell 3C (controller)** (`cell-3c-mv`): number, mV; required; expected 50 to 62 mV (manufacturer); cell 3C in oxygen; role `cell-mv`. Hint: "50 to 62 mV for Analytical Industries cells."<br>**Cell 3H (HUD)** (`cell-3h-mv`): number, mV; optional; expected 50 to 62 mV (manufacturer); cell 3H in oxygen; role `cell-mv`. Hint: "Optional. For a HUD-side display that shows millivolts. 50 to 62 mV for Analytical Industries cells."<br>**Cell 1 slow to respond** (`cell-1-slow`): mark; optional; cell 1 in oxygen; role `cell-slow-response`.<br>**Cell 2 slow to respond** (`cell-2-slow`): mark; optional; cell 2 in oxygen; role `cell-slow-response`.<br>**Cell 3C slow to respond** (`cell-3c-slow`): mark; optional; cell 3C in oxygen; role `cell-slow-response`.<br>**Cell 3H slow to respond** (`cell-3h-slow`): mark; optional; cell 3H in oxygen; role `cell-slow-response`. |  |  |

#### Assembly: "Loop and oxygen supply" (`loop`, a pause point added by this project), Gen 1 and Gen 2

| Official step | Step id | Wording (action, then detail) | Fields and values | Timer minimum | Re-verify on resume |
| --- | --- | --- | --- | --- | --- |
| 16 | `water-trap-tubes` | Fit a water trap tube into each counterlung.<br>Exhale side: the black machined tube. |  |  |  |
| 17 | `mount-canister` | Put the assembled canister in position, then fasten it to the counterlungs. |  |  |  |
| 18 | `inspect-loop-parts` | Inspect the breathing loop parts.<br>DSV. Mushroom valves. Mouthpiece. Loop hoses. Fittings. O-rings. |  |  |  |
| 19 | `dsv-stereo-check` | Join the DSV and the loop hoses, then do a stereo check.<br>The check confirms which way the gas flows. |  |  |  |
| 20 | `connect-loop-hoses` | Attach the loop hoses to the counterlungs, then recheck the fittings.<br>Every loop fitting is tight. |  |  |  |
| 21 | `route-cables` | *Gen 1:* Run the controller and HUD cables to the electronics canisters.<br>Plug each one in. Tuck the spare length into the counterlung pockets.<br>*Gen 2:* Run the controller and HUD cables to the electronics canisters.<br>Plug each one in. Tuck the spare length into the counterlung pocket. |  |  |  |
| 22 | `oxygen-supply` | Connect the oxygen supply to the head and the oxygen MAV.<br>Solenoid supply hose: onto the fitting on the head. Manual add feed: onto the oxygen MAV. Inline shutoff: on, and locked open with the lock clip. |  |  | yes |
| 23 | `cover-and-cylinder` | Close the canister cover, then mount the oxygen cylinder.<br>Cover: clipped and tight. Cylinder: mounted, regulator attached, oxygen hose on the Y block. |  |  |  |

#### Assembly: "Tests and final checks" (`tests`, a pause point added by this project), Gen 1 and Gen 2

| Official step | Step id | Wording (action, then detail) | Fields and values | Timer minimum | Re-verify on resume |
| --- | --- | --- | --- | --- | --- |
| 24 | `negative-test` | Run a negative pressure test with the ADV turned off.<br>Hold the test for at least 30 seconds. |  | 30 s | yes |
| 25 | `positive-test` | Run a positive pressure test with the counterlung exhaust valve closed.<br>Hold the test for at least 2 minutes. |  | 120 s (2 min) | yes |
| 26 | `oxygen-on` | Open the oxygen cylinder and record its pressure. | **Oxygen cylinder pressure** (`oxygen-pressure`): number, bar or psi, the diver's unit; required; role `oxygen-cylinder-pressure`. |  |  |
| 27 | `leak-down` | Close the oxygen cylinder, then do a leak-down check. | **Pressure at start** (`start-pressure`): number, bar or psi, the diver's unit; optional; role `leakdown-start-pressure`.<br>**Pressure at end** (`end-pressure`): number, bar or psi, the diver's unit; optional; role `leakdown-end-pressure`. |  |  |
| 28 | `prebreathe` | Set up, then prebreathe for 5 minutes.<br>First: oxygen cylinder open again, counterlung exhaust valve open, setpoint 0.5. During the prebreathe, confirm the solenoid operates correctly. This is an oxygen-control check. |  | 300 s (5 min) | yes |
| 29 | `computer-gases` | Check the gases and the mode in each computer.<br>Each computer has the right onboard gas and bailout gases set up and selected. Each computer is in CC mode. |  |  |  |
| 30 | `bailout-regulators` | Check the bailout regulators, then install them.<br>Hoses. Mouthpieces. Hose fittings tight. |  |  |  |

### Survival

- **Gen 1** (`survival.gen1`): tracks [O2ptima CM User Manual, Rev D, August 2022](https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf). Structure version 1 (`338c552e79bd`), text version 1 (`872fb80af681`).
- **Gen 2** (`survival.gen2`): tracks [O2ptima CM User Manual, 2nd Gen, April 2026](https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf). Structure version 1 (`f5ee96a15952`), text version 1 (`bd33d2a3b16b`).
- **Title:** Survival
- **Purpose line:** The short list of critical checks before every dive, for a diver current on the unit. Repeat it before each dive of the day.
- **Standing reminders:** none

#### Survival: "Critical checks" (`checks`, the manufacturer's group), Gen 1 and Gen 2

| Position | Step id | Wording (action, then detail) | Fields and values | Timer minimum | Re-verify on resume |
| --- | --- | --- | --- | --- | --- |
| 1 | `scrubber-installed` | Confirm the scrubber parts are installed correctly.<br>Scrubber media. Bore plug. Premix tube O-ring. |  |  |  |
| 2 | `cylinder-contents` | Confirm the gas and the pressure in the diluent and oxygen cylinders. |  |  | yes |
| 3 | `valves-and-pressure-checks` | Check the DSV mushroom valves, then test the loop both ways.<br>A positive check. A negative check. |  |  | yes |
| 4 | `voltages-and-cells-air` | Record both battery voltages and each cell in air. | **Internal battery** (`internal-volts`): number, V; required; role `battery-internal-volts`. Hint: "Minimum depends on the battery type."<br>**External battery** (`external-volts`): number, V; required; expected at least 7.6 V (manufacturer); role `battery-external-volts`. Hint: "Minimum 7.6 V."<br>**Cell 1** (`cell-1-mv`): number, mV; required; expected 10 to 14 mV (manufacturer); cell 1 in air; role `cell-mv`. Hint: "10 to 14 mV for Analytical Industries cells."<br>**Cell 2** (`cell-2-mv`): number, mV; required; expected 10 to 14 mV (manufacturer); cell 2 in air; role `cell-mv`. Hint: "10 to 14 mV for Analytical Industries cells."<br>**Cell 3C (controller)** (`cell-3c-mv`): number, mV; required; expected 10 to 14 mV (manufacturer); cell 3C in air; role `cell-mv`. Hint: "10 to 14 mV for Analytical Industries cells."<br>**Cell 3H (HUD)** (`cell-3h-mv`): number, mV; optional; expected 10 to 14 mV (manufacturer); cell 3H in air; role `cell-mv`. Hint: "Optional. For a HUD-side display that shows millivolts. 10 to 14 mV for Analytical Industries cells." |  |  |
| 5 | `oxygen-flush-and-calibration` | Flush with oxygen, record each cell, and confirm calibration.<br>Calibration is confirmed on the HUD and on the controller. | **Cell 1** (`cell-1-mv`): number, mV; required; expected 50 to 62 mV (manufacturer); cell 1 in oxygen; role `cell-mv`. Hint: "50 to 62 mV for Analytical Industries cells."<br>**Cell 2** (`cell-2-mv`): number, mV; required; expected 50 to 62 mV (manufacturer); cell 2 in oxygen; role `cell-mv`. Hint: "50 to 62 mV for Analytical Industries cells."<br>**Cell 3C (controller)** (`cell-3c-mv`): number, mV; required; expected 50 to 62 mV (manufacturer); cell 3C in oxygen; role `cell-mv`. Hint: "50 to 62 mV for Analytical Industries cells."<br>**Cell 3H (HUD)** (`cell-3h-mv`): number, mV; optional; expected 50 to 62 mV (manufacturer); cell 3H in oxygen; role `cell-mv`. Hint: "Optional. For a HUD-side display that shows millivolts. 50 to 62 mV for Analytical Industries cells."<br>**Cell 1 slow to respond** (`cell-1-slow`): mark; optional; cell 1 in oxygen; role `cell-slow-response`.<br>**Cell 2 slow to respond** (`cell-2-slow`): mark; optional; cell 2 in oxygen; role `cell-slow-response`.<br>**Cell 3C slow to respond** (`cell-3c-slow`): mark; optional; cell 3C in oxygen; role `cell-slow-response`.<br>**Cell 3H slow to respond** (`cell-3h-slow`): mark; optional; cell 3H in oxygen; role `cell-slow-response`. |  | yes |
| 6 | `preflight-next` | Before you dive, run Preflight. |  |  |  |

### Preflight

- **Gen 1** (`preflight.gen1`): tracks [O2ptima CM User Manual, Rev D, August 2022](https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf). Structure version 1 (`469d8b31548f`), text version 1 (`9a355f3d4f71`).
- **Gen 2** (`preflight.gen2`): tracks [O2ptima CM User Manual, 2nd Gen, April 2026](https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf). Structure version 1 (`dd84a363a713`), text version 1 (`1f7bdf9cd8c0`).
- **Title:** Preflight
- **Purpose line:** Geared up and about to enter the water. Run it before every dive.
- **Standing reminders:** Gen 1: "Do a bubble check on every dive." "Know your PO2 at all times." Gen 2: none

#### Preflight: "Before entry" (`entry`, the manufacturer's group), Gen 1 and Gen 2

| Position | Step id | Wording (action, then detail) | Fields and values | Timer minimum | Re-verify on resume |
| --- | --- | --- | --- | --- | --- |
| 1 | `gas-on` | Turn on the gas and verify it.<br>Cylinders on. Inline shutoffs on. Pressures verified. |  |  | yes |
| 2 | `adv-and-mavs` | Confirm the ADV works and check the manual add valves. |  |  | yes |
| 3 | `handsets-and-hud` | Check each handset and the HUD. |  |  | yes |
| 4 | `prebreathe` | Prebreathe the loop.<br>Setpoint verified. PO2 confirmed. This is an oxygen-control check. |  |  | yes |
| 5 | `bcd-and-drysuit` | Test that the BCD and dry suit work. |  |  | yes |
| 6 | `bailout` | Don the bailout and verify it works.<br>Check the bailout pressures. |  |  | yes |

### Post Dive

- **Gen 1** (`postDive.gen1`): tracks [O2ptima CM User Manual, Rev D, August 2022](https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf). Structure version 1 (`8de6a3394f56`), text version 1 (`e65244d07eb1`).
- **Gen 2** (`postDive.gen2`): tracks [O2ptima CM User Manual, 2nd Gen, April 2026](https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf). Structure version 1 (`30323c375b7f`), text version 1 (`efe65cfa71d2`).
- **Title:** Post Dive
- **Purpose line:** After every dive, once you are out of the water. Then once more at the end of the diving day.
- **Standing reminders:** none

#### Post Dive: "Right after the dive" (`after-dive`, the manufacturer's group), Gen 1 only

| Position | Step id | Wording (action, then detail) | Fields and values | Timer minimum | Re-verify on resume |
| --- | --- | --- | --- | --- | --- |
| 1 | `close-dsv` | Shut the DSV. |  |  | yes |
| 2 | `setpoint-low` | Lower the setpoint to 0.19 PO2. |  |  |  |
| 3 | `battery-voltages` | Read the battery voltages. | **External battery** (`external-volts`): number, V; optional; role `battery-external-volts`.<br>**Internal battery** (`internal-volts`): number, V; optional; role `battery-internal-volts`. |  |  |
| 4 | `oxygen-and-dive-time` | Record the oxygen pressure remaining and the total dive time.<br>Use both to work out scrubber usage. | **Oxygen pressure remaining** (`oxygen-pressure`): number, bar or psi, the diver's unit; required; role `oxygen-pressure-remaining`.<br>**Total dive time** (`dive-time`): number, minutes; required; role `dive-time-minutes`. |  |  |
| 5 | `close-valves` | Shut the cylinder valves, then bleed down the system.<br>Wait until you have left the water and taken the unit off. Never before. Bleed down through the manual add valves. |  |  | yes |
| 6 | `power-off` | Power down the HUD and the controller.<br>Dry the HUD electrical contacts first. |  |  | yes |

#### Post Dive: "Right after the dive" (`after-dive`, the manufacturer's group), Gen 2 only

| Position | Step id | Wording (action, then detail) | Fields and values | Timer minimum | Re-verify on resume |
| --- | --- | --- | --- | --- | --- |
| 1 | `close-dsv` | Shut the DSV. |  |  | yes |
| 2 | `cylinder-contents` | Confirm the gas and the pressure in the diluent and oxygen cylinders. |  |  |  |
| 3 | `setpoint-low` | Lower the setpoint to 0.19 PO2. |  |  |  |
| 4 | `battery-voltages` | Read the battery voltages. | **External battery** (`external-volts`): number, V; optional; role `battery-external-volts`.<br>**Internal battery** (`internal-volts`): number, V; optional; role `battery-internal-volts`. |  |  |
| 5 | `oxygen-and-dive-time` | Record the oxygen pressure remaining and the total dive time.<br>Use both to work out scrubber usage. | **Oxygen pressure remaining** (`oxygen-pressure`): number, bar or psi, the diver's unit; required; role `oxygen-pressure-remaining`.<br>**Total dive time** (`dive-time`): number, minutes; required; role `dive-time-minutes`. |  |  |
| 6 | `close-valves` | Shut the cylinder valves, then bleed down the system.<br>Wait until you have left the water and taken the unit off. Never before. Bleed down through the manual add valves. |  |  | yes |

#### Post Dive: "End of the day" (`end-of-day`, the manufacturer's group), Gen 1 and Gen 2

| Position | Step id | Wording (action, then detail) | Fields and values | Timer minimum | Re-verify on resume |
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
| `after-dive`, "Right after the dive" | `close-dsv`, `setpoint-low`, `battery-voltages`, `oxygen-and-dive-time`, `close-valves`, `power-off` | `close-dsv`, `cylinder-contents`, `setpoint-low`, `battery-voltages`, `oxygen-and-dive-time`, `close-valves` |
| `end-of-day`, "End of the day" | The 12 cleaning and storage steps, `rinse-unit` to `long-term-storage` | The same 12 steps |

The oxygen pressure remaining and the total dive time are required fields in `after-dive`, so they are recorded once per dive. The battery voltages are optional fields there.

## 5. Differences between Gen 1 and Gen 2

### 5.1 In the four lists

| List | Difference |
| --- | --- |
| Assembly | The same 30 steps, in the same order, with the same values. One word differs: step 21 stows the spare cable in the counterlung pockets (first generation lists) or pocket (second generation list). The wording follows each. |
| Survival | None. The same six items. |
| Preflight | The six items are the same. The first generation manual prints two standing lines under the list (a bubble check, and knowing the PO2). They were not found in the second generation manual as read for this project, so the Gen 2 reminder list is empty. See question 4. |
| Post Dive, right after the dive | The first generation list has six items and ends with drying the HUD contacts and switching off the HUD and the controller. The second generation list has no such item. It has instead an item to confirm the gas and the pressure in the diluent and oxygen cylinders, printed on the same line as the first item. See questions 1 to 3. |
| Post Dive, end of the day | None. The same 12 items. |

### 5.2 In the hardware, as the manuals describe it

These come from the manuals' prose, not from the lists. They change no value in any list. They are recorded here because the wording has to fit both units.

- **Counterlung exhaust valve.** The first generation manual describes an adjustable valve that is turned to open or close. The second generation manual describes a pull dump valve that vents on its own. Both Assembly lists still tell the diver to have the valve closed for the positive test (step 25) and open for the prebreathe (step 28). See question 11.
- **Cable stowage.** Pouches inside the counterlung outer bags on the first generation; a pouch at the base of the outer bags on the second. This is the step 21 difference.
- **External battery.** The first generation manual gives run time for an alkaline 9 V battery; the second for a lithium 9 V battery. The 7.6 V minimum in step 5 is the same in both lists.
- **Loop hoses.** The second generation manual gives 10 inches as the standard length.

## 6. Differences between the manufacturer's own documents

1. **Three Assembly lists.** The first generation manual (Rev D), the standalone August 2024 list, and the second generation manual each carry the Assembly list. Compared step by step: all three have the same 30 steps and the same values (10 to 14 mV, 7.6 V, a low setpoint of 0.19, 50 to 62 mV, 30 seconds, 2 minutes, a setpoint of 0.5, 5 minutes). The Rev D list and the standalone list are the same text. The second generation list differs from them in one word of step 21, in the spelling of the word for the prebreathe in step 28, and in the line order of step 5 in the text extract, which looks like page layout and not content.
2. **Which unit the standalone list is for.** The August 2024 list does not name a generation. It matches the first generation list word for word, including the plural in step 21. See question 6.
3. **Millivolt ranges.** Both manuals' technical specifications give wider ranges for the cells (8 to 14 mV in air and 40 to 65 mV in oxygen, at sea level) than the Assembly list does (10 to 14 mV and 50 to 62 mV). The app uses the Assembly list's ranges on the cell fields, because the list is what the diver follows at that step. See question 15.
4. **Dates in the second generation manual.** The front page carries April 2026. The revision table's last row is Rev E with a date in November 2026 and the same description as Rev D. The back page carries November 2026. The text never calls itself second generation; only the file name does. See question 5.
5. **Post Dive list against the manual's own prose.** In both manuals, the section on what to do after a dive tells the diver to switch off the controller and the HUD and to make sure the wet contacts do not switch them back on. The first generation list has that item. The second generation list does not. See question 2.
6. **Cleaning.** The manuals' cleaning section gives a contact time of at least 1 minute for the disinfectant and warns against leaving parts in it for long. The Post Dive list states neither, so the app states neither. See question 14.
7. **Loop volume.** The second generation manual's overview gives 6.5 liters. Its technical specifications, and the first generation manual throughout, give 6 liters. No list uses this value.
8. **Controller model.** The second generation manual names the Petrel 3 as the controller and, in one place, refers to a Petrel 2. No list depends on it.

Nothing in the three source files reads as an instruction to an assistant or tool. They were treated as reference data only.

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
| "This is an oxygen-control check." | Assembly step 28; Preflight position 4 | Required by the project's safety rules, so the prebreathe is never read as a scrubber or CO2 test. |
| Five pause points in Assembly | Sections `preparation`, `scrubber`, `calibration`, `loop`, `tests` | The official list has no groups. The pause points never reorder or renumber a step. |
| Section titles and purpose lines | Every list | Navigation, and the manufacturer's intent from section 2. |
| Pressure in the diver's unit | Assembly steps 26 and 27; Post Dive | The official blank in step 26 is in bar. The app records bar or psi, as set by the diver, and never converts a stored value. |
| Timers | Assembly steps 24, 25, and 28 | The minimums are the official ones: 30 seconds, 2 minutes, 5 minutes. The countdown itself is the app's. |
| Re-verification after an idle gap | Section 8 | An app design choice, not a manufacturer rule. |

## 8. Re-verification marks and reasons

After the diver returns from an idle gap longer than the threshold they set, every completed step marked here is confirmed again before the run continues. The rule for marking: the step leaves the unit in a state that can change while it sits unattended (a valve position, gas on or off, a sealed loop, calibration, electronics on) and that later steps or the dive rely on. A step that only records an observation is not marked, because a confirmation cannot make an old reading current.

### Assembly

| Step | Marked | Reason |
| --- | --- | --- |
| 14 `calibrate` | yes | Calibration drifts with time and temperature. |
| 22 `oxygen-supply` | yes | It leaves the inline shutoff on and locked open and the supply hoses connected. The prebreathe and the dive rely on that. |
| 24 `negative-test` | yes | A loop that held can stop holding once the unit is moved, bumped, or opened. |
| 25 `positive-test` | yes | The same. |
| 28 `prebreathe` | yes | It leaves the oxygen on, the exhaust valve open, and the setpoint at 0.5. All three can change while the unit sits. |
| 13 `oxygen-flush` | no | The flush exists for steps 14 and 15. Once they are done its state no longer matters, and step 14 is marked. |
| 26 `oxygen-on` | no | Step 27 turns the oxygen off on purpose and step 28 turns it back on. A prompt to confirm step 26 after that would describe a valve position that a later step changed. Step 28 is marked and covers the final state. |
| 27 `leak-down` | no | It leaves the oxygen off, and step 28 turns it on. A prompt to confirm it would describe the wrong valve position. |
| 4, 5, 15 (readings) | no | Recorded observations. |
| All other steps | no | Assembly work that does not change by sitting. |

### Survival

| Step | Marked | Reason |
| --- | --- | --- |
| `cylinder-contents` | yes | Pressures change with a leak or an open valve. |
| `valves-and-pressure-checks` | yes | A sealed loop can stop holding. |
| `oxygen-flush-and-calibration` | yes | Calibration drifts with time and temperature. |
| `scrubber-installed`, `voltages-and-cells-air`, `preflight-next` | no | An installed part does not change by sitting; readings are observations; the last item is a pointer. |

### Preflight

All six steps are marked. Every Preflight item is a state at the moment of entry: gas on, shutoffs on, the ADV and manual add valves working, electronics on, the loop prebreathed with the PO2 confirmed, the BCD and dry suit working, the bailout on and working. After a gap long enough to pass the threshold, none of it can be assumed.

### Post Dive

| Step | Marked | Reason |
| --- | --- | --- |
| `close-dsv` | yes | A closed DSV can be opened again while the unit sits. |
| `close-valves` | yes | Gas off is a valve state. |
| `power-off` (Gen 1) | yes | The HUD's wet contacts can switch it back on. |
| `cylinder-contents` (Gen 2), `setpoint-low`, `battery-voltages`, `oxygen-and-dive-time` | no | Observations, and a setting that does not change by itself. |
| End-of-day steps | no | Cleaning and storage work. |

## 9. Where the contracts could not express the content

The contracts were not edited. These are the exact changes that would help. Nothing was worked around: where a contract had no place for something, it was left out and listed here.

1. **A re-verify prompt and its scope.** `reverifyOnResume` is a yes or no on the step, and the prompt can only show the step's action. Assembly steps 13, 26, and 27 leave a state that a later step reverses on purpose, so they could not be marked without a misleading prompt. Requested: on `StepDefinition`, an optional `reverifyUntil?: string` naming the later step that ends the mark; and on `StepText`, an optional `reverify?: string` holding the state to confirm in its own words (for step 28: oxygen on, exhaust valve open, setpoint 0.5).
2. **Section size.** The brief asks for sections of fewer than 10 steps. The manufacturer's end-of-day group has 12 items and the lead asked for exactly two sections that mirror the manufacturer's groups. The group is kept whole. The test for section size applies to the app's own pause points only.
3. **A step carried from another revision.** If the owner decides the second generation Post Dive should include the power-down step from Rev D (question 2), nothing marks a single step as coming from a different document than the checklist's `source`. Requested: an optional `origin?: "manufacturer" | "app"` on `StepDefinition`, as sections and ranges already have.
4. **Two items on one printed line.** The second generation Post Dive prints two items on its first line. They are two steps here, and only this document records that they share a line.
5. **A label for a timer.** `TimerDefinition` holds the minimum only. The line "This is an oxygen-control check." sits in the step detail. If the timer screen needs its own label, requested: an optional timer label in `StepText`.
6. **Standing reminders belong to one checklist.** The first generation manual prints its two standing lines at the foot of the page that holds both Survival and Preflight. They are attached to Preflight.
7. **The unit of the official blank.** Assembly step 26's blank is in bar. A pressure field has no fixed unit by design, so the wording does not name one.

Cell contract requests are in `documentation/cells.md`, section 9.

## 10. Open questions for the owner

Each has what the content does now and a recommendation.

1. **Second generation Post Dive, two items on one line.** The list prints the DSV item and a cylinder contents item on the same line with no break. *Now:* two separate steps, in that order. *Recommendation:* keep, and confirm against the PDF page.
2. **Second generation Post Dive has no power-down item.** Rev D ends the after-dive group with drying the HUD contacts and switching off the HUD and the controller. The second generation list does not, although that manual's own prose still tells the diver to switch them off. *Now:* the Gen 2 structure follows the list as printed and has no such step. *Recommendation:* ask Dive Rite which is intended. If the owner authorizes it meanwhile, carry the Rev D step into Gen 2 as a marked addition (section 9, item 3). No step was invented or dropped without this question.
3. **Second generation Post Dive's cylinder contents item.** Its meaning matches a Survival item and it has no counterpart in Rev D. It may be a paste error in the manual. *Now:* kept as printed. *Recommendation:* raise it with question 2.
4. **Second generation Preflight has no standing reminders.** The two lines under the first generation list were not found in the second generation text. They may be artwork on the page that a text extract misses. *Now:* Gen 2 has none. *Recommendation:* check the PDF page; add them to Gen 2 if they are there.
5. **The second generation manual's revision.** Front page April 2026; revision table Rev E, November 2026; back page November 2026. *Now:* the source revision reads "April 2026", as the lead gave it. *Recommendation:* decide which string the app shows; "Rev E, November 2026" if the PDF confirms it.
6. **Which unit the August 2024 Assembly list is for.** It names none and matches Rev D word for word. *Now:* Gen 1 Assembly tracks the standalone list, as the newest document with that text; Gen 2 Assembly tracks the second generation manual, which is newer and differs by one word. *Recommendation:* confirm with Dive Rite whether the standalone list also applies to second generation units.
7. **Helium fields.** The official step 3 has helium blanks for both bailout gases. *Now:* both helium fields are optional, and the Bailout 2 fields are optional. *Recommendation:* keep. A diver on air or nitrox diluent would otherwise have to type a zero.
8. **Battery minimum on Post Dive.** The Post Dive list states no minimum. *Now:* no range on the Post Dive voltage fields. *Recommendation:* keep, or decide to flag the external battery against the 7.6 V minimum from the Assembly list.
9. **Survival has no gas analysis item.** *Now:* a Survival run has no analyzed oxygen value, so the cell check assumes 100% oxygen and says so. *Recommendation:* keep.
10. **"Slow to respond" marks on Survival.** The brief named one mark per position at the oxygen reading step. *Now:* on Assembly step 15 and on the Survival item that flushes with oxygen. *Recommendation:* keep.
11. **"Exhaust valve closed" and "open" on a second generation unit.** Both lists say it, and the second generation manual describes a pull dump valve with no closed position. *Now:* the wording follows the list for both generations. *Recommendation:* ask Dive Rite what the step means on a second generation unit.
12. **Step 26 unit.** The official blank is in bar. *Now:* the diver's unit, bar or psi. *Recommendation:* keep.
13. **The low setpoint.** The Assembly list prints it without a leading zero. *Now:* written 0.19, the same value. *Recommendation:* keep.
14. **Disinfectant contact time.** The manual's cleaning prose gives at least 1 minute and warns against long soaks. The list does not. *Now:* not in the app. *Recommendation:* decide whether to add it as detail on the two disinfecting steps, marked as coming from the manual's prose.
15. **Cell millivolt ranges.** *Now:* the Assembly list's ranges (10 to 14 mV, 50 to 62 mV), not the wider technical specification ranges. *Recommendation:* keep.
16. **All six Preflight steps are re-verified after a gap.** In effect a long gap means running Preflight again. *Recommendation:* keep.
17. **The five Assembly pause points and their names.** *Recommendation:* review the split: 1 to 6, 7 to 12, 13 to 15, 16 to 23, 24 to 30.
18. **The purpose lines** (section 2) drive the Today screen's suggestions. *Recommendation:* review the wording.
19. **Where the first generation standing lines attach.** *Now:* Preflight only. *Recommendation:* keep, or show them on Survival too.
20. **The reading words on Survival and Post Dive.** The official items say to check the voltages and readings; the app's wording says to record or read them, because the app has fields there. *Recommendation:* review.

## 11. Not verified

- The PDF pages themselves. The comparison used text extracts. Layout, artwork, and anything printed as an image could not be seen. This affects questions 1, 4, and 5 most.
- Whether the lists in the source files are the manufacturer's current ones on the day of release. The app links to the official documents; the owner should recheck the links and revisions before release.
- Any hardware claim in section 5.2 beyond what the manuals' prose says.
