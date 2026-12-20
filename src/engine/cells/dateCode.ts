/**
 * The serial date code (documentation/cells.md section 2). The result is only a suggestion for the
 * manufacture month: the diver confirms it against the label, and it never overrides a typed value.
 */
import { formatYearMonth, parseCalendarDate } from "./dates";
import type { CalendarDate, YearMonth } from "./types";

const SERIAL_PATTERN = /^[0-9]{8}$/;

/** 2.2: the suggested manufacture month for a serial, or undefined when the rule gives none. */
export function suggestManufactureMonth(serial: string, today: CalendarDate): YearMonth | undefined {
  const trimmed = serial.trim();
  const now = parseCalendarDate(today);
  if (!SERIAL_PATTERN.test(trimmed) || now === undefined) return undefined;
  const digit = Number(trimmed.slice(0, 1));
  const month = Number(trimmed.slice(1, 3));
  if (month < 1 || month > 12) return undefined;
  let year = now.year - ((((now.year - digit) % 10) + 10) % 10);
  if (year === now.year && month > now.month) year -= 10;
  return formatYearMonth(year, month);
}
