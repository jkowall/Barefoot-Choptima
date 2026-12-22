/**
 * The latest readings Cells and Status show for a cell, or for a position with no registered cell:
 * the last one typed in each gas, as typed, and whether a newer one stands in a run that does not
 * count. Pure.
 */
import type { ReadingGas } from "../../checklists/types";
import { BY_THEMSELVES, type CellPoint, type ClockOrder, type Moment } from "../../engine";
import { newerUnresolvedReading, type ReadingOf } from "../omitted";
import type { LoadedRun } from "../store";

export interface LatestReadings {
  readonly air: CellPoint["air"];
  readonly oxygen: CellPoint["oxygen"];
  /** Rule 5.17: a newer reading is in a run whose records clash, so it is not one of these. */
  readonly newerLeftOut: boolean;
  /** The points these are of: the run and the position each was read in, which can differ. */
  readonly airFrom: CellPoint | undefined;
  readonly oxygenFrom: CellPoint | undefined;
  /** The last point with both readings, and so with a ratio. The readings above can be later ones. */
  readonly ratioFrom: CellPoint | undefined;
  /** As `newerLeftOut`, for a reading newer than that ratio. */
  readonly newerPairLeftOut: boolean;
  /** Another device read it at a time that its clock puts after one of these, or after the last point, and the stamps before (`orderUnknown`). */
  readonly orderUnknown: boolean;
}

/** The point with the last reading in this gas. Each gas apart: two runs open at once can take their air and oxygen in turns. */
function newestPoint(points: readonly CellPoint[], gas: ReadingGas): CellPoint | undefined {
  const stamp = (point: CellPoint | undefined) => point?.[gas]?.hlc ?? "";
  return points.filter((point) => point[gas] !== undefined).reduce<CellPoint | undefined>((last, point) => (stamp(point) >= stamp(last) ? point : last), undefined);
}

/** The last reading in this gas, as `newestPoint` finds it. */
export function newestReading(points: readonly CellPoint[], gas: ReadingGas): CellPoint["air"] {
  return newestPoint(points, gas)?.[gas];
}

/** `points` are the cell's or the position's readings, oldest first, from the runs that count. */
export function latestReadings(points: readonly CellPoint[], runs: readonly LoadedRun[], sought: ReadingOf, clocks: ClockOrder = BY_THEMSELVES): LatestReadings {
  const [airFrom, oxygenFrom] = [newestPoint(points, "air"), newestPoint(points, "oxygen")];
  const ratioFrom = points.filter((point) => point.ratio !== undefined).at(-1);
  // The cell's page and the report show the check of the last point, whichever gas it holds.
  const last = points.at(-1);
  const leftOutSince = (air?: Moment, oxygen?: Moment) => newerUnresolvedReading(runs, sought, "air", air, clocks) || newerUnresolvedReading(runs, sought, "oxygen", oxygen, clocks);
  return {
    air: airFrom?.air,
    oxygen: oxygenFrom?.oxygen,
    airFrom,
    oxygenFrom,
    ratioFrom,
    newerLeftOut: leftOutSince(airFrom?.air, oxygenFrom?.oxygen),
    newerPairLeftOut: ratioFrom !== undefined && leftOutSince(ratioFrom, ratioFrom),
    orderUnknown: ([airFrom?.air, oxygenFrom?.oxygen] as const).some((shown, index) => shown !== undefined && points.some((point) => {
      const other = index === 0 ? point.air : point.oxygen;
      return other !== undefined && clocks.orderUnknown(other, shown);
    })) || (ratioFrom !== undefined && points.some((point) => point.ratio !== undefined && clocks.orderUnknown(point, ratioFrom)))
      || (last !== undefined && points.some((point) => clocks.orderUnknown(point, last))),
  };
}
