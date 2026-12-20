/**
 * Keeps the screen awake during a run where the browser supports the Screen Wake Lock API. The
 * browser releases the lock when the page is hidden, so it is requested again when the page shows.
 */
import { useEffect } from "react";

export interface WakeLockSentinelLike {
  release(): Promise<void>;
}

export interface WakeLockLike {
  request(type: "screen"): Promise<WakeLockSentinelLike>;
}

/** What the hook reads of `document`: whether the page shows, and when that changes. */
export interface VisiblePage {
  readonly visibilityState: DocumentVisibilityState;
  addEventListener(type: "visibilitychange", listener: () => void): void;
  removeEventListener(type: "visibilitychange", listener: () => void): void;
}

/**
 * Asks for a screen lock now and each time the page shows again, and returns the release. Two
 * requests can be in flight at once when the page hides and shows before the first is granted, so
 * each lock granted replaces the one held, which is released: no lock outlives the release.
 */
export function holdWakeLock(wakeLock: WakeLockLike, page: VisiblePage): () => void {
  let sentinel: WakeLockSentinelLike | undefined;
  let released = false;
  const drop = (lock: WakeLockSentinelLike | undefined) => {
    void lock?.release().catch(() => undefined);
  };
  const request = () => {
    if (page.visibilityState !== "visible") return;
    wakeLock.request("screen").then(
      (lock) => {
        if (released) {
          drop(lock);
          return;
        }
        const previous = sentinel;
        sentinel = lock;
        if (previous !== lock) drop(previous);
      },
      () => undefined,
    );
  };
  request();
  page.addEventListener("visibilitychange", request);
  return () => {
    released = true;
    page.removeEventListener("visibilitychange", request);
    drop(sentinel);
    sentinel = undefined;
  };
}

export function useWakeLock(active: boolean): void {
  useEffect(() => {
    const wakeLock = (navigator as Navigator & { readonly wakeLock?: WakeLockLike }).wakeLock;
    if (!active || wakeLock === undefined) return;
    return holdWakeLock(wakeLock, document);
  }, [active]);
}
