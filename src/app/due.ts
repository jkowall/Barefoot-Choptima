/**
 * What is due on Today: cells that are expired or close to expiry, cells marked suspect, and cells
 * in service with no dates. A retired cell is never due. The levels and every word come from the
 * engine's cell modules; this file only chooses which cells to list.
 */
import { CELL_POSITIONS, cellExpiry, expiryLevel, foldCells } from "../engine";
import type { CellPosition } from "../checklists/types";
import type { CalendarDate, CellEvent, CellState, ExpiryLevel } from "../engine";
import { describeExpiry, SUSPECT_CELL_NOTE } from "../engine/cells/messages";
import type { ExpiryMessage, Notice } from "../engine/cells/messages";
import type { HeldChange } from "../storage";
import type { AppState, CellEntry } from "./store";

/** Levels that put a cell on Today: warnings start at 60 days, then 30 and 7, then expired. */
const DUE_LEVELS: ReadonlySet<ExpiryLevel> = new Set(["expired", "within-7-days", "within-30-days", "within-60-days"]);

export interface DueCell {
  readonly entry: CellEntry;
  readonly position?: CellPosition;
  readonly expiry?: ExpiryMessage;
  /** The day it expires, when the expiry is due and a date is known. */
  readonly expiresOn?: CalendarDate;
  readonly suspect?: Notice;
}

const POSITION_ORDER: readonly string[] = ["1", "2", "3C", "3H"];

export function dueCells(cells: readonly CellEntry[], today: string): readonly DueCell[] {
  const due: DueCell[] = [];
  for (const entry of cells) {
    const { state, record } = entry;
    if (state.status === "retired") continue;
    const expiry = cellExpiry(record);
    const level = expiryLevel(expiry, today);
    const expiryDue = DUE_LEVELS.has(level) || (level === "unknown" && state.status === "in-service");
    if (!expiryDue && !state.suspect) continue;
    due.push({
      entry,
      ...(state.position === undefined ? {} : { position: state.position }),
      ...(expiryDue ? { expiry: describeExpiry(expiry, level, state.status, record.doNotUseAfter) } : {}),
      ...(expiryDue && expiry.expiresOn !== undefined ? { expiresOn: expiry.expiresOn } : {}),
      ...(state.suspect ? { suspect: SUSPECT_CELL_NOTE } : {}),
    });
  }
  return due.sort((a, b) => POSITION_ORDER.indexOf(a.position ?? "z") - POSITION_ORDER.indexOf(b.position ?? "z") || (a.entry.record.serial < b.entry.record.serial ? -1 : 1));
}

/** Suspect and expired cells, then the ones with a date coming, then the ones with none. */
function urgency({ suspect, expiry, expiresOn }: DueCell): number {
  if (suspect?.severity === "alert" || expiry?.severity === "alert") return 0;
  return expiresOn === undefined ? 2 : 1;
}

/** Today's order: the most urgent first, a cell in service before a spare, then the earlier date. Cells alike in all three keep their order. */
export function mostUrgentFirst(due: readonly DueCell[]): readonly DueCell[] {
  const spare = ({ position }: DueCell) => (position === undefined ? 1 : 0);
  const date = ({ expiresOn }: DueCell) => expiresOn ?? "9999";
  return [...due].sort((a, b) => urgency(a) - urgency(b) || spare(a) - spare(b) || (date(a) === date(b) ? 0 : date(a) < date(b) ? -1 : 1));
}

/**
 * The cells in service whose record is not here, by position, as when only a cell's entries have
 * come from another device: nothing here says when such a cell expires. Its entries still say
 * whether it is marked suspect.
 */
export function cellsWithoutDetails(cells: readonly CellEntry[], events: readonly CellEvent[]): readonly (CellState & { readonly position: CellPosition })[] {
  const known = new Set(cells.map(({ record }) => record.id));
  const missing = Object.values(foldCells(events)).filter(({ cellId, status }) => status === "in-service" && !known.has(cellId));
  return CELL_POSITIONS.flatMap((position) => missing.filter((state) => state.position === position).map((state) => ({ ...state, position })));
}

/** The spare or the retired cells whose details are not here: none of the cells listed says that such a one is there. */
export function othersWithoutDetails(cells: readonly CellEntry[], events: readonly CellEvent[], status: "spare" | "retired"): readonly CellState[] {
  const known = new Set(cells.map((entry) => entry.record.id));
  return Object.values(foldCells(events)).filter((state) => state.status === status && !known.has(state.cellId));
}

/** Every cell there is a trace of here, its details or its entries. A deleted cell leaves neither. */
export function existingCells(cells: readonly CellEntry[], events: readonly CellEvent[]): ReadonlySet<string> {
  return new Set([...cells.map((entry) => entry.record.id), ...Object.keys(foldCells(events))]);
}

/** The cells that are not retired and have no date to tell their expiry by. */
export function undatedCells(cells: readonly CellEntry[], today: string): readonly CellEntry[] {
  return cells.filter(({ record, state }) => state.status !== "retired" && expiryLevel(cellExpiry(record), today) === "unknown");
}

/** Whether something about the cells is missing here, so nothing is said of them as a whole. */
export function cellsUncertain({ cells, cellEvents, cellsHeld }: Pick<AppState, "cells" | "cellEvents" | "cellsHeld">): boolean {
  return cellsWithoutDetails(cells, cellEvents).length > 0 || othersWithoutDetails(cells, cellEvents, "spare").length > 0 || cellsHeld.length > 0;
}

/**
 * The changes to a cell, or to its entries, that came from another device and could not be applied:
 * what the cells show, an expiry date included, may be out of date.
 */
export function heldCellChanges(held: readonly HeldChange[]): readonly HeldChange[] {
  return held.filter(({ kind }) => kind === "cellRecord" || kind === "cellEvent");
}

/** In-service cells past their expiry date: starting a build with one needs an acknowledgement. */
export function expiredInService(cells: readonly CellEntry[], today: string): readonly { readonly entry: CellEntry; readonly expiresOn: string }[] {
  return cells.flatMap((entry) => {
    if (entry.state.status !== "in-service") return [];
    const expiry = cellExpiry(entry.record);
    return expiryLevel(expiry, today) === "expired" && expiry.expiresOn !== undefined ? [{ entry, expiresOn: expiry.expiresOn }] : [];
  });
}
