import { useSyncExternalStore } from "react";

/** The width from which a screen has room beside its list or its step, as in the style sheets. */
const WIDE = "(min-width: 900px)";

function watchWide(changed: () => void): () => void {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
}

export const isWide = (): boolean => window.matchMedia(WIDE).matches;

export function useWide(): boolean {
  return useSyncExternalStore(watchWide, isWide);
}
