/**
 * The browser's answers about keeping the records, for Today's storage line and Export and
 * import in Settings. The answers come from src/platform/storageFacts.ts, the one module that asks.
 */
import { useEffect, useState } from "react";
import { runningInstalled, storagePersisted, type BrowserAnswer } from "../platform/storageFacts";

export interface StorageFacts {
  readonly installed: BrowserAnswer;
  /** Undefined until the browser has answered. */
  readonly persisted?: BrowserAnswer;
  readonly setPersisted: (answer: BrowserAnswer) => void;
}

export function useStorageFacts(): StorageFacts {
  const [installed] = useState<BrowserAnswer>(runningInstalled);
  const [persisted, setPersisted] = useState<BrowserAnswer | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    void storagePersisted().then((answer) => { if (!cancelled) setPersisted(answer); });
    return () => { cancelled = true; };
  }, []);
  return { installed, ...(persisted === undefined ? {} : { persisted }), setPersisted };
}

/**
 * On a device that does not sync, Today's storage line shows while all three hold: the device holds at least one run or cell, the
 * app is not installed, and storage is not persistent. An answer of "unknown" is not a yes, so the
 * line shows; it waits for the browser's answer about persistence before it appears.
 */
export function showStorageLine(facts: Pick<StorageFacts, "installed" | "persisted">, holdsRecords: boolean): boolean {
  return holdsRecords && facts.installed !== "yes" && facts.persisted !== undefined && facts.persisted !== "yes";
}
