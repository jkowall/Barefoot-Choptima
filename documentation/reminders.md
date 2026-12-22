# Maintenance reminders

Phase 2. The diver's own maintenance reminders, cell order reminders, Today's Maintenance due panel, and the calendar file. The logic is pure (`src/engine/reminders/`), shared by every place that shows a date, so Today, the Maintenance screen, and the calendar file cannot disagree. Reminders are computed on the device; there is no server component (AGENTS.md, architecture rules).

**Status:** the owner proofread and approved alert wording version 9 on 21 December 2026. Version 10, after code review, rewrites the calendar's cell expiry description to name the clocks that set the date, and is not yet proofread. The wording is pinned as alert wording version 16 (`src/engine/alertWording.ts`).

## Whose schedule it is

The app supplies no maintenance interval. The diver names each job, sets its interval, and records when it was last done. Nothing in the app states how often a unit should be serviced: the manufacturer's manual and the diver's service center set that, and the Maintenance screen says so (`REMINDER_SOURCE_NOTE`). There are no preset reminders.

## The record

`ReminderRecord` (`src/engine/reminders/types.ts`), stored in the `reminders` store (database version 2, see [Storage](storage.md)):

| Field | Rule |
| --- | --- |
| `id` | UUIDv7 |
| `title` | Trimmed, 1 to 80 characters |
| `interval` | `{ count, unit }`: a whole number from 1 to 999, in `days` or `months` |
| `lastDoneOn` | Optional real calendar date, `YYYY-MM-DD`. The form refuses a date after today. |
| `noticeDays` | Days before the due date that the reminder shows on Today, 0 to 365. The form starts at 14, an app default for when to show it, not a maintenance interval. |
| `notes` | Up to 2,000 characters |
| `updated`, `deleted` | Merges field by field, last write wins ([Sync](sync.md), section 4); a tombstone is final, with title and notes emptied and no last-done date; an import refuses a tombstone that still holds any of them |

"Done today" writes the record with `lastDoneOn` set to the diver's local date, read from the clock at the click, not from the screen's once-a-minute clock. It is unavailable for the reminder whose edit form is open, since that form's Save would write its older date back. The form saves once at a time. Each save, Done today included, names the version it was made from (`writeReminder(record, basedOn)`); when the stored version is a different one, because another tab wrote in between, storage refuses the write in the same transaction, the list shows the stored version, and the form says so and stays open. Opening Edit again loads the stored version, its fields and its stamp together. The record keeps only the latest date; earlier dates are not kept.

## What is due

- The due date is the last-done date plus the interval. Months keep the day of the month and clamp it to the month's last day (31 January plus one month is 28 or 29 February), as cell expiry does. Days are counted by day number, so month ends and leap years are exact.
- `reminderStatus` gives a level: `no-date` (no last-done date, so no due date), `scheduled`, `due-soon` (inside the notice days), or `due` (the due date is today or has passed).
- `remindersToShow` lists, for Today, the due reminders, then the ones due soon, then the ones with no date; scheduled reminders are left out.

## Cell order reminders

`Settings.cellOrderLeadDays`, a whole number from 1 to 365, or absent (off). `cellOrderDue` lists every cell that is not retired, has an expiry date ([Cells](cells.md) section 1), and expires within the lead time but is not yet expired. An expired cell is already on Today through the expiry rules and is not listed again. The order-by date is the expiry date less the lead time.

## Wording and severity

`src/engine/reminders/messages.ts`. A reminder that is due, due soon, or has no date is a caution (violet): it is the diver's schedule, not a failed or out-of-range state, so it is never red. A scheduled reminder is a note. Nothing is green. A cell inside the lead time is a caution: "Time to order a replacement", with its expiry date, the days left, and the lead time.

## The calendar file

"Download calendar file" on the Maintenance screen writes an iCalendar file (RFC 5545) on the device (`buildCalendar`, `src/app/maintenance/calendarFile.ts`): an all-day event for each reminder's next due date, each cell's expiry date, and, with a lead time, each cell's order-by date, each with a display alarm at 09:00 that the calendar may change. Text is escaped and lines are folded at 75 octets. Each event has a stable identifier (`reminder-<id>@choptima.barefootdive.app`, `cell-expiry-<id>@…`, `cell-order-<id>@…`). The file is a copy of the dates on the day it is made; the screen says to download it again after a change, and that the calendar keeps events from the earlier file, which the diver removes there. Retired and deleted cells and reminders without a date are left out.

## Later phases

Phase 4 schedules local notifications from the same functions. Web Push needs the server and waits for phase 3 or later.
