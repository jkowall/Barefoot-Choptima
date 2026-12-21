/**
 * The "Add to calendar" file (documentation/reminders.md): an iCalendar document (RFC 5545) of
 * all-day events. Pure: the caller passes the events and the instant the file is written. The
 * events come from the same due-date functions Today uses, so the file never disagrees with it.
 */
import { formatYmd, parseCalendarDate } from "../cells/dates";
import type { CalendarDate } from "../cells/types";
import type { Instant } from "../types";
import { addDays } from "./due";

export interface CalendarEvent {
  /** Stable across exports, so a calendar that updates by UID replaces the event instead of adding one. */
  readonly uid: string;
  readonly date: CalendarDate;
  readonly summary: string;
  readonly description: string;
}

/** The domain part of every UID: the app's own, so a UID never collides with another app's. */
export const CALENDAR_UID_DOMAIN = "choptima.barefootdive.app";

/** RFC 5545 3.3.11: backslash, semicolon, comma, and line breaks are escaped in text. */
export function escapeText(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");
}

/** RFC 5545 3.1: lines longer than 75 octets are folded, never inside a UTF-8 sequence. */
export function foldLine(line: string): string {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = "";
  let octets = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    // The first line holds 75 octets; each continuation starts with a space, so it holds 74 more.
    const limit = parts.length === 0 ? 75 : 74;
    if (octets + size > limit) {
      parts.push(current);
      current = "";
      octets = 0;
    }
    current += char;
    octets += size;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

const compact = (date: CalendarDate): string => date.replace(/-/g, "");

/** `2026-12-21T12:34:56.789Z` as an iCalendar UTC date-time, `20261221T123456Z`. */
function stamp(at: Instant): string {
  return at.replace(/[-:]/g, "").replace(/\.\d+/, "");
}

/**
 * The whole calendar file. Events with an unreadable date are left out. Each event carries a display
 * alarm at 09:00 on its day, which a calendar may ignore or let the diver change.
 */
export function buildCalendar(events: readonly CalendarEvent[], at: Instant, name: string): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Barefoot Choptima//Reminders//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(name)}`,
  ];
  for (const event of events) {
    const date = parseCalendarDate(event.date);
    if (date === undefined) continue;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${event.uid}`,
      `DTSTAMP:${stamp(at)}`,
      `DTSTART;VALUE=DATE:${compact(event.date)}`,
      `DTEND;VALUE=DATE:${compact(formatYmd(addDays(date, 1)))}`,
      `SUMMARY:${escapeText(event.summary)}`,
      `DESCRIPTION:${escapeText(event.description)}`,
      "TRANSP:TRANSPARENT",
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeText(event.summary)}`,
      "TRIGGER:PT9H",
      "END:VALARM",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return `${lines.map(foldLine).join("\r\n")}\r\n`;
}
