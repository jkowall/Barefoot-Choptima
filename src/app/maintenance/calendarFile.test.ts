import { describe, expect, it } from "vitest";
import { spareCell } from "../../engine";
import type { CellRecord, ReminderRecord } from "../../engine";
import { calendarEvents } from "./calendarFile";

const reminder = (id: string, fields: Partial<ReminderRecord>): ReminderRecord => ({
  id, title: "Service", interval: { count: 12, unit: "months" }, lastDoneOn: "2026-03-01", noticeDays: 14, notes: "", updated: "u", deleted: false, ...fields,
});
const cell = (id: string, fields: Partial<CellRecord>, retired = false) => ({
  record: { id, serial: `S-${id}`, sensorType: "", notes: "", updated: "u", deleted: false, ...fields } as CellRecord,
  state: { ...spareCell(id), ...(retired ? { status: "retired" as const } : {}) },
});

describe("calendarEvents", () => {
  it("lists reminders with a due date, cell expiry dates, and order-by dates when a lead time is set, in date order", () => {
    const reminders = [reminder("r1", {}), reminder("r2", { lastDoneOn: undefined }), reminder("r3", { deleted: true })];
    const cells = [cell("c1", { unpackagedOn: "2026-06-01" }), cell("c2", {}), cell("c3", { unpackagedOn: "2026-01-01" }, true)];
    expect(calendarEvents(reminders, cells, undefined).map((event) => [event.uid, event.date])).toEqual([
      ["reminder-r1@choptima.barefootdive.app", "2027-03-01"],
      ["cell-expiry-c1@choptima.barefootdive.app", "2027-06-01"],
    ]);
    const withLead = calendarEvents(reminders, cells, 30);
    expect(withLead.map((event) => event.date)).toEqual(["2027-03-01", "2027-05-02", "2027-06-01"]);
    expect(withLead[1]?.summary).toBe("Order a cell to replace S-c1");
  });
});
