/**
 * Which of two things came first, by everything that the devices' own records say of their clocks.
 *
 * Of one device the stamps are always right. Of two, the stamps and the dates have to agree
 * (`orderUnknown`), and one more thing is known: when a device's own dates go back, its clock was
 * changed, and nothing says which of the dates is wrong. So a moment is taken to be no earlier than
 * the latest date its device had given by then, and no later than the earliest it gave from then on,
 * and two devices' moments are in order only where that holds for every such date. A date still to
 * come says only that the clock was wrong when it was given. It is left out of the first of these: it
 * would leave everything the device records later in doubt until that date.
 *
 * One thing goes before every date: an entry names the ones of its run that its device then held
 * (`after`), so what the other device had recorded by then came first, whatever the clocks say.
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
  /** The earliest date its device gave from then on, in milliseconds: its own, unless the clock went back later. */
  readonly earliest: (moment: Moment) => number | undefined;
}

/** A moment, and as an entry of a run, its id and the entries it names (`EventBase.after`). */
export interface Recorded extends Moment {
  readonly id?: string;
  readonly after?: readonly string[];
}

/** By the two moments alone, for a caller with nothing else recorded. */
export const BY_THEMSELVES: ClockOrder = { orderUnknown, mayFollow, earliest: ({ at }) => instantMs(at) };

interface DeviceDates {
  /** In order. */
  readonly stamps: readonly Hlc[];
  /** For each, the latest date up to it that is not still to come. */
  readonly latest: readonly number[];
  /** For each, the earliest date from it on. */
  readonly earliest: readonly number[];
  /** For each, the last stamp of every other device that this one then held. */
  readonly heard: readonly ReadonlyMap<string, Hlc>[];
}

interface Entry {
  readonly hlc: Hlc;
  readonly at: number;
  readonly device: string;
  readonly id: string | undefined;
  readonly after: readonly string[];
}

const NOTHING: ReadonlyMap<string, Hlc> = new Map();

/** What each entry's device had of the others when it recorded it. An entry is stamped later than all of that. */
function heardBy(entries: readonly Entry[]): ReadonlyMap<Entry, ReadonlyMap<string, Hlc>> {
  const heard = new Map<Entry, ReadonlyMap<string, Hlc>>();
  const byDevice = new Map<string, ReadonlyMap<string, Hlc>>();
  const byId = new Map<string, Entry>();
  for (const entry of [...entries].sort((a, b) => (a.hlc < b.hlc ? -1 : a.hlc > b.hlc ? 1 : 0))) {
    const before = byDevice.get(entry.device) ?? NOTHING;
    let now: Map<string, Hlc> | undefined;
    const add = (device: string, stamp: Hlc) => {
      if (device === entry.device || stamp <= ((now ?? before).get(device) ?? "")) return;
      (now ??= new Map(before)).set(device, stamp);
    };
    for (const id of entry.after) {
      const named = byId.get(id);
      if (named === undefined || named.device === entry.device) continue;
      add(named.device, named.hlc);
      for (const [device, stamp] of heard.get(named) ?? NOTHING) add(device, stamp);
    }
    // One map serves every entry until the device hears something new.
    heard.set(entry, now ?? before);
    byDevice.set(entry.device, now ?? before);
    if (entry.id !== undefined) byId.set(entry.id, entry);
  }
  return heard;
}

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
export function clockOrder(recorded: Iterable<Recorded>, nowMs: number): ClockOrder {
  const slack = CLOCK_SLACK_SECONDS * 1000;
  const byDevice = new Map<string, Entry[]>();
  for (const moment of recorded) {
    const [device, at] = [deviceOf(moment.hlc), instantMs(moment.at)];
    if (device === undefined || at === undefined) continue;
    const entry: Entry = { hlc: moment.hlc, at, device, id: moment.id, after: moment.after ?? [] };
    const list = byDevice.get(device);
    if (list === undefined) byDevice.set(device, [entry]);
    else list.push(entry);
  }
  const heard = heardBy([...byDevice.values()].flat());
  const dates = new Map<string, DeviceDates>();
  for (const [device, list] of byDevice) {
    list.sort((a, b) => (a.hlc < b.hlc ? -1 : a.hlc > b.hlc ? 1 : 0));
    let last = Number.NEGATIVE_INFINITY;
    const latest = list.map(({ at }) => (last = at > nowMs + slack ? last : Math.max(last, at)));
    let first = Number.POSITIVE_INFINITY;
    const earliest = list.map(() => 0);
    for (let index = list.length - 1; index >= 0; index -= 1) earliest[index] = first = Math.min(first, list[index]?.at ?? first);
    dates.set(device, { stamps: list.map(({ hlc }) => hlc), latest, earliest, heard: list.map((entry) => heard.get(entry) ?? NOTHING) });
  }

  const unknown = (a: Moment, b: Moment): boolean => {
    const [first, second] = a.hlc < b.hlc ? [a, b] : [b, a];
    const [firstDevice, secondDevice] = [deviceOf(first.hlc), deviceOf(second.hlc)];
    if (firstDevice === secondDevice) return false;
    const [firstAt, secondAt] = [instantMs(first.at), instantMs(second.at)];
    if (firstAt === undefined || secondAt === undefined) return false;
    const [before, after] = [dates.get(firstDevice ?? ""), dates.get(secondDevice ?? "")];
    if (first.hlc <= (after?.heard[countUpTo(after.stamps, second.hlc, true) - 1]?.get(firstDevice ?? "") ?? "")) return false;
    const from = Math.max(firstAt, before?.latest[countUpTo(before.stamps, first.hlc, true) - 1] ?? firstAt);
    const until = Math.min(secondAt, after?.earliest[countUpTo(after.stamps, second.hlc, false)] ?? secondAt);
    return from > until + slack;
  };
  const earliest = (moment: Moment): number | undefined => {
    const of = dates.get(deviceOf(moment.hlc) ?? "");
    const at = instantMs(moment.at);
    const since = of?.earliest[countUpTo(of.stamps, moment.hlc, false)];
    return at === undefined || since === undefined ? at : Math.min(at, since);
  };
  return { orderUnknown: unknown, mayFollow: (a, b) => a.hlc > b.hlc || unknown(a, b), earliest };
}
