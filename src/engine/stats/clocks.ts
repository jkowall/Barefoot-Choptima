/**
 * Which of two things came first, by everything that the devices' own records say of their clocks.
 *
 * Of one device the stamps are always right. Of two, the stamps and the dates have to agree
 * (`orderUnknown`), and one more thing is known: when a device's own dates go back, its clock was
 * changed, and nothing says which of the dates is wrong. So a moment is taken to be no earlier than
 * the latest date its device had given by then, and no later than the earliest it gave from then on,
 * and two devices' moments are in order only where that holds for every such date. A date more than a
 * day still to come is left out of the first of these: it would leave everything the device records
 * later in doubt until that date, which can be a year away.
 *
 * Dates cannot show a clock that was wrong and that no record shows to have been changed. Pure.
 */
import { deviceOf } from "../hlc";
import { instantMs } from "../instant";
import type { Hlc } from "../types";
import { CLOCK_SLACK_SECONDS } from "../views";
import { mayFollow, orderUnknown } from "./types";
import type { Moment } from "./types";

export interface ClockOrder {
  /** Nobody can say which of the two came first. */
  readonly orderUnknown: (a: Moment, b: Moment) => boolean;
  /** The first may have come after the second. */
  readonly mayFollow: (a: Moment, b: Moment) => boolean;
}

/** By the two moments alone, for a caller with nothing else recorded. */
export const BY_THEMSELVES: ClockOrder = { orderUnknown, mayFollow };

interface DeviceDates {
  /** In order. */
  readonly stamps: readonly Hlc[];
  /** For each, the latest date up to it that is not more than a day still to come. */
  readonly latest: readonly number[];
  /** For each, the earliest date from it on. */
  readonly earliest: readonly number[];
}

/** How far ahead a date may be and still count, in milliseconds. */
export const DATE_AHEAD_MS = 24 * 60 * 60 * 1000;

/** How many of the stamps are before this one, or up to it. */
function countUpTo(stamps: readonly Hlc[], stamp: Hlc, including: boolean): number {
  let [low, high] = [0, stamps.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    const at = stamps[middle] ?? "";
    if (at < stamp || (including && at === stamp)) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** The order that `recorded`, every moment held of every device, lets one tell. */
export function clockOrder(recorded: Iterable<Moment>, nowMs: number): ClockOrder {
  const slack = CLOCK_SLACK_SECONDS * 1000;
  const byDevice = new Map<string, { readonly hlc: Hlc; readonly at: number }[]>();
  for (const moment of recorded) {
    const [device, at] = [deviceOf(moment.hlc), instantMs(moment.at)];
    if (device === undefined || at === undefined) continue;
    const list = byDevice.get(device);
    if (list === undefined) byDevice.set(device, [{ hlc: moment.hlc, at }]);
    else list.push({ hlc: moment.hlc, at });
  }
  const dates = new Map<string, DeviceDates>();
  for (const [device, list] of byDevice) {
    list.sort((a, b) => (a.hlc < b.hlc ? -1 : a.hlc > b.hlc ? 1 : 0));
    let last = Number.NEGATIVE_INFINITY;
    const latest = list.map(({ at }) => (last = at > nowMs + DATE_AHEAD_MS ? last : Math.max(last, at)));
    let first = Number.POSITIVE_INFINITY;
    const earliest = list.map(() => 0);
    for (let index = list.length - 1; index >= 0; index -= 1) earliest[index] = first = Math.min(first, list[index]?.at ?? first);
    dates.set(device, { stamps: list.map(({ hlc }) => hlc), latest, earliest });
  }

  const unknown = (a: Moment, b: Moment): boolean => {
    const [first, second] = a.hlc < b.hlc ? [a, b] : [b, a];
    const [firstDevice, secondDevice] = [deviceOf(first.hlc), deviceOf(second.hlc)];
    if (firstDevice === secondDevice) return false;
    const [firstAt, secondAt] = [instantMs(first.at), instantMs(second.at)];
    if (firstAt === undefined || secondAt === undefined) return false;
    const [before, after] = [dates.get(firstDevice ?? ""), dates.get(secondDevice ?? "")];
    const from = Math.max(firstAt, before?.latest[countUpTo(before.stamps, first.hlc, true) - 1] ?? firstAt);
    const until = Math.min(secondAt, after?.earliest[countUpTo(after.stamps, second.hlc, false)] ?? secondAt);
    return from > until + slack;
  };
  return { orderUnknown: unknown, mayFollow: (a, b) => a.hlc > b.hlc || unknown(a, b) };
}
