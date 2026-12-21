import { describe, expect, it } from "vitest";
import { dayNumber, formatYmd, parseCalendarDate } from "../cells/dates";
import type { CellRecord, CellStatus } from "../cells/types";
import { addDays, addInterval, cellOrderDate, cellOrderDue, fromDayNumber, reminderDueOn, reminderStatus, remindersToShow } from "./due";
import type { ReminderRecord } from "./types";

const ymd = (value: string) => {
  const parsed = parseCalendarDate(value);
  if (parsed === undefined) throw new Error(value);
  return parsed;
};

const reminder = (overrides: Partial<ReminderRecord>): ReminderRecord => ({
  id: "0193e1a0-0000-7000-8000-000000000001",
  title: "Service",
  interval: { count: 6, unit: "months" },
  lastDoneOn: "2026-01-31",
  noticeDays: 14,
  notes: "",
  updated: "0000000000000-0000-0000000000000000",
  deleted: false,
  ...overrides,
});

const cell = (id: string, fields: Partial<CellRecord>, status: CellStatus = "in-service") => ({
  record: { id, serial: id, sensorType: "", notes: "", updated: "u", deleted: false, ...fields } as CellRecord,
  status,
});

describe("calendar days", () => {
  it("fromDayNumber is the inverse of dayNumber across leap years and centuries", () => {
    for (let day = dayNumber(ymd("1899-12-25")); day < dayNumber(ymd("2101-01-05")); day += 13) {
      expect(dayNumber(fromDayNumber(day))).toBe(day);
    }
    expect(formatYmd(fromDayNumber(0))).toBe("1970-01-01");
  });

  it("adds days over month ends, leap days, and backwards", () => {
    expect(formatYmd(addDays(ymd("2028-02-28"), 1))).toBe("2028-02-29");
    expect(formatYmd(addDays(ymd("2027-02-28"), 1))).toBe("2027-03-01");
    expect(formatYmd(addDays(ymd("2027-01-10"), -30))).toBe("2026-12-11");
    expect(formatYmd(addDays(ymd("2026-12-31"), 365))).toBe("2027-12-31");
  });

  it("adds months keeping the day, clamped to the month's end", () => {
    expect(formatYmd(addInterval(ymd("2026-01-31"), { count: 1, unit: "months" }))).toBe("2026-02-28");
    expect(formatYmd(addInterval(ymd("2026-08-31"), { count: 6, unit: "months" }))).toBe("2027-02-28");
    expect(formatYmd(addInterval(ymd("2026-01-31"), { count: 30, unit: "days" }))).toBe("2026-03-02");
  });
});

describe("reminderStatus", () => {
  it("has no due date without a readable last-done date", () => {
    expect(reminderStatus(reminder({ lastDoneOn: undefined }), "2026-06-01")).toEqual({ level: "no-date" });
    expect(reminderDueOn(reminder({ lastDoneOn: "2026-02-30" }))).toBeUndefined();
  });

  it("is scheduled outside the notice window, due soon inside it, and due from the day itself", () => {
    const r = reminder({ lastDoneOn: "2026-01-31" }); // due 2026-07-31
    expect(reminderStatus(r, "2026-07-16")).toEqual({ level: "scheduled", dueOn: "2026-07-31", daysLeft: 15 });
    expect(reminderStatus(r, "2026-07-17")).toEqual({ level: "due-soon", dueOn: "2026-07-31", daysLeft: 14 });
    expect(reminderStatus(r, "2026-07-30")).toEqual({ level: "due-soon", dueOn: "2026-07-31", daysLeft: 1 });
    expect(reminderStatus(r, "2026-07-31")).toEqual({ level: "due", dueOn: "2026-07-31", daysLeft: 0 });
    expect(reminderStatus(r, "2026-08-10")).toEqual({ level: "due", dueOn: "2026-07-31", daysLeft: -10 });
  });

  it("a notice of zero days goes straight from scheduled to due", () => {
    const r = reminder({ noticeDays: 0 });
    expect(reminderStatus(r, "2026-07-30").level).toBe("scheduled");
    expect(reminderStatus(r, "2026-07-31").level).toBe("due");
  });

  it("an unreadable today keeps the due date and no level beyond scheduled", () => {
    expect(reminderStatus(reminder({}), "today")).toEqual({ level: "scheduled", dueOn: "2026-07-31" });
  });
});

describe("remindersToShow", () => {
  it("lists due, then due soon, then undated, leaving out scheduled and deleted reminders", () => {
    const list = remindersToShow(
      [
        reminder({ id: "a", title: "Later", lastDoneOn: "2026-06-01" }),
        reminder({ id: "b", title: "Soon", lastDoneOn: "2026-01-20", interval: { count: 180, unit: "days" } }),
        reminder({ id: "c", title: "Over", lastDoneOn: "2025-12-01" }),
        reminder({ id: "d", title: "Undated", lastDoneOn: undefined }),
        reminder({ id: "e", title: "Gone", lastDoneOn: "2025-01-01", deleted: true }),
      ],
      "2026-07-10",
    );
    expect(list.map((item) => item.reminder.id)).toEqual(["c", "b", "d"]);
  });
});

describe("cell orders", () => {
  it("works out the order-by date from the expiry date", () => {
    expect(cellOrderDate({ unpackagedOn: "2026-03-10" }, 30)).toEqual({ expiresOn: "2027-03-10", orderBy: "2027-02-08" });
    expect(cellOrderDate({}, 30)).toBeUndefined();
  });

  it("lists cells inside the lead time and not expired, never retired ones, and nothing without a lead time", () => {
    const cells = [
      cell("in-lead", { unpackagedOn: "2025-08-01" }), // expires 2026-08-01
      cell("outside", { unpackagedOn: "2026-03-01" }), // expires 2027-03-01
      cell("expired", { unpackagedOn: "2025-07-01" }), // expired 2026-07-01
      cell("retired", { unpackagedOn: "2025-08-01" }, "retired"),
      cell("spare", { doNotUseAfter: "2026-07-20" }, "spare"),
      cell("undated", {}),
    ];
    expect(cellOrderDue(cells, undefined, "2026-07-10")).toEqual([]);
    const due = cellOrderDue(cells, 30, "2026-07-10");
    expect(due.map((order) => [order.cellId, order.daysLeft, order.orderBy])).toEqual([
      ["spare", 10, "2026-06-20"],
      ["in-lead", 22, "2026-07-02"],
    ]);
  });
});
