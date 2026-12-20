/**
 * When this device last exported everything, kept in this browser's localStorage. It is a fact
 * about this device, not a record: it is not in the export, it is not synced, and clearing the
 * site's data clears it with the records. Nothing here is a backup.
 */
const KEY = "barefoot-choptima.last-export-at";

function store(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

/** The instant of the last export of everything on this device, or undefined when none was made. */
export function lastExportAt(): string | undefined {
  try {
    const value = store()?.getItem(KEY);
    return value === null || value === undefined || Number.isNaN(Date.parse(value)) ? undefined : value;
  } catch {
    return undefined;
  }
}

export function noteExport(at: string): void {
  try {
    store()?.setItem(KEY, at);
  } catch {
    // A browser that refuses localStorage: the screen keeps saying no export is recorded.
  }
}
