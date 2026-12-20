/**
 * Keeps the screen awake during a run where the browser supports the Screen Wake Lock API. The
 * browser releases the lock when the page is hidden, so it is requested again when the page shows.
 */
import { useEffect } from "react";

interface WakeLockSentinelLike {
  release(): Promise<void>;
}

interface WakeLockLike {
  request(type: "screen"): Promise<WakeLockSentinelLike>;
}

export function useWakeLock(active: boolean): void {
  useEffect(() => {
    const wakeLock = (navigator as Navigator & { readonly wakeLock?: WakeLockLike }).wakeLock;
    if (!active || wakeLock === undefined) return;
    let sentinel: WakeLockSentinelLike | undefined;
    let cancelled = false;
    const request = () => {
      if (document.visibilityState !== "visible") return;
      wakeLock.request("screen").then(
        (lock) => {
          if (cancelled) void lock.release().catch(() => undefined);
          else sentinel = lock;
        },
        () => undefined,
      );
    };
    request();
    document.addEventListener("visibilitychange", request);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", request);
      void sentinel?.release().catch(() => undefined);
    };
  }, [active]);
}
