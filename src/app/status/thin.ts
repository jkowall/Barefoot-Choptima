/**
 * Which of a series' points to draw when it has more than `max`: in each bucket of points, the
 * first, the lowest, and the highest, so a short excursion is never thinned away, plus every point
 * in `keep` (the edges of flagged stretches). Returns indexes into `present`'s values, in order.
 */
export function thinIndexes(present: readonly number[], valueAt: (index: number) => number, keep: ReadonlySet<number>, max: number): readonly number[] {
  if (present.length <= max) return present;
  const bucket = Math.max(1, Math.ceil(present.length / Math.max(1, Math.floor(max / 3))));
  const chosen = new Set<number>();
  for (let start = 0; start < present.length; start += bucket) {
    let low = start, high = start;
    for (let k = start; k < Math.min(present.length, start + bucket); k++) {
      const index = present[k] ?? 0;
      if (valueAt(index) < valueAt(present[low] ?? 0)) low = k;
      if (valueAt(index) > valueAt(present[high] ?? 0)) high = k;
    }
    for (const k of [start, low, high]) chosen.add(present[k] ?? 0);
  }
  chosen.add(present.at(-1) ?? 0);
  for (const index of present) if (keep.has(index)) chosen.add(index);
  return [...chosen].sort((a, b) => a - b);
}
