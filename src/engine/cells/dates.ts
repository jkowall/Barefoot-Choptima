/**
 * Calendar arithmetic for cell dates (documentation/cells.md 1.3). Dates are calendar dates, not
 * instants: no hours, no time zones, no daylight saving. Nothing here reads a clock.
 */
import type { CalendarDate, YearMonth } from "./types";

export interface Ymd {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

const DATE_PATTERN = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/;
const MONTH_PATTERN = /^([0-9]{4})-([0-9]{2})$/;

/** 1.3.4: divisible by 4, except century years, which must be divisible by 400. */
export function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/** 1.3.1: a real `YYYY-MM-DD` date in the proleptic Gregorian calendar, or undefined. */
export function parseCalendarDate(value: string): Ymd | undefined {
  const match = DATE_PATTERN.exec(value);
  if (match === null) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return undefined;
  return { year, month, day };
}

/** 1.3.1: a `YYYY-MM` month from 01 to 12, or undefined. */
export function parseYearMonth(value: string): { readonly year: number; readonly month: number } | undefined {
  const match = MONTH_PATTERN.exec(value);
  if (match === null) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  return month >= 1 && month <= 12 ? { year, month } : undefined;
}

/**
 * 1.3.2: the day number of a date (days since 1970-01-01), for subtraction. Plain proleptic
 * Gregorian arithmetic, exact for every year from 0000 to 9999; no Date object is involved.
 */
export function dayNumber(date: Ymd): number {
  // Count years from March, so the leap day falls at the end of the counting year.
  const year = date.month <= 2 ? date.year - 1 : date.year;
  const era = Math.floor(year / 400);
  const yearOfEra = year - era * 400;
  const monthFromMarch = (date.month + 9) % 12;
  const dayOfYear = Math.floor((153 * monthFromMarch + 2) / 5) + date.day - 1;
  const dayOfEra = yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146_097 + dayOfEra - 719_468;
}

/** The number of days from one date to another (negative when `to` is earlier). */
export function daysBetween(from: Ymd, to: Ymd): number {
  return dayNumber(to) - dayNumber(from);
}

/** Adds whole months, keeping the month in 1 to 12. */
function shiftMonth(year: number, month: number, months: number): { readonly year: number; readonly month: number } {
  const index = year * 12 + (month - 1) + months;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** 1.3.3: adds months, keeping the day and clamping it to the last day of the target month. */
export function addMonths(date: Ymd, months: number): Ymd {
  const target = shiftMonth(date.year, date.month, months);
  return { ...target, day: Math.min(date.day, daysInMonth(target.year, target.month)) };
}

/** The first day of the month `months` after the given month. */
export function firstOfMonthAfter(year: number, month: number, months: number): Ymd {
  return { ...shiftMonth(year, month, months), day: 1 };
}

/** The day after a date. */
export function nextDay(date: Ymd): Ymd {
  if (date.day < daysInMonth(date.year, date.month)) return { ...date, day: date.day + 1 };
  return firstOfMonthAfter(date.year, date.month, 1);
}

const pad = (value: number, width: number): string => String(value).padStart(width, "0");

export function formatYmd(date: Ymd): CalendarDate {
  return `${pad(date.year, 4)}-${pad(date.month, 2)}-${pad(date.day, 2)}`;
}

export function formatYearMonth(year: number, month: number): YearMonth {
  return `${pad(year, 4)}-${pad(month, 2)}`;
}
