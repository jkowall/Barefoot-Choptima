/**
 * Display formatting for times and durations. Never used on a recorded value: readings are shown
 * as the stored string (engine.md 6.1).
 */

/** A duration in whole units, largest first: "45 s", "12 min", "2 h 41 min", "3 d 4 h". */
export function formatSpan(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  if (seconds < 60) return `${String(seconds)} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${String(minutes)} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) {
    const rest = minutes % 60;
    return rest === 0 ? `${String(hours)} h` : `${String(hours)} h ${String(rest)} min`;
  }
  const days = Math.floor(hours / 24);
  const restHours = hours % 24;
  return restHours === 0 ? `${String(days)} d` : `${String(days)} d ${String(restHours)} h`;
}

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
const dateTimeFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

/** "09:14" in local time; the instant as stored when it cannot be read. */
export function formatTime(instant: string): string {
  const ms = Date.parse(instant);
  return Number.isNaN(ms) ? instant : timeFormat.format(ms);
}

/** "Dec 19, 09:14" in local time. */
export function formatDateTime(instant: string): string {
  const ms = Date.parse(instant);
  return Number.isNaN(ms) ? instant : dateTimeFormat.format(ms);
}

const shortTimeFormat = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const dayFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

/** The time of an instant on the local day of `nowMs`, and the date of one on another day. */
export function formatTimeOrDay(instant: string, nowMs: number): string {
  const ms = Date.parse(instant);
  if (Number.isNaN(ms)) return instant;
  return localCalendarDate(ms) === localCalendarDate(nowMs) ? shortTimeFormat.format(ms) : dayFormat.format(ms);
}

const weekdayFormat = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });
const weekdayYearFormat = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });

/** "Sat, Dec 19" in local time, with the year for a day in another year than `nowMs`. */
export function formatDay(instant: string, nowMs: number): string {
  const ms = Date.parse(instant);
  if (Number.isNaN(ms)) return instant;
  return (new Date(ms).getFullYear() === new Date(nowMs).getFullYear() ? weekdayFormat : weekdayYearFormat).format(ms);
}

/** "9:14 AM" in local time, without the leading zero, for a list of times. */
export function formatClock(instant: string): string {
  const ms = Date.parse(instant);
  return Number.isNaN(ms) ? instant : shortTimeFormat.format(ms);
}

/** A span split at its largest unit, for a figure set large: "2 h 41 min" as "2 h" and "41 min". */
export function splitSpan(totalSeconds: number): readonly [string, string] {
  const [value, unit, ...rest] = formatSpan(totalSeconds).split(" ");
  return [`${value} ${unit}`, rest.join(" ")];
}

const fullDateTimeFormat = new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

/** "Dec 19, 2026, 09:14" in local time, for a time that may be in another year. */
export function formatFullDateTime(ms: number): string {
  return Number.isFinite(ms) ? fullDateTimeFormat.format(ms) : String(ms);
}

/** "barefoot-choptima-2026-12-19.json": a file name with the local date. */
export function datedFileName(stem: string, extension: string, ms: number): string {
  return `${stem}-${localCalendarDate(ms)}.${extension}`;
}

/** Seconds between two instants, never negative; undefined when either cannot be read. */
export function secondsBetween(from: string, toMs: number): number | undefined {
  const start = Date.parse(from);
  if (Number.isNaN(start)) return undefined;
  return Math.max(0, Math.floor((toMs - start) / 1000));
}

/** The local calendar date, "YYYY-MM-DD", for cell expiry. */
export function localCalendarDate(ms: number): string {
  const date = new Date(ms);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Today's local calendar date at the moment of the call, for an action rather than a render. */
export function localCalendarDateNow(): string {
  return localCalendarDate(Date.now());
}

const calendarFormat = new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });

/** "Dec 1, 2026" for a stored calendar date "YYYY-MM-DD"; the string as stored when it is not one. */
export function formatCalendarDate(date: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
  const ms = Date.parse(`${date}T00:00:00Z`);
  return Number.isNaN(ms) ? date : calendarFormat.format(ms);
}
