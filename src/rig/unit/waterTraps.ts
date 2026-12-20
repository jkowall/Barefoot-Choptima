import type { Piece } from "./geometry";

// Estimated lengths in model millimeters. The first generation has a taller
// lung. The assembly preview uses the same length to clear the socket.
export function waterTrapLength(first: boolean) {
  return first ? 192 : 126;
}

export function waterTrap(tubes: Piece, side: number, first: boolean) {
  const tube = tubes.detail(side > 0 ? "Inhale water trap" : "Exhale water trap");
  const tip = waterTrapLength(first);
  // The narrower Gen 2 lung needs 2 mm of inward clearance at the tip.
  // Keep the collar center fixed at the socket and bevel both open lips.
  const lean = first ? 0 : -2 * side;
  tube.turn(side > 0 ? "ceramic" : "graphite", [side * 140, first ? -138 : 15, -14], [lean, tip, 0], [
    [0, 12.5], [0, 16.5], [.5, 17], [12.5, 17], [13, 16.5], [13, 14],
    [tip - .65, 14], [tip, 13.35], [tip, 12.4], [tip - .4, 12], [.5, 12], [0, 12.5],
  ], 32);
}
