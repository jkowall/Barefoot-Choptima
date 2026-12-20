import { describe, expect, it } from "vitest";
import type { CellRecord, CellState } from "../engine";
import { dueCells } from "./due";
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
