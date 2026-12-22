/**
 * What the entries of every run this device holds say of the devices' clocks (`clockOrder`). Every
 * screen that shows something as the latest, or goes by it, asks this one. The entries are read, not
 * the last work of each run: a run worked on again later would hide what an earlier entry shows. Pure.
 */
import { CLOCK_SLACK_SECONDS, clockOrder, type ClockOrder } from "../engine";
import type { LoadedRun } from "./store";

/** Worked out once for each list of runs, which the store replaces when one of them changes. */
const known = new WeakMap<readonly LoadedRun[], { readonly from: number; readonly until: number; readonly order: ClockOrder }>();

export function clocksOf(runs: readonly LoadedRun[], nowMs: number): ClockOrder {
  const held = known.get(runs);
  if (held !== undefined && held.from <= nowMs && nowMs < held.until) return held.order;
  const moments = runs.flatMap((run) => run.events);
  // It changes only when a date that was still to come no longer is, to within what two clocks differ by.
  const until = moments.reduce((next, { at }) => {
    const date = Date.parse(at) - CLOCK_SLACK_SECONDS * 1000;
    return date > nowMs && date < next ? date : next;
  }, Number.POSITIVE_INFINITY);
  const order = clockOrder(moments, nowMs);
  known.set(runs, { from: nowMs, until, order });
  return order;
}
