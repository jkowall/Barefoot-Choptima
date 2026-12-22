/** How long the work goes on before the page gets its turn, in milliseconds. */
const TURN_MS = 10;

/** Lets the page answer a tap, and draw, before the work goes on, or for as long as `after` says, in milliseconds. */
export function turn(after = 0): Promise<void> {
  return new Promise(resolve => { setTimeout(resolve, after); });
}

/**
 * Does work that comes in pieces, in turns with the page: on a phone, the model takes a second or
 * more to build. Stops, and gives nothing, once the work is not wanted any more.
 */
export async function inTurns<T>(work: Iterator<unknown, T>, wanted: () => boolean): Promise<T | undefined> {
  let until = performance.now() + TURN_MS;
  for (;;) {
    const piece = work.next();
    if (piece.done) return piece.value;
    if (performance.now() < until) continue;
    await turn();
    if (!wanted()) return undefined;
    until = performance.now() + TURN_MS;
  }
}

/** Does the same work in one go. */
export function atOnce<T>(work: Iterator<unknown, T>): T {
  for (;;) {
    const piece = work.next();
    if (piece.done) return piece.value;
  }
}
