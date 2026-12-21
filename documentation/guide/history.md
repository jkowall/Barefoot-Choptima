# History and build sheets

History lists the runs this device holds, newest first. A run opens as a build sheet, the record of what you entered, which you can print. Everything on this page, the counts and the printed sheet included, covers only the records this device holds. A cell's history covers only the readings this device holds that can be linked to that cell.

## The run summary

When you finish or abandon a list, the runner shows a summary, in this order:

1. The title ("Assembly finished", "Assembly abandoned", "finished with open steps", "records clash", "records incomplete", or "records not checked"), when it started and finished, how long it took, the diver, unit serial, location, and buddy where recorded, and a link to the official document.
2. Counts of completed steps, skipped steps, timers finished early, and values outside their range.
3. Every range flag and slow-response mark.
4. For a list with cell readings, the cell check, with the thresholds the run recorded, each marked "default" or as differing from the default. See [Cells](cells.md#the-cell-check).
5. Skipped steps with their reasons, and timers finished early with how long each had run against its minimum, and the reason.
6. Acknowledgements in words: a cell that was expired when the run started, with its position, serial, and expiry date, or a build that was missing or older than your stale-build setting. Then notes and anomalies.
7. "Suggested next", with its start button.
8. "The record": every recorded value as typed, and every step in a disclosure that is closed by default.

The summary has no verdict and no green. It shows completion time and what was recorded.

When an import brings records from more than one device into one run and they do not fit together, for example a step completed on both devices, or entries made on one device after a recalibration on the other, the run reads "records clash": its title and its status in History say so, and a caution lists each clash with the entry it concerns: its step, its time, its values as typed, and whether it is applied to the run. When this build does not hold the list version such a run used, it cannot check the records against each other, and the run reads "records not checked" instead. A run from one device whose entries do not follow from each other reads "records incomplete": some are missing or damaged here, for example because the file held only part of them, and importing a file that holds all of it puts the run right. None of these counts as a finished list anywhere in the app, and while one is in progress it cannot be finished: open it to see its records, then abandon it and start the list again. Its readings stay out of the charts and the latest checks; Status, a cell's page, and the unit report say so when a newer reading was left out. Every entry is kept; nothing is hidden or chosen between. A run that ended with steps still open without such a clash, for example when this device holds only part of its records, is shown as "finished with open steps", never as plainly finished. A finished list can therefore still hold open steps. The build sheet also shows stale steps (marked "Redo"), steps awaiting a recheck after an idle gap, and an earlier confirmation after a gap, as recorded.

## The History list

Each row shows the list, start time, status (In progress, Completed, Abandoned, Finished with open steps, Records clash, Records incomplete, or Records not checked), generation, the diver, unit serial, location, and buddy where recorded, and three counts: skipped steps, overrides (timers finished early), and flags (values outside their range, plus the flags the run's own cell check raised).

A run made with a list version this build does not hold says "Content version not held" in place of counts. It cannot be shown step by step here, but its records are kept and are in your export, and it can still be deleted.

## The build sheet

Selecting a run opens its build sheet. At the top it says that the sheet records what the diver entered in Barefoot Choptima, an unofficial app, and states nothing about whether the unit is fit to dive. It shows:

- **Header.** Diver, unit serial, location, and buddy as recorded with the run, never from your current Settings. Then the generation, status, start and end, duration, why it was abandoned if it was, the list version and text version, and the official document and revision.
- **Steps.** Every step that applies, in official order under its section: the official number, wording, state ("Done", "Skipped", "Not done", "Redo", or "Recheck"), the time it was done, its recorded values as typed with their range flags, its timer record (how long it had run against its minimum, and when it started), an early finish with its reason, a skip reason, how many times it was completed, and a confirmation after an idle gap. A step the app added carries its mark.
- **Cell check, Notes, Acknowledgements, and Anomalies**, as on the summary.

A build sheet shows the list version and wording the run used. Known gap: the app holds one version of each list today, so a run made with a version this build no longer holds cannot be shown step by step. Keeping every released version is planned before the first content change after release, see the [roadmap](../../ROADMAP.md).

## Printing

"Print" opens the browser's print dialog. A print stylesheet shows the sheet alone on light paper, with no navigation, no buttons, and no dark surfaces. The unofficial notice prints with it.

## Unit report

"Unit report" at the top of History gathers one printable record of your unit: its serial, how many runs this device holds and when the first was recorded, every registered cell (retired cells included) with its expiry, latest reading, and history, and the last ten completed Assembly or Survival runs with each one's recorded unit serial and cell check headline. The newest cell check, by when its readings were taken rather than when its build was finished, is shown in full; a cell whose latest reading came from another run shows that run's full cell check under it, and a reading recorded for another unit serial says so. When Settings holds a unit serial, builds recorded for a different serial are left out, and the report says how many. "Print or save as PDF" opens the print dialog; choose Save as PDF there to keep a file. The report holds only what this device recorded and says nothing about whether the unit is fit to dive.

## Deleting a run

"Delete the run" opens a confirmation with a neutral confirm button and focus on Cancel. Deleting removes the run's record, events, and readings from this device permanently, and this cannot be undone. Importing a file applies a deletion record from either side, so a run deleted on one side is deleted on the other. Status, History, Today, and each cell's page stop showing it. A deletion leaves a marker, so importing an older export does not bring the run back. Export first if you want a copy.

See also [Settings and your records](settings.md) for exports, and [Run engine](../engine.md) for how a run is recorded.
