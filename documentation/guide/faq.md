# Questions

## About the app

### Is this the official Dive Rite checklist?

No. Barefoot Choptima is unofficial and is not affiliated with or endorsed by Dive Rite. The wording of every step is this project's own, keyed to the official step numbers, and the manufacturer's current checklist and manual are authoritative. Every list links to the official document. See [Safety and limits](safety-and-limits.md).

### Does the app tell me the unit is safe to dive?

No, and it never will. It records what you did and typed. See [Safety and limits](safety-and-limits.md).

### Which units does it cover?

The first and second generation O2ptima CM, with separate lists for each. Which generation you dive is your choice, set at first run and changeable in [Settings](settings.md). The app does not detect a unit.

### Is there a mobile app?

Not yet. The app at [choptima.barefootdive.app](https://choptima.barefootdive.app/) works in a phone's browser, and you can add it to your Home Screen. iOS and Android apps are in progress and in neither store. See the [roadmap](../../ROADMAP.md).

### Does it need an account or a connection?

No. After the first load the app works offline, and everything but syncing works without an account. See [Account and sync](account-and-sync.md) and [Getting started](getting-started.md#working-offline).

## Records and storage

### Where are my records?

In your browser, on this device, in IndexedDB. Your records leave the device only when you export or print them, or once you sign in and start syncing it: then your account on the server holds copies too. The hosted website may count page views, as the privacy page says. See [Settings and your records](settings.md).

### My records disappeared. What happened?

Whether and when a browser removes what a site saves depends on the browser and the platform. It can happen when the site has not been opened for a while or the device is short of space, and clearing site data or removing the app removes the records too. Browser storage is not a backup. Installing the app and asking the browser to keep the data can make removal less likely, depending on the browser, and neither is a promise. If you exported a JSON file, import it from Settings or from first run ("Restoring records?"). If you did not, the records cannot be recovered by the app.

### How do I move records to another device or browser?

Sign in on both and start syncing each one ([Account and sync](account-and-sync.md)). Without an account, export everything (JSON) on one and import the file on the other. Without syncing, records are not shared between browsers or profiles on the same device either. An import keeps every event from both sides and, where both hold a copy of the same record, keeps each field's later change. It applies a deletion record from either side, so a deleted run or cell stays deleted. An export creates a file, which is a copy only once you save it somewhere other than the browser.

### Why does Today say my records are kept only in this browser?

That line shows while the device holds at least one run or cell and does not sync, the app is not installed, and the browser has not granted persistent storage. It opens Export and import in Settings. See [Getting started](getting-started.md#keeping-your-records).

### Can I import a CSV?

No. "Export runs (CSV)" is for a spreadsheet and cannot be imported. Only "Export everything (JSON)" can.

### The import was refused. Why?

The message says why, and always that nothing on this device was changed. The causes are a file that is not an export of this app, a damaged file, a file the browser could not read, a file made by a newer version of the app (update, then import again), a file over 50 MB, or a file holding an event that differs from one with the same id here (the app refuses it, and changes nothing). If the file holds times ahead of this device's clock, check the device's date and time first. See [Settings and your records](settings.md#importing).

## Running a list

### Why can't I complete a step?

A step with a required reading needs its value typed, and a step with a timer needs its minimum reached. An optional reading, such as cell 3H, the leak-down pressures, or the Post Dive battery readings, may be left blank. The reason is shown beside the unavailable button. If you are past a timer's minimum, you can complete it. Before the minimum you can use "Finish early" and give a reason, which is recorded.

### Why can't I complete everything at once?

By design. Each step is completed on its own, so each completion is a separate record.

### I typed a value and the screen shows a flag. Was it rejected?

No. A value outside its expected range is recorded exactly as typed, and flagged. The flag says where the range comes from. Check your reading and the manufacturer's document.

### Why does the number I typed look different on screen?

It should not. The app stores exactly what you type and does not round or reformat it. A chart may place the point from the parsed number, but the table and the readout show what you typed. A number must be digits with at most one decimal point or comma, typed as the display shows it.

### The app says "This run sat idle". What do I do?

You were away longer than your idle-gap setting. Press "Record the return", then confirm or reopen each step listed. A step with a timer, and the Quick check's oxygen flush and calibration (its calibration is checked again, and redone if the check calls for it), are reopened and done again, never confirmed. A timer that reached its minimum does not by itself let a step through the hold, and you can still abandon the run during it. See [Running a list](running-a-list.md#the-return-after-an-idle-gap). You can change the idle gap in [Settings](settings.md#time-limits).

### Why does the app ask me to recheck a step?

That is this app's addition. The manufacturer's lists have no such step, and the app says so on the screen. It exists so a step that left the unit in a state that can change while it sits is looked at again before the run continues. In a Build, the two pressure tests are repeated only while step 26 is not yet completed or skipped, the prebreathe is not marked, and a timer that is still running is left as it is.

### I made a mistake in a completed step. How do I fix it?

Use "Reopen to correct" on the step, then complete it again. The earlier completion stays in the log, and the build sheet shows how many times it was completed.

### Can I delete a step I skipped?

No. A skip is part of the record, with its reason. You can reopen it and complete it.

### I abandoned a run by mistake.

An abandoned run cannot be continued. It stays in History with every step recorded so far. Start a new run from [Today](today.md).

### The timer did not sound.

In this version, sound and vibration run only while the app is open and active, and only if they are on in [Settings](settings.md#timer-signals). The app sends no background or lock-screen notification. The timer counts from the clock, but a signal can still be missed, so watch the timer.

### Does the 3D view check my assembly?

No. The 3D model and its motion illustrations are approximate. They cannot verify fit or installation, and they record and complete nothing. The manufacturer's manual is authoritative. See [3D rig explorer](../rig.md).

### Why do I see "Added by this app"?

The step or field is not in the manufacturer's list for your generation. See [Running a list](running-a-list.md#steps-and-fields-added-by-this-app).

## Cells

### Do I have to register cells?

No. The lists record readings by position without them. Registering cells adds expiry warnings on Today, a per-cell history, and cell charts.

### Why does the app flag a cell as "possible"?

A flag means the readings you typed, compared with the other cells or with the expected ratio, went past your threshold. It is not a finding. The flag lists possible causes in the order to check them, and the manufacturer's rule is to replace a suspect cell before diving. See [Cells](cells.md#the-cell-check).

### The check says "No flag up to" a pressure. Is the cell good?

The app does not say that. Surface readings cannot rule out a current-limited cell. The figure is a nominal reach worked out from the oxygen fraction used for the check, rounded down to a tenth of a bar: it is 1.0 bar only at 100% oxygen. A Quick check run records no analysis, so the check assumes 100% oxygen there. An invalid recorded oxygen analysis, including a value above 100%, gives no pressure figure. The result says only that the readings in that run raised no flag. It never shows that a cell works up to that pressure.

### Why is a new cell flagged?

The default between-cell threshold is 3%, and cells within the sensor maker's own tolerance can sit further apart than that. A flag on a new cell is not proof of a fault. Humidity also raises the ratio against dry air, by about 1.6% at 50% relative humidity and about 3.2% in saturated air at 25 °C and sea-level pressure. Pressure cancels in a ratio only when both readings were taken at the same air pressure, and rounding can hide a flag as well as raise one. You can adjust the thresholds in [Settings](settings.md#cell-check-thresholds).

### Why does the app show a different expiry from my label?

The label's do-not-use-after date is the authority, and the app takes the earliest date among the label, twelve months from the day the cell left its packaging, and an estimate from the manufacture month (used only when no label date is entered). Time since installation, which Status shows, is a different figure. Enter the dates you have. A month-only label date is read as the first day of that month.

## Something looks wrong

### Something in a step does not match the manufacturer's document.

The manufacturer's document is right. Please report it. Open an issue from Settings > About > "Report an issue", or see the [contributing guide](../../CONTRIBUTING.md). Issues are public, so leave out personal information. Wording and values are a safety matter, and a content change bumps a version and gets the owner's review.

### How do I report a security problem?

See the [security policy](../../SECURITY.md).

### Where is the support email?

On the app's support page, linked from Settings > About.
