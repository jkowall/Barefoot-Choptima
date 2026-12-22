# Settings and your records

Settings is a list. Each row shows its current value and opens a screen of its own, and "Settings" at the top of that screen goes back to the list. On a wide screen your rig stands beside the list in 3D, with what it is made of, and "Change the rig" opens its fields. Open Settings from the [menu under your initials](today.md#the-menu-under-your-initials), at the top right. A change is saved when you make it. A failed write reads "Not saved", with nothing recorded. A number outside its bounds is refused at its field with the bounds in the message, in violet. Nothing failed and nothing was written.

## Unit and rig

Three groups of fields, with the 3D model of your unit always in view. The model is an illustration only and cannot verify installation. See [Rig explorer](../rig.md#equipment-and-data).

**Your unit** decides which lists you get and which Builds and Quick checks count as this unit's:

- **Unit generation.** First generation or Second generation. A change asks first ("Use the second generation lists?") and applies to runs you start afterwards. Runs already started keep theirs.
- **Unit serial.** Up to 40 characters, optional and trimmed. It tells your runs apart from another unit's and appears on the build sheet of runs you start afterwards. It is kept on this device and in your own exports, and is sent only if you sign in and start syncing.
- **Pressure unit.** bar or psi, changed on one tap. Pressures you type from now on are recorded in this unit, exactly as typed, including in a run that is already open. A value already typed but not yet recorded keeps the unit it shows until you clear the field. Values already recorded keep the unit they were typed in. The official Assembly list's blank at step 26 is in bar, and the app records the unit you chose. Stored values are never converted, and a chart converts only to plot values of mixed units on one axis, while its table shows each value as typed.

**Unit parts** and **Tanks & BCD** are your rig. What you choose there changes the pictures and the 3D model, and no list, limit, or reading. Unit parts holds the bag color, oxygen cylinder, diluent fitting, controller, secondary display, scrubber, skid plate, and scooter ring. Tanks & BCD holds the tank mount, cylinders, BCD, regulators, and stage cylinders. Each change is saved to the setup in use when you make it.

**Setup in use**, above both, switches between your saved setups. **New setup** copies the one in use under a name you type, **Rename** changes its name, and **Delete** removes it after asking and puts another in use. You can keep up to ten, and the last one cannot be deleted. Switching never changes your unit's generation, its serial, or a list.

## Appearance

Choose Dark, Sunlight, or Match device. Sunlight is a high-contrast light theme for bright daylight. Match device follows your device's light or dark setting. Colors mean the same thing in every theme.

## Diver

Your name, up to 80 characters. It is optional, trimmed, and kept on this device and in your own exports, and it is sent nowhere. It appears on the build sheet of runs you start afterwards.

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

## Storage

Shows whether the app is running as an installed app or in a browser tab, and whether the browser granted persistent storage. The statement beside it: a browser can remove what a site saves, for example when the site has not been opened for a while or the device is short of space; installing the app and requesting persistent storage can make that less likely, depending on the browser; and the app keeps no copy outside this browser until you export a file. The button "Ask the browser to keep this data" asks the browser and shows its answer ("The browser granted persistent storage", "The browser did not grant persistent storage", or that the browser offers no way to ask). Each browser decides by its own rules.

## Export and import

::: warning Browser storage is not a backup
Clearing the site's data, or removing the app on a platform that clears its storage, removes the records. An export creates a file, which is a copy only once you save it somewhere other than this browser.
:::

- **"Export everything (JSON)".** Every run, cell, and setting, exactly as stored, in a file named `barefoot-choptima-YYYY-MM-DD.json` with the local date. This is the file you can import. The file is built in your browser and saved by it, and nothing is sent.
- **"Export runs (CSV)".** One row per recorded value, as typed, for a spreadsheet, in a file named `barefoot-choptima-runs-YYYY-MM-DD.csv`. It cannot be imported and does not include settings. A spreadsheet may still reformat a value when it opens the file. To protect against formulas, a cell that starts with a formula character gets a leading apostrophe, while a plain number as typed is never changed.
- **"Last export of everything on this device".** The time this app made the file. It cannot tell whether the file was saved or is still there.

A deleted run or cell appears in an export only as a marker, with none of its events or values. A deleted cell's readings stay in the runs that recorded them. The format is documented in [Local storage](../storage.md).

### Importing

"Import a file" takes a JSON export of this app, for example from another browser or device. An import is all or nothing. For runs and cells it keeps every event from both sides. Where both sides hold a copy of the same record (a run's header, a cell's details, a draft, or a setting), it keeps the copy with the later clock stamp. It applies a deletion record from either side permanently, so a run or cell the file records as deleted is deleted here, and one deleted here stays deleted when the file holds it. A file that holds an event that differs from the event with the same id on this device is refused.

- A file over 50 MB is refused before it is read.
- A refused file says why, and always that nothing on this device changed: not an export of this app, damaged or incomplete, unreadable, made by a newer version of the app (update, then import again), or holding an event that differs from one with the same id here.
- If the file holds times more than a day ahead of this device's clock, the app explains first how many and the latest, and asks you to check this device's date and time. Import anyway ("Import anyway") opens a confirmation that says that until the real time passes the latest imported time, this device orders every new record after the imported ones, and this cannot be undone. A time more than 10 years ahead cannot be imported.
- If you continued the same Build on two devices, an import can show step 15 or a later step as done when the other device completed it before it saw a recalibration made here (reopening step 13 or 14). After such an import, use "Reopen to correct" on step 15 and on each later step that shows as done, then do them again in order once steps 13 and 14 are done. Readings typed but not recorded are not brought back this way.
- A finished import shows counts: events added, events already on this device, records written, records kept because this device held the newer copy, and records skipped because their run or cell is deleted.

Import is also offered on first run under "Restoring records?".

## Using more than one tab

If you have the app open in more than one tab, a change in one tab makes the others read their records again. The message says only that something changed. Drafts you are typing are not announced.

## About

The version, the unofficial notice, the license (Apache 2.0, open source), project links that open in a new tab, and the legal pages: Privacy, Terms, and Support. The project links are this user guide, the release notes, the repository, the license, and "Report an issue". The other Barefoot apps are listed here too: Barefoot Blender and Barefoot Planner, separate apps from the same family. Each opens in a new tab, and no record goes from one app to another.

## What stays on the device

Your records stay on the device, and leave it only when you export or print them, or once you sign in and start syncing ([Account and sync](account-and-sync.md)). The hosted website may count page views, as the privacy page says. It uses IndexedDB for records, a service worker so it opens offline, the screen wake lock, vibration, and a generated tone for timers, and it saves exports through your browser's download. It asks for no location, camera, microphone, contacts, or notification permission. The names typed into a run's Diver and Buddy fields are personal data. They stay on the device, synced or not, and are in your exports like the rest. A name in a note syncs with the note. See [Local storage](../storage.md) and [Permissions and data boundary](../permissions.md).
