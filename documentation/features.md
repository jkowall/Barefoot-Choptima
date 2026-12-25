# Features

What Barefoot Choptima does today at [choptima.barefootdive.app](https://choptima.barefootdive.app/), then what is planned. The [changelog](../CHANGELOG.md) says what came when. For the details, see the [user guide](guide/getting-started.md).

Barefoot Choptima is a digital checklist for the Dive Rite O2ptima CM chest-mount rebreather, for the web. It is unofficial: it is not affiliated with or endorsed by Dive Rite, and the manufacturer's current checklist and manual are authoritative. It never says a unit is safe to dive.

## What it does today

### Checklists

- Four lists, Build (Assembly in Dive Rite's manual), Quick check (Survival in the manual), Preflight, and Post Dive, for first and second generation units, in this project's own wording keyed to the official step numbers, each linking to the official document and revision.
- One step in focus, completed on its own. No bulk complete.
- Readings you type, stored exactly as typed and never rounded, converted, or reformatted. A required reading must be typed. An optional one may be left blank.
- Pressures recorded in the unit chosen in Settings. The official list's blank at step 26 is in bar. A change of unit applies to values typed from then on, and a change of generation applies to runs started afterwards.
- Range flags that record the value and keep the range's condition and where it comes from, for example for Analytical Industries cells, from the manufacturer's Assembly list, or applied from it to a Quick check or by this app.
- Gas analyses checked by cylinder in Build step 3, with cautions for calibration, low oxygen, and oxygen enrichment, also on the summary and the build sheet. Impossible percentages, or helium without an oxygen reading, keep the step from being recorded.
- Timers for the two Build pressure tests and the prebreathe. The official list gives minimum durations for the pressure tests and a 5-minute prebreathe, and the app's 300-second prebreathe minimum is its own completion rule. A tone and vibration at the minimum run only while the app is open and active in this version, and finishing early takes an override with a written reason.
- Back and Next step to look through the list. Looking back records nothing and keeps what you typed.
- Skip with a reason, reopen to correct, and notes on the run.
- Sections that name the part of the list you are in. The run goes straight from one to the next.
- A hold after an idle gap, with a recheck of the steps that need it. A timed step, and the Quick check's oxygen flush and calibration, are reopened and done again, never confirmed. In a Build the pressure tests are repeated only while step 26 is not yet completed or skipped, the prebreathe is not marked, and a timer that is still running is untouched.
- The Build's oxygen flush, calibration, and cell readings in oxygen (steps 13 to 15) cannot be completed out of order. Reopening the flush or the calibration returns steps 13 to 15 and every completed or skipped step after step 15 to pending, because calibrating again takes the assembled unit apart. It also stops a timer running on a later step and clears readings typed for those steps but not yet recorded, and no later step can be completed until steps 13 to 15 are done again. During an idle hold the run can still be abandoned.
- "Why" notes on steps: this app's explanation of why a step matters, with sources, and never how to do it.
- Steps and fields the manufacturer's list does not have are marked "Added by this app".

See [Running a list](guide/running-a-list.md).

### Today

- The day's flow: runs in progress, a suggested next list with its reason, the last Build or Quick check and its age, cells due, and all lists. Right after the after-dive items, Today suggests a Quick check and offers a Build and the end-of-day items beside it. The manuals put Survival or Assembly, a Quick check or a Build here, before the next Preflight, and any list can still be started from the list of all lists.
- A check of how old the last Build or Quick check is, against a limit you set, with acknowledgements recorded in the run.
- A printable QR tag for the unit, from Settings. Scanning it opens the app with a prompt to start or continue Preflight; scanning starts nothing on its own.

See [Today](guide/today.md).

### Cells

- A cell inventory: serial, sensor type, dates, position, spares, retired cells, notes.
- Expiry on the printed date (the first day of the month for a month-only label) or 12 months after the cell left its packaging, whichever is earlier, with an estimate from the manufacture month only when no label date is entered; four warning moments at 60, 30, and 7 days and on the day.
- Suspect marks and retirement, with reasons kept in each cell's history.
- A surface cell check from the readings a Build or Quick check collects, with thresholds you can adjust. Flags say "possible". A result with no flag reads "No flag up to" a nominal figure worked out from the oxygen fraction, rounded down: 1.0 bar only at 100% oxygen, and a Quick check assumes 100%. It never shows that a cell works up to that pressure. The standing note says surface readings cannot rule out a current-limited cell.
- Readings and charts per cell, from the readings this device holds that can be linked to the cell. On a cell's page, each flag shows its headline, what was measured with its threshold, its possible causes in the order to check them, and what to do.

See [Cells](guide/cells.md) and [Cell specification](cells.md).

### Status

- Charts and tables of what you recorded on this device: each cell's millivolt readings and oxygen-to-air ratio, battery voltages, oxygen cylinder pressure, leak-down, analyzed mixes and bailout, scrubber facts, and activity counts. 30 days, 90 days, 1 year, or all.
- Every chart has a table, and every value is shown as typed. A chart converts only to plot values of mixed units on one axis. The short range line on a chart does not say where its range comes from; the full flag on the step and the build sheet does.
- Compare cells from a dive log: open a CSV file your controller's software exported, see each cell charted against the others through the dive, and see a stretch where one cell sat apart from the others flagged as possible, with its threshold. The file is read on the device and nothing is saved. Millivolt logs are charted but not compared.
- Links to Barefoot Blender and Barefoot Planner beside the analyzed mixes. No record goes from one app to another.

See [Status](guide/status.md).

### 3D rig explorer

- An illustrative 3D model of both generations on a screen of its own, opened from Today or Status, and the same model live at every step of a run, centered on the parts the step is about.
- 20 component groups to inspect, space out, and set aside, a diver shown prone or upright, and a choice of tanks, BCD, bag color, oxygen source, and instruments. You can save up to ten setups and switch between them in Settings.
- Regulators on the back-gas or sidemount cylinders, which you can hide, and up to three slung AL40 or AL80 bailout or stage cylinders on the diver's left, each with its own regulator and a label band showing your own text.
- Short motion illustrations for 20 steps, with play, pause, and a position slider: the canister and the loop in their parts, joins in Build, and the loop swelling and drawing in at the pressure checks. They are approximate, and the model cannot verify fit or installation.

See [3D rig explorer](rig.md).

### History and build sheets

- Every run this device holds, with its counts.
- A summary of each finished or abandoned run, and a printable build sheet of every step, value, timer, flag, and acknowledgement.
- Delete a run.
- A unit history report: the unit, every cell with its dates, latest reading, and history, and the last ten completed builds, printable or saved as a PDF for a service or a sale.

See [History and build sheets](guide/history.md).

### Settings and records

- Unit and rig: the generation and serial, with your rig setups beside the 3D model.
- Global settings: diver name, theme, and pressure unit. Once you sync, they match in every Barefoot app you sync, and a theme can stay on one device.
- Idle gap, the age limit for a Build or Quick check, cell check thresholds, and timer signals.
- Storage facts, and a request to the browser to keep the data.
- Export everything (JSON) and import it, and export runs (CSV). Import keeps every event from both sides, keeps the latest change of each field where both hold a record, refuses a file whose event ids conflict, and applies deletion records from either side.
- The Preflight tag.
- A menu under your initials on every screen except during a run: sign in and sync, Unit and rig, export, Settings, the user guide, a quick theme switch, and the other Barefoot apps.

See [Settings and your records](guide/settings.md).

### Maintenance

- Your own maintenance reminders: name the job, set the interval in days or months, and record when it was last done. The app supplies no schedule of its own.
- Today's Maintenance due panel lists reminders that are due, coming up, or missing a date, in the caution color, never red.
- A cell order lead time lists a cell on Today before it expires, so there is time to order a replacement.
- A calendar file with each reminder's next due date and each cell's expiry and order-by dates, made on the device.

### Cell trends and themes

- A trend on each cell's page: how its oxygen reading has moved across builds, as an estimate with its limits, never a verdict or a forecast.
- An optional surface pressure in each run's details normalizes the trend, so weather and altitude do not show as drift.
- Dark, Sunlight (high-contrast light), or Match device themes, with every screen checked for WCAG 2.2 AA.

### The platform

- A web app that works offline after the first load, and can be added to the Home Screen.
- An optional account, with Google or Apple, that syncs your own devices on the website. Each device syncs only after you start it there. A run's diver, location, and buddy never sync. The account keeps the email address Google or Apple gives, and a switch, on unless you turn it off, says whether you want emails about the Barefoot apps.
- A run that two devices each went on with apart reads "Records clash", and one that is here only in part "Records incomplete". Neither counts as a finished list, and nothing is joined or chosen for you.
- You can end sessions and delete the account in Settings. See [Account and sync](guide/account-and-sync.md).
- Records stay in the browser unless you sign in, which starts syncing the device. Without that, records leave the device only when you export or print them. The hosted website may count page views. Browser storage is not a backup, and an export is a copy only once you save the file somewhere else.
- Open source under Apache 2.0.

## What it does not do

The app does not give a safe-to-dive verdict, does not verify a unit, does not replace the manufacturer's procedure, and does not make validation or compatibility claims. It has no notifications, and no native app is released yet: reminders show on Today and in a calendar file. See [Safety and limits](guide/safety-and-limits.md).

## Planned

Nothing here is in the web app today. The phases are ordered, not dated. The [roadmap](../ROADMAP.md) is the source.

- **Phase 2, still to do:** visual regression baselines, once the owner signs off the screens.
- **Phase 4, in progress:** the iOS and Android apps. The app shells and an annual subscription are built. Sign-in, sync, and local notifications for timers and reminders are not.
- **Phase 5, on hold:** store release.
- **Phase 6 and later:** personal add-on steps, buddy cross-check, hands-free mode, NFC tags, gas data shared with the other Barefoot apps, and more. See the [roadmap](../ROADMAP.md) for the full list.
