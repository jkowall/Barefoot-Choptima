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

/** The fixed routes. The address bar never holds an id, a name, or an entered value. */
export type Route = "today" | "run" | "cells" | "status" | "history" | "settings" | "gallery";

const ROUTES: ReadonlySet<string> = new Set(["today", "run", "cells", "status", "history", "settings", "gallery"]);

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

export function navigate(route: Exclude<Route, "gallery">): void {
  if (window.location.hash !== `#/${route}`) window.location.hash = `#/${route}`;
  window.scrollTo(0, 0);
}
