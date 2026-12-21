import { LatheGeometry, Matrix4, Vector2, Vector3 } from "three";
import { turnedUV } from "../finishes";
import type { Layer, Point } from "./geometry";

export function valve(d: Layer, x: number, y: number, z: number, sign: number) {
  const at = (u: number, v: number, w = 0): Point => [x + sign * u, y + v, z + w];
  d.rod("chrome", at(0, -2), at(0, 30), 16);
  d.rod("alloy", at(0, 4), at(0, 10), 19, 19, 6);
  d.rod("chrome", at(-11, 33), at(51, 33), 13);
  d.rod("chrome", at(0, 33, -13), at(0, 33, 23), 18);
  d.rod("seal", at(0, 33, 23), at(0, 33, 24), 12);
  d.rod("alloy", at(0, 33, -13), at(0, 33, -17), 10, 10, 6);
  d.rod("seal", at(41, 33), at(70, 33), 18, 20);
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    const v = 33 + 18.8 * Math.sin(a), w = 18.8 * Math.cos(a);
    d.rod("trim", at(44, v, w), at(69, v, w), 2.2, 2.2, 6);
  }
  d.rod("alloy", at(69, 33), at(71, 33), 7);
  return at(0, 33, 24);
}

// Revolve a domed shoulder and two distinct base profiles. Use the selected
// body's diameter and length, leaving valve and band hardware outside that size.
export function tankBody(d: Layer, x: number, y: number, z: number, r: number, h: number, steel: boolean) {
  const base = steel
    ? [[0, 0], [r * 0.45, r * 0.04], [r * 0.77, r * 0.16], [r * 0.94, r * 0.34], [r, r * 0.56]]
    : [[0, 4], [r * 0.68, 4], [r * 0.83, 0], [r - 6, 0], [r - 2, 3], [r, 9]];
  const shape = [
    ...base, [r, h - r * 0.97], [r * 0.976, h - r * 0.74], [r * 0.91, h - r * 0.54],
    [r * 0.8, h - r * 0.38], [r * 0.63, h - r * 0.23], [r * 0.43, h - r * 0.14],
    [22, h - 7], [20, h - 4], [20, h], [0, h],
  ];
  const body = new LatheGeometry(shape.map(([radius, height]) => new Vector2(radius, height)), 64);
  turnedUV(body, 330);
  d.add(steel ? "steel" : "brushed", body.translate(x, y - h, z));
}

/** A swivel eye on the leash and a sprung hook at the harness ring. */
export function boltSnap(d: Layer, ring: Point, eye: Point, tangent = new Vector3(0, 0, 1)) {
  const axis = new Vector3(...eye).sub(new Vector3(...ring));
  const length = axis.length();
  // The ring passes through the hook, perpendicular to the hook's plane.
  axis.normalize();
  const normal = tangent.projectOnPlane(axis).normalize();
  const pose = new Matrix4().makeBasis(axis, normal.clone().cross(axis), normal);
  d.transformBy(pose.setPosition(...ring), () => {
    d.tube("chrome", 3, [[19, 5, 0], [4, 10, 0], [-6, 7, 0], [-9, -3, 0], [1, -10, 0], [6, -9, 0]]);
    d.rod("chrome", [5, -9, 0], [24, 0, 0], 2.5);
    d.rod("chrome", [17, 2, 0], [length - 12, 0, 0], 5);
    d.rod("alloy", [26, -7, 0], [26, 0, 0], 4);
    d.rod("alloy", [length - 20, 0, 0], [length - 13, 0, 0], 6);
    d.tube("chrome", 3, [[length - 14, 0, 0], [length - 8, 9, 0],
      [length, 7, 0], [length + 1, 0, 0], [length, -7, 0], [length - 8, -9, 0]], true);
  });
}
