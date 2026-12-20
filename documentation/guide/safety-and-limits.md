# Safety and limits

This page says what the app does and what it does not do. Barefoot Choptima is a record keeper for a life-support checklist. It is not a safety system.

::: info Unofficial
Barefoot Choptima is not affiliated with or endorsed by Dive Rite. The manufacturer's current checklist and manual are authoritative. The app does not replace your training or the manufacturer's documentation.
:::

## What the app does

- It walks you through a list one step at a time and records what you did, what you typed, and when.
- It links every list to the manufacturer's official document, with its revision.
- It flags a typed value that falls outside its expected range, and records the value as typed anyway.
- It enforces timer minimums, and records an override with your reason if you finish early.
- It holds a run that sat idle until you record your return, and asks you to recheck steps.
- It keeps a cell inventory with expiry dates you enter, and runs a surface check on the cell readings a build collects.
- It shows what your records say over time, and prints a build sheet of what you entered.

## What the app does not do

- **It never says a unit is safe to dive.** It shows no "safe to dive" verdict, no pass-the-whole-checklist badge, and nothing equivalent. A finished list means every step was completed or explicitly skipped, and the record says which. It shows completion time and what was recorded.
- **It does not verify your unit.** The app cannot tell whether a step was actually done, whether a reading is true, or whether equipment is in working order. It records what you tell it. A confirmation after an idle gap records a confirmation only.
- **It does not reproduce or replace the manufacturer's checklist.** The step wording is this project's own, keyed to the official step numbers, with the same values. The manufacturer's document is authoritative where the two differ. Where the app added something, it says so with "Added by this app".
- **It does not replace the manufacturer's procedure.** The "Why" notes say why a step matters. They never say how to do it, and they add no limit or interval their sources do not state. The [3D explorer's](../rig.md) motion for ten Assembly steps is an approximate illustration that cannot verify assembly. The procedure is in the manufacturer's manual.
- **It makes no compatibility or validation claim.** Nothing in the app says it has been validated against any unit, standard, or training agency.
- **It is not a backup.** Records live in one browser on one device. See [Getting started](getting-started.md#keeping-your-records).
- **It does not remind you.** There is no reminder logic, no notification, and no background alert. Timer signals work only while the app is showing. See [features](../features.md) for what is planned.
- **It does not sync, and there are no accounts.** Your records leave the device only in a file you export.

## How the app words things

- **Cell flags say "possible".** A flag lists possible causes in the order to check them and repeats the rule: replace a suspect cell before diving.
- **A clean cell result is not called good.** It reads "No flag up to 1.0 bar", with a lower figure when the oxygen used for the check was weaker. Every threshold is visible beside its flag.
- **Surface readings cannot rule out a current-limited cell.** A standing note says so wherever cell results and cell charts appear. See [Cells](cells.md#the-cell-check).
- **The prebreathe timer is an oxygen-control check.** It is not described as a CO2 test or a scrubber test, and its note says a prebreathe does not reliably reveal a scrubber fault.
- **Your limits are your own.** The idle gap and the stale-build age are choices you make. No published validity window exists, and the app says so where the setting is shown.
- **The scrubber group shows facts.** It states no limit and no time remaining.

## How color is used

Color is a safety signal in the app, and it is never the only signal. Every state also has its own word and shape.

- **Red** is for the app's brand chrome and for failed or out-of-range states: a value outside its range, an expired cell, a cell flag.
- **Gold** marks the active step, timers, and the primary action.
- **Green** means you confirmed something. Nothing turns green on its own, and no cell result or summary is green.
- **Violet** means caution: a close expiry, an override, a skipped or stale step, a step awaiting a recheck, a check that could not run.
- **Neutral** means pending, or information.

Deleting a record and abandoning a run are neutral buttons, and their confirmations open with focus on Cancel.

## What the app records about you

Everything stays on the device. Diver name, unit serial, location, and buddy are optional and appear on build sheets and in your own exports. See [Permissions and data boundary](../permissions.md).

## Your responsibilities

You decide whether a unit is ready to dive. Use the manufacturer's current checklist and manual, your training, and your own judgment. If a screen and the manufacturer's document disagree, the manufacturer's document is right, and the project wants to hear about it: see [Questions](faq.md#something-looks-wrong).
