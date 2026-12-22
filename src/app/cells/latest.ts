/**
 * The latest readings Cells and Status show for a cell, or for a position with no registered cell:
 * the last one typed in each gas, as typed, and whether a newer one stands in a run that does not
 * count. Pure.
 */
import type { ReadingGas } from "../../checklists/types";
import type { CellPoint } from "../../engine";
import { newerUnresolvedReading, type ReadingOf } from "../omitted";
import type { LoadedRun } from "../store";

export interface LatestReadings {
  readonly air: CellPoint["air"];
  readonly oxygen: CellPoint["oxygen"];
  /** Rule 5.17: a newer reading is in a run whose records clash, so it is not one of these. */
  readonly newerLeftOut: boolean;
}

/** The last reading in this gas. Each gas apart: two runs open at once can take their air and oxygen in turns. */
export function newestReading(points: readonly CellPoint[], gas: ReadingGas): CellPoint["air"] {
  return points.map((point) => point[gas]).reduce((last, reading) => (reading !== undefined && (last === undefined || reading.hlc >= last.hlc) ? reading : last), undefined);
}

/** `points` are the cell's or the position's readings, oldest first, from the runs that count. */
export function latestReadings(points: readonly CellPoint[], runs: readonly LoadedRun[], sought: ReadingOf): LatestReadings {
  const [air, oxygen] = [newestReading(points, "air"), newestReading(points, "oxygen")];
  return { air, oxygen, newerLeftOut: newerUnresolvedReading(runs, sought, "air", air?.hlc) || newerUnresolvedReading(runs, sought, "oxygen", oxygen?.hlc) };
}
