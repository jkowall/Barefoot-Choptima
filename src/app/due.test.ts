import { describe, expect, it } from "vitest";
import type { CellRecord, CellState } from "../engine";
import { cellsUncertain, cellsWithoutDetails, dueCells, othersWithoutDetails, undatedCells } from "./due";
import type { CellEntry } from "./store";

const TODAY = "2026-12-19";

function cell(serial: string, doNotUseAfter: string | undefined, state: Partial<CellState> = {}): CellEntry {
  const record: CellRecord = { id: `id-${serial}`, serial, sensorType: "Test", ...(doNotUseAfter === undefined ? {} : { doNotUseAfter }), notes: "", updated: "", deleted: false };
  return { record, state: { cellId: record.id, status: "in-service", position: "1", suspect: false, history: [], ...state } };
}

describe("cells due on Today", () => {
  it("lists a cell from 60 days before expiry, and not before", () => {
    const sixty = dueCells([cell("A", "2027-02-10")], TODAY);
    expect(sixty).toHaveLength(1);
    expect(sixty[0]?.expiry?.headline).toBeTruthy();
    expect(dueCells([cell("B", "2027-01-10")], TODAY)).toHaveLength(1);
    expect(dueCells([cell("C", "2027-03-31")], TODAY)).toHaveLength(0);
  });

  it("lists spare cells close to expiry, expired cells, suspect cells, and in-service cells with no dates", () => {
    const due = dueCells([
      cell("spare", "2027-01-10", { status: "spare", position: undefined }),
      cell("expired", "2026-12-01"),
      cell("suspect", "2028-01-01", { suspect: true }),
      cell("undated", undefined),
    ], TODAY);
    expect(due.map((entry) => entry.entry.record.serial).sort()).toEqual(["expired", "spare", "suspect", "undated"]);
  });

  it("never lists a retired cell", () => {
    expect(dueCells([cell("retired", "2026-12-01", { status: "retired", position: undefined })], TODAY)).toHaveLength(0);
  });
});

describe("cells whose details are missing here", () => {
  it("are the ones in service with no record, by position, and never one that was taken out or replaced", () => {
    const at = "2026-12-19T12:00:00.000Z";
    const install = (cellId: string, position: "1" | "2" | "3C", hlc: string) => ({ id: `e-${hlc}`, cellId, hlc, at, type: "cell.installed" as const, position });
    const events = [install("id-A", "1", "1"), install("x", "3C", "2"), install("y", "2", "3"), install("z", "2", "4"), install("w", "1", "0")];
    expect(cellsWithoutDetails([cell("A", undefined)], events).map(({ position, suspect }) => [position, suspect])).toEqual([["2", false], ["3C", false]]);
    const marked = [...events, { id: "e-5", cellId: "x", hlc: "5", at, type: "cell.marked-suspect" as const, reason: "slow" }];
    expect(cellsWithoutDetails([cell("A", undefined)], marked)[1]).toMatchObject({ position: "3C", suspect: true, suspectReason: "slow" });
    expect(cellsWithoutDetails([cell("A", undefined)], events.slice(0, 1))).toEqual([]);
  });

  it("are also spares and retired ones, which no cell listed says are there", () => {
    const [at, hlc] = ["2026-12-19T12:00:00.000Z", "1"];
    const added = { id: "e-1", cellId: "x", hlc, at, type: "cell.marked-suspect" as const, reason: "slow" };
    const retired = { id: "e-2", cellId: "x", hlc: "2", at, type: "cell.retired" as const, reason: "" };
    expect(othersWithoutDetails([], [added], "spare")).toMatchObject([{ cellId: "x", suspect: true, suspectReason: "slow" }]);
    expect(othersWithoutDetails([cell("A", undefined)], [{ ...added, cellId: "id-A" }], "spare")).toEqual([]);
    expect(othersWithoutDetails([], [added, retired], "spare")).toEqual([]);
    expect(othersWithoutDetails([], [added, retired], "retired")).toHaveLength(1);
    // Taken out by another one, and never marked.
    const install = (cellId: string, stamp: string) => ({ id: `e-${stamp}`, cellId, hlc: stamp, at, type: "cell.installed" as const, position: "1" as const });
    expect(othersWithoutDetails([cell("A", undefined)], [install("y", "3"), install("id-A", "4")], "spare")).toMatchObject([{ cellId: "y", suspect: false }]);
    expect(cellsUncertain({ cells: [cell("A", undefined)], cellEvents: [install("y", "3"), install("id-A", "4")], cellsHeld: [] })).toBe(true);
    expect(cellsUncertain({ cells: [], cellEvents: [], cellsHeld: [] })).toBe(false);
  });
});

describe("cells with no date", () => {
  it("are the ones whose expiry nothing entered tells, the retired left out", () => {
    const spare = { status: "spare", position: undefined } as const;
    const list = [cell("dated", "2028-01-01", spare), cell("undated", undefined, spare), cell("retired", undefined, { status: "retired", position: undefined })];
    expect(undatedCells(list, TODAY).map((entry) => entry.record.serial)).toEqual(["undated"]);
    // It is not one that is due, so what says that nothing is must name it.
    expect(dueCells(list, TODAY)).toEqual([]);
  });
});
