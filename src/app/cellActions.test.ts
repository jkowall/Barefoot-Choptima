import { describe, expect, it } from "vitest";
import { foldCells, spareCell } from "../engine";
import type { CellEvent, CellState } from "../engine";
import { cellEventProblems } from "../storage";
import {
  clearSuspectEvent,
  displacedBy,
  installEvent,
  installPrompt,
  markSuspectEvent,
  offeredActions,
  removeEvent,
  restoredByDeleting,
  retireEvent,
  type CellContext,
} from "./cellActions";

const CELL_A = "01936b2e-0000-7000-8000-00000000000a";
const CELL_B = "01936b2e-0000-7000-8000-00000000000b";
const CELL_C = "01936b2e-0000-7000-8000-00000000000c";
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
    expect(state.suspectReason).toBe("  Slow in oxygen  ");
    expect(markSuspectEvent(state, "again", context())).toBeUndefined();
    expect(offeredActions(state)).toMatchObject({ markSuspect: false, clearSuspect: true });
    const cleared = fold([...events, must(clearSuspectEvent(state, context()))])[CELL_A];
    expect(cleared?.suspect).toBe(false);
    expect(clearSuspectEvent(spareCell(CELL_A), context())).toBeUndefined();
  });

  it("refuses to remove a spare", () => {
    expect(removeEvent(spareCell(CELL_A), context())).toBeUndefined();
  });

  it("retires only with a reason that is not only space, kept exactly as typed, and offers nothing afterwards", () => {
    expect(retireEvent(spareCell(CELL_A), "   ", context())).toBeUndefined();
    const retired = must(retireEvent(spareCell(CELL_A), " Past its date ", context()));
    expect(retired).toMatchObject({ type: "cell.retired", reason: " Past its date " });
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

describe("which installs ask first", () => {
  const other = { ...spareCell(CELL_B), status: "in-service" as const, position: "1" as const };
  const suspect = { ...spareCell(CELL_A), suspect: true, suspectReason: "Slow" };

  it("does not ask for a cell that is neither expired nor suspect and displaces nothing", () => {
    expect(installPrompt(spareCell(CELL_A), false, undefined)).toEqual({ ask: false });
  });

  it("asks in the ordinary form when the install only displaces a cell", () => {
    expect(installPrompt(spareCell(CELL_A), false, other)).toEqual({ ask: true, tone: "forward", expired: false, suspect: false, displaced: other });
  });

  it("always asks in the irreversible form for an expired or suspect cell, displacing or not", () => {
    expect(installPrompt(spareCell(CELL_A), true, undefined)).toEqual({ ask: true, tone: "irreversible", expired: true, suspect: false });
    expect(installPrompt(suspect, false, undefined)).toEqual({ ask: true, tone: "irreversible", expired: false, suspect: true });
    expect(installPrompt(suspect, true, other)).toEqual({ ask: true, tone: "irreversible", expired: true, suspect: true, displaced: other });
  });
});

describe("the cells a delete puts back in service", () => {
  const must = (event: CellEvent | undefined): CellEvent => {
    if (event === undefined) throw new Error("The action is not offered");
    return event;
  };
  const stateOf = (events: readonly CellEvent[], cellId: string): CellState => foldCells(events)[cellId] ?? spareCell(cellId);
  const installed = (events: readonly CellEvent[], cellId: string, position: "1" | "2"): CellEvent => must(installEvent(stateOf(events, cellId), position, context()));

  it("names the cell that the deleted cell's install took out of service, with its position", () => {
    const a = installed([], CELL_A, "1");
    const b = installed([a], CELL_B, "1");
    expect(stateOf([a, b], CELL_A).status).toBe("spare");
    expect(restoredByDeleting(CELL_B, [a, b])).toEqual([{ cellId: CELL_A, position: "1" }]);
    expect(restoredByDeleting(CELL_A, [a, b])).toEqual([]);
  });

  it("names nothing when a later event moved that cell, or another cell took the position", () => {
    const a = installed([], CELL_A, "1");
    const b = installed([a], CELL_B, "1");
    expect(restoredByDeleting(CELL_B, [a, b, installed([a, b], CELL_A, "2")])).toEqual([]);
    expect(restoredByDeleting(CELL_B, [a, b, installed([a, b], CELL_C, "1")])).toEqual([]);
    expect(restoredByDeleting(CELL_B, [a, b, must(retireEvent(stateOf([a, b], CELL_A), "Past its date", context()))])).toEqual([]);
  });
});
