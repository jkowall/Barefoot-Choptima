# Status

Status shows what your records say over time, as charts and tables. It reports what you recorded and never judges it. Every value is shown as typed. The parsed number only decides where a point sits on a chart.

The [3D rig explorer](../rig.md) sits at the top of Status. It is an illustration of the unit for your generation and records nothing. The charts below it show only what you recorded.

## Choosing a period

"Showing" offers 30 days, 90 days, 1 year, and All. The default is 90 days. It selects runs started in that period. The choice is not stored.

## Cells

For each position: the cell in service (serial, time in service since its last install in whole days, or "Less than a day", and the expiry headline), and the latest air and oxygen readings as typed. With no cell at a position, its latest readings by position appear instead.

Three charts follow: air readings, oxygen readings, and the oxygen-to-air ratio, in millivolts and as a ratio. Each line follows one cell wherever it sat. Readings taken with no registered cell, or from a cell you have since deleted, appear as a line per position.

- The charts show at most four lines: the four cells or positions read most recently in the period. A line tells you how many more have readings, and each cell's page has its full history.
- The ratio chart draws the expected ratio and a band around it for 100% oxygen, with the thresholds the latest point's check used. A run on weaker oxygen sits below the band by design, and its point says why. A point is marked only when that run's own cell check flagged it, with that flag's headline in words. The legend calls the marker "Flagged reading".
- A point from an abandoned run, or from a run on oxygen below 100%, carries a caption saying so.
- On every chart with a range, a value outside its range carries a short line.

"Every cell" lists each cell, retired ones included, as a link to its page in [Cells](cells.md).

The standing note applies here too: surface readings cannot rule out a current-limited cell.

## Electronics

Two charts: external battery voltage and internal battery voltage over time. The external chart draws the minimum the Assembly list carries. The internal chart has no line and says why, because the manufacturer's list gives no single minimum for it.

## Gas

- **Oxygen cylinder pressure**, at each build ("At the build") and after each dive ("After the dive"),
- **Leak-down test** pressures, start and end,
- **Analyzed mixes**: oxygen, and diluent oxygen and helium,
- **Analyzed bailout**: oxygen and helium.

Pressures are placed in your pressure unit on the chart, while the table beside each chart shows each value as typed in its own unit. Nothing is converted in storage.

## Scrubber

From the latest completed Assembly: the scrubber kind, the sorb, the condition, and the minutes you entered, and the dive time recorded in Post Dive since then. The group carries a caution and a note. It states no limit and no time remaining. The app does not estimate scrubber life.

## Activity

Per list, the completed runs in the period, the dives and dive time logged, and the time since the last build. For the latest five completed builds, a table of skipped steps, timers finished early, and values outside their range. These counts are not a score.

## Tables, empty charts, and unknown versions

Every chart has a table view. A chart with nothing to show says what will appear there and which list records it, for example "Battery voltages appear here once Assembly or Survival records them." A run made with a list version this build does not hold is left out of Status. Its records are kept and are in your export.

For how the charts are produced, see [Screens and flows](../flows.md) and [Run engine](../engine.md).
