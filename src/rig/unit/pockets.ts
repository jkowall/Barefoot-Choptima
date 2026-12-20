import { CatmullRomCurve3, ExtrudeGeometry, Path, PlaneGeometry, Shape, Vector3 } from "three";
import { type Piece, type Point, Z } from "./geometry";

// The skid plate, pouch and cutter are on +Z. Both pulls follow their
// own track and the access pocket opens toward the diver (-Z).
export function pockets(bag: Piece, first: boolean) {
  const y = first ? 64 : 95;
  const z = first ? 56 : 84;
  const half = first ? 112 : 134;
  const radius = first ? 1110 : 1850;
  const arc = (x: number, dy = 0, out = 0): Point =>
    [x, y + dy, z + Math.sqrt(radius ** 2 - x ** 2) - radius + out];
  const line = (dy: number, out: number) =>
    Array.from({ length: 29 }, (_, i) => arc((i / 14 - 1) * half, dy, out));
  sheathedCutter(bag, y + 43, first ? 50 : 71);
  bag.hose("gasket", line(-3, -3), 7);
  const lower = bag.motion("zipper", [0, 0, 0], arc(-half), [0, 0, -.046]);
  for (const side of [-1, 1]) {
    const tape = side > 0 ? bag : lower;
    tape.hose("webbing", line(side * 5, -1), 5);
    tape.stitches(line(side * 7, 3.65));
    for (let x = -half + 4; x < half - 2; x += 5) {
      tape.box("graphite", arc(x + side, side * 1.1, 3.6), [3.5, 3.3, 2.4], .5);
    }
    bag.box("polymer", arc(side * half, 0, 1), [7, 20, 9], 2);
  }
  const x = half - 12;
  const slider = bag.motion("zipper", [0, 0, 0], [0, y, z - radius], [0, -2 * Math.asin(x / radius), 0]);
  slider.box("alloy", arc(x, 0, 5), [17, 11, 6], 2);
  slider.box("polymer", arc(x, 0, 9), [10, 5, 4], 1);
  slider.hose("rubber", [arc(x, 2, 10), arc(x - 15, 4, 12), arc(x - 30, -3, 13),
    arc(x - 18, -6, 12), arc(x, -2, 10)], 2);
  slider.box("graphite", arc(x - 29, -3, 13), [15, 10, 5], 2, .15);
  rearAccess(bag, first);
}

// The two lips part to reveal the display leads in the recess between the
// straps. Its bottom stop sits just above the rear electronics-pocket seam.
export const pocketDepth = (first: boolean) => first ? -79 : -83;
export const electronicsHeight = (first: boolean) => first ? -117 : 36;
const electronicsSeam = (first: boolean) => electronicsHeight(first) - 38;
function rearAccess(bag: Piece, first: boolean) {
  const top = 150, bottom = electronicsSeam(first) + 14;
  const z = pocketDepth(first);
  const length = top - bottom;
  const opening = 19;
  // The liner is hidden under the teeth when zipped. It widens only inside
  // the opening, leaving the original bag fabric visible right up to the tape.
  function lining(gap: number) {
    const liner = new PlaneGeometry(1, 1, 1, 1);
    const { position, uv } = liner.attributes;
    for (let i = 0; i < position.count; i++) {
      const rise = uv.getY(i);
      position.setXYZ(i, (1 - 2 * uv.getX(i)) * (2 + gap * rise), bottom + rise * length, z);
    }
    liner.computeVertexNormals();
    return liner;
  }
  bag.flex("rearZipper", lining(0), lining(opening), "graphite");
  for (const side of [-1, 1]) {
    const lip = bag.motion("rearZipper", [0, 0, 0], [0, bottom, z], [0, 0, -side * Math.asin(opening / length)]);
    // Sink the tape into the curved back, including where it tapers near
    // the bottom stop. Only the narrow edge and teeth show from behind.
    lip.box("webbing", [side * 5, (top + bottom) / 2, z + 2], [10, length, 26], 1);
    for (let dy = 4; dy < length - 3; dy += 4) {
      lip.box("graphite", [side * 1.1, bottom + dy + side, z - 12], [3.4, 3, 2], .5);
    }
  }
  for (const y of [top, bottom]) bag.box("rubber", [0, y, z - 8], [23, 7, 16], 2);
  const slider = bag.motion("rearZipper", [0, 16 - length, 0]);
  slider.box("alloy", [0, top - 8, z - 16], [12, 15, 6], 2);
  slider.box("polymer", [0, top - 8, z - 20], [6, 10, 3], 1);
  slider.hose("rubber", [[-2, top - 8, z - 20], [-7, top - 23, z - 23],
    [-3, top - 33, z - 23], [6, top - 25, z - 23], [2, top - 8, z - 20]], 1.9);
  slider.box("graphite", [-2, top - 32, z - 23], [14, 10, 6], 2, -.14);
}

// The two rear tabs uncover the pods with the lower straps. Keep the strip
// behind the long cable zipper and both end gussets on the stationary bag.
export function electronicsPocket(bag: Piece, rear: Piece, first: boolean) {
  const seamY = electronicsSeam(first);
  const w = first ? 155 : 171;
  const path = new CatmullRomCurve3([
    [-w, 34], [-w, -34], [12 - w, -63], [75 - w, -69], [0, -70],
    [w - 75, -69], [w - 12, -63], [w, -34], [w, 34],
  ].map(([x, z]) => new Vector3(x, 0, z)));
  const length = path.getLength();
  const surface = (u: number, v: number): Point => {
    const { x, z } = path.getPointAt(u);
    const ripple = Math.cos(.073 * x + v * 4) * Math.sin(Math.PI * v);
    const height = seamY + 81 * v + (z > 0 ? 8 * (1 - v) : 0);
    return [x, height, z + ripple];
  };
  const inside = 24 / length, outside = (w - 24) / length;
  const split = .78;
  const cuts = [0, .5 - outside, .5 - inside, .5 + inside, .5 + outside, 1];
  for (let i = 1; i < cuts.length; ++i) {
    const from = cuts[i - 1], width = cuts[i] - from;
    const n = Math.ceil(width * 80);
    const panel = (u: number, v: number) => surface(from + width * u, v);
    const lower = i % 2 ? bag : rear;
    bag.panel(n, 4, (u, v) => panel(u, 1 - v * (1 - split)));
    lower.panel(n, 10, (u, v) => panel(u, split * (1 - v)));
    lower.hose("webbing", Array.from({ length: n + 1 }, (_, j) => panel(j / n, 0)), 2.25);
    if (lower === rear) {
      lower.hose("webbing", Array.from({ length: n + 1 }, (_, j) => panel(j / n, split)), 2.2);
      for (const end of [0, 1]) lower.hose("webbing", [panel(end, 0), panel(end, split)], 1.9);
    }
  }
}

// Stitched sleeve on the front pouch. Only the molded finger grip projects
// from the sheath. The retaining tab has a blank face.
function sheathedCutter(bag: Piece, y: number, z: number) {
  const at = (x: number, dy: number, out: number): Point => [x, y + dy, z + out];
  bag.box("webbing", at(-15, 0, 1), [85, 52, 9], 4);
  bag.box("fabric", at(-19, 0, 8), [74, 45, 10], 4);
  bag.box("rubber", at(15, 0, 9), [8, 49, 13], 2);
  for (const side of [-1, 1]) {
    bag.stitches([at(-51, side * 19, 13), at(9, side * 19, 13)]);
  }
  bag.stitches([at(-52, -18, 13), at(-52, 18, 13)]);
  const grip = new Shape();
  grip.moveTo(12, -18);
  grip.lineTo(40, -22);
  grip.bezierCurveTo(62, -23, 62, 23, 40, 22);
  grip.lineTo(12, 18);
  grip.closePath();
  const finger = new Path();
  finger.moveTo(27, -11);
  finger.bezierCurveTo(27, -18, 47, -20, 47, 0);
  finger.bezierCurveTo(47, 20, 27, 18, 27, 11);
  finger.closePath();
  grip.holes.push(finger);
  bag.add("graphite", new ExtrudeGeometry(grip, {
    depth: 6, bevelSegments: 2, bevelSize: 1.5, bevelThickness: 1.5,
  }), at(0, 0, 5));
  for (let i = -2; i <= 2; i++) bag.box("rubber", at(51 - i * i * .6, i * 4.3, 11), [6, 2, 2], .8);
  bag.box("webbing", at(-12, 0, 15), [64, 24, 5], 2);
  bag.box("polymer", at(-19, 0, 18), [43, 15, 2], 1);
  bag.cylinder("alloy", at(11, 0, 18), Z, 4.2, 2.1, 16);
  bag.cylinder("rubber", at(11, 0, 19), Z, 2.9, 1.2, 16);
}
