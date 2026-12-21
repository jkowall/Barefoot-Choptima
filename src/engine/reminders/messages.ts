/**
 * Maintenance reminder wording (documentation/reminders.md). A reminder is the diver's own: these
 * words never state a maintenance interval of the app's, and a due reminder is a caution, never an
 * alert, because it is the diver's schedule and not a failed or out-of-range state. Nothing here is
 * green: a reminder that is not due is a note.
 *
 * Every string here is pinned by hash in src/engine/alertWording.ts. Changing any wording or
 * severity here needs the owner's proofread before release.
 */
import { formatCalendarDate } from "../cells/messages";
import type { MessageSeverity, Notice } from "../cells/messages";
import type { CellOrder } from "./due";
import type { ReminderInterval, ReminderStatus } from "./types";

export interface ReminderMessage {
  readonly severity: MessageSeverity;
  readonly headline: string;
  readonly detail: string;
}

/** Shown with the reminders: whose schedule it is. */
export const REMINDER_SOURCE_NOTE: Notice = {
  severity: "note",
  text: "You set each reminder and its interval. This app supplies no maintenance schedule: the manufacturer's manual and your service center set the unit's service intervals.",
};

/** Shown with the order lead time: what it does and does not cover. */
export const CELL_ORDER_NOTE: Notice = {
  severity: "note",
  text: "A cell inside your lead time is listed on Today so there is time to order a replacement. Expiry warnings still show as they always do.",
};

function count(value: number, one: string, many: string): string {
  return value === 1 ? `1 ${one}` : `${value.toString()} ${many}`;
}

/** "Every 6 months", "Every day". */
export function describeInterval(interval: ReminderInterval): string {
  if (interval.count === 1) return interval.unit === "days" ? "Every day" : "Every month";
  return `Every ${count(interval.count, interval.unit === "days" ? "day" : "month", interval.unit)}`;
}

/** Where a reminder stands, in words, with the treatment its level names. */
export function describeReminder(status: ReminderStatus): ReminderMessage {
  const due = status.dueOn === undefined ? "" : formatCalendarDate(status.dueOn);
  switch (status.level) {
    case "no-date":
      return { severity: "caution", headline: "No last-done date", detail: "Enter when this was last done to work out when it is next due." };
    case "due":
      if (status.daysLeft === undefined || status.daysLeft === 0) return { severity: "caution", headline: "Due today", detail: `Due on ${due}.` };
      return { severity: "caution", headline: "Overdue", detail: `Was due on ${due}, ${count(-status.daysLeft, "day", "days")} ago.` };
    case "due-soon":
      return { severity: "caution", headline: `Due in ${count(status.daysLeft ?? 0, "day", "days")}`, detail: `Due on ${due}.` };
    case "scheduled":
      return { severity: "note", headline: `Next due ${due}`, detail: "" };
  }
}

/** A cell inside the diver's order lead time. */
export function describeCellOrder(order: CellOrder, leadDays: number): ReminderMessage {
  return {
    severity: "caution",
    headline: "Time to order a replacement",
    detail: `Expires on ${formatCalendarDate(order.expiresOn)}, in ${count(order.daysLeft, "day", "days")}. Your order lead time is ${count(leadDays, "day", "days")}.`,
  };
}

/** Calendar event text. The summary is short, for a calendar's day view. */
export function reminderEvent(title: string, interval: ReminderInterval): { readonly summary: string; readonly description: string } {
  return { summary: `Due: ${title}`, description: `${describeInterval(interval)}. A maintenance reminder you set in Barefoot Choptima. ${REMINDER_SOURCE_NOTE.text}` };
}

export function cellExpiryEvent(serial: string): { readonly summary: string; readonly description: string } {
  return { summary: `Cell ${serial} expires`, description: "From the dates entered for this cell in Barefoot Choptima: the earliest of the label date and 12 months from the day the cell left its packaging, or an estimate from the manufacture month when no label date was entered. The cell's page in the app shows which date applies." };
}

export function cellOrderEvent(serial: string, expiresOn: string): { readonly summary: string; readonly description: string } {
  return { summary: `Order a cell to replace ${serial}`, description: `Cell ${serial} expires on ${formatCalendarDate(expiresOn)}. This date comes from your order lead time in Barefoot Choptima.` };
}
