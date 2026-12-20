import { describe, expect, it } from "vitest";
import { foldCells, spareCell } from "../engine";
import type { CellEvent, CellState } from "../engine";
import { cellEventProblems } from "../storage";
import {
  clearSuspectEvent,
  displacedBy,
  installEvent,
  markSuspectEvent,
  offeredActions,
  removeEvent,
  retireEvent,
  type CellContext,
} from "./cellActions";

const CELL_A = "01936b2e-0000-7000-8000-00000000000a";
const CELL_B = "01936b2e-0000-7000-8000-00000000000b";
let counter = 0;

/** A context as the repository's clock would give it: a later stamp and a fresh UUIDv7 each time. */
function context(): CellContext {
  counter += 1;
  const n = counter.toString(16).padStart(4, "0");
  return {
    now: new Date(Date.UTC(2026, 11, 19, 12, 0, counter)).toISOString(),
    hlc: `${String(1_797_000_000_000 + counter * 1000)}-0000-device1`,
    newId: `01936b2e-${n}-7000-8000-000000000000`,
  };
}

function fold(events: readonly CellEvent[]): Record<string, CellState> {
  return { ...foldCells(events) };
}

function must(event: CellEvent | undefined): CellEvent {
  if (event === undefined) throw new Error("The action was not offered");
  expect(cellEventProblems(event)).toEqual([]);
  return event;
}

describe("the cell actions a state offers", () => {
  it("offers a spare every position, and nothing that changes nothing", () => {
    expect(offeredActions(spareCell(CELL_A))).toEqual({ installAt: ["1", "2", "3C", "3H"], remove: false, markSuspect: true, clearSuspect: false, retire: true });
  });

  it("never offers a cell in service its own position, and offers to remove it", () => {
    const state = fold([must(installEvent(spareCell(CELL_A), "2", context()))])[CELL_A];
    if (state === undefined) throw new Error("No state");
    expect(offeredActions(state)).toMatchObject({ installAt: ["1", "3C", "3H"], remove: true });
    expect(installEvent(state, "2", context())).toBeUndefined();
  });

  it("offers clearing only to a suspect cell, and marking only to one that is not", () => {
    const events = [must(markSuspectEvent(spareCell(CELL_A), "  Slow in oxygen  ", context()))];
    const state = fold(events)[CELL_A];
    if (state === undefined) throw new Error("No state");
    expect(state.suspectReason).toBe("Slow in oxygen");
    expect(markSuspectEvent(state, "again", context())).toBeUndefined();
    expect(offeredActions(state)).toMatchObject({ markSuspect: false, clearSuspect: true });
    const cleared = fold([...events, must(clearSuspectEvent(state, context()))])[CELL_A];
    expect(cleared?.suspect).toBe(false);
    expect(clearSuspectEvent(spareCell(CELL_A), context())).toBeUndefined();
  });

  it("refuses to remove a spare", () => {
    expect(removeEvent(spareCell(CELL_A), context())).toBeUndefined();
  });

  it("retires only with a reason that is not empty once trimmed, and offers nothing afterwards", () => {
    expect(retireEvent(spareCell(CELL_A), "   ", context())).toBeUndefined();
    const retired = must(retireEvent(spareCell(CELL_A), " Past its date ", context()));
    expect(retired).toMatchObject({ type: "cell.retired", reason: "Past its date" });
    const state = fold([retired])[CELL_A];
    if (state === undefined) throw new Error("No state");
    expect(offeredActions(state)).toEqual({ installAt: [], remove: false, markSuspect: false, clearSuspect: false, retire: false });
  });

  it("names the cell an install would take out of service, and the fold makes it a spare", () => {
    const first = must(installEvent(spareCell(CELL_A), "1", context()));
    const states = fold([first]);
    expect(displacedBy("1", CELL_B, Object.values(states))?.cellId).toBe(CELL_A);
    expect(displacedBy("2", CELL_B, Object.values(states))).toBeUndefined();
    // A cell is never said to displace itself.
    expect(displacedBy("1", CELL_A, Object.values(states))).toBeUndefined();
    const after = fold([first, must(installEvent(spareCell(CELL_B), "1", context()))]);
    expect(after[CELL_A]?.status).toBe("spare");
    expect(after[CELL_A]?.history.at(-1)).toMatchObject({ type: "cell.removed", displacedBy: CELL_B });
    expect(after[CELL_B]).toMatchObject({ status: "in-service", position: "1" });
  });

  it("stamps each event with the context it is given", () => {
    const given = context();
    expect(must(installEvent(spareCell(CELL_A), "3H", given))).toEqual({ id: given.newId, cellId: CELL_A, hlc: given.hlc, at: given.now, type: "cell.installed", position: "3H" });
  });
});
