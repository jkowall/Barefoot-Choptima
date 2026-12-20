import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { testHlc, testId } from "../testing/fixtures";
import { cellsByPosition, foldCells, spareCell } from "./fold";
import type { CellEvent } from "./types";

const A = "cell-a";
const B = "cell-b";
const C = "cell-c";

type Body = CellEvent extends infer E ? (E extends CellEvent ? Omit<E, "id" | "hlc" | "at"> : never) : never;

function ev(n: number, body: Body): CellEvent {
  return { id: testId(n), hlc: testHlc(1_000_000 + n * 1000), at: new Date(1_000_000 + n * 1000).toISOString(), ...body } as CellEvent;
}

describe("cell fold", () => {
  it("a cell with no events is a spare", () => {
    expect(spareCell(A)).toEqual({ cellId: A, status: "spare", suspect: false, history: [] });
    expect(foldCells([])).toEqual({});
  });

  it("installing a cell at a position displaces the cell that held it, which becomes a spare", () => {
    const states = foldCells([ev(1, { cellId: A, type: "cell.installed", position: "1" }), ev(2, { cellId: B, type: "cell.installed", position: "1" })]);
    expect(states[A]).toMatchObject({ status: "spare", suspect: false });
    expect(states[A]).not.toHaveProperty("position");
    expect(states[B]).toMatchObject({ status: "in-service", position: "1" });
    expect(cellsByPosition(states)).toEqual({ "1": B });
    // The displaced cell's history says why it became a spare.
    expect(states[A]?.history).toEqual([
      { at: new Date(1_001_000).toISOString(), type: "cell.installed", position: "1" },
      { at: new Date(1_002_000).toISOString(), type: "cell.removed", position: "1", displacedBy: B },
    ]);
    expect(states[B]?.history.map((entry) => entry.type)).toEqual(["cell.installed"]);
  });

  it("a cell installed elsewhere moves, and its history records each position", () => {
    const states = foldCells([
      ev(1, { cellId: A, type: "cell.installed", position: "1" }),
      ev(2, { cellId: C, type: "cell.installed", position: "2" }),
      ev(3, { cellId: A, type: "cell.installed", position: "3C" }),
    ]);
    expect(cellsByPosition(states)).toEqual({ "2": C, "3C": A });
    expect(states[A]?.history.map((entry) => entry.position)).toEqual(["1", "3C"]);
  });

  it("a retired cell stays retired: later installs and removals change nothing and displace nobody", () => {
    const states = foldCells([
      ev(1, { cellId: B, type: "cell.installed", position: "2" }),
      ev(2, { cellId: A, type: "cell.retired", reason: "current limited" }),
      ev(3, { cellId: A, type: "cell.installed", position: "2" }),
      ev(4, { cellId: A, type: "cell.removed" }),
    ]);
    expect(states[A]).toEqual({ cellId: A, status: "retired", suspect: false, retiredReason: "current limited", history: [{ at: new Date(1_002_000).toISOString(), type: "cell.retired", reason: "current limited" }] });
    expect(cellsByPosition(states)).toEqual({ "2": B });
  });

  it("retiring an installed cell frees its position; removing makes it a spare", () => {
    const states = foldCells([
      ev(1, { cellId: A, type: "cell.installed", position: "1" }),
      ev(2, { cellId: B, type: "cell.installed", position: "2" }),
      ev(3, { cellId: A, type: "cell.retired", reason: "expired" }),
      ev(4, { cellId: B, type: "cell.removed" }),
    ]);
    expect(states[A]).toMatchObject({ status: "retired" });
    expect(states[B]).toMatchObject({ status: "spare" });
    expect(cellsByPosition(states)).toEqual({});
  });

  it("suspect is set and cleared by its events, with its reason", () => {
    const marked = foldCells([ev(1, { cellId: A, type: "cell.marked-suspect", reason: "slow in oxygen" })]);
    expect(marked[A]).toMatchObject({ suspect: true, suspectReason: "slow in oxygen" });
    const cleared = foldCells([ev(1, { cellId: A, type: "cell.marked-suspect", reason: "slow" }), ev(2, { cellId: A, type: "cell.cleared-suspect" })]);
    expect(cleared[A]?.suspect).toBe(false);
    expect(cleared[A]).not.toHaveProperty("suspectReason");
  });

  it("any permutation and duplication of the events folds to the same states", () => {
    const vocabulary: CellEvent[] = [
      ev(1, { cellId: A, type: "cell.installed", position: "1" }),
      ev(2, { cellId: B, type: "cell.installed", position: "1" }),
      ev(3, { cellId: C, type: "cell.installed", position: "2" }),
      ev(4, { cellId: A, type: "cell.installed", position: "2" }),
      ev(5, { cellId: B, type: "cell.marked-suspect" }),
      ev(6, { cellId: C, type: "cell.retired", reason: "old" }),
      ev(7, { cellId: C, type: "cell.installed", position: "3C" }),
      ev(8, { cellId: A, type: "cell.removed" }),
    ];
    fc.assert(
      fc.property(fc.subarray(vocabulary), fc.array(fc.nat()), (subset, picks) => {
        const duplicated = [...subset, ...picks.flatMap((pick) => (subset.length === 0 ? [] : [subset[pick % subset.length] as CellEvent]))];
        const shuffled = [...duplicated].reverse();
        expect(foldCells(shuffled)).toEqual(foldCells(subset));
      }),
    );
  });

  it("never mutates its input", () => {
    const events = Object.freeze([Object.freeze(ev(1, { cellId: A, type: "cell.installed", position: "1" })), Object.freeze(ev(2, { cellId: B, type: "cell.installed", position: "1" }))]);
    expect(() => foldCells(events)).not.toThrow();
  });
});
