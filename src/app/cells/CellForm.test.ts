import { describe, expect, it } from "vitest";
import { cellFields, cellFormProblems } from "./CellForm";

describe("the add and edit cell form", () => {
  const blank = { serial: "", month: "", label: "", unpackaged: "" };

  it("requires the serial and nothing else", () => {
    expect(cellFormProblems(blank)).toEqual({ serial: true, month: false, label: false, unpackaged: false });
    expect(cellFormProblems({ ...blank, serial: "  " }).serial).toBe(true);
    expect(cellFormProblems({ ...blank, serial: "A1" }).serial).toBe(false);
  });

  it("checks each date with the engine's parsers, so a day that does not exist is refused", () => {
    expect(cellFormProblems({ ...blank, serial: "A", month: "2026-13" }).month).toBe(true);
    expect(cellFormProblems({ ...blank, serial: "A", unpackaged: "2026-02-30" }).unpackaged).toBe(true);
    expect(cellFormProblems({ ...blank, serial: "A", unpackaged: "2028-02-29" }).unpackaged).toBe(false);
    expect(cellFormProblems({ ...blank, serial: "A", label: "2027-09" }).label).toBe(false);
    expect(cellFormProblems({ ...blank, serial: "A", label: "2027-09-30" }).label).toBe(false);
    expect(cellFormProblems({ ...blank, serial: "A", label: "Sep 2027" }).label).toBe(true);
  });

  it("stores the label date as the label prints it, trims text, and leaves an empty date out", () => {
    expect(cellFields({ serial: " A1 ", sensorType: " R-22D ", month: "", label: "2027-09", unpackaged: " 2026-11-02 ", notes: " spare from kit " })).toEqual({
      serial: "A1",
      sensorType: "R-22D",
      notes: "spare from kit",
      doNotUseAfter: "2027-09",
      unpackagedOn: "2026-11-02",
    });
  });
});
