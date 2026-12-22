import { MathUtils, Vector3 } from "three";
import type { Piece, Point } from "./geometry";

export type Connection = "canister" | "hoses";
export const sidePortY = 122;

// Fixed on the bag, independent of the rotating hose ends and the moving canister.
// The model and the fingertip use the same sealing plane, in model millimetres.
export function bagPort(connection: Connection, first: boolean, side: number) {
  if (connection === "canister") {
    return {
      center: new Vector3(side * 140, first ? -138 : 15, -14), normal: new Vector3(0, -1, 0),
      radius: 20, outer: 24, depth: first ? 28 : 40,
    };
  }
  const normal = first ? new Vector3(side, 0, 0) : new Vector3(side * .56, .8, .23).normalize();
  const center = first ? new Vector3(side * 177, sidePortY, -11) : new Vector3(side * 76, 173, 2).addScaledVector(normal, 5);
  return { center, normal, radius: 23, outer: 30, depth: first ? 22 : 27 };
}

// Tuck the Gen 2 shoulder fabric and bladder under the sloping flange.
// Project vertically to avoid folding the fabric back through itself.
const shoulder = bagPort("hoses", false, 1);
export function shoulderHeight(x: number, y: number, z: number) {
  if (y < 115) return y;
  const { center, normal } = shoulder;
  const dx = Math.abs(x) - center.x, dz = z - center.z;
  const recess = center.y - (normal.x * dx + normal.z * dz + 12) / normal.y;
  return MathUtils.lerp(Math.min(y, recess), y, MathUtils.smoothstep(Math.hypot(dx, dz), 33, 56));
}

// The socket stays solid in the cutaway, even when the fabric turns transparent.
export const lowerSocket = "Canister socket";
export function addSockets(body: Piece, connection: Connection, first: boolean) {
  for (const side of [-1, 1]) {
    const { center, normal, radius, outer, depth } = bagPort(connection, first, side);
    const p: Point = center.toArray(), axis: Point = normal.toArray();
    const bore = 17;
    body.turn("graphite", p, axis, [
      [-depth, bore], [-depth, outer - 2], [-9, outer - 2], [-8, outer], [-3, outer],
      [-1.5, outer - 1.5], [-1.5, bore + 1], [-2.5, bore], [-depth, bore],
    ], 64);
    body.ring("polymer", center.clone().addScaledVector(normal, -7).toArray(), axis, outer, 1.5, 64);
    body.ring("gasket", center.clone().addScaledVector(normal, -2).toArray(), axis, radius, 2, 64);
    // Recessed dark interior keeps the woven bag from showing through the hose port.
    if (connection === "hoses") body.cylinder("gasket", center.clone().addScaledVector(normal, -5).toArray(), axis, bore + .25, 1, 64);
  }
}
