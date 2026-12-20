/**
 * What the browser says about keeping this app's records: whether the app is running installed,
 * whether its storage is persistent, and the one request that asks the browser to keep it. Nothing
 * else in the app touches these interfaces. Each answer is "unknown" where the browser has no such
 * interface, or where asking it failed.
 *
 * A browser can remove what a site has stored, IndexedDB included, for example when the site has
 * not been opened for a while or the device is short of space. Installing the app and persistent
 * storage make that less likely; neither is a promise. Until sync exists, an exported file is the
 * only copy outside this browser.
 */
export type BrowserAnswer = "yes" | "no" | "unknown";

/** Installed: opened from the Home Screen or as an installed app, not in a browser tab. */
export function runningInstalled(): BrowserAnswer {
  // Safari on iOS reports a Home Screen web app here. It is not in the DOM typings.
  const standalone = (navigator as Navigator & { readonly standalone?: boolean }).standalone;
  if (standalone === true) return "yes";
  if (typeof window.matchMedia !== "function") return standalone === false ? "no" : "unknown";
  try {
    return window.matchMedia("(display-mode: standalone)").matches ? "yes" : "no";
  } catch {
    return "unknown";
  }
}

function storageManager(): StorageManager | undefined {
  return typeof navigator !== "undefined" && "storage" in navigator ? navigator.storage : undefined;
}

/** Whether the browser has granted persistent storage to this site. */
export async function storagePersisted(): Promise<BrowserAnswer> {
  const manager = storageManager();
  if (manager === undefined || typeof manager.persisted !== "function") return "unknown";
  try {
    return (await manager.persisted()) ? "yes" : "no";
  } catch {
    return "unknown";
  }
}

/** Asks the browser to keep this site's storage, and returns what it answered. */
export async function requestPersistentStorage(): Promise<BrowserAnswer> {
  const manager = storageManager();
  if (manager === undefined || typeof manager.persist !== "function") return "unknown";
  try {
    return (await manager.persist()) ? "yes" : "no";
  } catch {
    return "unknown";
  }
}
