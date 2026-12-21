/**
 * What is due (documentation/reminders.md): one pure function per question, shared by Today's
 * Due panel, the Maintenance screen, and the calendar file, so the three can never disagree.
 */
import { addMonths, dayNumber, formatYmd, parseCalendarDate } from "../cells/dates";
import type { Ymd } from "../cells/dates";
import { cellExpiry, daysLeft as daysToExpiry } from "../cells/expiry";
import type { CalendarDate, CellRecord, CellStatus } from "../cells/types";
import type { ReminderInterval, ReminderRecord, ReminderStatus } from "./types";

/** The date of a day number (days since 1970-01-01): the inverse of `dayNumber`. */
export function fromDayNumber(days: number): Ymd {
  const z = days + 719_468;
  const era = Math.floor(z / 146_097);
  const dayOfEra = z - era * 146_097;
  const yearOfEra = Math.floor((dayOfEra - Math.floor(dayOfEra / 1460) + Math.floor(dayOfEra / 36_524) - Math.floor(dayOfEra / 146_096)) / 365);
  const dayOfYear = dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const monthFromMarch = Math.floor((5 * dayOfYear + 2) / 153);
  const day = dayOfYear - Math.floor((153 * monthFromMarch + 2) / 5) + 1;
  const month = monthFromMarch < 10 ? monthFromMarch + 3 : monthFromMarch - 9;
  const year = yearOfEra + era * 400 + (month <= 2 ? 1 : 0);
  return { year, month, day };
}

/** A date plus a number of days (negative goes back), by day number, so month ends and leap years are exact. */
export function addDays(date: Ymd, days: number): Ymd {
  return fromDayNumber(dayNumber(date) + days);
}

/** The date one interval after `from`. Months keep the day and clamp it to the month's last day. */
export function addInterval(from: Ymd, interval: ReminderInterval): Ymd {
  return interval.unit === "months" ? addMonths(from, interval.count) : addDays(from, interval.count);
}

/** The due date of a reminder: its last-done date plus its interval, or undefined with no readable date. */
export function reminderDueOn(reminder: Pick<ReminderRecord, "lastDoneOn" | "interval">): CalendarDate | undefined {
  const last = reminder.lastDoneOn === undefined ? undefined : parseCalendarDate(reminder.lastDoneOn);
  return last === undefined ? undefined : formatYmd(addInterval(last, reminder.interval));
}

/** Where a reminder stands on `today`. */
export function reminderStatus(reminder: Pick<ReminderRecord, "lastDoneOn" | "interval" | "noticeDays">, today: CalendarDate): ReminderStatus {
  const dueOn = reminderDueOn(reminder);
  if (dueOn === undefined) return { level: "no-date" };
  const due = parseCalendarDate(dueOn);
  const now = parseCalendarDate(today);
  if (due === undefined || now === undefined) return { level: "scheduled", dueOn };
  const left = dayNumber(due) - dayNumber(now);
  if (left <= 0) return { level: "due", dueOn, daysLeft: left };
  if (left <= reminder.noticeDays) return { level: "due-soon", dueOn, daysLeft: left };
  return { level: "scheduled", dueOn, daysLeft: left };
}

/** The reminders for Today, due first, then due soon, then with no date; soonest first, then by title. */
export function remindersToShow(reminders: readonly ReminderRecord[], today: CalendarDate): readonly { readonly reminder: ReminderRecord; readonly status: ReminderStatus }[] {
  const rank = { due: 0, "due-soon": 1, "no-date": 2, scheduled: 3 } as const;
  return reminders
    .filter((reminder) => !reminder.deleted)
    .map((reminder) => ({ reminder, status: reminderStatus(reminder, today) }))
    .filter(({ status }) => status.level !== "scheduled")
    .sort((a, b) => rank[a.status.level] - rank[b.status.level]
      || (a.status.daysLeft ?? 0) - (b.status.daysLeft ?? 0)
      || (a.reminder.title < b.reminder.title ? -1 : a.reminder.title > b.reminder.title ? 1 : 0)
      || (a.reminder.id < b.reminder.id ? -1 : 1));
}

export interface CellOrder {
  readonly cellId: string;
  /** The cell's expiry date (documentation/cells.md section 1). */
  readonly expiresOn: CalendarDate;
  /** The expiry date less the diver's lead time: the day to order a replacement by. */
  readonly orderBy: CalendarDate;
  /** Days from `today` to the expiry date. */
  readonly daysLeft: number;
}

/**
 * Cell order reminders: a cell that is not retired, has an expiry date, and is inside the diver's
 * lead time but not yet expired. An expired cell is already on Today through the expiry rules, so
 * it is not listed again here. `leadDays` undefined means the diver has not set one: nothing is due.
 */
export function cellOrderDue(
  cells: readonly { readonly record: CellRecord; readonly status: CellStatus }[],
  leadDays: number | undefined,
  today: CalendarDate,
): readonly CellOrder[] {
  if (leadDays === undefined) return [];
  const orders: CellOrder[] = [];
  for (const { record, status } of cells) {
    if (status === "retired" || record.deleted) continue;
    const order = cellOrderDate(record, leadDays);
    if (order === undefined) continue;
    const left = daysToExpiry(cellExpiry(record), today);
    if (left === undefined || left <= 0 || left > leadDays) continue;
    orders.push({ cellId: record.id, ...order, daysLeft: left });
  }
  return orders.sort((a, b) => a.daysLeft - b.daysLeft || (a.cellId < b.cellId ? -1 : 1));
}

/** A cell's expiry date and the order-by date that the lead time gives, or undefined with no expiry date. */
export function cellOrderDate(record: Pick<CellRecord, "unpackagedOn" | "doNotUseAfter" | "manufactureMonth">, leadDays: number): { readonly expiresOn: CalendarDate; readonly orderBy: CalendarDate } | undefined {
  const expiresOn = cellExpiry(record).expiresOn;
  const expires = expiresOn === undefined ? undefined : parseCalendarDate(expiresOn);
  if (expiresOn === undefined || expires === undefined) return undefined;
  return { expiresOn, orderBy: formatYmd(addDays(expires, -leadDays)) };
}
