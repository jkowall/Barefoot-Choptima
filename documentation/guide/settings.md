# Settings and your records

Settings holds your unit choices, time limits, thresholds, timer signals, the storage facts, export and import, and the About group. Each group saves when you change it. A failed write reads "Not saved", with nothing recorded. A number outside its bounds is refused at its field with the bounds in the message, in violet. Nothing failed and nothing was written.

## Your unit

- **Unit generation.** First generation or Second generation. A change asks first ("Use the second generation lists?") and applies to runs you start from now on. Runs already started keep theirs.
- **Pressure unit.** bar or psi, changed on one tap. Pressures you type from now on are recorded in this unit, exactly as typed. A recorded value is never converted.

## Diver and unit

Diver name (up to 80 characters) and unit serial (up to 40). Both are optional, trimmed, and kept on this device and in your own exports, and sent nowhere. They appear on the build sheet of runs you start afterwards.

## Time limits

Both limits are your own choice. No published validity window exists, and the app does not suggest otherwise.

| Setting | Label | Range | Default | What it does |
| --- | --- | --- | --- | --- |
| Idle gap | "Idle gap before a recheck" | 10 to 1,440 minutes (24 hours) | 30 minutes | A run idle longer than this is held until you record your return and recheck its steps. See [Running a list](running-a-list.md#the-return-after-an-idle-gap). |
| Stale build | "A build counts as stale after" | 1 to 168 hours (7 days) | 24 hours | After that, [Today](today.md#a-stale-build) suggests a new build, and starting a Preflight asks for an acknowledgement. |

## Cell check thresholds

"Between cells" and "Against the expected ratio", each a percentage from 1 to 10. Defaults are 3% and 5%, shown beside each field with their source: 3% borrows the sensor maker's factory test band by analogy, and 5% is this project's own estimate. "Use the defaults" appears when either has been changed.

A run's cell check uses the thresholds in force when the run is finished or abandoned, and a finished run keeps the ones it recorded. Changing a threshold later never removes a flag from an old record. See [Cells](cells.md#the-cell-check).

## Timer signals

"Sound" and "Vibration" at a timer's minimum. Both are on by default. Vibration works where the device can vibrate. They play only while the app is showing, since a web page cannot signal from a locked phone.

## Preflight tag

Shows a QR code that holds this app's own address and nothing else: no name, serial, or record. "Print the tag" prints the code alone. Stick it on your unit, covered with clear tape or laminated. Scanning it with a phone camera opens the app on Today with a prompt to start or continue Preflight. Scanning starts nothing on its own.

## Other Barefoot apps

Links to Barefoot Blender and Barefoot Dive, separate apps from the same family. Each opens in a new tab, and no record goes from one app to another.

## Storage

Shows whether the app is running as an installed app or in a browser tab, and whether the browser granted persistent storage. The statement beside it: a browser can remove what a site saves, installing the app and persistent storage make that less likely, and an exported file is the only copy outside this browser. The button "Ask the browser to keep this data" asks the browser and shows its answer ("The browser granted persistent storage", "The browser did not grant persistent storage", or that the browser offers no way to ask). Each browser decides by its own rules.

## Export

::: warning Browser storage is not a backup
Clearing the site's data or removing the app removes the records. An exported file is the only copy outside the browser.
:::

- **"Export everything (JSON)".** Every run, cell, and setting, exactly as stored, in a file named `barefoot-choptima-YYYY-MM-DD.json` with the local date. This is the file you can import. The file is built in your browser and saved by it, and nothing is sent.
- **"Export runs (CSV)".** One row per recorded value, as typed, for a spreadsheet, in a file named `barefoot-choptima-runs-YYYY-MM-DD.csv`. It cannot be imported and does not include settings. A spreadsheet may still reformat a value when it opens the file. To protect against formulas, a cell that starts with a formula character gets a leading apostrophe, while a plain number as typed is never changed.
- **"Last export of everything on this device".** The time this app made the file. It cannot tell whether the file was saved or is still there.

A deleted run or cell appears in an export only as a marker, with none of its events or values. The format is documented in [Local storage](../storage.md).

## Import

"Import a file" takes a JSON export of this app, for example from another browser or device. An import is all or nothing. It adds what this device does not hold, keeps the newer copy of anything held in both, and deletes here a run or cell the file records as deleted.

- A file over 50 MB is refused before it is read. Years of records are a few megabytes.
- A refused file says why, and always that nothing on this device changed: not an export of this app, damaged or incomplete, unreadable, made by a newer version of the app (update, then import again), or holding an event that differs from one with the same id here.
- If the file holds times more than a day ahead of this device's clock, the app explains first how many and the latest, and asks you to check this device's date and time. Import anyway ("Import anyway") opens a confirmation that says that until the real time passes the latest imported time, this device orders every new record after the imported ones, and this cannot be undone. A time more than 10 years ahead cannot be imported.
- A finished import shows counts: events added, events already on this device, records written, records kept because this device held the newer copy, and records skipped because their run or cell is deleted.

Import is also offered on first run under "Restoring records?".

## Using more than one tab

If you have the app open in more than one tab, a change in one tab makes the others read their records again. The message says only that something changed. Drafts you are typing are not announced.

## About

The version, the unofficial notice, the license (Apache 2.0, open source), project links that open in a new tab, and the legal pages: Privacy, Terms, and Support. The project links are this user guide, the release notes, the repository, the license, and "Report an issue".

## What stays on the device

Everything. The app has no account and no server that receives your records. It uses IndexedDB for records, a service worker so it opens offline, the screen wake lock, vibration, and a generated tone for timers, and it saves exports through your browser's download. It asks for no location, camera, microphone, contacts, or notification permission. Names typed into a run, a buddy's included, are personal data. They stay on the device and are in your exports like the rest. See [Local storage](../storage.md) and [Permissions and data boundary](../permissions.md).
