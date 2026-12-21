/**
 * The runs a return was already found due on (engine.md rule 8.2), each with the stamp of its last
 * work then, kept in this browser's localStorage. A gap is read from the clock, and a clock can be
 * corrected or set back while the return is still owed; with this the return stays owed until it is
 * recorded, across a reload and in every tab. It is a fact about this device, not a record: it is not
 * in the export and it is not synced. The memory of this tab stands in where the browser refuses
 * localStorage.
 */
const KEY = "barefoot-choptima.returns-due";

const held = new Map<string, string>();

function store(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

function stored(): Record<string, string> {
  try {
    const value: unknown = JSON.parse(store()?.getItem(KEY) ?? "{}");
    if (typeof value !== "object" || value === null) return {};
    return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  } catch {
    return {};
  }
}

function write(all: Readonly<Record<string, string>>): void {
  try {
    store()?.setItem(KEY, JSON.stringify(all));
  } catch {
    // A browser that refuses localStorage: this tab still holds it.
  }
}

/** The stamp of the last work a return on this run was found due after, or undefined. Of two, the later. */
export function returnDueHlc(runId: string): string | undefined {
  const here = held.get(runId);
  const kept = stored()[runId];
  return here === undefined || (kept !== undefined && kept > here) ? kept : here;
}

/** Keeps that a return is due on this run after the work with this stamp. */
export function noteReturnDue(runId: string, lastWorkHlc: string): void {
  const known = returnDueHlc(runId);
  if (known !== undefined && known >= lastWorkHlc) return;
  held.set(runId, lastWorkHlc);
  write({ ...stored(), [runId]: lastWorkHlc });
}

/** Lets go of runs that ended or were deleted: nothing is owed on them. */
export function forgetReturnsDue(runIds: readonly string[]): void {
  for (const runId of runIds) held.delete(runId);
  const entries = Object.entries(stored());
  const kept = entries.filter(([runId]) => !runIds.includes(runId));
  if (kept.length < entries.length) write(Object.fromEntries(kept));
}
