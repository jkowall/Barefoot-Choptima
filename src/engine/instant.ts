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
