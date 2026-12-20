import { describe, expect, it } from "vitest";
import { dayNumber, daysBetween, parseCalendarDate } from "./dates";
import { suggestManufactureMonth } from "./dateCode";
import { cellExpiry, daysLeft, expiryLevel } from "./expiry";
import type { ExpiryInput } from "./expiry";
import type { CellExpiry, ExpiryClock, ExpiryLevel } from "./types";

type Missing = CellExpiry["missing"];
const ALL: Missing = ["unpackagedOn", "doNotUseAfter", "manufactureMonth"];

// Vectors copied from documentation/cells.md 1.7.
const VECTORS: readonly (readonly [string, ExpiryInput, string | undefined, ExpiryClock | undefined, boolean, Missing])[] = [
  ["E1", { unpackagedOn: "2025-03-10" }, "2026-03-10", "unpackaged-12-months", false, ["doNotUseAfter", "manufactureMonth"]],
  ["E2", { unpackagedOn: "2024-02-29" }, "2025-02-28", "unpackaged-12-months", false, ["doNotUseAfter", "manufactureMonth"]],
  ["E3", { unpackagedOn: "2025-12-31" }, "2026-12-31", "unpackaged-12-months", false, ["doNotUseAfter", "manufactureMonth"]],
  ["E4", { doNotUseAfter: "2026-05" }, "2026-05-01", "label-do-not-use-after", false, ["unpackagedOn"]],
  ["E5", { doNotUseAfter: "2026-05-15" }, "2026-05-15", "label-do-not-use-after", false, ["unpackagedOn"]],
  ["E6", { doNotUseAfter: "2026-12-31" }, "2026-12-31", "label-do-not-use-after", false, ["unpackagedOn"]],
  ["E7", { doNotUseAfter: "2026-12" }, "2026-12-01", "label-do-not-use-after", false, ["unpackagedOn"]],
  ["E8", { doNotUseAfter: "2028-02-29" }, "2028-02-29", "label-do-not-use-after", false, ["unpackagedOn"]],
  ["E9", { manufactureMonth: "2025-01" }, "2026-05-01", "manufacture-16-months", true, ["unpackagedOn", "doNotUseAfter"]],
  ["E10", { manufactureMonth: "2025-09" }, "2027-01-01", "manufacture-16-months", true, ["unpackagedOn", "doNotUseAfter"]],
  ["E11", { unpackagedOn: "2025-03-10", doNotUseAfter: "2026-05", manufactureMonth: "2025-01" }, "2026-03-10", "unpackaged-12-months", false, []],
  ["E12", { unpackagedOn: "2025-09-20", doNotUseAfter: "2026-05" }, "2026-05-01", "label-do-not-use-after", false, []],
  ["E13", { unpackagedOn: "2025-05-01", doNotUseAfter: "2026-05" }, "2026-05-01", "label-do-not-use-after", false, []],
  ["E14", { unpackagedOn: "2025-03-10", manufactureMonth: "2025-01" }, "2026-03-10", "unpackaged-12-months", false, ["doNotUseAfter"]],
  ["E15", { unpackagedOn: "2025-08-01", manufactureMonth: "2025-01" }, "2026-05-01", "manufacture-16-months", true, ["doNotUseAfter"]],
  ["E16", { unpackagedOn: "2025-05-01", manufactureMonth: "2025-01" }, "2026-05-01", "unpackaged-12-months", false, ["doNotUseAfter"]],
  ["E17", { doNotUseAfter: "2026-05", manufactureMonth: "2025-01" }, "2026-05-01", "label-do-not-use-after", false, ["unpackagedOn"]],
  ["E18", {}, undefined, undefined, false, ALL],
  ["E19", { unpackagedOn: "2025-02-30" }, undefined, undefined, false, ALL],
  ["E20", { manufactureMonth: "2025-13" }, undefined, undefined, false, ALL],
  ["E21", { doNotUseAfter: "05/2026", manufactureMonth: "2025-01" }, "2026-05-01", "manufacture-16-months", true, ["unpackagedOn", "doNotUseAfter"]],
];

describe("expiry vectors (cells.md 1.7)", () => {
  for (const [id, input, expiresOn, clock, estimated, missing] of VECTORS) {
    it(`${id}`, () => {
      const expected: CellExpiry = { ...(expiresOn === undefined ? {} : { expiresOn }), ...(clock === undefined ? {} : { clock }), estimated, missing };
      expect(cellExpiry(input)).toEqual(expected);
    });
  }
});

describe("Clock B: the cell is due on the printed date (cells.md 1.4, note 2)", () => {
  const CASES: readonly (readonly [string, string, string, number, ExpiryLevel])[] = [
    ["2027-03-15", "2027-03-14", "2027-03-15", 1, "within-7-days"],
    ["2027-03-15", "2027-03-15", "2027-03-15", 0, "expired"],
    ["2027-03-15", "2027-03-01", "2027-03-15", 14, "within-30-days"],
    ["2027-03", "2027-02-28", "2027-03-01", 1, "within-7-days"],
    ["2027-03", "2027-03-01", "2027-03-01", 0, "expired"],
    ["2027-03", "2027-03-14", "2027-03-01", -13, "expired"],
  ];
  for (const [label, today, expiresOn, left, level] of CASES) {
    it(`label ${label} on ${today}: due ${expiresOn}, ${left} days left, ${level}`, () => {
      const expiry = cellExpiry({ doNotUseAfter: label });
      expect(expiry.expiresOn).toBe(expiresOn);
      expect(daysLeft(expiry, today)).toBe(left);
      expect(expiryLevel(expiry, today)).toBe(level);
    });
  }
});

describe("expiry levels (cells.md 1.5)", () => {
  const expiry: CellExpiry = { expiresOn: "2026-03-10", clock: "unpackaged-12-months", estimated: false, missing: [] };
  const LEVELS: readonly (readonly [string, number, ExpiryLevel])[] = [
    ["2026-01-08", 61, "none"],
    ["2026-01-09", 60, "within-60-days"],
    ["2026-02-07", 31, "within-60-days"],
    ["2026-02-08", 30, "within-30-days"],
    ["2026-03-02", 8, "within-30-days"],
    ["2026-03-03", 7, "within-7-days"],
    ["2026-03-09", 1, "within-7-days"],
    ["2026-03-10", 0, "expired"],
    ["2026-03-11", -1, "expired"],
    ["2027-01-01", -297, "expired"],
  ];
  for (const [today, left, level] of LEVELS) {
    it(`${today}: ${left} days left is ${level}`, () => {
      expect(daysLeft(expiry, today)).toBe(left);
      expect(expiryLevel(expiry, today)).toBe(level);
    });
  }

  it("1.5 a cell with no date is unknown and has no days left; so is an unreadable today", () => {
    expect(expiryLevel({ estimated: false, missing: ALL }, "2026-01-01")).toBe("unknown");
    expect(daysLeft({ estimated: false, missing: ALL }, "2026-01-01")).toBeUndefined();
    expect(expiryLevel(expiry, "2026-02-30")).toBe("unknown");
  });

  it("1.3.2 day counts across a leap day", () => {
    const days = (a: string, b: string) => {
      const from = parseCalendarDate(a);
      const to = parseCalendarDate(b);
      if (from === undefined || to === undefined) throw new Error("date");
      return daysBetween(from, to);
    };
    expect(days("2028-02-01", "2028-03-01")).toBe(29);
    expect(days("2027-02-01", "2027-03-01")).toBe(28);
    expect(parseCalendarDate("1900-02-29")).toBeUndefined();
  });

  it("1.3.2 day numbers are exact for every year the pattern accepts, years 0000 to 0099 included", () => {
    expect(dayNumber({ year: 1970, month: 1, day: 1 })).toBe(0);
    expect(dayNumber({ year: 2026, month: 12, day: 19 })).toBe(Date.UTC(2026, 11, 19) / 86_400_000);
    expect(dayNumber({ year: 2000, month: 3, day: 1 }) - dayNumber({ year: 2000, month: 2, day: 28 })).toBe(2);
    expect(dayNumber({ year: 1900, month: 3, day: 1 }) - dayNumber({ year: 1900, month: 2, day: 28 })).toBe(1);
    // Date.UTC would read year 50 as 1950; the plain count does not.
    expect(dayNumber({ year: 51, month: 1, day: 1 }) - dayNumber({ year: 50, month: 1, day: 1 })).toBe(365);
    expect(dayNumber({ year: 1950, month: 1, day: 1 }) - dayNumber({ year: 50, month: 1, day: 1 })).toBe(693_960);
    expect(dayNumber({ year: 0, month: 3, day: 1 }) - dayNumber({ year: 0, month: 2, day: 28 })).toBe(2);
    expect(dayNumber({ year: 9999, month: 12, day: 31 }) - dayNumber({ year: 0, month: 1, day: 1 })).toBe(3_652_424);
    // Against Date for every first of the month from 1600 to 2400, where Date is exact.
    for (let year = 1600; year <= 2400; year += 7) {
      for (let month = 1; month <= 12; month += 1) {
        expect(dayNumber({ year, month, day: 1 })).toBe(Date.UTC(year, month - 1, 1) / 86_400_000);
      }
    }
    expect(parseCalendarDate("2000-02-29")).toEqual({ year: 2000, month: 2, day: 29 });
  });
});

describe("serial date code (cells.md 2.4)", () => {
  const CODES: readonly (readonly [string, string, string | undefined])[] = [
    ["90712345", "2026-12-19", "2019-07"],
    ["61200001", "2026-12-19", "2026-12"],
    ["61200001", "2026-11-30", "2016-12"],
    ["70100001", "2026-12-19", "2017-01"],
    ["51000001", "2026-12-19", "2025-10"],
    ["60100001", "2026-01-01", "2026-01"],
    ["60200001", "2026-01-31", "2016-02"],
    ["00300001", "2026-12-19", "2020-03"],
    ["00300001", "2030-03-01", "2030-03"],
    [" 61200001 ", "2026-12-19", "2026-12"],
    ["61300001", "2026-12-19", undefined],
    ["60000001", "2026-12-19", undefined],
    ["6120001", "2026-12-19", undefined],
    ["612000011", "2026-12-19", undefined],
    ["A6120001", "2026-12-19", undefined],
    ["6120 0001", "2026-12-19", undefined],
  ];
  for (const [serial, today, suggestion] of CODES) {
    it(`"${serial}" on ${today} suggests ${suggestion ?? "nothing"}`, () => {
      expect(suggestManufactureMonth(serial, today)).toBe(suggestion);
    });
  }
});
