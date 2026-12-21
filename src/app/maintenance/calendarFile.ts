/**
 * The events in the "Add to calendar" file: each reminder's next due date, each cell's expiry date,
 * and, when the diver set a lead time, each cell's order-by date. Every date comes from the engine's
 * due functions, so the file says what Today and the Maintenance screen say. Retired and deleted
 * cells are left out, and so is a reminder with no last-done date.
 */
import { CALENDAR_UID_DOMAIN, cellExpiry, cellOrderDate, reminderDueOn } from "../../engine";
import type { CalendarEvent, ReminderRecord } from "../../engine";
import { cellExpiryEvent, cellOrderEvent, reminderEvent } from "../../engine/reminders/messages";
import type { CellEntry } from "../store";

export function calendarEvents(reminders: readonly ReminderRecord[], cells: readonly CellEntry[], leadDays: number | undefined): readonly CalendarEvent[] {
  const events: CalendarEvent[] = [];
  for (const reminder of reminders) {
    if (reminder.deleted) continue;
    const dueOn = reminderDueOn(reminder);
    if (dueOn === undefined) continue;
    events.push({ uid: `reminder-${reminder.id}@${CALENDAR_UID_DOMAIN}`, date: dueOn, ...reminderEvent(reminder.title, reminder.interval) });
  }
  for (const { record, state } of cells) {
    if (record.deleted || state.status === "retired") continue;
    const expiresOn = cellExpiry(record).expiresOn;
    if (expiresOn === undefined) continue;
    events.push({ uid: `cell-expiry-${record.id}@${CALENDAR_UID_DOMAIN}`, date: expiresOn, ...cellExpiryEvent(record.serial) });
    const order = leadDays === undefined ? undefined : cellOrderDate(record, leadDays);
    if (order !== undefined) events.push({ uid: `cell-order-${record.id}@${CALENDAR_UID_DOMAIN}`, date: order.orderBy, ...cellOrderEvent(record.serial, order.expiresOn) });
  }
  return events.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.uid < b.uid ? -1 : 1));
}
