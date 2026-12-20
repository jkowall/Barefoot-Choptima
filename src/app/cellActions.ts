/**
 * The one place that builds cell events, and says which actions a cell's state offers.
 *
 * Cells have no engine command layer. An action on a cell is one `CellEvent` built here from a
 * context taken from the repository's clock (the instant, a stamp, and a UUIDv7) and stored with
 * `appendCellEvent`. The cell fold (src/engine/cells/fold.ts) decides the state for any order of
 * events, and storage refuses a malformed event, so nothing here can corrupt a record. This module
 * keeps meaningless entries out of a cell's history: the screen offers nothing the fold would
 * ignore or that changes nothing, such as removing a spare, clearing a cell that is not suspect, or
 * installing a cell where it already is. No screen builds a cell event inline.
 *
 * Pure: no React, no storage, no clock.
 */
import type { CellPosition } from "../checklists/types";
import { CELL_POSITIONS, foldCells } from "../engine";
import type { CellEvent, CellState, CommandContext } from "../engine";

/** What a cell event needs from the repository's clock: the instant, a stamp, and a fresh id. */
export type CellContext = Pick<CommandContext, "now" | "hlc" | "newId">;

export interface CellActionsOffered {
  /** Positions the cell can be installed at: every position but the one it holds. None once retired. */
  readonly installAt: readonly CellPosition[];
  /** Only a cell in service can be removed. */
  readonly remove: boolean;
  /** A cell that is not suspect and not retired can be marked suspect. */
  readonly markSuspect: boolean;
  /** A suspect cell that is not retired can be cleared. */
  readonly clearSuspect: boolean;
  /** Any cell that is not retired can be retired. */
  readonly retire: boolean;
}

export function offeredActions(state: CellState): CellActionsOffered {
  const retired = state.status === "retired";
  return {
    installAt: retired ? [] : CELL_POSITIONS.filter((position) => !(state.status === "in-service" && state.position === position)),
    remove: state.status === "in-service",
    markSuspect: !retired && !state.suspect,
    clearSuspect: !retired && state.suspect,
    retire: !retired,
  };
}

/**
 * The cell that installing at `position` would take out of service, if any: the cell in service
 * there now, unless it is the cell being installed. The screen names it before the install.
 */
export function displacedBy(position: CellPosition, cellId: string, states: readonly CellState[]): CellState | undefined {
  return states.find((other) => other.cellId !== cellId && other.status === "in-service" && other.position === position);
}

/**
 * The cells that deleting `cellId` puts back in service, each with its position, in position
 * order. Deleting a cell removes its events, its installs included, so a cell that one of its
 * installs took out of service is in service again, unless a later event moved it. How cell
 * history is stored is unchanged: the delete confirmation names these cells, so the diver can
 * remove one that really came out.
 */
export function restoredByDeleting(cellId: string, events: readonly CellEvent[]): readonly { readonly cellId: string; readonly position: CellPosition }[] {
  const before = foldCells(events);
  const after = foldCells(events.filter((event) => event.cellId !== cellId));
  const restored: { cellId: string; position: CellPosition }[] = [];
  for (const state of Object.values(after)) {
    if (state.cellId === cellId || state.status !== "in-service" || state.position === undefined) continue;
    const was = before[state.cellId];
    if (was?.status === "in-service" && was.position === state.position) continue;
    restored.push({ cellId: state.cellId, position: state.position });
  }
  return restored.sort((a, b) => CELL_POSITIONS.indexOf(a.position) - CELL_POSITIONS.indexOf(b.position));
}

function base(context: CellContext, cellId: string) {
  return { id: context.newId, cellId, hlc: context.hlc, at: context.now };
}

/** Installs the cell at a position. Undefined when the state does not offer that position. */
export function installEvent(state: CellState, position: CellPosition, context: CellContext): CellEvent | undefined {
  if (!offeredActions(state).installAt.includes(position)) return undefined;
  return { ...base(context, state.cellId), type: "cell.installed", position };
}

/** Takes a cell in service out of service; it becomes a spare. */
export function removeEvent(state: CellState, context: CellContext): CellEvent | undefined {
  if (!offeredActions(state).remove) return undefined;
  return { ...base(context, state.cellId), type: "cell.removed" };
}

/** Marks the cell suspect. The reason is kept exactly as typed; a reason that is only space is left out. */
export function markSuspectEvent(state: CellState, reason: string, context: CellContext): CellEvent | undefined {
  if (!offeredActions(state).markSuspect) return undefined;
  return { ...base(context, state.cellId), type: "cell.marked-suspect", ...(reason.trim() === "" ? {} : { reason }) };
}

export function clearSuspectEvent(state: CellState, context: CellContext): CellEvent | undefined {
  if (!offeredActions(state).clearSuspect) return undefined;
  return { ...base(context, state.cellId), type: "cell.cleared-suspect" };
}

/** Retires the cell for good. A reason is required, not only space, and kept exactly as typed. */
export function retireEvent(state: CellState, reason: string, context: CellContext): CellEvent | undefined {
  if (!offeredActions(state).retire || reason.trim() === "") return undefined;
  return { ...base(context, state.cellId), type: "cell.retired", reason };
}

/** Whether an install asks first, and in which form. */
export type InstallPrompt =
  | { readonly ask: false }
  | {
      readonly ask: true;
      /**
       * "irreversible" when the cell is expired or suspect: no gold button, a neutral confirm, focus on
       * Cancel, because the app does not steer toward putting such a cell in service. "forward" when
       * it only displaces another cell.
       */
      readonly tone: "forward" | "irreversible";
      readonly expired: boolean;
      readonly suspect: boolean;
      readonly displaced?: CellState;
    };

/**
 * An install of a cell past its expiry or marked suspect always asks, in the irreversible form,
 * whether or not it displaces a cell. Any other install asks only when it displaces a cell, in the
 * ordinary form. The app records the install either way; it does not block.
 */
export function installPrompt(state: CellState, expired: boolean, displaced: CellState | undefined): InstallPrompt {
  const suspect = state.suspect;
  if (!expired && !suspect && displaced === undefined) return { ask: false };
  return {
    ask: true,
    tone: expired || suspect ? "irreversible" : "forward",
    expired,
    suspect,
    ...(displaced === undefined ? {} : { displaced }),
  };
}
