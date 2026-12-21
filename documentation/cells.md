# Cell specification

This document specifies the cell math: when a cell counts as expired, what a serial number suggests about its age, and what the surface linearity check computes from the readings a checklist already collects. It is written to be implemented and tested as it stands. The words shown to the diver are in `src/engine/cells/messages.ts`; the contracts are in `src/engine/cells/types.ts`.

**Status:** specification for phase 1, written by the safety designer from the lead's math and revised after the lead's review. Section 7 holds the wording rules and the severity of every message. Section 8 lists where this specification differs from the lead's brief. Section 9 lists the contract changes it asked for, all adopted. Section 10 lists what could not be verified. Every threshold, every severity, and every sentence a diver reads needs the owner's proofread before release.

**Sources.** Facts about the sensors come from the manufacturer's user manuals, including the sensor maker's appendix at the end of each:

- [O2ptima CM user manual, first generation, Rev D, August 2022](https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf)
- [O2ptima CM user manual, second generation, Rev E, November 2026](https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf)

Facts about how the handset shows millivolts, and about the controller's own calibration limits, come from the [Petrel 3 DiveCAN controller manual](https://diverite.com/wp-content/uploads/2025/01/Petrel-3-Manual.pdf) (sections 3.7 and 5).

Those documents are authoritative. This document restates the facts it needs in its own words and never quotes them.

## 1. Expiry

### 1.1 What the manufacturer states

- The cells are Analytical Industries cells. The label carries two dates counted from manufacture: sell by, at 4 months, and do not use after, at 16 months.
- A cell is discarded once the do-not-use-after date on its label is reached, whatever its time in service and however it appears to behave (Oxygen Sensor Care, in both manuals).
- The manufacturer recommends a limit of 12 months of use per cell, counted from the day the cell leaves its original packaging, however many dives it has done. A cell installed for longer is replaced before diving, even if the unit sat unused.
- A cell suspected of current limiting is replaced before diving. A cell that responds slowly compared with the others is replaced.

### 1.2 Inputs

From the cell record: `unpackagedOn` (a calendar date), `doNotUseAfter` (a calendar month or a full calendar date, as the label prints it), and `manufactureMonth` (a calendar month). All three are optional. `today` is the diver's local calendar date, passed in by the caller. Nothing here reads a clock or a time zone.

### 1.3 Date arithmetic

1. A calendar date is `YYYY-MM-DD` and must be a real date in the proleptic Gregorian calendar (`2025-02-30` is not). A calendar month is `YYYY-MM` with a month from 01 to 12. A value that does not match is treated as not entered.
2. Dates are compared and subtracted as calendar dates. The number of days from one date to another is the difference of their day numbers. No hours, no time zones, no daylight saving.
3. Adding months keeps the day of the month and clamps it to the last day of the target month. `2024-02-29` plus 12 months is `2025-02-28`.
4. A leap year is divisible by 4, except century years, which must be divisible by 400.

### 1.4 The three clocks

`expiresOn` is the first day the cell counts as expired.

| Clock | Applies when | `expiresOn` | `clock` value |
| --- | --- | --- | --- |
| A | `unpackagedOn` is entered | `unpackagedOn` plus 12 calendar months | `unpackaged-12-months` |
| B | `doNotUseAfter` is entered | A full date: that day. A month: the first day of that month. | `label-do-not-use-after` |
| C | `manufactureMonth` is entered and `doNotUseAfter` is not | The first day of the month 16 months after `manufactureMonth` | `manufacture-16-months` |

1. Clock A counts the anniversary itself as expired. A cell unpackaged on March 10 counts as expired from March 10 of the next year. This is early by at most one day, on the cautious side.
2. Clock B reads the label as the first day the cell may not be used. Both manuals say, in Oxygen Sensor Care, that the sensor is discarded once its do-not-use-after date is reached, so the cell is due on the printed date itself. A label that prints only a month is read as its first day, the earliest day the month could mean, on the cautious side. This is the owner's ruling of 20 December 2026; before it, Clock B gave the day after a full date and the first day of the following month.
3. Clock C stands in for a label that was not entered. The label's do-not-use-after month is 16 months after manufacture, and Clock C gives the first day of that month: the same date Clock B gives for a label printing that month. It is never used when the label is entered, because the label is the authority.
4. The earliest `expiresOn` among the clocks that apply wins. When two clocks give the same date, the precedence is B, then A, then C.
5. `estimated` is true only when Clock C sets the date.
6. `missing` lists, in this order: `unpackagedOn` when it is not entered; `doNotUseAfter` when it is not entered; `manufactureMonth` when neither it nor `doNotUseAfter` is entered. A manufacture month adds nothing once the label is entered, so it is not asked for then.
7. With no clock, `expiresOn` and `clock` are undefined and `estimated` is false.

### 1.5 Levels

Let `daysLeft` be the number of days from `today` to `expiresOn`.

| `daysLeft` | Level |
| --- | --- |
| no `expiresOn` | `unknown` |
| 0 or less | `expired` |
| 1 to 7 | `within-7-days` |
| 8 to 30 | `within-30-days` |
| 31 to 60 | `within-60-days` |
| 61 or more | `none` |

The four warnings (60 days, 30 days, 7 days, and the day) are the four moments the level changes. A cell with no date is `unknown` and is never shown as having time left.

### 1.6 Edge cases

- A date the diver typed wrong but that is still a real date (a year off, a date in the future) is accepted here. The entry form is the place to question it, for example an unpackaged date after today or before the manufacture month.
- A cell with a label date and no unpackaged date uses Clock B alone. Its 12 months of use are not tracked, and `missing` says so. The screen must show that line: a cell opened 14 months ago with a label date 2 months away would otherwise look current.
- Expiry is about dates only. It says nothing about a cell that failed early. A cell inside every date can still be current limited.

### 1.7 Test vectors: expiry

| # | `unpackagedOn` | `doNotUseAfter` | `manufactureMonth` | `expiresOn` | `clock` | `estimated` | `missing` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| E1 | 2025-03-10 | | | 2026-03-10 | unpackaged-12-months | false | doNotUseAfter, manufactureMonth |
| E2 | 2024-02-29 | | | 2025-02-28 | unpackaged-12-months | false | doNotUseAfter, manufactureMonth |
| E3 | 2025-12-31 | | | 2026-12-31 | unpackaged-12-months | false | doNotUseAfter, manufactureMonth |
| E4 | | 2026-05 | | 2026-05-01 | label-do-not-use-after | false | unpackagedOn |
| E5 | | 2026-05-15 | | 2026-05-15 | label-do-not-use-after | false | unpackagedOn |
| E6 | | 2026-12-31 | | 2026-12-31 | label-do-not-use-after | false | unpackagedOn |
| E7 | | 2026-12 | | 2026-12-01 | label-do-not-use-after | false | unpackagedOn |
| E8 | | 2028-02-29 | | 2028-02-29 | label-do-not-use-after | false | unpackagedOn |
| E9 | | | 2025-01 | 2026-05-01 | manufacture-16-months | true | unpackagedOn, doNotUseAfter |
| E10 | | | 2025-09 | 2027-01-01 | manufacture-16-months | true | unpackagedOn, doNotUseAfter |
| E11 | 2025-03-10 | 2026-05 | 2025-01 | 2026-03-10 | unpackaged-12-months | false | none |
| E12 | 2025-09-20 | 2026-05 | | 2026-05-01 | label-do-not-use-after | false | none |
| E13 | 2025-05-01 | 2026-05 | | 2026-05-01 | label-do-not-use-after (tie, B before A) | false | none |
| E14 | 2025-03-10 | | 2025-01 | 2026-03-10 | unpackaged-12-months | false | doNotUseAfter |
| E15 | 2025-08-01 | | 2025-01 | 2026-05-01 | manufacture-16-months | true | doNotUseAfter |
| E16 | 2025-05-01 | | 2025-01 | 2026-05-01 | unpackaged-12-months (tie, A before C) | false | doNotUseAfter |
| E17 | | 2026-05 | 2025-01 | 2026-05-01 | label-do-not-use-after (Clock C not used; it would give the same date) | false | unpackagedOn |
| E18 | | | | undefined | undefined | false | unpackagedOn, doNotUseAfter, manufactureMonth |
| E19 | 2025-02-30 (not a date) | | | undefined | undefined | false | unpackagedOn, doNotUseAfter, manufactureMonth |
| E20 | | | 2025-13 (not a month) | undefined | undefined | false | unpackagedOn, doNotUseAfter, manufactureMonth |
| E21 | | 05/2026 (not a month) | 2025-01 | 2026-05-01 | manufacture-16-months | true | unpackagedOn, doNotUseAfter |

Levels, for `expiresOn` 2026-03-10:

| `today` | `daysLeft` | Level |
| --- | --- | --- |
| 2026-01-08 | 61 | none |
| 2026-01-09 | 60 | within-60-days |
| 2026-02-07 | 31 | within-60-days |
| 2026-02-08 | 30 | within-30-days |
| 2026-03-02 | 8 | within-30-days |
| 2026-03-03 | 7 | within-7-days |
| 2026-03-09 | 1 | within-7-days |
| 2026-03-10 | 0 | expired |
| 2026-03-11 | -1 | expired |
| 2027-01-01 | -297 | expired |

Day counts across a leap day: 2028-02-01 to 2028-03-01 is 29 days; 2027-02-01 to 2027-03-01 is 28 days.

## 2. Serial date code

### 2.1 What is known

The sensor maker's appendix explains the code with one example serial: eight digits, where the first digit is the last digit of the year and the next two digits are the month. That example is from 2009. **No other example was available, so the format is confirmed by a single example that is 17 years old.** It is not confirmed for other makers, for other serial lengths, or for current production.

### 2.2 Rule

Input: the serial as typed, and `today`.

1. Trim surrounding whitespace. The serial must then be exactly 8 ASCII digits. Anything else gives no suggestion.
2. `d` is the first digit. `month` is digits 2 and 3 as a number. A month outside 01 to 12 gives no suggestion.
3. The year is the latest year ending in `d` whose month is not after today's month: `year = todayYear - ((todayYear - d) mod 10)`, and when `year` equals `todayYear` and `month` is greater than today's month, `year` is 10 less.
4. The result is the calendar month `YYYY-MM`.

### 2.3 Use

The result is a suggestion for the manufacture month. The diver confirms it against the label, and the label is the authority. It is never stored without the diver's confirmation, and it never overrides a value the diver typed.

The decade cannot be read from the code. A cell more than 10 years old gets a date 10 years too young, which is the unsafe direction. That is why the suggestion is never used on its own.

### 2.4 Test vectors: date code

| Serial as typed | `today` | Suggestion |
| --- | --- | --- |
| `90712345` | 2026-12-19 | 2019-07 |
| `61200001` | 2026-12-19 | 2026-12 |
| `61200001` | 2026-11-30 | 2016-12 |
| `70100001` | 2026-12-19 | 2017-01 |
| `51000001` | 2026-12-19 | 2025-10 |
| `60100001` | 2026-01-01 | 2026-01 |
| `60200001` | 2026-01-31 | 2016-02 |
| `00300001` | 2026-12-19 | 2020-03 |
| `00300001` | 2030-03-01 | 2030-03 |
| ` 61200001 ` (spaces around) | 2026-12-19 | 2026-12 |
| `61300001` (month 13) | 2026-12-19 | none |
| `60000001` (month 00) | 2026-12-19 | none |
| `6120001` (7 digits) | 2026-12-19 | none |
| `612000011` (9 digits) | 2026-12-19 | none |
| `A6120001` | 2026-12-19 | none |
| `6120 0001` | 2026-12-19 | none |

## 3. Linearity

### 3.1 What is measured

A galvanic oxygen cell puts out a voltage in proportion to the partial pressure of oxygen at its face. A cell near the end of its life can stay proportional at low partial pressures and fall short at high ones. That is current limiting.

A build records each cell's millivolts twice: in air, and in oxygen during the calibration flush. For a proportional cell the second reading divided by the first equals the oxygen fraction of the flush gas divided by the oxygen fraction of air. Both readings are taken at the same ambient pressure, so pressure cancels, at sea level and at altitude alike.

The check therefore covers two points: about 0.21 bar and about 1.0 bar at sea level. It says nothing about any partial pressure above the second point (section 5).

### 3.2 Inputs

- The cell readings of one run: for each position, at most one reading in air and one in oxygen (the values in the standing completions of the steps that hold `cell-mv` fields). Each reading carries the string as typed, the parsed millivolts, and, when a cell was registered in that position at the moment the step was completed, that cell's id. A diver who has registered no cells records readings with no cell id (`documentation/engine.md` rule 5.5), and the check still runs, by position.
- The analyzed oxygen percentage from the same run, as typed: the value recorded under the role `oxygen-o2-percent`, when the run has one. Assembly has it (official step 3). Survival and the other lists do not.
- The two thresholds (section 4).

Readings from different runs are never paired.

### 3.3 Which cells are measured

Positions are taken in the order 1, 2, 3C, 3H. A position is **measured** when all of these hold:

1. it has an air reading and an oxygen reading in the run;
2. both parse as numbers under `documentation/engine.md` rule 6.2;
3. both are above zero;
4. the two readings pair: both carry the same cell id, or neither carries one.

Otherwise the position is **not measured**. It takes no part in any check. Nothing is ever divided by a value that is not above zero.

Rule 4 has four cases:

| Air reading | Oxygen reading | Result |
| --- | --- | --- |
| No cell id | No cell id | A pair. No cell is registered in the position, and the check runs by position. |
| Cell id `x` | Cell id `x` | A pair. |
| Cell id `x` | Cell id `y` | Not measured. The cell was swapped between the two steps, so the readings belong to two cells. |
| One has a cell id, the other has none | | Not measured. A cell was registered in the position, or removed from it, between the two steps. The app cannot tell whether the same cell gave both readings, so it does not pair them. |

`notMeasured` lists, in position order, every position that has at least one reading in the run and is not measured. A position with no reading at all is in neither list. The result screen names the positions that were not measured, and an unflagged result that has any is shown as a caution (section 7).

A measured cell's entry in `ratios` carries the cell id when the pair has one, and none otherwise. Flags name positions, never cell ids, so the wording is the same for a diver with registered cells and for one without. The cell in a flagged position, when one is registered, is found through `ratios`.

`n` is the number of measured cells.

### 3.4 Ratio and expected ratio

1. For each measured cell, `ratio = millivolts in oxygen / millivolts in air`, from the parsed numbers, with no rounding.
2. The oxygen fraction: parse the analyzed percentage. When it parses and is above zero, the fraction is `min(percentage, 100) / 100` with origin `analyzed`. Otherwise the fraction is 1 with origin `default`. An analyzer that reads slightly over 100 is clamped to 1 and stays `analyzed`.
3. `expectedRatio = fraction / 0.2095`. The constant 0.2095 is the oxygen fraction of dry air. With the default fraction the expected ratio is 4.773270.
4. `medianRatio` is the median of the measured ratios when `n` is 2 or more. With an even count it is the mean of the two middle values, so with two cells it is their mean. With fewer than two cells it is undefined.
5. `betweenCellsChecked` is true when `n` is 3 or more.

### 3.5 Between-cell check (primary)

This check compares the cells with each other. Flush quality, gas purity, humidity, and temperature move every cell together, so they largely cancel here.

- **`n` of 3 or more.** For each measured cell, `deviation = |ratio - medianRatio| / medianRatio`. When `deviation > thresholds.betweenCells`, raise `ratio-outlier` naming that cell's position, with `direction` `low` when its ratio is below the median and `high` when it is above.
- **`n` of exactly 2.** `deviation = |ratio1 - ratio2| / medianRatio`. When `deviation > thresholds.betweenCells`, raise one `cells-disagree` flag naming both positions, with no direction. Two cells cannot show which one is off. The full difference is used, so this is twice as strict as each cell's distance from their mean.
- **`n` below 2.** No between-cell check.

### 3.6 Absolute check (secondary)

This check compares each cell with the expected ratio. It is the only check that can see every cell being off together, and it is the one that flush quality, gas purity, and humidity disturb.

For each measured cell, `deviation = |ratio - expectedRatio| / expectedRatio`, with `direction` `low` when the ratio is below the expected ratio and `high` when it is above. A cell **exceeds** when `deviation > thresholds.absolute`.

- **Whole-set flag.** When `n` is 2 or more, every measured cell exceeds, and all are in the same direction: raise one `all-cells-off-expected` flag and no per-cell absolute flags. Its `positions` is empty, its `direction` is the shared direction, and its `deviation` is `|medianRatio - expectedRatio| / expectedRatio`.
- **Per-cell flags.** In every other case, raise `ratio-off-expected` for each cell that exceeds, naming its position, with that cell's deviation and direction. This includes a single measured cell, and cells that exceed in opposite directions.

The two checks are independent. One cell can carry both a `ratio-outlier` and a `ratio-off-expected` flag, and a whole-set flag can stand beside a `ratio-outlier`.

### 3.7 Comparison, order, and resolution

1. Comparisons are strict: a deviation equal to its threshold raises no flag. Deviations are compared without rounding, and a flag carries the unrounded deviation.
2. On screen a flagged deviation is rounded **up** to a tenth of a percent, so a flagged value never displays as equal to or below its threshold (`formatDeviation` in `messages.ts`).
3. `flags` is ordered: the whole-set flag first; then between-cell flags in position order; then per-cell absolute flags in position order.
4. `ratios` is in position order and holds measured cells only.
5. **Reading resolution.** A reading typed with `k` decimals is known to within half a unit of its last digit: `h = 0.5 * 10^(-k)` millivolts. For one cell, rounding alone can move the ratio by up to `resolution = (1 + h_oxygen / oxygen) / (1 - h_air / air) - 1`, or without bound when `h_air` is not below the air reading. The run's `resolution` is the largest value among its measured cells, and it is undefined when no cell is measured.
6. **What the resolution means for each check.** Rounding moves one cell's ratio by up to the resolution. The between-cell check compares two ratios, the cell's and the median, and both move, so rounding alone can move that comparison by up to about twice the resolution. The absolute check compares one ratio with a fixed number, so rounding alone moves it by up to the resolution.

   | Air / oxygen as typed | Resolution | Twice the resolution | Against the defaults (0.03 between cells, 0.05 absolute) |
   | --- | --- | --- | --- |
   | `11` / `54`, both in whole millivolts | 0.057319 | 0.114638 | Rounding alone can raise either flag. |
   | `11.2` / `54`, air in tenths and oxygen in whole millivolts | 0.013785 | 0.027570 | Rounding alone cannot raise a flag, but it uses up nearly all of the between-cell threshold: a true difference of 0.3% can read as a flag, and one of 5.7% can read as none. |
   | `10.0` / `50`, the same precision at the low end of both ranges | 0.015075 | 0.030150 | Rounding alone can just raise a between-cell flag. |
   | `11.2` / `53.5`, both in tenths | 0.005423 | 0.010846 | Rounding leaves about two thirds of the between-cell threshold. |

   The air reading sets the resolution. Half a millivolt is 4.5% of an 11 mV air reading and 0.9% of a 54 mV oxygen reading. A decimal on the air reading matters about five times as much as one on the oxygen reading.
7. **Resolution never changes a flag.** A flag raised from coarse readings stands, because hiding it would be the unsafe choice. When rounding alone could raise a flag, that is when twice the resolution is above `thresholds.betweenCells` or the resolution is above `thresholds.absolute`, the result carries the coarse-readings note from `messages.ts`, as a caution. The first delivery of this specification compared the resolution itself with the between-cell threshold. That understated the between-cell case by a factor of two and is corrected here.
8. **What the handset shows.** The Petrel 3 DiveCAN controller manual shows two places to read cell millivolts. Its millivolt information screen is drawn with one decimal in the manual's example. Its calibration screen is drawn with whole millivolts. This matters most at the oxygen reading, which the diver takes right after calibrating: read from the calibration screen it is a whole number, and read from the millivolt screen it carries the decimal. So the likely real case is the mixed one in the table above, or better. Three things follow in the app: every cell field carries the hint "Type the decimal when the display shows one."; the coarse-readings note tells the diver to look on the millivolt screen, not the calibration screen; and neither names a handset model, so both hold for any handset. What a real unit shows was not checked (section 10).

### 3.8 The band on a ratio chart

For a run, the band runs from `expectedRatio * (1 - thresholds.absolute)` to `expectedRatio * (1 + thresholds.absolute)`. With the defaults and 100% oxygen that is 4.534606 to 5.011933. A chart over many runs draws the band for 100% oxygen and marks any point whose run used a lower analyzed fraction, because that point's own band sits lower by the same factor. The band caption comes from `describeRatioBand` in `messages.ts`, and the caption on such a point from `describeLowerOxygenPoint` in `src/engine/stats/messages.ts` (section 7.5).

## 4. Thresholds and their sources

| Threshold | Default | Source | Standing |
| --- | --- | --- | --- |
| `betweenCells` | 0.03 | The sensor maker's appendix describes a factory test of each cell's output in air and its linearity in 100% oxygen and under 1.6 atmospheres, with a pass band of 3%. | Borrowed by analogy. The factory test compares one cell with theory on factory equipment. This check compares a diver's cells with each other. |
| `absolute` | 0.05 | The lead's estimate. | Not a published figure. |

1. Both thresholds are settings. Every flag carries the threshold it was compared with, and the screen shows it beside the flag.
2. Recommended limits for the settings screen: 0.01 to 0.10 for each, in steps of 0.005. A threshold set very high switches the check off without saying so. The owner decides the limits.
3. **The 3% default can flag cells that meet the factory band.** If the factory accepts each cell within 3% of theory, two accepted cells can sit up to 6% apart. Three accepted cells at -3%, +3%, and +3% would flag the first one. This errs toward a flag, which is the cautious direction, but it means a flag on new cells is not proof of a fault.
4. **The 5% default is not symmetric in practice.** The expected ratio assumes dry air. Humid air lowers the air reading and leaves the oxygen reading alone, because cylinder oxygen is dry. Every ratio then reads high:

| Air temperature, °C | Relative humidity, % | Water vapor, kPa | Air reading lower by | Ratio higher by |
| --- | --- | --- | --- | --- |
| 15 | 100 | 1.70 | 1.7% | 1.7% |
| 20 | 50 | 1.17 | 1.2% | 1.2% |
| 20 | 100 | 2.33 | 2.3% | 2.4% |
| 25 | 50 | 1.58 | 1.6% | 1.6% |
| 25 | 100 | 3.16 | 3.1% | 3.2% |
| 30 | 50 | 2.12 | 2.1% | 2.1% |
| 30 | 80 | 3.39 | 3.3% | 3.5% |
| 30 | 100 | 4.24 | 4.2% | 4.4% |
| 35 | 80 | 4.49 | 4.4% | 4.6% |
| 35 | 100 | 5.62 | 5.5% | 5.9% |

   Computed at 101.325 kPa with the Magnus approximation for saturation vapor pressure, `0.61094 * exp(17.625 * T / (T + 243.04))` kPa. The lead's figure of about 3% at 25 °C matches the saturated row.

   Two consequences. On a warm, humid day the high side has little room left: saturated air at 35 °C alone exceeds 5%. And the low side, which is the side current limiting falls on, loses sensitivity by the same amount: at 30 °C and 80% humidity, every cell would have to read about 8% low before the whole-set flag appears. The between-cell check is not affected.

   This specification keeps the lead's symmetric 5% and does not correct for humidity, because the checklists do not record temperature or humidity. Options for the owner are in section 8.

## 5. What the checks cannot show

These limits are stated to the diver by the standing note in `messages.ts`, and the wording never calls a result good, passed, or OK.

1. **Nothing above the oxygen reading.** The check covers about 0.21 to 1.0 bar at sea level. Current limiting typically appears above that, at the partial pressures a dive runs at. A result with no flag reads "No flag up to X bar", where X is the reach the check had: 1.0 on oxygen of 95% or more, and a lower figure when the oxygen was weaker (item 2). It means only that.
2. **Less at altitude or with weak oxygen.** The upper point is the oxygen fraction times ambient pressure. With 70% oxygen it is about 0.7 bar at sea level. The headline scales with the analyzed fraction (`checkReachBar` in `messages.ts`): 95% and above reads 1.0, and lower fractions round down. Ambient pressure is not recorded, so altitude is covered only by the standing note.
3. **Cells that fail together.** Median voting assumes most cells are right. When two of three cells are limited by the same amount, the remaining cell is the one that stands out (vector L22). Only the absolute check can see this, and humidity can hide it from that check too. Cells of the same age and batch are the likely case.
4. **A single reading is a snapshot.** The check says nothing about how fast a cell responds, how it behaves warm or cold, or how it will behave later in the day.
5. **Measurement quality.** An incomplete flush, oxygen below the recorded percentage, pressure in the head during the flush, moisture on a cell face, a reading taken before it settled, a change in temperature between the two readings, and a typing error all move the result. The flag wording lists them as causes.
6. **Coarse readings.** Whole-millivolt readings cannot support a 3% comparison (section 3.7).
7. **The manufacturer's millivolt ranges are a separate matter.** The official list gives a range for the air reading and one for the oxygen reading. Those are `expected` ranges on the checklist fields and are flagged by the run engine. They are not part of this math, and a reading inside both ranges can still raise a flag here.
8. **The controller's own calibration limits are a third set of numbers.** The Petrel 3 DiveCAN controller manual states the controller's limits for a calibration in 100% oxygen at sea level: it describes a sensor in working order as reading 35 to 65 mV, and the controller fails a sensor's calibration outside 30 to 70 mV. The manual says the allowed range scales with the calibration gas fraction and the barometric pressure, and that the handset marks a reading outside it. This math uses none of those numbers and does not repeat that check: the controller applies it at calibration, with the pressure it measures. The three sets answer three questions and can disagree. The Assembly list's ranges (10 to 14 mV and 50 to 62 mV) are what the diver compares a reading with at the step. The controller's limits decide whether a calibration is accepted. The ratio check asks whether a cell's two readings are in proportion. A cell can sit inside the controller's limits and outside the list's range, or inside both and still raise a flag here.
9. **No verdict.** No result of this check says a cell is fit to dive. The manufacturer's rule stands: a suspect cell is replaced before diving.

## 6. Test vectors: linearity

Default thresholds (0.03 and 0.05) unless stated. Cells `c1`, `c2`, `c3`, `c4` are registered at positions 1, 2, 3C, 3H, and every reading carries its position's cell id, unless the case says otherwise (L24 to L26). Flags name positions. Values are rounded to 6 decimals here; compare computed values to within 0.000001.

Inputs:

| Id | Case | Readings as typed, air / oxygen | Oxygen % as typed |
| --- | --- | --- | --- |
| L1 | Three cells, no flag | 1: 11.2 / 53.5; 2: 11.8 / 56.3; 3C: 12.4 / 59.2 | none |
| L2 | One cell low against the others | 1: 11.2 / 53.5; 2: 11.8 / 53.6; 3C: 12.4 / 59.2 | none |
| L3 | Every cell low against expected | 1: 11.2 / 49.8; 2: 11.8 / 52.5; 3C: 12.4 / 55.1 | none |
| L4 | Two cells that disagree | 1: 11.2 / 53.5; 2: 11.8 / 53.6 | none |
| L5 | Four cells, no flag (even count) | 1: 11.2 / 53.5; 2: 11.8 / 56.3; 3C: 12.4 / 59.2; 3H: 10.9 / 52.0 | none |
| L6 | Oxygen analyzed at 98.5 | as L1 | 98.5 |
| L7 | One cell low on both checks | 1: 11.2 / 53.5; 2: 11.8 / 52.9; 3C: 12.4 / 59.2 | none |
| L8 | Every cell high, one also an outlier | 1: 10.4 / 53.5; 2: 11.0 / 56.3; 3C: 11.5 / 62.6 | none |
| L9 | Air reading of zero | 1: 11.2 / 53.5; 2: 0 / 56.3; 3C: 12.4 / 59.2 | none |
| L10 | Negative air reading, missing oxygen reading | 1: 11.2 / 53.5; 2: -11.8 / 56.3; 3C: 12.4 / none | none |
| L11 | A single cell, low | 1: 11.2 / 50.0 | none |
| L12 | Two cells, both low | 1: 11.2 / 49.8; 2: 11.8 / 52.5 | none |
| L13 | Two cells off in opposite directions | 1: 11.0 / 55.7; 2: 11.0 / 49.3; 3C: 11.0 / 52.5 | none |
| L14 | Just inside the between-cell threshold | 1: 11.0 / 52.5; 2: 11.0 / 52.5; 3C: 11.0 / 50.93 | none |
| L15 | Just outside the between-cell threshold | 1: 11.0 / 52.5; 2: 11.0 / 52.5; 3C: 11.0 / 50.92 | none |
| L16 | Whole millivolts | 1: 11 / 54; 2: 12 / 56; 3C: 12 / 59 | none |
| L17 | Decimal commas | 1: 11,2 / 53,5; 2: 11,8 / 56,3; 3C: 12,4 / 59,2 | none |
| L18 | Nothing measured | none | none |
| L19 | Oxygen analyzed above 100 | as L1 | 100.4 |
| L20 | Oxygen analyzed at 70 | 1: 11.2 / 37.5; 2: 11.8 / 39.4; 3C: 12.4 / 41.5 | 70 |
| L21 | Thresholds 0.05 and 0.05 | as L2 | none |
| L22 | Two of three cells low together | 1: 11.2 / 50.3; 2: 11.8 / 53.0; 3C: 12.4 / 59.2 | none |
| L23 | Oxygen percentage of zero | as L1 | 0 |
| L24 | No registered cells: no reading carries a cell id | as L2 | none |
| L25 | A cell registered between the two readings: at position 2 the air reading carries no cell id and the oxygen reading carries `c2` | as L1 | none |
| L26 | A cell swapped between the two readings: at position 2 the air reading carries `c2` and the oxygen reading carries `c5` | as L1 | none |
| L27 | Air in tenths, oxygen in whole millivolts | 1: 11.2 / 54; 2: 11.8 / 56; 3C: 12.4 / 59 | none |

Expected results:

| Id | Ratios | `medianRatio` | `expectedRatio` | Fraction, origin | `betweenCellsChecked` | Not measured | Resolution |
| --- | --- | --- | --- | --- | --- | --- | --- |
| L1 | 1: 4.776786; 2: 4.771186; 3C: 4.774194 | 4.774194 | 4.773270 | 1, default | true | none | 0.005423 |
| L2 | 1: 4.776786; 2: 4.542373; 3C: 4.774194 | 4.774194 | 4.773270 | 1, default | true | none | 0.005423 |
| L3 | 1: 4.446429; 2: 4.449153; 3C: 4.443548 | 4.446429 | 4.773270 | 1, default | true | none | 0.005493 |
| L4 | 1: 4.776786; 2: 4.542373 | 4.659579 | 4.773270 | 1, default | false | none | 0.005423 |
| L5 | 1: 4.776786; 2: 4.771186; 3C: 4.774194; 3H: 4.770642 | 4.772690 | 4.773270 | 1, default | true | none | 0.005574 |
| L6 | as L1 | 4.774194 | 4.701671 | 0.985, analyzed | true | none | 0.005423 |
| L7 | 1: 4.776786; 2: 4.483051; 3C: 4.774194 | 4.774194 | 4.773270 | 1, default | true | none | 0.005423 |
| L8 | 1: 5.144231; 2: 5.118182; 3C: 5.443478 | 5.144231 | 4.773270 | 1, default | true | none | 0.005770 |
| L9 | 1: 4.776786; 3C: 4.774194 | 4.775490 | 4.773270 | 1, default | false | 2 | 0.005423 |
| L10 | 1: 4.776786 | undefined | 4.773270 | 1, default | false | 2, 3C | 0.005423 |
| L11 | 1: 4.464286 | undefined | 4.773270 | 1, default | false | none | 0.005489 |
| L12 | 1: 4.446429; 2: 4.449153 | 4.447791 | 4.773270 | 1, default | false | none | 0.005493 |
| L13 | 1: 5.063636; 2: 4.481818; 3C: 4.772727 | 4.772727 | 4.773270 | 1, default | true | none | 0.005585 |
| L14 | 1: 4.772727; 2: 4.772727; 3C: 4.630000 | 4.772727 | 4.773270 | 1, default | true | none | 0.005523 |
| L15 | 1: 4.772727; 2: 4.772727; 3C: 4.629091 | 4.772727 | 4.773270 | 1, default | true | none | 0.005523 |
| L16 | 1: 4.909091; 2: 4.666667; 3C: 4.916667 | 4.909091 | 4.773270 | 1, default | true | none | 0.057319 |
| L17 | as L1 | 4.774194 | 4.773270 | 1, default | true | none | 0.005423 |
| L18 | none | undefined | 4.773270 | 1, default | false | none | undefined |
| L19 | as L1 | 4.774194 | 4.773270 | 1, analyzed | true | none | 0.005423 |
| L20 | 1: 3.348214; 2: 3.338983; 3C: 3.346774 | 3.346774 | 3.341289 | 0.7, analyzed | true | none | 0.005824 |
| L21 | as L2 | 4.774194 | 4.773270 | 1, default | true | none | 0.005423 |
| L22 | 1: 4.491071; 2: 4.491525; 3C: 4.774194 | 4.491525 | 4.773270 | 1, default | true | none | 0.005483 |
| L23 | as L1 | 4.774194 | 4.773270 | 1, default | true | none | 0.005423 |
| L24 | as L2, and no entry in `ratios` carries a cell id | 4.774194 | 4.773270 | 1, default | true | none | 0.005423 |
| L25 | 1: 4.776786; 3C: 4.774194 | 4.775490 | 4.773270 | 1, default | false | 2 | 0.005423 |
| L26 | 1: 4.776786; 3C: 4.774194 | 4.775490 | 4.773270 | 1, default | false | 2 | 0.005423 |
| L27 | 1: 4.821429; 2: 4.745763; 3C: 4.758065 | 4.758065 | 4.773270 | 1, default | true | none | 0.013785 |

Expected flags, in order. Each entry is kind, positions, direction, deviation, threshold:

| Id | Flags |
| --- | --- |
| L1 | none |
| L2 | `ratio-outlier`, [2], low, 0.048557, 0.03 |
| L3 | `all-cells-off-expected`, [], low, 0.068473, 0.05 |
| L4 | `cells-disagree`, [1, 2], no direction, 0.050308, 0.03 |
| L5 | none |
| L6 | none (each cell is about 0.015 high against expected) |
| L7 | `ratio-outlier`, [2], low, 0.060983, 0.03; then `ratio-off-expected`, [2], low, 0.060801, 0.05 |
| L8 | `all-cells-off-expected`, [], high, 0.077716, 0.05; then `ratio-outlier`, [3C], high, 0.058171, 0.03 |
| L9 | none. Position 2 is listed as not measured, so the result is a caution. |
| L10 | none. Positions 2 and 3C are listed as not measured, so the result is a caution. |
| L11 | `ratio-off-expected`, [1], low, 0.064732, 0.05 |
| L12 | `all-cells-off-expected`, [], low, 0.068188, 0.05 |
| L13 | `ratio-outlier`, [1], high, 0.060952, 0.03; `ratio-outlier`, [2], low, 0.060952, 0.03; `ratio-off-expected`, [1], high, 0.060832, 0.05; `ratio-off-expected`, [2], low, 0.061059, 0.05 |
| L14 | none (cell 3C deviates 0.029905 from the median) |
| L15 | `ratio-outlier`, [3C], low, 0.030095, 0.03 |
| L16 | `ratio-outlier`, [2], low, 0.049383, 0.03 (raised by rounding alone: see the resolution). The result carries the coarse-readings note. |
| L17 | none |
| L18 | none. The screen reads "Not checked", never "No flag". |
| L19 | none |
| L20 | none. The headline reads "No flag up to 0.7 bar". |
| L21 | none (0.048557 is not above 0.05) |
| L22 | `ratio-outlier`, [3C], high, 0.062934, 0.03; `ratio-off-expected`, [1], low, 0.059121, 0.05; `ratio-off-expected`, [2], low, 0.059025, 0.05 |
| L23 | none |
| L24 | `ratio-outlier`, [2], low, 0.048557, 0.03. The same result and the same words as L2. |
| L25 | none. Position 2 is not measured: one reading has a cell id and the other has none. Two cells remain, so the between-cell check for three does not run. |
| L26 | none. Position 2 is not measured: the two readings carry different cell ids. |
| L27 | none. Twice the resolution is 0.027570, below 0.03, so the coarse-readings note does not appear. |

Resolution examples (section 3.7), air / oxygen as typed: `11` / `54` gives 0.057319; `11.2` / `53.5` gives 0.005423; `11.2` / `54` gives 0.013785; `10.0` / `50` gives 0.015075; `14.0` / `62` gives 0.011678; `11.20` / `53.50` gives 0.000540; `12` / `56.3` gives 0.044405; `0.4` / `53.5` gives 0.143925.

## 7. Wording and severity

`src/engine/cells/messages.ts` turns these results into words, and its tests pin them. The standing notes and captions of the Status dashboard are in `src/engine/stats/messages.ts` and follow the same rules.

The wording of these messages, of the range flag words in `src/engine/rangeMessages.ts`, of the Status dashboard notes and captions in `src/engine/stats/messages.ts`, and of the added-step and added-field marks is pinned by one hash in `src/engine/alertWording.ts`, with its version, `ALERT_WORDING_VERSION`. The pin is append-only: a change to any of those words raises the version and appends an entry in the same change, and the owner proofreads it before release. A run does not record this version. A past run's flags are worked out again from its recorded values and thresholds and are shown in the current words, not in the words of the build that ran it. Recording the version on a run would change the event model, and that is the owner's decision.

### 7.1 Rules

From `AGENTS.md`:

- A flag says "possible", lists likely causes with the most likely first, shows its threshold, and repeats that a suspect cell is replaced before diving.
- A result with no flag reads "No flag up to 1.0 bar", with a lower figure when the oxygen used for the check was weaker, and is never called good. The headline states the reach the check had (`checkReachBar`, section 5, item 2). It is not a fixed phrase: 1.0 bar is true only on pure oxygen at sea level, and a fixed number would overstate a check made on weaker oxygen. With nothing measured it reads "Not checked".
- The standing note, shown with every result and beside every cell chart, says that surface readings cannot rule out a current-limited cell.
- No string calls a cell or a result good, passed, or OK.

Three rules of the module's own, from the lead's rulings on the independent wording review of 19 December 2026:

- **The title of the causes is part of the message.** Every flag carries `causesTitle`, "Likely causes, most likely first", beside its `causes`. The constant is `CAUSES_TITLE`. A screen shows the title wherever it shows the causes and writes no title of its own. The type cannot force a screen to show the two together, so that is a rule for the screens, and on 19 December 2026 the screens still write the same words themselves in `src/app/words.ts`.
- **A cause is a candidate, written as a noun phrase.** "An incomplete oxygen flush." and "A limit on the cell's output in oxygen, from age or current limiting." name something that could explain the result. Neither is a sentence that states a condition of the diver's cell as fact, so a cause read alone, without the headline's "possible" or the title, cannot pass for a finding. Where a cause carries a second sentence, that sentence is a general fact ("Humidity lowers a reading in air, and cylinder oxygen is dry."), not a statement about this cell. A test holds both for every flag.
- **A relayed mark or rule adds no verdict.** The note for a cell marked slow to respond reads "You marked a cell slow to respond. The manufacturer's manual says to replace a cell that responds to PPO2 changes more slowly than the other cells." The mark is the diver's own observation and the rule is the manual's, in the scope the manual states it: slower than the other cells. The note does not call the cell suspect, and it does not add "before diving", which the manual says of a cell suspected of current limiting and not of a slow one.

### 7.2 Order of causes

The order of causes follows what each check can and cannot separate:

| Flag | First causes named | Why |
| --- | --- | --- |
| `all-cells-off-expected`, low | Incomplete flush, then oxygen below the value used, then unsettled readings, then every cell limited | The flush and the gas move all cells together. The cells come last in the list but the action still treats every cell as suspect if the result repeats. |
| `all-cells-off-expected`, high | Humid air, then moisture, then pressure in the head, then unsettled readings | Section 4. |
| `ratio-outlier` or `ratio-off-expected`, low | The cell limited in oxygen, then an unsettled reading, moisture, a typing error | Shared causes cannot single out one cell. |
| `ratio-outlier`, high | A low air reading on this cell, then the other cells being limited together, then a typing error | Section 5, item 3. |
| `cells-disagree` | One cell limited, then an unsettled reading, moisture, a typing error | Neither cell can be singled out, and the wording says so. |
| `ratio-off-expected` with one cell measured | Low: flush, gas, then the cell. High: humid air first. | With one cell the flush and the gas cannot be told apart from the cell. |

The likelihood order is the safety designer's judgment. No field data backs it. The owner should review it.

### 7.3 The calibration is named wherever the flush is

The calibration in the same run was made, or confirmed, on the same flush with the same gas as the oxygen readings. Assembly flushes at step 13, calibrates at step 14, and records the oxygen readings at step 15. Survival does all three in one item. So when the flush or the gas is a likely cause of a flag, the calibration is off for the same reason:

- **An incomplete flush, or oxygen weaker than the value set on the controller.** The partial pressure at the cells was lower than the controller assumed. The controller then reads high until it is calibrated again, and the loop holds less oxygen than the display shows.
- **Pressure built up in the head during the flush.** The partial pressure at the cells was higher than the controller assumed. The controller then reads low until it is calibrated again, and the loop holds more oxygen than the display shows.

Both are errors in the reading the diver's life depends on, and neither shows on the handset. A diver who only repeated the flush and the readings would clear the flag and keep the bad calibration.

Decision: every action that sends the diver back to the flush also sends them back to the calibration, with the reason in one sentence: "Calibrate again. The calibration used the same flush and the same gas, so it can be off too." That covers four messages: every cell low, every cell high, and a single measured cell low or high. A test holds the rule: an action contains the flush exactly when it contains the calibration.

The order of the action for a low result is: check the oxygen analysis, flush again until the readings stop moving, calibrate again, record the oxygen readings again. The analysis comes first because the calibration gas setting on the controller depends on it.

The messages that single out one cell among others (`ratio-outlier`, `cells-disagree`, and `ratio-off-expected` with other cells measured) do not name the calibration. Their causes are the cell and its readings, not the flush, and the action is to take both readings again.

### 7.4 Severity

Every message carries a severity, and a screen shows a message in the treatment its severity names. No screen picks a color for a cell message. The type is `MessageSeverity` in `messages.ts`, with exactly three values:

| Severity | Treatment | Meaning |
| --- | --- | --- |
| `alert` | Red | A failed or out-of-range state. |
| `caution` | Violet | Something the diver needs to act on or allow for, with no failed state. |
| `note` | Neutral | A fact, a limit, or a caption. |

No value means good, confirmed, or passed, and none may be added. A cell message can therefore never be shown green, which `AGENTS.md` keeps for what the diver confirmed.

The mapping is the lead's decision. The lines marked "added" were not in the lead's list and are the safety designer's, for the lead's review.

| Message | Severity | Reason |
| --- | --- | --- |
| Every linearity flag, all four kinds | `alert` | `AGENTS.md` reserves red for failed or out-of-range states. A ratio beyond its threshold is out of range, and the action is the strongest the app gives: replace before diving. The word "possible" qualifies the cause, not the urgency. Under-signaling is the unsafe direction. |
| A result with any flag ("2 possible problems flagged") | `alert` | Added. It follows its flags. |
| A cell marked slow to respond | `alert` | The diver recorded a cell out of line with the others, and the manual's rule for that state is replacement, as for an expired cell. The note relays the mark and the rule and gives no verdict of its own (section 7.1). A caution would show it like a close expiry date, where nothing is out of line yet. |
| A cell marked suspect | `alert` | The same rule. |
| An expired cell, in service or spare | `alert` | A date limit is passed. A spare can be installed, so an expired spare is an alert like a cell in service. |
| Expiry within 60, 30, or 7 days, for a cell in service or a spare | `caution` | Nothing has failed. The diver needs to act before the date. |
| A retired cell's expiry, at every level: expired, within 60, 30, or 7 days, further out, or unknown | `note` | The lead's ruling. Red marks a state the diver must act on, and a retired cell is out of the unit for good, so its date is information. Every retired cell expires in time, and a list of retired cells that turns red over the years teaches the diver to look past red. The headline, the date, the basis, and the missing-date lines do not change: they still state the date and whether it has passed. The action line is empty, as the paragraph under this table says. |
| An in-service cell whose expiry is unknown | `caution` | Its dates are missing, so the app cannot say it is inside them. |
| A spare whose expiry is unknown | `note` | Added. The cell is not in the unit. The caution appears when it goes into service. |
| "Not checked", when the run recorded cell readings that could not be measured, on the result and, for that cell's reading, on the cell's page (`POSITION_NOT_CHECKED`) | `caution` | The diver expected a check and did not get one. |
| "No flag up to X bar", when a recorded reading could not be measured | `caution` | Added. The headline then speaks for only some of the cells. It is the same gap as the line above, on a result that otherwise reads as complete. |
| The coarse-readings note | `caution` | The result may be an artifact of rounding, in either direction. |
| The short-reach note, shown when the oxygen was below 95% | `caution` | Added. The check covered less of the range than a check on oxygen does. |
| The replacement rule shown on its own | `caution` | Added. It is an instruction about life-support parts with no failed state attached, so red would break the color rule and neutral would under-signal it. |
| "No flag up to X bar" | `note` | It is not a verdict, and it must not look like one. Neutral, never green. |
| "Not checked", when the run recorded no cell reading at all | `note` | Added. Nothing went unchecked. |
| The standing surface-check note | `note` | A standing limit. |
| The date-code suggestion | `note` | A suggestion to confirm. |
| The threshold notes | `note` | Where a default comes from. |
| An expiry date more than 60 days out, for any cell | `note` | Added. A date, with nothing to do yet. |
| Chart captions and the Status dashboard notes | `note` | They say what a chart shows and what it cannot. |
| The scrubber time note on the Status dashboard | `caution` | Added. The total counts only the dive time recorded in Post Dive, so it can only undercount the time on the scrubber, and an undercount is the unsafe direction. |

The shape is one pattern. A message with parts (`CellMessage`, `ExpiryMessage`, `LinearityReport`) has a `severity` field. A single line that a screen shows as its own message is a `Notice`: `{ severity, text }`. The standing constants and the caption functions return a `Notice`, and a report's notes are a list of them, each with its own severity. The replacement rule as bare text is not exported, so a screen cannot show it without a severity.

`describeExpiry` takes the cell's status, and the status changes the severity and the action line, and nothing else. A retired cell is a note at every level and has no action line, by the lead's ruling: it is out of the unit, so there is nothing to replace, order, or plan, and with no dates there is nothing to enter. An expired retired cell reads "Expired", its date, its basis, and any date not entered, in the neutral treatment. A spare with a date reads as a cell in service does, action line included, and an unknown expiry is a caution for a cell in service and a note for a spare. The status defaults to in service, the stronger signal.

More than 60 days out, the headline is the date itself ("Expires Mar 10, 2026"), so the detail line does not state the date again: it is empty, or reads "This date is an estimate." when the date is one. At every closer level the headline names the level ("Expires within 30 days", "Expired") and the detail carries the date. A screen shows no line for an empty string.

### 7.5 Status dashboard notes

The Status dashboard reports what was recorded and never judges it. Its standing notes and captions are in `src/engine/stats/messages.ts`. They are listed here for the owner's proofread, and a test fails when a line below differs from the code. None of them is a verdict, none projects a value forward, and none is an alert.

| Where | Severity | Text |
| --- | --- | --- |
| Air readings chart | note | An air reading moves with more than the cell. Air pressure changes with altitude and weather. Humidity, temperature, moisture on the cell face, and oxygen left in the head from a flush also move it. A change between builds can come from any of these or from the cell. |
| Oxygen readings chart | note | An oxygen reading moves with more than the cell. It depends on how complete the flush was, the oxygen content of the gas, and pressure built up in the head. Altitude, weather, and temperature also move it. A change between builds can come from any of these or from the cell. |
| Ratio chart | note | The ratio divides a cell's oxygen reading by its air reading from the same build, so air pressure cancels. The flush, the oxygen content, humidity, and temperature still move it. |
| Every cell chart | note | A steady line is not a verdict on a cell. Cells also fail without warning. A cell's expiry date stands whatever its line shows. |
| A point from a run whose oxygen was analyzed below 100% (here 96%) | note | This run analyzed its oxygen at 96%. That alone puts its oxygen reading and its ratio about 4% below a run on 100% oxygen. |
| A series recorded with no registered cell | note | No cell is registered at this position. The line follows the position, so it can cover more than one cell. |
| A point from an abandoned run | note | From a run that was abandoned. The value is shown as it was typed. |
| External battery chart, the minimum line | note | Line: 7.6 V, the external battery minimum in the Assembly list. That minimum is for a reading taken while the solenoid fires. A reading taken with the solenoid at rest can sit above the line on a battery that falls below it under load. |
| Internal battery chart | note | No line for the internal battery. Its minimum depends on the battery type. |
| Gas charts | note | Values are shown as typed. Pressures typed in different units are converted only to place the points on one axis. The table shows each value as typed. |
| Scrubber | note | This shows what was recorded: the scrubber and the minutes entered at the latest build, and the dive time recorded since. The app tracks no scrubber limit and shows no time remaining. |
| Scrubber, the dive time since the latest build | caution | The dive time counts only what was recorded in Post Dive. Any other time on the loop is not in it. |
| Activity counts | note | These are counts of what was recorded: steps skipped, timers finished early, and values outside their expected range. They are not a score. A count of zero is not a verdict on a build or on the unit. |

Notes on the list:

- The ratio chart shows four lines in this order: the band caption from `describeRatioBand`, the ratio note, the steady-line note, and last the standing surface-check note.
- The external battery minimum is passed in from the checklist content, where the Assembly step carries it, so the number is typed once. The Assembly reading is taken while the solenoid fires. The Survival and Post Dive items do not say to fire it, which is why the caption says what a reading at rest can hide. That a battery reads lower under load is general electrical behavior and is not a statement from the manufacturer.
- The causes named for the air and oxygen readings are the ones in section 5, item 5, and section 4. Their sizes, other than humidity, are not sourced (section 10).
- The scrubber time line is the one caution. The total counts the dive time typed in Post Dive since the latest build ended. A dive with no Post Dive run, and any time breathing the loop outside a recorded dive, is missing from it. The total can therefore only undercount the time on the scrubber, and the app tracks no limit to compare it with.

## 8. Review of the lead's math

Agreed as written: the three clocks, end-of-month clamping, the label readings for a full date and for a month, the conservative first-of-month reading for Clock C, the level bands, the ratio and expected ratio, the constant 0.2095, the median with an even count, the two default thresholds, the strict comparison, the whole-set flag replacing per-cell absolute flags, and keeping the manufacturer's millivolt ranges separate.

Where this specification differs or adds, and why:

1. **A single cell never raises the whole-set flag.** Read literally, "every measured cell exceeds in the same direction" is true of one cell. One cell raises `ratio-off-expected` instead, so the message can name the cell, and the wording adds the flush and the gas as causes (section 3.6).
2. **The oxygen reading is checked like the air reading.** A missing, unparseable, or non-positive oxygen reading also leaves the cell out. The brief named the air reading only.
3. **The pair must be one cell.** Both readings must carry the same cell id, or neither carries one (section 3.3). One with and one without is not a pair.
4. **An analyzed percentage above 100 is clamped to 1 and stays `analyzed`.** Analyzers commonly read a little over 100. A percentage of zero, or one that does not parse, falls back to the default.
5. **Ties between clocks** are resolved B, A, C, and `estimated` is true only when Clock C sets the date (section 1.4).
6. **Humidity is a one-sided bias, not noise.** The lead's 3% figure is right, and its direction matters: it raises every ratio. The symmetric 5% band is therefore tight on the high side and loose on the low side, where current limiting falls (section 4). Options for the owner: (a) keep it and state the limit, as this specification does; (b) add optional air temperature and humidity inputs and correct the expected ratio; (c) use a tighter threshold on the low side. Option (b) is the only one that restores sensitivity, and it needs two new fields.
7. **The 3% between-cell default is tighter than the factory band guarantees between two cells** (section 4, item 3). Kept, because it errs toward a flag.
8. **Whole-millivolt readings cannot support either threshold.** Vector L16 raises a flag from rounding alone. The specification adds the resolution measure and a note, and never suppresses a flag (section 3.7). The note appears when twice the resolution is above the between-cell threshold, because that comparison involves two rounded ratios.
9. **"No flag up to 1.0 bar" is true only for strong oxygen at sea level.** The headline scales with the analyzed fraction and the standing note covers altitude (section 5, item 2). With the default fraction it always reads 1.0. The rule in `AGENTS.md` now says the same: a lower figure when the oxygen used for the check was weaker.
10. **Nothing measured is "Not checked".** A run with no usable pair must not read as a result with no flag.
11. **The date code is limited to exactly 8 digits**, the only confirmed shape, and the decade ambiguity is stated as unsafe in direction (section 2).
12. **No limit on the time between the two readings.** An Assembly run can sit for hours between its air step and its oxygen step. Temperature changes then move all cells together, which the whole-set wording names as a cause. No cutoff is specified, because none could be sourced. The owner may want one.
13. **Deviations are compared unrounded and displayed rounded up** (section 3.7), so the number on screen and the decision always agree.

## 9. Contract requests: adopted

The first delivery asked for four changes to `src/engine/cells/types.ts`. The lead made all four. The contracts were not edited by this work.

| # | Request | Adopted as |
| --- | --- | --- |
| 1 | A diver with no registered cells got no check, because every reading, ratio, and flag needed a cell id. | `CellReading.cellId` and `CellRatio.cellId` are optional. `LinearityFlag.positions` replaces `cellIds`. Readings pair when both carry the same cell id or neither carries one (section 3.3). Vectors L24 to L26. |
| 2 | No place to list cells that were not measured. | `LinearityResult.notMeasured`, in position order. |
| 3 | No place for the thresholds on a result with no flag. | `LinearityResult.thresholds`. |
| 4 | No place for the reading resolution. | `LinearityResult.resolution`: the largest value among the measured cells, infinity when it has no bound, undefined when no cell is measured. |

`describeLinearityResult` takes all of them from the result and has no options argument.

No new contract request comes from this revision. The severity of a message lives in the wording modules, not in the contracts.

## 10. Not verified

- **What a real handset shows.** The Petrel 3 DiveCAN controller manual draws its millivolt information screen with one decimal and its calibration screen with whole millivolts (section 3.7). Those are example screens in a manual. No real unit was looked at, the first generation unit's controller manual was not read, and what a HUD-side display shows for cell 3H is not known. If a unit shows whole millivolts everywhere, the between-cell threshold cannot do its job on that unit and the coarse-readings note appears on every run.
- **Whether the controller records whole millivolts in a calibration history.** The lead's review says so. The text of the controller manual read for this work shows the calibration screen with whole millivolts and has no passage on a calibration history, so that point is not repeated in section 3.7.
- **The sign of the factory band.** The text extract of the appendix shows the 3% band with a damaged symbol. It is read here as plus or minus 3%.
- **The date code** beyond the single 2009 example.
- **The likelihood order of causes** in the flag wording.
- **The size of real effects** other than humidity: flush completeness, head pressure during the flush, and temperature change between readings were not measured or sourced. Section 7.3 depends only on their direction.
- **The 0.05 absolute threshold** has no published basis.
- **The factor of two in section 3.7, item 6,** is a bound from the arithmetic, not a measurement: it assumes the cell's ratio and the median are rounded in opposite directions by the full amount.

## 11. In-water comparison from a dive log

**Status:** added for web v1.1 by the lead. Not yet reviewed by the safety designer or the second-model wording review that AGENTS.md requires for cell math and alert wording, and not yet proofread by the owner. The wording is pinned as alert wording version 3 (`src/engine/alertWording.ts`).

### 11.1 What is read

A CSV file the diver exports from their controller's software and opens on Status. It is read on the device by `src/engine/cells/diveLog.ts` and nothing from it is stored. The app recognizes a header row within the first 60 rows that names a time column (time, elapsed, run time, dive time, seconds) and at least two cell columns ("sensor", "cell", "PPO2", or "mV" with a number from 1 to 3, and a unit of PPO2 or millivolts). A header naming another pressure unit (Pa, kPa, hPa, MPa, mbar, psi, atm, ata, mmHg, inHg, Torr, cmH2O, msw, fsw) is not taken as bar; a PPO2 header that does not name bar is read only after the diver confirms the unit; and a negative PPO2 (often -1 for a missing sensor) is read as missing. When a header has both, the PPO2 columns are used. The separator (comma, semicolon, or tab) is the one under which such a header is found, or else the one that splits the most rows evenly into numbers, so a semicolon file with decimal commas reads correctly. Each cell keeps the number its header gives it, so a log with cells 1 and 3 names cell 3. When nothing is recognized, the diver picks the columns and must choose the unit before anything is compared, and again after changing the header row or a cell column; a column used for two cells, or for a cell and the time, is refused, because it would count one sensor twice. Time is read as seconds, milliseconds (a header naming ms), minutes, or a clock reading (m:ss or h:mm:ss, fractions of a second kept; a plain number in a clock column is left out as unreadable), and samples are moved to start at zero. When neither the time header (naming seconds, milliseconds, or minutes) nor the times themselves (all clock readings) state the unit, the diver chooses it before anything is compared. A time column picked by hand takes the unit its header or times state; one that states none asks again, because a bare "Time" over plain numbers could count seconds or minutes. A row with no readable time is left out and counted, and the sample after it does not continue the one before. An empty row (a blank line or a row of empty cells) is treated the same way between samples; one before the first sample or after the last is ignored. A missing cell value stays missing. A log with any row earlier in time than the row before is neither charted nor compared, and the screen says how many such rows it found.

The column names of each controller's export were not verified against a real file for this work (section 11.5).

### 11.2 The rule

For each sample with three or more cell readings in bar, the median of the readings is taken, and a cell is apart when its reading differs from the median by more than the threshold, in bar. A difference of exactly the threshold is not more than it: the comparison allows for floating-point rounding (1e-9 bar). Separately, every pair of readings present is tracked: two cells disagree when they differ from each other by more than the threshold, whatever the number of readings. A pair's disagreement is reported only where no apart stretch of either cell covers its whole time, and then names no culprit. A reading that drops out or returns therefore never breaks a disagreement the other two still show. A measured difference is shown rounded up to two decimals, so it never reads as the threshold itself. A stretch is a run of consecutive samples in which the same cell (or the same two cells) stays apart. It ends at the first sample in which it is not, or which lacks that cell, and at any gap in the log: rows left out, or more than 60 seconds between two samples (with the same 1e-9 rounding allowance, so exactly 60 seconds is not a gap). An unobserved interval is never counted as time apart. The comparison counts its gaps and names them in the summary, and a comparison with no flag but any gap is a caution, because a cell apart only across a gap would not be flagged. When no part of the log without a gap lasts the minimum time, the summary says no stretch could be long enough to flag, and the result is a caution. A stretch counts only when the time from its first sample to its last is at least the minimum time. Samples with fewer than two readings are counted as not compared. Each mapped cell's readings are counted too: a cell missing from some samples is named with how many samples held it, and a comparison with no flag is then a caution.

The median is used, not the mean, so one cell far off does not pull the reference toward itself. This mirrors the surface check's between-cell comparison (section 3.5) in shape only; no threshold is shared.

### 11.3 Thresholds

| Threshold | Default | Bounds | Basis |
| --- | --- | --- | --- |
| PPO2 apart by more than | 0.20 bar | 0.05 to 1 bar, at most two decimal places | None published. This app's starting point, pending an expert's view. For comparison, a Shearwater controller votes a sensor out when it is not within 20% of either other sensor, at each moment. |
| For at least | 600 seconds (ten minutes) | 5 to 3,600 seconds | None published. Set by the owner: cells can briefly differ by more than the PPO2 limit in normal diving, so only a lasting difference is flagged. |

Both are inputs on the screen for one comparison and are not saved; opening another file starts again from the defaults. A value outside the bounds stops the comparison until it is corrected; no default stands in for it. A millivolt log, which is never compared, is still charted. The screen says the defaults are this app's starting point, not a published limit, and every flag carries the threshold that raised it. The owner set the ten-minute default; the PPO2 difference default awaits an expert's view.

### 11.4 Millivolt logs

A log of millivolts is charted and never compared. Each cell's millivolts in the same gas differ by the cell's own output, so a gap between the lines does not show a cell apart. The screen says so, in the caution treatment, and names a PPO2 log as what can be compared.

### 11.5 Wording, severity, and limits

`src/engine/cells/divergenceMessages.ts` follows section 7: a flag's headline starts "Possible", its detail gives the span in minutes and seconds into the dive, the largest difference, and the threshold; its causes are listed under `CAUSES_TITLE`; its action ends with the replacement rule. A flag is an alert. A comparison with no flag reads "No cell apart by more than 0.20 bar for 600 seconds or longer" (with the thresholds used) and is a note. When gaps, rows left out without a readable time (at the edges of the log too), samples with fewer than two readings, or a cell missing from some samples left part of the log unchecked, the headline adds "in the parts of the log that could be compared" and the result is a caution. When no part of the log without a gap lasts the minimum time, the headline reads "Nothing could be flagged: no part of the log without a gap lasts 600 seconds" instead, also a caution. It is never called good. Every comparison carries two notes: that cells that agree can be wrong together and that the comparison cannot rule out a current-limited cell, and that the file was not saved.

Not verified: the column names in real exports from the Petrel 3, the NERD 2, or desktop and phone log software; the order of causes; and any basis for the two defaults.
