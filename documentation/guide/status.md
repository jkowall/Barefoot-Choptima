# Status

Status shows what your records say over time, as charts and tables. It reports what you recorded on this device and never judges it. It covers only the records this device holds. Every value is shown as typed. The parsed number only decides where a point sits on a chart.

Status shows one chart at a time, your oxygen readings first. The other charts and records are listed under it with their latest values as you typed them, and a mark beside one that is flagged. Press one to show it.

**Explore in 3D**, at the top, opens the [3D rig explorer](../rig.md). It is an illustration of the unit for your generation and records nothing. To change what it shows, use [Unit and rig in Settings](settings.md#unit-and-rig). The charts show only what you recorded.

## Choosing a period

The buttons over a chart offer 30 days, 90 days, 1 year, and All. The default is 90 days. They select runs started in that period. The choice is not stored. Cells by position, the scrubber, and the dive log comparison always use every record, so they do not offer a period.

## Cells

**Cells by position** shows, for each position: the cell in service (serial, time since its last install in whole days, or "Less than a day", and the expiry headline). The time since installation is a different figure from expiry: a cell expires on its printed date (the first day of the month for a label that prints only a month) or 12 months after it left its packaging, whichever is earlier, as [Cells](cells.md#the-expiry-clocks) explains, and the latest air and oxygen readings as typed. With no cell at a position, its latest readings by position appear instead.

There are three charts: air readings, oxygen readings, and the oxygen-to-air ratio, in millivolts and as a ratio. Each line follows one cell wherever it sat. Readings taken with no registered cell, or from a cell you have since deleted, appear as a line per position.

- The charts show at most four lines: the four cells or positions read most recently in the period. A line tells you how many more have readings, and each cell's page has its full history.
- The ratio chart draws the expected ratio and a band around it for 100% oxygen, with the thresholds the latest point's check used. A run on weaker oxygen is expected to sit lower, and its point may still sit inside the band, so its caption says why it differs. A point is marked only when that run's own cell check flagged it, with that flag's headline in words. The legend calls the marker "Flagged reading".
- A point from an abandoned run, or from a run on oxygen below 100%, carries a caption saying so. If the oxygen cylinder analysis was invalid, the oxygen and ratio charts explain why the comparison with the expected ratio could not run.
- On every chart with a range, a value outside its range carries a short line. The short line does not say where the range comes from. The full flag on the step, the run summary, and the build sheet does, with the range's condition (for example, for Analytical Industries cells, and applied from it to a Quick check).

Under Cells by position, "Every cell" lists each cell, retired ones included, as a link to its page in [Cells](cells.md).

The standing note applies here too: surface readings cannot rule out a current-limited cell.

## Compare cells from a dive log

Open a CSV file your controller's software exported. The app looks for a time column and up to four cell columns in PPO2 or millivolts. If it finds none, pick them yourself. Each cell is charted through the dive. In a PPO2 log, a stretch where one cell sits apart from the middle reading by more than 20% of it for 600 seconds (ten minutes) or longer is flagged as a possible divergence. Two cells that sit that far from each other are flagged too, even when each is within the limit of the middle reading: 0.85 and 1.15 around a middle reading of 1.00, for example. When only two cells have a reading, the middle reading is their average. A cell's reading that drops out or returns moves the middle reading, which can end a stretch near the limit and start its time again; the result then says that part of the log was not checked. A flag comes with the time into the dive, the largest difference, the possible causes, and the replacement rule. Under the chart, **Readings as a table** lists the samples the chart draws, with each reading inside a flagged stretch marked. You can change both thresholds for that comparison. They are this app's starting point, not a published limit. A millivolt log is charted but not compared, because each cell's millivolts differ by its own output.

Cells that agree can still be wrong together, and the comparison cannot rule out a current-limited cell. The file is read on this device and nothing from it is saved. See [Cells, section 11](../cells.md#_11-in-water-comparison-from-a-dive-log).

## Batteries

Two charts: external battery voltage and internal battery voltage over time, from the readings a Build, Quick check, and Post Dive record. The external chart draws the minimum the manufacturer's Assembly list carries. The internal chart has no line and says why, because the manufacturer's list gives no single minimum for it.

## Gas

- **Oxygen cylinder pressure**, from a Build ("At the Build") and Post Dive ("After the dive"),
- **Leak-down test** pressures, start and end,
- **Analyzed mixes**: oxygen, and diluent oxygen and helium,
- **Analyzed bailout**: oxygen and helium.

Each chart's table shows each value as typed, in the unit it was typed in. A chart converts values only to plot mixed units on one axis, and nothing is converted in storage.

Under the gas charts, links open [Barefoot Blender](https://trimix-blender.com/) for the next fill and [Barefoot Planner](https://planner.barefootdive.app/) for planning with your bailout. They are separate apps. Each opens in a new tab, and no record goes from one app to another.

## Scrubber

From the latest completed Build: the scrubber kind, the sorb, the condition, and the minutes you entered, and the dive time recorded in Post Dive since then. The group carries a caution and a note. When a Post Dive run whose records clash, are incomplete, or could not be checked holds a dive time, the total leaves it out and says so. It states no limit and no time remaining. The app does not estimate scrubber life.

## Activity

Per list, the completed runs in the period, the dives and dive time logged, and the time since the last Build. For the latest five completed Builds, a table of skipped steps, timers finished early, and values outside their range. These counts are not a score.

## Tables, empty charts, and unknown versions

Every chart has a table view. A chart with nothing to show says what will appear there and which list records it, for example "Battery voltages appear here once a Build or Quick check records them." A run from a version of the app before 0.1.0, or from a newer version than this one, is left out of Status, and a caution opens it. Its records are kept and are in your export.

For how the charts are produced, see [Screens and flows](../flows.md) and [Run engine](../engine.md).
