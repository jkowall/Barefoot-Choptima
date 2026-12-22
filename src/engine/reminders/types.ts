/**
 * Maintenance reminder contracts (documentation/reminders.md). A reminder is the diver's own: its
 * name, its interval, and when the job was last done are all typed by the diver. The app supplies
 * no interval, so it states no maintenance schedule of its own. Nothing here imports React or
 * storage, and nothing reads a clock: `today` is the diver's local calendar date, passed in.
 */
import type { CalendarDate } from "../cells/types";
import type { FieldStamps, Hlc } from "../types";

export type IntervalUnit = "days" | "months";

export interface ReminderInterval {
  /** A whole number from REMINDER_INTERVAL_MIN to REMINDER_INTERVAL_MAX. */
  readonly count: number;
  readonly unit: IntervalUnit;
}

/** One maintenance reminder. Last write wins, field by field, like a cell record. */
export interface ReminderRecord {
  /** UUIDv7. */
  readonly id: string;
  /** The diver's name for the job. Trimmed, 1 to REMINDER_TITLE_MAX_LENGTH characters. */
  readonly title: string;
  readonly interval: ReminderInterval;
  /** When the job was last done, as the diver records it. Absent until the diver enters one. */
  readonly lastDoneOn?: CalendarDate;
  /** How many days before the due date the reminder shows on Today: 0 to REMINDER_NOTICE_MAX_DAYS. */
  readonly noticeDays: number;
  readonly notes: string;
  readonly updated: Hlc;
  /** Tombstone. A deleted reminder stays stored, with its text emptied, so the deletion can sync. */
  readonly deleted: boolean;
  readonly fieldStamps?: FieldStamps;
}

export const REMINDER_TITLE_MAX_LENGTH = 80;
export const REMINDER_NOTES_MAX_LENGTH = 2000;
export const REMINDER_INTERVAL_MIN = 1;
export const REMINDER_INTERVAL_MAX = 999;
export const REMINDER_NOTICE_MAX_DAYS = 365;
/** The notice a new reminder's form starts with. An app default for when to show it, not a maintenance interval. */
export const DEFAULT_REMINDER_NOTICE_DAYS = 14;

/**
 * Where a reminder stands on `today`:
 * - `no-date`: no last-done date, so no due date can be worked out.
 * - `scheduled`: due later than the days of notice it gives.
 * - `due-soon`: within those days of notice, not yet due.
 * - `due`: the due date is today or has passed.
 */
export type ReminderLevel = "no-date" | "scheduled" | "due-soon" | "due";

export interface ReminderStatus {
  readonly level: ReminderLevel;
  /** The due date: the last-done date plus the interval. Absent with `no-date`. */
  readonly dueOn?: CalendarDate;
  /** Days from `today` to `dueOn`: negative once past. Absent with `no-date` or an unreadable `today`. */
  readonly daysLeft?: number;
}

/** Cell order lead time bounds, in days. */
export const CELL_ORDER_LEAD_MIN_DAYS = 1;
export const CELL_ORDER_LEAD_MAX_DAYS = 365;
