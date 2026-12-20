import { BoxGeometry, CatmullRomCurve3, Vector3 } from "three";
import type { UnitOptions } from "../config";
import { type Piece, type Point, X } from "./geometry";

// The gate slides along the snap's local axis, including when the tether is
// pitched back to meet the diver's shoulder or waist in the worn pose.
export function boltSnap(mounts: Piece, upper: boolean, center: Point, angle: number, pitch = 0) {
  const [x, y, z] = center;
  const side = Math.sign(x);
  const id = (upper ? "upper" : "lower") + (side < 0 ? "RightSnap" : "LeftSnap");
  const swivel = mounts.motion(id, [0, 0, 0], center,
    [-Math.sin(pitch) * .83, 0, (upper ? -1 : 1) * side * .72]);
  const axis: Point = [-Math.sin(angle) * Math.cos(pitch), Math.cos(angle) * Math.cos(pitch), Math.sin(pitch)];
  const at = (u: number, v: number): Point =>
    [x + u * Math.cos(angle) + v * axis[0], y + u * Math.sin(angle) + v * axis[1], z + v * axis[2]];
  swivel.ring("steel", center, [Math.sin(angle) * Math.sin(pitch), -Math.cos(angle) * Math.sin(pitch), Math.cos(pitch)], 11, 2.7);
  swivel.cylinder("steel", at(0, 15), axis, 5.3, 13, 16);
  swivel.hose("brushed", [at(0, 21), at(5, 25), at(7, 46), at(0, 54), at(-7, 50), at(-7, 44)], 2.7);
  swivel.cylinder("alloy", at(-5, 23), axis, 3.1, 9, 12);
  const gate = swivel.motion(id, [-12 * axis[0], -12 * axis[1], -12 * axis[2]]);
  gate.cylinder("steel", at(-6, 33), axis, 2, 22, 12);
  gate.box("steel", at(-10, 30), [11, 4, 6], 1, angle);
}

export function mavStem(valve: Piece, socket: Point, axis: Point, fitting: UnitOptions["fitting"]) {
  const qc = fitting === "qc6";
  valve.cylinder("alloy", socket, axis, qc ? 10.5 : 8, 12, 6);
  const r = qc ? 7.6 : 5.1;
  valve.turn("steel", socket, axis, [
    [5, r], [7, r], [8, r - 1], [11, r - 1], [12, r], [15, r], [16, r - .7],
    [16, r - 2], [5, r - 2], [5, r],
  ], 20);
  valve.ring("gasket", socket, axis, qc ? 9.8 : 7.5, 1);
}

// A split buckle has a captive fork on the upper strap. Its socket leaves
// with the lower strap when the cover opens. Positive Z is the bag front.
export function coverClip(upper: Piece, lower: Piece, [x, y, z]: Point, face: 1 | -1) {
  const at = (dy: number, dz = 0): Point => [x, y + dy, z + dz * face];
  upper.box("polymer", at(14), [37, 12, 10], 2);
  upper.box("webbing", at(15, 5), [25, 7, 3], 1);
  upper.box("graphite", at(4), [8, 16, 5], 1);
  for (const s of [-1, 1]) {
    upper.hose("graphite", [[x + 10 * s, y + 11, z], [x + 12 * s, y + 2, z],
      [x + 15 * s, y - 5, z], [x + 13 * s, y - 9, z]], 2.4);
    upper.box("rubber", [x + 15 * s, y - 4, z], [5, 10, 8], 2);
  }
  lower.box("polymer", at(-7), [27, 22, 13], 3);
  lower.box("graphite", at(-6, 6), [17, 14, 2], 1);
  for (const dy of [-10, -6, -2]) lower.box("rubber", at(dy, 7), [13, 1.4, 1], .45);
  lower.box("polymer", at(-19), [36, 12, 11], 2);
  lower.box("webbing", at(-20, 5), [25, 7, 3], 1);
}

// The plate spans the whole face of the sleeve. Use distance along its
// profile so the bottom can continue under the canister past the vertical.
function skidPlate(plate: Piece, y: number, first: boolean) {
  const width = first ? 324 : 370;
  const section = first
    ? [[-76, 39], [-52, 66], [0, 84], [45, 71], [74, 40]]
    : [[-87, 43], [-77, 59], [-55, 74], [-20, 87], [9, 90], [46, 85], [79, 70]];
  const curve = new CatmullRomCurve3(section.map(([dy, z]) => new Vector3(0, dy, z)));
  const length = curve.getLength();
  function frame(distance: number) {
    const t = Math.max(0, Math.min(1, distance / length));
    const point = curve.getPointAt(t), tangent = curve.getTangentAt(t);
    const outward: Point = [0, -tangent.z, tangent.y];
    const at = (x: number, depth: number): Point =>
      [x, y + point.y + outward[1] * depth, point.z + outward[2] * depth];
    return { at, outward };
  }

  // Sweep a thin sheet along the profile. Rotate its normals with the bend
  // to keep a continuous highlight across the face and a distinct cut edge.
  function strip(surface: "polymer" | "webbing", center: number, span: number,
    start: number, end: number, depth: number, thickness: number, radius: number) {
    const height = end - start;
    const sheet = new BoxGeometry(span, height, thickness, 1, Math.ceil(height / 3), 1);
    const { position, normal } = sheet.attributes;
    for (let i = 0; i < position.count; i++) {
      const dy = position.getY(i);
      const { at, outward } = frame(start + (dy + height / 2));
      const corner = Math.max(0, Math.abs(dy) - height / 2 + radius);
      const half = span / 2 - radius + Math.sqrt(Math.max(0, radius ** 2 - corner ** 2));
      const x = center + Math.sign(position.getX(i)) * half;
      position.setXYZ(i, ...at(x, depth + position.getZ(i)));
      const ny = normal.getY(i), nz = normal.getZ(i);
      normal.setY(i, ny * outward[2] + nz * outward[1]);
      normal.setZ(i, nz * outward[2] - ny * outward[1]);
    }
    plate.add(surface, sheet, [0, 0, 0]);
  }

  strip("polymer", 0, width, 9, length - 5, 1.5, 3, 11);
  for (const x of [-width * .28, 0, width * .28]) {
    strip("polymer", x, 34, 0, 14, 1, 2.5, 5);
  }
  strip("webbing", 0, width, length - 36, length, 5, 5, 5);
  const { at, outward } = frame(length - 18);
  for (const side of [-1, 1]) {
    // Tuck the eyes inside the narrower Gen 1 sleeve.
    const eyes = [.18, first ? .37 : .32, first ? .455 : .445].map(offset => side * width * offset);
    for (const x of eyes) {
      plate.cylinder("gasket", at(x, 8), outward, 7.5, 2);
      plate.ring("brushed", at(x, 9), outward, 7, 1.9);
    }
    plate.hose("rubber", [at(eyes[1], 8), at(eyes[1] + side * 6, 12),
      at(eyes[2] - side * 6, 12), at(eyes[2], 8)], 2.4);
  }
  plate.hose("rubber", [at(-width * .18, 8), at(-width * .16, 12),
    at(0, 11), at(width * .16, 12), at(width * .18, 8)], 2.4);
}

// The rear fabric and lower buckle halves share one fold along the rear
// hem. The front wrap, plate and scooter ring stay on the fixed cradle.
export function rearCover(piece: Piece, first: boolean) {
  const pivot: Point = first ? [0, -250, -71] : [0, -104, -77];
  return piece.motion("cover", [0, 0, 0], pivot, [-1.93, 0, 0]);
}

export function frontAccessories(mounts: Piece, y: number, first: boolean, options: UnitOptions) {
  if (options.skidPlate) skidPlate(mounts.detail("Skid plate"), y, first);
  if (options.scooterRing) {
    const ring = mounts.detail("Scooter ring");
    const seat = options.skidPlate ? (first ? 91 : 96) : (first ? 82 : 88);
    ring.box("webbing", [0, y, seat], [32, 44, 7], 3);
    ring.cylinder("steel", [0, y, seat + 2], X, 3.6, 43, 18);
    ring.hose("steel", [[-21, y, seat + 2], [-22, y - 7, seat + 23], [-14, y - 11, seat + 35],
      [0, y - 12, seat + 39], [14, y - 11, seat + 35], [22, y - 7, seat + 23], [21, y, seat + 2]], 3.6);
    for (const side of [-1, 1]) {
      ring.box("rubber", [0, y + 14 * side, seat + 4], [32, 7, 2], .8);
      ring.box("graphite", [0, y + 14 * side, seat + 5], [25, 1, 1]);
    }
  }
}
