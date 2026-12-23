# Settings and your records

Settings is a list. Each row shows its current value and opens a screen of its own, and "Settings" at the top of that screen goes back to the list. On a wide screen your rig stands beside the list in 3D, with what it is made of, and "Change the rig" opens its fields. Open Settings from the [menu under your initials](today.md#the-menu-under-your-initials), at the top right. A change is saved when you make it. A failed write reads "Not saved", with nothing recorded. A number outside its bounds is refused at its field with the bounds in the message, in violet. Nothing failed and nothing was written.

## Unit and rig

Three groups of fields, with the 3D model of your unit always in view. The model is an illustration only and cannot verify installation. See [Rig explorer](../rig.md#equipment-and-data).

**Your unit** decides which lists you get and which Builds and Quick checks count as this unit's:

- **Unit generation.** First generation or Second generation. A change asks first ("Use the second generation lists?") and applies to runs you start afterwards. Runs already started keep theirs.
- **Unit serial.** Up to 40 characters, optional and trimmed. It tells your runs apart from another unit's and appears on the build sheet of runs you start afterwards. It is kept on this device and in your own exports, and is sent only if you sign in and start syncing.

**Unit parts** and **Tanks & BCD** are your rig. What you choose there changes the pictures and the 3D model, and no list, limit, or reading. Unit parts holds the bag color, oxygen cylinder, diluent fitting, controller, secondary display, scrubber, skid plate, and scooter ring. Tanks & BCD holds the tank mount, cylinders, BCD, regulators, and stage cylinders. Each change is saved to the setup in use when you make it.

**Setup in use**, above both, switches between your saved setups. **New setup** copies the one in use under a name you type, **Rename** changes its name, and **Delete** removes it after asking and puts another in use. You can keep up to ten, and the last one cannot be deleted. Switching never changes your unit's generation, its serial, or a list.

## Global settings

Your name, theme, and units. Once you sync, they are shared with the other Barefoot apps you sync, so a change in one shows in all of them. Until then they stay on this device.

**Diver name.** Up to 80 characters, optional and trimmed. It appears on the build sheet of runs you start afterwards. The Diver field of a run is never synced.

**Theme.** Choose Dark, Sunlight, or Match device. Sunlight is a high-contrast light theme for bright daylight. Match device follows your device's light or dark setting. Colors mean the same thing in every theme.

Once you sync, "Only on this device" keeps this device's theme to itself, for example a phone in Sunlight at the dive site. Turn it off to go back to the shared theme.

**Pressure unit.** bar or psi, changed on one tap. It applies to runs that hold no pressure yet. A run keeps the unit of the first pressure you typed or recorded in it, so one run never mixes the two. Values are recorded exactly as typed and never converted. If the run's first pressure arrives from another device in the other unit, the app asks you to type yours again. The official Assembly list's blank at step 26 is in bar, and the app records the unit you chose. A chart converts only to plot values of mixed units on one axis, while its table shows each value as typed.

## Time limits

Both limits are your own choice. The manufacturer's documents state no validity window, and the app does not suggest otherwise.

| Setting | Label | Range | Default | What it does |
| --- | --- | --- | --- | --- |
| Idle gap | "Idle gap before a recheck" | 10 to 1,440 minutes (24 hours) | 30 minutes | A run idle longer than this is held until you record your return and recheck its steps. A timer reaching its minimum does not by itself let a step through the hold. See [Running a list](running-a-list.md#the-return-after-an-idle-gap). |
| Age limit | "Age limit for a Build or Quick check" | 1 to 168 hours (7 days) | 24 hours | After that, [Today](today.md#a-stale-build-or-quick-check) suggests a new Build, and starting a Preflight asks for an acknowledgement. |

## Cell check thresholds

"Between cells" and "Against the expected ratio", each a percentage from 1 to 10. Defaults are 3% and 5%, shown beside each field with their source: 3% borrows the sensor maker's factory test band by analogy, and 5% is this project's own estimate. "Use the defaults" appears when either has been changed.

A run's cell check uses the thresholds in force when the run is finished or abandoned, and a finished run keeps the ones it recorded. Changing a threshold later never removes a flag from an old record. See [Cells](cells.md#the-cell-check).

## Timer signals

"Sound" and "Vibration" at a timer's minimum. Both are on by default. Vibration works where the device can vibrate. In this version they run only while the app is open and active, and the app sends no background or lock-screen notification. The timer counts from the clock, but a signal can still be missed, so watch the timer.

## Maintenance

Opens the Maintenance screen, where you set your own reminders, the cell order lead time, and download a calendar file. See [Maintenance](maintenance.md).

## Preflight tag

Shows a QR code that holds this app's own address and nothing else: no name, serial, or record. "Print the tag" prints the code alone. Stick it on your unit, covered with clear tape or laminated. Scanning it with a phone camera opens the app on Today with a prompt to start or continue Preflight. Scanning starts nothing on its own.

## Export and import

::: warning Browser storage is not a backup
Clearing the site's data, or removing the app on a platform that clears its storage, removes the records. An export creates a file, which is a copy only once you save it somewhere other than this browser.
:::

On a device that does not sync, "Keeping your records" comes first. It says whether the browser has agreed to keep the app's records. If it has not, the browser can remove them, for example when you have not opened the app for a while or the device is short of space. Installing the app, or the button "Ask the browser to keep this data", makes that less likely. Each browser decides by its own rules, and some offer no way to ask. Once you start syncing, the app asks the browser by itself and this part goes away.

- **"Export everything (JSON)".** Every run, cell, reminder, and setting, exactly as stored, in a file named `barefoot-choptima-YYYY-MM-DD.json` with the local date. This is the file you can import. The file is built in your browser and saved by it, and nothing is sent.
- **"Export runs (CSV)".** One row per recorded value, as typed, for a spreadsheet, in a file named `barefoot-choptima-runs-YYYY-MM-DD.csv`. It cannot be imported and does not include settings. A spreadsheet may still reformat a value when it opens the file. To protect against formulas, a cell that starts with a formula character gets a leading apostrophe, while a plain number as typed is never changed.
- **"Last export of everything on this device".** The time this app made the file. It cannot tell whether the file was saved or is still there.

A deleted run or cell appears in an export only as a marker, with none of its events or values. A deleted cell's readings stay in the runs that recorded them. The format is documented in [Local storage](../storage.md).

### Importing

"Import a file" takes a JSON export of this app, for example from another browser or device. An import is all or nothing. For runs and cells it keeps every event from both sides. Where both sides hold a copy of the same record (a run's details, a cell's details, a reminder, or the settings), each field keeps its latest change. On a device that syncs, a file does not change your name, theme, or pressure unit: your account has them. Only when you restore a file before setting up the device does one that your account does not have come from the file. A record from version 0.1.0 counts as changed whole. It applies a deletion record from either side permanently, so a run or cell the file records as deleted is deleted here, and one deleted here stays deleted when the file holds it. A file that holds an event that differs from the event with the same id on this device is refused.

- A file over 50 MB is refused before it is read.
- A refused file says why, and always that nothing on this device changed: not an export of this app, damaged or incomplete, unreadable, made by a newer version of the app (update, then import again), or holding an event that differs from one with the same id here.
- If the file holds times more than a day ahead of this device's clock, the app explains first how many and the latest, and asks you to check this device's date and time. Import anyway ("Import anyway") opens a confirmation that says that until the real time passes the latest imported time, this device orders every new record after the imported ones, and this cannot be undone. A time more than 10 years ahead cannot be imported.
- If two devices each went on with the same run without the other's entries, the run reads "Records clash" after the import and counts as no finished list. Abandon it if it is still open, and start the list again. See [History](history.md#the-run-summary).
- A finished import shows counts: events added, events already on this device, records written, records kept because this device held the newer copy, and records skipped because their run or cell is deleted.

Import is also offered on first run under "Restoring records?".

## Using more than one tab

If you have the app open in more than one tab, a change in one tab makes the others read their records again. The message says only that something changed. Drafts you are typing are not announced.

## About

The version, the unofficial notice, the license (Apache 2.0, open source), project links that open in a new tab, and the legal pages: Privacy, Terms, and Support. The project links are this user guide, the release notes, the repository, the license, and "Report an issue". The other Barefoot apps are listed here too: Barefoot Blender and Barefoot Planner, separate apps from the same family. Each opens in a new tab, and no record goes from one app to another.

## What stays on the device

Your records stay on the device, and leave it only when you export or print them, or once you sign in and start syncing ([Account and sync](account-and-sync.md)). The hosted website may count page views, as the privacy page says. It uses IndexedDB for records, a service worker so it opens offline, the screen wake lock, vibration, and a generated tone for timers, and it saves exports through your browser's download. It asks for no location, camera, microphone, contacts, or notification permission. The names typed into a run's Diver and Buddy fields are personal data. They stay on the device, synced or not, and are in your exports like the rest. A name in a note syncs with the note. See [Local storage](../storage.md) and [Permissions and data boundary](../permissions.md).
