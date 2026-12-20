import { type RefObject, useEffect, useRef, useState } from "react";

/**
 * The rendered width of an element, kept current with ResizeObserver, so charts draw at their real
 * pixel size: text stays crisp and markers keep their shape. ResizeObserver reports the first size
 * as soon as it starts observing. Until then, and where it is missing, the width is 0.
 */
export function useElementWidth<T extends HTMLElement>(fallback = 0): readonly [RefObject<T | null>, number] {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const next = Math.round(entries[0]?.contentRect.width ?? 0);
      setWidth((previous) => (previous === next ? previous : next));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width || fallback] as const;
}
