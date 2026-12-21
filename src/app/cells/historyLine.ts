import type { CellState } from "../../engine";
import type { CellEntry } from "../store";
import { CELLS } from "../words";

/** One entry of a cell's history in words: shared by the cell's page and the unit report. */
export function cellHistoryLine(entry: CellState["history"][number], cells: readonly CellEntry[]): string {
  switch (entry.type) {
    case "cell.installed":
      return CELLS.historyInstalled(entry.position ?? "");
    case "cell.removed": {
      if (entry.displacedBy === undefined) return CELLS.historyRemoved;
      const by = cells.find((cell) => cell.record.id === entry.displacedBy);
      return by === undefined ? CELLS.historyDisplacedUnknown(entry.position ?? "") : CELLS.historyDisplaced(entry.position ?? "", by.record.serial);
    }
    case "cell.marked-suspect":
      return CELLS.historySuspect;
    case "cell.cleared-suspect":
      return CELLS.historyCleared;
    case "cell.retired":
      return CELLS.historyRetired;
  }
}
