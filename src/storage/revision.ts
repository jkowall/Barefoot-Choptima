/** Which version of a log a screen was read from, so storage can tell whether it still stands. */
import type { Hlc } from "../engine";
import type { LogRevision } from "./types";

export function logRevision(events: readonly { readonly hlc: Hlc }[]): LogRevision {
  return { lastHlc: events.reduce<Hlc>((max, { hlc }) => (hlc > max ? hlc : max), ""), eventCount: events.length };
}

export function isAt(revision: LogRevision, events: readonly { readonly hlc: Hlc }[]): boolean {
  const now = logRevision(events);
  return now.lastHlc === revision.lastHlc && now.eventCount === revision.eventCount;
}
