# Cells

The Cells screen is your inventory of oxygen cells. You register each cell with its dates, put it in a position, and mark it if you suspect it. The app then names the cell in the readings each list records, puts it on [Today](today.md) when it is due, and charts its readings over time.

Registering cells is optional. The lists work without them: readings are then recorded by position. Cells add expiry warnings on Today, a cell-by-cell history, and a cell check that follows each cell.

## Positions and groups

The unit has four cell positions: 1, 2, 3C, and 3H. The controller shows cells 1, 2, and 3C, and cell 3H feeds the HUD only. The 3H reading is optional in the lists, because the manufacturer's Assembly list records three readings. See [Running a list](running-a-list.md#steps-and-fields-added-by-this-app).

The Cells screen lists:

- **In service.** The four positions, with the cell at each or "No cell registered here".
- **Spares.** Registered cells not in a position.
- **Retired.** Cells that left service for good.

Each card shows the serial, sensor type, status, the expiry headline, and a "Suspect" mark if there is one. "Add a cell" is the gold button.

## Registering a cell

"Add a cell" opens a form. Copy each date from the cell's label and its packaging. The label is the authority.

| Field | What it takes |
| --- | --- |
| Serial | Required, up to 40 characters, as printed on the cell. |
| Sensor type | Optional, up to 60 characters. Make and model as you record it. |
| Manufacture month | Optional. Year and month, for example 2026-03. |
| Do not use after (label) | Optional. As the label prints it: a month such as 2027-09, or a full date such as 2027-09-30. |
| Left its packaging | Optional. The day the sealed package was opened, for example 2026-11-02. |
| Notes | Optional, up to 2,000 characters. |

A date that is not real is refused at its field with an explanation. If the serial is eight digits and carries a date code, the app offers a suggested manufacture month with a "Use" button. It is only a suggestion: the manual's sensor appendix shows the code with a single example, so check the month against the label. The app never fills it in on its own. "Edit details" reopens the form later.

## The expiry clocks

A cell's expiry date comes from up to three clocks. The earliest date that applies wins. In short, a cell expires on its printed date (the first day of the month for a label that prints only a month) or 12 months after it left its packaging, whichever is earlier. The time since installation that [Status](status.md) shows is a different figure and sets no date.

| Clock | Applies when you entered | Expires on |
| --- | --- | --- |
| The label | Do not use after (label) | That date. A label that prints only a month counts from the first day of that month. |
| Twelve months from its packaging | Left its packaging | 12 calendar months after that day |
| An estimate | Manufacture month, and no label date | The first day of the month 16 months after manufacture |

The app reads the cell as due on the printed date itself, and a month-only label as its first day, which is the cautious reading. The estimate stands in only while no label date is entered, and the screen says when a date is an estimate. A cell with no usable date reads "Expiry unknown" and is never shown as having time left. The headline names what is missing and asks you to enter the dates.

The manufacturer's rules behind these clocks are in its manuals: a cell is discarded when its do-not-use-after date is reached, and a cell is replaced after 12 months of use counted from the day it left its packaging, however many dives it has done. The app computes dates from what you entered. It cannot know a date you did not enter.

The headline changes at four moments. Each has its own words and an action line:

| Time left | Headline | Action line |
| --- | --- | --- |
| More than 60 days | Expires on the date | none |
| 31 to 60 days | Expires within 60 days | Plan the replacement. |
| 8 to 30 days | Expires within 30 days | Order a replacement cell. |
| 1 to 7 days | Expires within 7 days | Get the replacement cell now. |
| 0 days or less | Expired | Replace this cell before diving. |

An expired cell in service or a spare is shown as an alert. A retired cell's expiry is shown as a note with no action line. Expired is a red state, a close expiry is violet, and neither is ever green. For the arithmetic and edge cases, see [Cell specification](../cells.md).

## Position and marks

A cell's page offers only the actions its state allows:

- **Install at position N.** If an install would replace another cell, the app asks first and tells you that cell becomes a spare. An expired or suspect cell always asks, in a confirmation with no gold button that opens on Cancel.
- **Take out of service.**
- **Mark suspect.** A reason is required, saved in the cell's history exactly as written. The cell then shows as suspect here and on Today until you clear it with "Clear the suspect mark".
- **Retire.** A retired cell leaves service and cannot be installed again. Its record, history, and readings stay.
- **Delete the cell.** Removes the cell's details and history from this device, and they cannot be recovered here. A deletion record stays on the device and travels in future exports, and importing a file applies a deletion record from either side, so importing an older export does not bring the cell back. The readings it took stay in their runs, and Status groups them by position instead of by cell. If installing this cell took another cell out of service, the confirmation names that cell: deleting puts it back in service at its old position, so remove it there if it really came out.

Every install, removal, suspect mark, clearing, and retirement is kept in the cell's history, newest first, with reasons as written. Clearing a suspect mark, retiring a cell, or a deletion that puts another cell back in service changes the inventory record only. None of it is work on the unit, and none of it shows that a cell was checked.

## The cell check

A Build or a Quick check records each cell's millivolts twice, once in air and once in oxygen. When you finish or abandon a run that holds both readings, the app runs a surface check on them. It divides the oxygen reading by the air reading for each cell and compares that ratio with the other cells and with the ratio expected for the oxygen fraction you analyzed.

Which readings are compared:

- A position is **measured** when it has an air reading and an oxygen reading, both numbers above zero, and the two readings pair: both carry the same cell, or neither carries one. Readings that do not pair, for example because a cell was swapped or registered between the two steps, are listed as not measured and take part in no comparison.
- When no cell is registered at a position, the readings carry no cell and are paired by position. A swap between the two steps cannot be detected then.

The two comparisons:

- **Between cells.** With three or more measured cells, a cell whose ratio sits too far from the median is flagged. With exactly two, the app flags that they disagree only when their difference is past the threshold, and it cannot show which one is off. With one measured cell there is no comparison with other cells. Default threshold: 3%.
- **Against the expected ratio.** Each measured cell is compared with the ratio its oxygen should give. The whole-set flag needs at least two measured cells, all off past the threshold in the same direction. Otherwise each cell past the threshold is flagged on its own, including a single measured cell. Default threshold: 5%. This is the project's own estimate, not a published figure.
- Thresholds are strict. A deviation equal to a threshold raises no flag. You can change both in [Settings](settings.md) from 1% to 10%. A finished run keeps the thresholds it recorded, so changing a setting later never removes a flag from an old record.

The expected ratio comes from the oxygen fraction you analyzed. A Quick check run records no analysis, so the check assumes 100% oxygen there and says so. An earlier Build may contain an invalid cylinder reading, including zero or a value above 100%. The reading stays as entered. There is no expected ratio or pressure reach for that run. The app can still compare two or more measured cells with one another. See [gas analysis](running-a-list.md#gas-analysis-on-build-step-3).

Humidity matters to the second comparison. Humid air lowers the air reading, so with dry gas at the cells during the oxygen reading every ratio reads higher: about 1.6% at 50% relative humidity, and about 3.2% in saturated air, both at 25 °C and sea-level pressure. Pressure cancels in a ratio only when both readings were taken at the same air pressure. Rounding can hide a flag as well as raise one.

### How the check words its results

- A flag always says **"Possible"**, for example "Possible cell problem" or "Possible flush, gas, or cell problem". It lists possible causes in the order to check them, and repeats the manufacturer's rule: replace a suspect cell before diving. A flag on a new cell is not proof of a fault.
- A completed comparison against the expected ratio with no flag reads "No flag up to" a figure in bar. The figure is a nominal reach worked out from the oxygen fraction used for the check, rounded down to a tenth of a bar, so it is 1.0 bar only at 100% oxygen, and a line under it says why when the oxygen was weaker: a note from 95%, a caution below that. It never claims that a cell works up to that pressure, it is never called good, passed, or OK, and nothing turns green.
- A flag outranks missing pairs. A result with a flag is shown as an alert whether or not positions went unmeasured. An incomplete check with no flag shows a caution. The app names any unmeasured positions.
- A Build or Quick check started in version 0.1.0 had a box per cell for "slow to respond" at the oxygen step. A cell you marked there still shows an alert with the manufacturer's rule to replace a cell that responds slowly compared with the others. New ones do not have the boxes.
- Every threshold is visible beside its flag.
- Whole-millivolt readings are too coarse for a 3% comparison. When rounding alone could raise a flag, the result carries a note about coarse readings. The flag stands.

::: warning Surface readings cannot rule out a current-limited cell
The app shows this standing note with every cell check result, under a cell's readings, and beside every cell chart. The bar figure in a result with no flag is a nominal sea-level figure from the oxygen fraction used, rounded down. The air pressure is not recorded, so the actual oxygen pressure at the cells depends on it and on how complete the flush was, and is lower at altitude. A cell can stay proportional at surface oxygen pressure and still limit at a higher PO2.
:::

Section 5 of the [cell specification](../cells.md) lists the check's other limits. Two cells limited by the same amount can make the remaining cell the one that stands out, so the comparison between cells cannot judge any one cell, and a single reading says nothing about how fast a cell responds or how it behaves later in the day.

## A cell's page

A cell's page also shows the latest cell check that used it, a table of every reading as typed (newest first, with the list that recorded it and that run's check for that position), and charts of its air, oxygen, and ratio readings over its whole history. It covers the readings this device holds that can be linked to that cell.

In that table, each flag on a reading shows its headline, what was measured with its threshold, its possible causes in the order to check them, and what to do, which ends with the replace-before-diving reminder. When the expected ratio was available, a reading with no flag on that cell reads "No flag for" that cell up to a figure in bar, and says when 100% oxygen was assumed. A position the check did not measure reads "Not checked". Every chart has a table view. Under 600 pixels each reading becomes a stacked block, so there is no sideways scroll.

### Trend

The Trend group estimates how the cell's oxygen reading has moved across your Builds and Quick checks, in millivolts per 30 days, from a straight line through at least 3 readings spread over at least 14 days. When every run with those readings has a usable surface pressure and oxygen fraction, the readings are first scaled to 1013 mbar and to 100% oxygen, so weather and altitude do not look like a change in the cell. Otherwise the trend uses the readings as typed and says how many runs had both. The chart shows both. A trend is an estimate from what you typed: it does not measure the cell's condition, does not say when it will fail, and cannot rule out a current-limited cell.

To record a surface pressure, open **Run details** above a run's list of steps and type it in millibar, as your controller shows it. It is optional.

See [Status](status.md) for the charts across all cells, and [Cell specification](../cells.md) for the math, thresholds, and sources.
