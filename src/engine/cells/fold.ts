/**
 * Cell state folded from cell events. Pure and order independent: events are deduplicated by id
 * and applied in ascending `hlc`, then `id`, so every device holding the same events computes the
 * same states.
 *
 * Installing a cell at a position displaces the cell that held it, which becomes a spare and gains
 * a `cell.removed` history entry naming the installed cell (`displacedBy`). A cell
 * installed while it is in service elsewhere moves. A retired cell stays retired.
 */
import type { CellPosition } from "../../checklists/types";
import { canonicalJson } from "../fold";
import type { CellEvent, CellHistoryEntry, CellState } from "./types";

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** One event per id (the lower stamp, then the lower canonical JSON, on a clash), in canonical order. */
export function canonicalCellEvents(events: readonly CellEvent[]): readonly CellEvent[] {
  const byId = new Map<string, { readonly event: CellEvent; readonly json: string }>();
  for (const event of events) {
    const json = canonicalJson(event);
    const kept = byId.get(event.id);
    if (kept === undefined || (compare(event.hlc, kept.event.hlc) || compare(json, kept.json)) < 0) byId.set(event.id, { event, json });
  }
  return [...byId.values()].map((entry) => entry.event).sort((a, b) => compare(a.hlc, b.hlc) || compare(a.id, b.id));
}

/** The state of a cell that has no events: a spare, not suspect, with no history. */
export function spareCell(cellId: string): CellState {
  return { cellId, status: "spare", suspect: false, history: [] };
}

function historyEntry(event: CellEvent): CellHistoryEntry {
  switch (event.type) {
    case "cell.installed":
      return { at: event.at, type: event.type, position: event.position };
    case "cell.marked-suspect":
      return { at: event.at, type: event.type, ...(event.reason === undefined ? {} : { reason: event.reason }) };
    case "cell.retired":
      return { at: event.at, type: event.type, reason: event.reason };
    default:
      return { at: event.at, type: event.type };
  }
}

/** A state with only the given optional fields kept; cleared fields are left out, not set to undefined. */
function rebuild(state: CellState, status: CellState["status"], fields: { position?: CellState["position"]; suspect: boolean; suspectReason?: string; retiredReason?: string }, history = state.history): CellState {
  return {
    cellId: state.cellId,
    status,
    ...(fields.position === undefined ? {} : { position: fields.position }),
    suspect: fields.suspect,
    ...(fields.suspectReason === undefined ? {} : { suspectReason: fields.suspectReason }),
    ...(fields.retiredReason === undefined ? {} : { retiredReason: fields.retiredReason }),
    history,
  };
}

/**
 * Takes a cell out of service because another cell was installed in its position. Its history
 * gains a `cell.removed` entry at the install's instant naming the installed cell, so it shows why.
 */
function displace(state: CellState, install: CellEvent & { readonly type: "cell.installed" }): CellState {
  const entry: CellHistoryEntry = { at: install.at, type: "cell.removed", position: install.position, displacedBy: install.cellId };
  return rebuild(state, "spare", { suspect: state.suspect, suspectReason: state.suspectReason, retiredReason: state.retiredReason }, [...state.history, entry]);
}

function apply(state: CellState, event: CellEvent): CellState {
  const history = [...state.history, historyEntry(event)];
  const keep = { position: state.position, suspect: state.suspect, suspectReason: state.suspectReason, retiredReason: state.retiredReason };
  switch (event.type) {
    case "cell.installed":
      return rebuild(state, "in-service", { ...keep, position: event.position }, history);
    case "cell.removed":
      return rebuild(state, "spare", { ...keep, position: undefined }, history);
    case "cell.marked-suspect":
      return rebuild(state, state.status, { ...keep, suspect: true, suspectReason: event.reason }, history);
    case "cell.cleared-suspect":
      return rebuild(state, state.status, { ...keep, suspect: false, suspectReason: undefined }, history);
    case "cell.retired":
      return rebuild(state, "retired", { ...keep, position: undefined, retiredReason: event.reason }, history);
  }
}

/**
 * Folds every cell's events together, because an install moves other cells. Returns the state of
 * each cell named by an event, keyed by cell id. Once retired, a cell's install and remove events
 * change nothing and are left out of its history; its suspect flag still follows its events.
 */
export function foldCells(events: readonly CellEvent[]): Readonly<Record<string, CellState>> {
  const states = new Map<string, CellState>();
  for (const event of canonicalCellEvents(events)) {
    const current = states.get(event.cellId) ?? spareCell(event.cellId);
    if (current.status === "retired" && (event.type === "cell.installed" || event.type === "cell.removed")) {
      states.set(event.cellId, current);
      continue;
    }
    if (event.type === "cell.installed") {
      for (const [otherId, other] of states) {
        if (otherId !== event.cellId && other.status === "in-service" && other.position === event.position) states.set(otherId, displace(other, event));
      }
    }
    states.set(event.cellId, apply(current, event));
  }
  return Object.fromEntries(states);
}

/** The cell in service at each position, for `completeStep`'s `cellsByPosition`. */
export function cellsByPosition(states: Readonly<Record<string, CellState>>): Partial<Record<CellPosition, string>> {
  const result: Partial<Record<CellPosition, string>> = {};
  for (const state of Object.values(states)) {
    if (state.status === "in-service" && state.position !== undefined) result[state.position] = state.cellId;
  }
  return result;
}
