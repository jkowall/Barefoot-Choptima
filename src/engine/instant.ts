/**
 * Strict ISO 8601 UTC instants, as recorded by the engine (rule 2.2). Parsing uses `Date.parse`
 * on a string argument, never the current time.
 */
import type { Instant } from "./types";

const INSTANT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

/** Milliseconds since the Unix epoch, or undefined when the string is not a valid UTC instant. */
export function instantMs(value: Instant): number | undefined {
  if (!INSTANT_PATTERN.test(value)) return undefined;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return undefined;
  // Rejects calendar overflow such as February 30, which some engines roll into March.
  return new Date(ms).toISOString().slice(0, 19) === value.slice(0, 19) ? ms : undefined;
}

export function isInstant(value: string): boolean {
  return instantMs(value) !== undefined;
}

/**
 * Orders two instants by the time they name. Plain string order breaks on instants written with
 * different precision, which an imported file may hold: it puts `12:00:00.500Z` before
 * `12:00:00Z`. Equal times fall back to the strings, so the order never depends on input order; a
 * string that is not a valid instant sorts first.
 */
export function compareInstants(a: Instant, b: Instant): number {
  const left = instantMs(a);
  const right = instantMs(b);
  if (left !== right) {
    if (left === undefined) return -1;
    if (right === undefined) return 1;
    return left < right ? -1 : 1;
  }
  return a < b ? -1 : a > b ? 1 : 0;
}
