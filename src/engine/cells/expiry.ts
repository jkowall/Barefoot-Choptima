/**
 * Cell expiry (documentation/cells.md section 1): three clocks, the earliest wins, and a level
 * from the days left. `today` is the diver's local calendar date, passed in by the caller.
 */
import { addMonths, daysBetween, firstOfMonthAfter, formatYmd, parseCalendarDate, parseYearMonth } from "./dates";
import type { Ymd } from "./dates";
import type { CalendarDate, CellExpiry, CellRecord, ExpiryClock, ExpiryLevel } from "./types";

export type ExpiryInput = Pick<CellRecord, "unpackagedOn" | "doNotUseAfter" | "manufactureMonth">;

/**
 * Clock B: the cell is due on the printed "Do not use after" date itself, and a month-only label
 * on the first day of that month. Both manuals say the sensor is discarded once that date is
 * reached (Oxygen Sensor Care), so the printed date is read as the first day the cell may not be
 * used. The first day of a printed month is the earliest day the label could mean, as for Clock C.
 */
function labelExpiry(value: string | undefined): Ymd | undefined {
  if (value === undefined) return undefined;
  const date = parseCalendarDate(value);
  if (date !== undefined) return date;
  const month = parseYearMonth(value);
  return month === undefined ? undefined : firstOfMonthAfter(month.year, month.month, 0);
}

/** 1.4: the expiry date, the clock that set it, whether it is estimated, and what is missing. */
export function cellExpiry(record: ExpiryInput): CellExpiry {
  const unpackaged = record.unpackagedOn === undefined ? undefined : parseCalendarDate(record.unpackagedOn);
  const label = labelExpiry(record.doNotUseAfter);
  const manufacture = record.manufactureMonth === undefined ? undefined : parseYearMonth(record.manufactureMonth);

  // Candidates in precedence order (1.4.4: B, then A, then C); the first earliest one wins.
  const candidates: { readonly clock: ExpiryClock; readonly date: Ymd }[] = [];
  if (label !== undefined) candidates.push({ clock: "label-do-not-use-after", date: label });
  if (unpackaged !== undefined) candidates.push({ clock: "unpackaged-12-months", date: addMonths(unpackaged, 12) });
  // 1.4.3: Clock C is never used when the label is entered.
  if (manufacture !== undefined && label === undefined) {
    candidates.push({ clock: "manufacture-16-months", date: firstOfMonthAfter(manufacture.year, manufacture.month, 16) });
  }

  let winner: (typeof candidates)[number] | undefined;
  for (const candidate of candidates) {
    if (winner === undefined || daysBetween(winner.date, candidate.date) < 0) winner = candidate;
  }

  const missing: ("unpackagedOn" | "doNotUseAfter" | "manufactureMonth")[] = [];
  if (unpackaged === undefined) missing.push("unpackagedOn");
  if (label === undefined) missing.push("doNotUseAfter");
  if (manufacture === undefined && label === undefined) missing.push("manufactureMonth");

  if (winner === undefined) return { estimated: false, missing };
  return { expiresOn: formatYmd(winner.date), clock: winner.clock, estimated: winner.clock === "manufacture-16-months", missing };
}

/** The days from `today` to the expiry date, or undefined when either date is unknown. */
export function daysLeft(expiry: CellExpiry, today: CalendarDate): number | undefined {
  const expires = expiry.expiresOn === undefined ? undefined : parseCalendarDate(expiry.expiresOn);
  const now = parseCalendarDate(today);
  return expires === undefined || now === undefined ? undefined : daysBetween(now, expires);
}

/** 1.5: the expiry level. No known date, or an unreadable `today`, is `unknown`. */
export function expiryLevel(expiry: CellExpiry, today: CalendarDate): ExpiryLevel {
  const left = daysLeft(expiry, today);
  if (left === undefined) return "unknown";
  if (left <= 0) return "expired";
  if (left <= 7) return "within-7-days";
  if (left <= 30) return "within-30-days";
  if (left <= 60) return "within-60-days";
  return "none";
}
