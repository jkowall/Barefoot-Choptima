# Features

What Barefoot Choptima does in this release, then what is planned. For the details, see the [user guide](guide/getting-started.md).

Barefoot Choptima is a digital checklist for the Dive Rite O2ptima CM chest-mount rebreather, for the web. It is unofficial: it is not affiliated with or endorsed by Dive Rite, and the manufacturer's current checklist and manual are authoritative. It never says a unit is safe to dive.

## In this release

### Checklists

- Four lists, Assembly, Survival, Preflight, and Post Dive, for first and second generation units, in this project's own wording keyed to the official step numbers, each linking to the official document and revision.
- One step in focus, completed on its own. No bulk complete.
- Readings you type, stored exactly as typed and never rounded, converted, or reformatted.
- Range flags that record the value and say where the range comes from, the manufacturer or this app.
- Timers with the official minimums, a tone and vibration at the minimum while the app is showing, and an override with a written reason to finish early.
- Skip with a reason, reopen to correct, and notes on the run.
- Pause points between sections.
- A hold after an idle gap, with a recheck of the steps that need it. A timed step is reopened and run again, never confirmed.
- "Why" notes on steps: this app's explanation of why a step matters, with sources, and never how to do it.
- Steps and fields the manufacturer's list does not have are marked "Added by this app".

See [Running a list](guide/running-a-list.md).

### Today

- The day's flow: runs in progress, a suggested next list with its reason, the last build and its age, cells due, and all lists.
- A stale-build check against a limit you set, with acknowledgements recorded in the run.
- A printable QR tag for the unit, from Settings. Scanning it opens the app with a prompt to start or continue Preflight; scanning starts nothing on its own.

See [Today](guide/today.md).

### Cells

- A cell inventory: serial, sensor type, dates, position, spares, retired cells, notes.
- Expiry from the label, from the day a cell left its packaging, and from an estimate; four warning moments at 60, 30, and 7 days and on the day.
- Suspect marks and retirement, with reasons kept in each cell's history.
- A surface cell check from the readings a build collects, with thresholds you can adjust. Flags say "possible", and a clean result reads "No flag up to 1.0 bar". The standing note says surface readings cannot rule out a current-limited cell.
- Readings and charts per cell.

See [Cells](guide/cells.md) and [Cell specification](cells.md).

### Status

- Charts and tables of what you recorded: each cell's millivolt readings and oxygen-to-air ratio, battery voltages, oxygen cylinder pressure, leak-down, analyzed mixes and bailout, scrubber facts, and activity counts. 30 days, 90 days, 1 year, or all.
- Every chart has a table, and every value is shown as typed.
- Compare cells from a dive log: open a CSV file your controller's software exported, see each cell charted against the others through the dive, and see a stretch where one cell sat apart from the others flagged as possible, with its threshold. The file is read on the device and nothing is saved. Millivolt logs are charted but not compared.
- Links to Barefoot Blender and Barefoot Dive beside the analyzed mixes. No record goes from one app to another.

See [Status](guide/status.md).

### 3D rig explorer

- An illustrative 3D model of both generations on Status, with a shortcut on Today and an optional **Show 3D** view of the step in focus in the runner.
- 20 component groups to inspect, space out, and set aside, a diver, and a choice of tanks, BCD, bag color, oxygen source, and instruments. Only the latest setup is saved.
- Regulators on the back-gas or sidemount cylinders, which you can hide, and up to three slung AL40 or AL80 bailout or stage cylinders on the diver's left, each with its own regulator and a label band showing your own text.
- Short motion illustrations for ten Assembly steps, with play, pause, and a position slider. They are approximate, and the model cannot verify fit or installation.

See [3D rig explorer](rig.md).

### History and build sheets

- Every run on the device, with its counts.
- A summary of each finished or abandoned run, and a printable build sheet of every step, value, timer, flag, and acknowledgement.
- Delete a run.
- A unit history report: the unit, every cell with its dates, latest reading, and history, and the last ten completed builds, printable or saved as a PDF for a service or a sale.

See [History and build sheets](guide/history.md).

### Settings and records

- Unit generation, pressure unit, diver name and unit serial, idle gap, stale-build age, cell check thresholds, and timer signals.
- Storage facts, and a request to the browser to keep the data.
- Export everything (JSON) and import it, and export runs (CSV).
- The Preflight tag, and links to the other Barefoot apps.

See [Settings and your records](guide/settings.md).

### The platform

- A web app that works offline after the first load, and can be added to the Home Screen.
- All records stay in the browser. There is no account, no server that receives records, and no sync. Browser storage is not a backup, and an exported file is the only copy outside the browser.
- Open source under Apache 2.0.

## What it does not do

The app does not give a safe-to-dive verdict, does not verify a unit, does not replace the manufacturer's procedure, and does not make validation or compatibility claims. It has no reminders, accounts, sync, or native apps in this release. See [Safety and limits](guide/safety-and-limits.md).

## Planned

Planned means not built. Nothing here exists in the app today. The phases are ordered, not dated. The [roadmap](../ROADMAP.md) is the source.

- **Phase 2:** cell trend estimates, readings normalized for barometric pressure, maintenance reminders with a Due panel and calendar export, cell order reminders, themes, and an accessibility pass.
- **Phase 3:** a backend, Sign in with Google and Sign in with Apple, multi-device sync, and in-app account deletion.
- **Phase 4:** iOS and Android apps, local notifications for timers and reminders, and a native subscription.
- **Phase 5:** store release.
- **Phase 6 and later:** personal add-on steps, buddy cross-check, hands-free mode, NFC tags, gas data shared with the other Barefoot apps, and more. See the [roadmap](../ROADMAP.md) for the full list.
