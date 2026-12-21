import type { Rig } from "../config";
import type { Point } from "./geometry";

export const halfSpacing = 107.95; // Half the example doubles center spacing in mm.
export const sideSpacing = 350;

// Both the harness and the slings use these points on the bent D-rings.
// The three points along each outer bow leave a separate seat for each hook.
export function shoulderRing(padded: boolean): Point[] {
  const z = padded ? -110 : -119;
  return [[144, 112, z], [157, 98, z + 23], [189, 84, -71], [209, 70, -48],
    [227, 82, -41], [223, 103, -58], [192, 112, z], [168, 112, z]];
}

export const hipRing: Point[] = [
  [134, -267, -138], [154, -282, -114], [174, -274, -121], [186, -262, -138],
  [191, -248, -152], [169, -235, -160], [151, -236, -151], [136, -247, -146],
];

/** The feed stays with the unit when the tank layer is rebuilt. Keep the
 * hose seat fixed for each mount as the selected back cylinder depth varies. */
export function diluentPort(mount: Rig["mount"]): Point {
  if (mount === "sidemount") return [sideSpacing, 73, -191];
  return [mount === "single" ? 0 : halfSpacing, 237, -365];
}
