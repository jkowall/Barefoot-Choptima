/**
 * Linking entries for a run that version 0.1.0 recorded (documentation/sync.md section 8.4). Its
 * entries say nothing of what came before them, so a device that receives only part of such a run
 * cannot tell. A device that holds the run whole therefore adds an entry, or a chain of them, that
 * does nothing but name its entries of 0.1.0. Pure.
 */
import { canonicalOrder } from "./fold";
import type { Hlc, Instant, RunEvent } from "./types";

/** Most ids one linking entry names, the link before it included. */
export const LINK_MAX_IDS = 500;

/**
 * The ids of the entries of version 0.1.0 that nothing covers, in canonical order. A link that names
 * one covers it, and so does an ordinary entry of a later build that names it. A note and an
 * abandonment cover nothing, because either can be added to a part of a run (rule 5.18). Judged for
 * each entry by the ids an entry itself names, never through another entry.
 */
export function uncoveredEntries(events: readonly RunEvent[]): readonly string[] {
  const covered = new Set(events.flatMap((event) => (event.type === "note.added" || event.type === "run.abandoned" ? [] : (event.after ?? []))));
  return canonicalOrder(events).ordered.filter((event) => event.after === undefined && !covered.has(event.id)).map((event) => event.id);
}

/** How many linking entries it takes to name this many ids. */
export function linkCount(ids: number): number {
  return ids <= LINK_MAX_IDS ? Math.min(ids, 1) : 1 + Math.ceil((ids - LINK_MAX_IDS) / (LINK_MAX_IDS - 1));
}

/**
 * The chain that names these entries: each link after the first names the one before it, and the
 * last says that it is, so a receiver never takes the first links for the whole. Takes one context
 * for each link (`linkCount`), each with a later stamp than the one before.
 */
export function linkEntries(runId: string, ids: readonly string[], contexts: readonly { readonly now: Instant; readonly hlc: Hlc; readonly newId: string }[]): readonly RunEvent[] {
  const links: RunEvent[] = [];
  let next = 0;
  for (const [index, { now, hlc, newId }] of contexts.entries()) {
    const before = links[index - 1];
    const named = ids.slice(next, next + LINK_MAX_IDS - (before === undefined ? 0 : 1));
    next += named.length;
    links.push({ id: newId, runId, hlc, at: now, type: "run.linked", after: before === undefined ? named : [before.id, ...named], ...(next >= ids.length ? { last: true } : {}) });
  }
  return links;
}

/** The ids of the links that say they are not the last of their chain and that no link here names (rule 5.17). */
export function cutChains(ordered: readonly RunEvent[]): ReadonlySet<string> {
  const links = ordered.filter((event) => event.type === "run.linked");
  const followed = new Set(links.flatMap((link) => link.after ?? []));
  return new Set(links.filter((link) => link.last !== true && !followed.has(link.id)).map((link) => link.id));
}
