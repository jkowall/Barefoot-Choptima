# Cell specification

This document specifies the cell math: when a cell counts as expired, what a serial number suggests about its age, and what the surface linearity check computes from the readings a checklist already collects. It is written to be implemented and tested as it stands. The words shown to the diver are in `src/engine/cells/messages.ts`; the contracts are in `src/engine/cells/types.ts`.

**Status:** specification for phase 1, written by the safety designer from the lead's math. Section 8 lists where this specification differs from the lead's brief. Section 9 lists contract changes it asks for. Section 10 lists what could not be verified. Every threshold and every sentence a diver reads needs the owner's proofread before release.

**Sources.** Facts about the sensors come from the manufacturer's user manuals, including the sensor maker's appendix at the end of each:

- [O2ptima CM user manual, first generation, Rev D, August 2022](https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf)
- [O2ptima CM user manual, second generation](https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf)

Those documents are authoritative. This document restates the facts it needs in its own words and never quotes them.

## 1. Expiry

### 1.1 What the manufacturer states

- The cells are Analytical Industries cells. The label carries two dates counted from manufacture: sell by, at 4 months, and do not use after, at 16 months.
- A cell past the do-not-use-after date on its label is discarded, whatever its time in service and however it appears to behave.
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
| B | `doNotUseAfter` is entered | A full date: the next day. A month: the first day of the following month. | `label-do-not-use-after` |
| C | `manufactureMonth` is entered and `doNotUseAfter` is not | The first day of the month 16 months after `manufactureMonth` | `manufacture-16-months` |

1. Clock A counts the anniversary itself as expired. A cell unpackaged on March 10 counts as expired from March 10 of the next year. This is early by at most one day, on the cautious side.
2. Clock B reads the label as the last day or the last month the cell may be used.
3. Clock C stands in for a label that was not entered. It takes the earliest day the label month could mean, so it expires up to one month before the label would. It is never used when the label is entered, because the label is the authority.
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
| E4 | | 2026-05 | | 2026-06-01 | label-do-not-use-after | false | unpackagedOn |
| E5 | | 2026-05-15 | | 2026-05-16 | label-do-not-use-after | false | unpackagedOn |
| E6 | | 2026-12-31 | | 2027-01-01 | label-do-not-use-after | false | unpackagedOn |
| E7 | | 2026-12 | | 2027-01-01 | label-do-not-use-after | false | unpackagedOn |
| E8 | | 2028-02-29 | | 2028-03-01 | label-do-not-use-after | false | unpackagedOn |
| E9 | | | 2025-01 | 2026-05-01 | manufacture-16-months | true | unpackagedOn, doNotUseAfter |
| E10 | | | 2025-09 | 2027-01-01 | manufacture-16-months | true | unpackagedOn, doNotUseAfter |
| E11 | 2025-03-10 | 2026-05 | 2025-01 | 2026-03-10 | unpackaged-12-months | false | none |
| E12 | 2025-09-20 | 2026-05 | | 2026-06-01 | label-do-not-use-after | false | none |
| E13 | 2025-06-01 | 2026-05 | | 2026-06-01 | label-do-not-use-after (tie, B before A) | false | none |
| E14 | 2025-03-10 | | 2025-01 | 2026-03-10 | unpackaged-12-months | false | doNotUseAfter |
| E15 | 2025-08-01 | | 2025-01 | 2026-05-01 | manufacture-16-months | true | doNotUseAfter |
| E16 | 2025-05-01 | | 2025-01 | 2026-05-01 | unpackaged-12-months (tie, A before C) | false | doNotUseAfter |
| E17 | | 2026-05 | 2025-01 | 2026-06-01 | label-do-not-use-after (Clock C not used) | false | unpackagedOn |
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

- The cell readings of one run: for each position, at most one reading in air and one in oxygen (the values in the standing completions of the steps that hold `cell-mv` fields). Each reading carries the string as typed, the parsed millivolts, and the id of the cell that sat in that position when the step was completed.
- The analyzed oxygen percentage from the same run, as typed: the value recorded under the role `oxygen-o2-percent`, when the run has one. Assembly has it (official step 3). Survival and the other lists do not.
- The two thresholds (section 4).

Readings from different runs are never paired.

### 3.3 Which cells are measured

Positions are taken in the order 1, 2, 3C, 3H. A position is **measured** when all of these hold:

1. it has an air reading and an oxygen reading in the run;
2. both parse as numbers under `documentation/engine.md` rule 6.2;
3. both are above zero;
4. both carry the same cell id.

Otherwise the position is **not measured**. It takes no part in any check, and the result screen lists it as not measured. Nothing is ever divided by a value that is not above zero.

Rule 4 covers a cell that was swapped between the two steps: the two readings then belong to different cells and are not a pair.

`n` is the number of measured cells.

### 3.4 Ratio and expected ratio

1. For each measured cell, `ratio = millivolts in oxygen / millivolts in air`, from the parsed numbers, with no rounding.
2. The oxygen fraction: parse the analyzed percentage. When it parses and is above zero, the fraction is `min(percentage, 100) / 100` with origin `analyzed`. Otherwise the fraction is 1 with origin `default`. An analyzer that reads slightly over 100 is clamped to 1 and stays `analyzed`.
3. `expectedRatio = fraction / 0.2095`. The constant 0.2095 is the oxygen fraction of dry air. With the default fraction the expected ratio is 4.773270.
4. `medianRatio` is the median of the measured ratios when `n` is 2 or more. With an even count it is the mean of the two middle values, so with two cells it is their mean. With fewer than two cells it is undefined.
5. `betweenCellsChecked` is true when `n` is 3 or more.

### 3.5 Between-cell check (primary)

This check compares the cells with each other. Flush quality, gas purity, humidity, and temperature move every cell together, so they largely cancel here.

- **`n` of 3 or more.** For each measured cell, `deviation = |ratio - medianRatio| / medianRatio`. When `deviation > thresholds.betweenCells`, raise `ratio-outlier` for that cell, with `direction` `low` when its ratio is below the median and `high` when it is above.
- **`n` of exactly 2.** `deviation = |ratio1 - ratio2| / medianRatio`. When `deviation > thresholds.betweenCells`, raise one `cells-disagree` flag naming both cells, with no direction. Two cells cannot show which one is off. The full difference is used, so this is twice as strict as each cell's distance from their mean.
- **`n` below 2.** No between-cell check.

### 3.6 Absolute check (secondary)

This check compares each cell with the expected ratio. It is the only check that can see every cell being off together, and it is the one that flush quality, gas purity, and humidity disturb.

For each measured cell, `deviation = |ratio - expectedRatio| / expectedRatio`, with `direction` `low` when the ratio is below the expected ratio and `high` when it is above. A cell **exceeds** when `deviation > thresholds.absolute`.

- **Whole-set flag.** When `n` is 2 or more, every measured cell exceeds, and all are in the same direction: raise one `all-cells-off-expected` flag and no per-cell absolute flags. Its `cellIds` is empty, its `direction` is the shared direction, and its `deviation` is `|medianRatio - expectedRatio| / expectedRatio`.
- **Per-cell flags.** In every other case, raise `ratio-off-expected` for each cell that exceeds, with that cell's deviation and direction. This includes a single measured cell, and cells that exceed in opposite directions.

The two checks are independent. One cell can carry both a `ratio-outlier` and a `ratio-off-expected` flag, and a whole-set flag can stand beside a `ratio-outlier`.

### 3.7 Comparison, order, and resolution

1. Comparisons are strict: a deviation equal to its threshold raises no flag. Deviations are compared without rounding, and a flag carries the unrounded deviation.
2. On screen a flagged deviation is rounded **up** to a tenth of a percent, so a flagged value never displays as equal to or below its threshold (`formatDeviation` in `messages.ts`).
3. `flags` is ordered: the whole-set flag first; then between-cell flags in position order; then per-cell absolute flags in position order.
4. `ratios` is in position order and holds measured cells only.
5. **Reading resolution.** A reading typed with `k` decimals is known to within half a unit of its last digit: `h = 0.5 * 10^(-k)` millivolts. For one cell, rounding alone can move the ratio by up to `resolution = (1 + h_oxygen / oxygen) / (1 - h_air / air) - 1`, or without bound when `h_air` is not below the air reading. The run's resolution is the largest value among its measured cells. Readings in whole millivolts give about 0.057 (5.7%), which is larger than the between-cell threshold. Readings in tenths give about 0.005.
6. Resolution never changes a flag. A flag raised from coarse readings stands, because hiding it would be the unsafe choice. When the resolution is larger than `thresholds.betweenCells`, the result screen adds the note from `messages.ts` saying that rounding alone can raise or hide a flag.

### 3.8 The band on a ratio chart

For a run, the band runs from `expectedRatio * (1 - thresholds.absolute)` to `expectedRatio * (1 + thresholds.absolute)`. With the defaults and 100% oxygen that is 4.534606 to 5.011933. A chart over many runs draws the band for 100% oxygen and marks any point whose run used a lower analyzed fraction, because that point's own band sits lower by the same factor. The caption comes from `describeRatioBand` in `messages.ts`.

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

1. **Nothing above the oxygen reading.** The check covers about 0.21 to 1.0 bar at sea level. Current limiting typically appears above that, at the partial pressures a dive runs at. A result with no flag reads "No flag up to 1.0 bar" and means only that.
2. **Less at altitude or with weak oxygen.** The upper point is the oxygen fraction times ambient pressure. With 70% oxygen it is about 0.7 bar at sea level. The headline scales with the analyzed fraction (`checkReachBar` in `messages.ts`): 95% and above reads 1.0, and lower fractions round down. Ambient pressure is not recorded, so altitude is covered only by the standing note.
3. **Cells that fail together.** Median voting assumes most cells are right. When two of three cells are limited by the same amount, the remaining cell is the one that stands out (vector L22). Only the absolute check can see this, and humidity can hide it from that check too. Cells of the same age and batch are the likely case.
4. **A single reading is a snapshot.** The check says nothing about how fast a cell responds, how it behaves warm or cold, or how it will behave later in the day.
5. **Measurement quality.** An incomplete flush, oxygen below the recorded percentage, pressure in the head during the flush, moisture on a cell face, a reading taken before it settled, a change in temperature between the two readings, and a typing error all move the result. The flag wording lists them as causes.
6. **Coarse readings.** Whole-millivolt readings cannot support a 3% comparison (section 3.7).
7. **The manufacturer's millivolt ranges are a separate matter.** The official list gives a range for the air reading and one for the oxygen reading. Those are `expected` ranges on the checklist fields and are flagged by the run engine. They are not part of this math, and a reading inside both ranges can still raise a flag here.
8. **No verdict.** No result of this check says a cell is fit to dive. The manufacturer's rule stands: a suspect cell is replaced before diving.

## 6. Test vectors: linearity

Default thresholds (0.03 and 0.05) unless stated. Cell ids are `c1`, `c2`, `c3`, `c4` at positions 1, 2, 3C, 3H. Values are rounded to 6 decimals here; compare computed values to within 0.000001.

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

Expected flags, in order. Each entry is kind, cell ids, direction, deviation, threshold:

| Id | Flags |
| --- | --- |
| L1 | none |
| L2 | `ratio-outlier`, [c2], low, 0.048557, 0.03 |
| L3 | `all-cells-off-expected`, [], low, 0.068473, 0.05 |
| L4 | `cells-disagree`, [c1, c2], no direction, 0.050308, 0.03 |
| L5 | none |
| L6 | none (each cell is about 0.015 high against expected) |
| L7 | `ratio-outlier`, [c2], low, 0.060983, 0.03; then `ratio-off-expected`, [c2], low, 0.060801, 0.05 |
| L8 | `all-cells-off-expected`, [], high, 0.077716, 0.05; then `ratio-outlier`, [c3], high, 0.058171, 0.03 |
| L9 | none |
| L10 | none |
| L11 | `ratio-off-expected`, [c1], low, 0.064732, 0.05 |
| L12 | `all-cells-off-expected`, [], low, 0.068188, 0.05 |
| L13 | `ratio-outlier`, [c1], high, 0.060952, 0.03; `ratio-outlier`, [c2], low, 0.060952, 0.03; `ratio-off-expected`, [c1], high, 0.060832, 0.05; `ratio-off-expected`, [c2], low, 0.061059, 0.05 |
| L14 | none (cell 3C deviates 0.029905 from the median) |
| L15 | `ratio-outlier`, [c3], low, 0.030095, 0.03 |
| L16 | `ratio-outlier`, [c2], low, 0.049383, 0.03 (raised by rounding alone: see the resolution) |
| L17 | none |
| L18 | none. The screen reads "Not checked", never "No flag". |
| L19 | none |
| L20 | none. The headline reads "No flag up to 0.7 bar". |
| L21 | none (0.048557 is not above 0.05) |
| L22 | `ratio-outlier`, [c3], high, 0.062934, 0.03; `ratio-off-expected`, [c1], low, 0.059121, 0.05; `ratio-off-expected`, [c2], low, 0.059025, 0.05 |
| L23 | none |

Resolution examples (section 3.7), air / oxygen as typed: `11` / `54` gives 0.057319; `11.2` / `53.5` gives 0.005423; `11.20` / `53.50` gives 0.000540; `12` / `56.3` gives 0.044405; `0.4` / `53.5` gives 0.143925.

## 7. Wording

`src/engine/cells/messages.ts` turns these results into words, and its tests pin them. The rules, from `AGENTS.md`:

- A flag says "possible", lists likely causes with the most likely first, shows its threshold, and repeats that a suspect cell is replaced before diving.
- A result with no flag reads "No flag up to 1.0 bar". With nothing measured it reads "Not checked".
- The standing note, shown with every result and beside every cell chart, says that surface readings cannot rule out a current-limited cell.
- No string calls a cell or a result good, passed, or OK.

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

## 8. Review of the lead's math

Agreed as written: the three clocks, end-of-month clamping, the label readings for a full date and for a month, the conservative first-of-month reading for Clock C, the level bands, the ratio and expected ratio, the constant 0.2095, the median with an even count, the two default thresholds, the strict comparison, the whole-set flag replacing per-cell absolute flags, and keeping the manufacturer's millivolt ranges separate.

Where this specification differs or adds, and why:

1. **A single cell never raises the whole-set flag.** Read literally, "every measured cell exceeds in the same direction" is true of one cell. One cell raises `ratio-off-expected` instead, so the message can name the cell, and the wording adds the flush and the gas as causes (section 3.6).
2. **The oxygen reading is checked like the air reading.** A missing, unparseable, or non-positive oxygen reading also leaves the cell out. The brief named the air reading only.
3. **The pair must be one cell.** Both readings must carry the same cell id (section 3.3).
4. **An analyzed percentage above 100 is clamped to 1 and stays `analyzed`.** Analyzers commonly read a little over 100. A percentage of zero, or one that does not parse, falls back to the default.
5. **Ties between clocks** are resolved B, A, C, and `estimated` is true only when Clock C sets the date (section 1.4).
6. **Humidity is a one-sided bias, not noise.** The lead's 3% figure is right, and its direction matters: it raises every ratio. The symmetric 5% band is therefore tight on the high side and loose on the low side, where current limiting falls (section 4). Options for the owner: (a) keep it and state the limit, as this specification does; (b) add optional air temperature and humidity inputs and correct the expected ratio; (c) use a tighter threshold on the low side. Option (b) is the only one that restores sensitivity, and it needs two new fields.
7. **The 3% between-cell default is tighter than the factory band guarantees between two cells** (section 4, item 3). Kept, because it errs toward a flag.
8. **Whole-millivolt readings cannot support either threshold.** Vector L16 raises a flag from rounding alone. The specification adds the resolution measure and a note, and never suppresses a flag (section 3.7).
9. **"No flag up to 1.0 bar" is true only for strong oxygen at sea level.** The headline scales with the analyzed fraction and the standing note covers altitude (section 5, item 2). With the default fraction it always reads 1.0.
10. **Nothing measured is "Not checked".** A run with no usable pair must not read as a result with no flag.
11. **The date code is limited to exactly 8 digits**, the only confirmed shape, and the decade ambiguity is stated as unsafe in direction (section 2).
12. **No limit on the time between the two readings.** An Assembly run can sit for hours between its air step and its oxygen step. Temperature changes then move all cells together, which the whole-set wording names as a cause. No cutoff is specified, because none could be sourced. The owner may want one.
13. **Deviations are compared unrounded and displayed rounded up** (section 3.7), so the number on screen and the decision always agree.

## 9. Contract requests

Changes to `src/engine/cells/types.ts` that this specification needs. None was made; the contracts were not edited.

1. **Cells with no inventory record cannot be checked.** `CellReading.cellId`, `CellRatio.cellId`, and `LinearityFlag.cellIds` are required, but the run engine records a cell id only when a cell is registered in that position (`documentation/engine.md` rule 5.5), and the app brief says the checklists work with no cells entered. As the contract stands, a diver who has not registered cells gets no linearity check at all. Requested: make `cellId` optional on `CellReading` and `CellRatio`, add `readonly positions: readonly CellPosition[]` to `LinearityFlag`, and pair readings by position when neither carries a cell id. The math in section 3 is written per position and does not change.
2. **No place to list cells that were not measured.** Requested: `readonly notMeasured: readonly CellPosition[]` on `LinearityResult`. Until then the caller derives it (every position with a `cell-mv` field value in the run that has no entry in `ratios`) and passes it to `describeLinearityResult`.
3. **No place for the thresholds on a result with no flag.** Requested: `readonly thresholds: LinearityThresholds` on `LinearityResult`. Until then the caller passes them to `describeLinearityResult`.
4. **No place for the reading resolution.** Requested: `readonly resolution?: number` on `LinearityResult` (section 3.7). Until then it is a separate pure function and an option to `describeLinearityResult`.

## 10. Not verified

- **How many decimals the handset shows for millivolts.** If the controller shows whole millivolts only, section 3.7 applies to every run and the between-cell threshold cannot do its job. This needs a look at the real unit.
- **The sign of the factory band.** The text extract of the appendix shows the 3% band with a damaged symbol. It is read here as plus or minus 3%.
- **The date code** beyond the single 2009 example.
- **The likelihood order of causes** in the flag wording.
- **The size of real effects** other than humidity: flush completeness, head pressure during the flush, and temperature change between readings were not measured or sourced.
- **The 0.05 absolute threshold** has no published basis.
