import { useEffect, useState, useSyncExternalStore } from "react";

/** The current time in milliseconds, updated every `intervalMs`. Timers are computed from it; nothing ticks in storage. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

/** The clock as it reads now, for a judgement that must not go by the last tick of `useNow`. */
export function clockNow(): number {
  return Date.now();
}

/** The fixed routes. The address bar never holds an id, a name, or an entered value. */
export type Route = "today" | "run" | "cells" | "status" | "history" | "settings" | "maintenance" | "explorer" | "gallery" | "preflight";

/**
 * `preflight` is the route a printed Preflight tag opens. It is an intent, not a screen: the app
 * notes it, shows Today with a prompt, and puts `#/today` in its place. It starts nothing.
 */
const ROUTES: ReadonlySet<string> = new Set(["today", "run", "cells", "status", "history", "settings", "maintenance", "explorer", "gallery", "preflight"]);

function subscribe(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

export function routeOf(hash: string): Route {
  const name = hash.replace(/^#\/?/, "");
  return ROUTES.has(name) ? (name as Route) : "today";
}

export function useRoute(): Route {
  return routeOf(useSyncExternalStore(subscribe, () => window.location.hash, () => ""));
}

/** Swap the address for another route without a new history entry, so Back does not reopen the intent. */
export function replaceRoute(route: Exclude<Route, "gallery" | "preflight">): void {
  window.history.replaceState(window.history.state, "", `#/${route}`);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

export function navigate(route: Exclude<Route, "gallery" | "preflight">): void {
  if (window.location.hash !== `#/${route}`) window.location.hash = `#/${route}`;
  window.scrollTo(0, 0);
}
