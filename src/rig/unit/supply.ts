import { LatheGeometry, Vector2 } from "three";
import type { Rig, UnitOptions } from "../config";
import { type Piece, type Point, X, Y, Z, tau } from "./geometry";
import type { Unit } from "./index";
import { valveSeat } from "./sideValves";

const down: Point = [0, -1, 0];
const left: Point = [-1, 0, 0];
const back: Point = [0, 0, -1];
const origin: Point = [0, 0, 0];

// Diameter and shell length, mm. LP13, LP15 and HP32 are approximate
// silhouettes. The other three reference bodies are listed in rig.md.
const profiles = {
  AL13: [111.3, 325], AL20: [5.25 * 25.4, 13.8 * 25.4],
  LP13: [100, 331], LP15: [100, 360], LP27: [5.46 * 25.4, 14.43 * 25.4], HP32: [140, 392],
} as const;

function along([x, y, z]: Point, [a, b, c]: Point, distance: number): Point {
  return [x + a * distance, y + b * distance, z + c * distance];
}

function shell(oxygen: Piece, neck: Point, r: number, length: number, steel: boolean) {
  // The valve thread is the same size across the illustrated cylinder family.
  const shoulder = [
    [0, 0], [0, 18], [1, 19], [8, 19], [11, 20], [14, 23],
    [r * .34, r * .56], [r * .44, r * .7], [r * .56, r * .82], [r * .69, r * .91],
    [r * .82, r * .96], [r * .94, r * .99], [r * 1.07, r],
  ];
  const base = steel
    ? [[length - .72 * r, r], [length - .5 * r, r * .97], [length - .32 * r, r * .89],
      [length - .18 * r, r * .76], [length - .07 * r, r * .55], [length - .02 * r, r * .31], [length, 0]]
    : [[length - 15, r], [length - 10, r - .3], [length - 6, r - 1], [length - 3, r - 2.5],
      [length - 1, r - 5], [length, r - 8], [length, r - 13], [length - 1, r - 16],
      [length - 4, r * .55], [length - 6.5, r * .29], [length - 7, 0]];
  const stations = [...shoulder, ...base].map(([x, radius]) => new Vector2(radius, x));
  const body = new LatheGeometry(stations, 64);
  // Even grain density across the cylindrical wall, shoulder and foot.
  const arc = [0];
  for (let i = 1; i < stations.length; i++) arc.push(arc[i - 1] + stations[i].distanceTo(stations[i - 1]));
  const uv = body.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, arc[i % stations.length] / arc[arc.length - 1]);
  oxygen.add(steel ? "graphite" : "brushed", body, neck, X);
}

function bands(mounts: Piece, y: number, r: number, first: boolean) {
  for (const x of first ? [-55, 114] : [-87, 111]) {
    const h = first ? 15 : 18;
    mounts.turn("webbing", [x, y, 7], X, [
      [-h, r - .25], [-h, r + 2.2], [1 - h, r + 2.8], [h - 1, r + 2.8],
      [h, r + 2.2], [h, r - .25], [-h, r - .25],
    ], 56);
    for (const edge of [2 - h, h - 2]) mounts.ring("rubber", [x + edge, y, 7], X, r + 2.8, .45, 56);
    mounts.box("webbing", [x, y + r + 4, 0], [2 * h, 20, 12], 2);
    const face = first ? 1 : -1;
    const z = 7 + face * (r + 3);
    const pivot: Point = [x, y + 16, z + 5 * face];
    mounts.box("rubber", [x, y, z], [h * 2 + 6, 45, 8], 2);
    mounts.cylinder("steel", pivot, X, 2.7, 2 * h + 9, 14);
    const lever = mounts.motion(x < 0 ? "camRight" : "camLeft", origin, pivot, [-1.9 * face, 0, 0]);
    lever.box("polymer", [x, y + 1, z + face * 6], [h * 2 - 2, 43, 7], 3);
    for (const dy of [-12, -8, -4, 0]) lever.box("graphite", [x, y + dy, z + face * 9.5], [22, 2, 1.6], .7);
  }
}

export function bottle({ oxygen, mounts }: Unit, y: number, size: keyof typeof profiles, first: boolean): Point {
  const [diameter, length] = profiles[size];
  // Keep the neck outside the cover and the strap anchors on its lower
  // edge as the cylinder diameter changes.
  const x = -7.5 - length / 2;
  const cy = y - 89.35 - diameter / 2;
  const neck: Point = [x, cy, 7];
  shell(oxygen, neck, diameter / 2, length, !size.startsWith("AL"));
  bands(mounts, cy, diameter / 2, first);
  oxygen.ring("gasket", neck, X, 16, 1.2);
  oxygen.cylinder("steel", [x - 4, cy, 7], X, 18, 8, 6);
  oxygen.cylinder("alloy", [x - 10, cy, 7], X, 13, 8);

  // The bottle runs across the diver. Its handwheel points down and the
  // DIN socket faces the diver, with the relief plug on the outside.
  const center: Point = [x - 25, cy, 7];
  oxygen.box("steel", center, [28, 31, 31], 6);
  oxygen.cylinder("steel", along(center, left, 16), left, 8.5, 8, 6);
  oxygen.cylinder("alloy", along(center, left, 20), left, 5, 1);
  oxygen.cylinder("gasket", along(center, left, 20.6), left, 2, .6, 6);
  oxygen.cylinder("alloy", along(center, down, 15), down, 12, 10, 6);
  oxygen.cylinder("steel", along(center, down, 20), down, 9, 7);
  oxygen.cylinder("steel", along(center, back, 17), back, 15.5, 9);
  oxygen.ring("alloy", along(center, back, 21), back, 13, 1.4);
  oxygen.cylinder("gasket", along(center, back, 21.5), back, 11, 1);

  const wheel = oxygen.motion("oxygenWheel", origin, center, [0, -4.2, 0]);
  wheel.turn("rubber", center, down, [
    [22, 0], [22, 12], [23, 15], [27, 17], [50, 17], [52, 16],
    [53, 14], [53, 8], [49, 8], [49, 0],
  ]);
  for (let i = 0; i < 16; ++i) {
    const a = tau * i / 16;
    const p = along(along(center, down, 38), X, 16.8 * Math.cos(a));
    wheel.turn("polymer", along(p, Z, 16.8 * Math.sin(a)), down, [[-14, 0], [-11, 2], [12, 2], [14, 0]], 8);
  }
  wheel.cylinder("steel", along(center, down, 50), down, 6.5, 2.5);
  wheel.box("gasket", along(center, down, 51.3), [10, .45, 1.4]);
  return center;
}

export function din(regulator: Piece, center: Point): Point {
  const p = along(center, back, 31);
  regulator.cylinder("steel", p, back, 12, 23);
  regulator.ring("gasket", along(center, back, 22), back, 11, 1);
  const wheel = regulator.motion("dinWheel", origin, p, [0, 0, -3.6]);
  wheel.turn("polymer", p, back, [[-8, 0], [-8, 16], [-6, 18], [6, 18], [8, 16], [8, 0]], 24);
  for (let i = 0; i < 18; ++i) {
    const a = tau * i / 18;
    const rib = along(along(p, X, 17.6 * Math.cos(a)), Y, 17.6 * Math.sin(a));
    wheel.cylinder(i === 0 ? "steel" : "graphite", rib, back, 1.7, 12, 8);
  }
  return along(center, back, 57);
}

export function crimp(part: Piece, point: Point, axis: Point) {
  part.cylinder("steel", point, axis, 8.4, 9, 6);
  part.turn("steel", point, axis, [
    [4, 0], [4, 6], [7, 6], [7, 7], [9, 7], [9, 6.4], [12, 6.4], [12, 7],
    [14, 7], [14, 6.4], [16, 6.4], [16, 7], [18, 7], [19, 6], [19, 0],
  ], 18);
}

// Captive ferrules slide back over the straight section of hose. Each
// coupling carries its own recessed end and seal when it moves.
function coupling(part: Piece, id: string, seat: Point, axis: Point, fitting?: UnitOptions["fitting"]) {
  const tip = part.motion(id, along(origin, axis, 18));
  const qc = fitting === "qc6";
  const r = qc ? 11 : 8;
  const length = qc ? 24 : 15;
  tip.turn("steel", seat, axis, [
    [-1, 4], [-1, r - 2], [2, r], [length - 3, r], [length, r - 2],
    [length, 0], [5, 0], [5, 4], [-1, 4],
  ], 24);
  tip.ring("gasket", seat, axis, 5, 1, 18);
  tip.cylinder("gasket", along(seat, axis, 4), axis, 4, 1, 18);
  tip.cylinder(qc ? "alloy" : "graphite", along(seat, axis, length / 2), axis, r + 1, length - 6, qc ? 12 : 24);
  for (const d of qc ? [3, 8, 15, 21] : [4, 11]) {
    tip.ring("steel", along(seat, axis, d), axis, r + .7, .6, 18);
  }
  if (fitting) shutoff(tip, along(seat, axis, length), axis, "diluentShutoff");
  const tail = length + (fitting ? 35 : 0);
  crimp(tip, along(seat, axis, tail), axis);
  return along(seat, axis, tail + 17);
}

function shutoff(piece: Piece, base: Point, axis: Point, id: string) {
  piece.cylinder("steel", along(base, axis, 17), axis, 7.5, 35);
  for (const d of [2, 32]) piece.cylinder("alloy", along(base, axis, d), axis, 10, 5, 6);
  const grip = piece.motion(id, along(origin, axis, 9));
  grip.turn("rubber", base, axis, [
    [5, 7], [5, 10], [6, 11], [18, 11], [20, 10], [20, 7], [5, 7],
  ], 24);
  for (const d of [8, 12, 16]) grip.ring("graphite", along(base, axis, d), axis, 10.9, .85, 18);
}

function splitter(block: Piece, clip: Piece, center: Point) {
  const [x, y, z] = center;
  block.box("graphite", center, [21, 25, 22], 4);
  block.cylinder("steel", [x, y, z + 10], Z, 6, 4, 6);
  block.cylinder("gasket", [x, y, z + 12], Z, 3, 1, 6);
  shutoff(block, [x, y - 12, z], down, "shutoff");
  // Horseshoe clip in the annular gap, with a flat pull tab and lanyard eye.
  const slot = y - 37;
  for (const dy of [-1.7, 1.7]) {
    clip.hose("trim", Array.from({ length: 16 }, (_, i): Point => {
      const a = (i / 15 - .5) * 4.45;
      return [x + 10 * Math.sin(a), slot + dy, z + 10 * Math.cos(a)];
    }), 2.2);
  }
  clip.box("trim", [x, slot, z + 14], [10, 7, 10], 2);
  clip.ring("steel", [x, slot, z + 21], Y, 5, 1.6, 18);
}

function inlet(hose: Piece, seat: Point, start?: Point) {
  const tip = coupling(hose, "supplyEnd", seat, down);
  const straight = along(tip, down, 20);
  if (start) {
    const rise = Math.min(12, (straight[1] - start[1]) / 2);
    hose.hose("graphite", [tip, straight, along(start, Y, rise), start], 5.1);
  } else {
    // Offboard feed ends at a loose connection. No onboard regulator.
    const end: Point = [-279, straight[1] - 28, -124];
    hose.hose("graphite", [tip, straight, [-214, straight[1] - 25, -53], end], 5.1);
    crimp(hose, along(end, back, 16), Z);
  }
}

function outlets(block: Piece, center: Point, y: number, first: boolean) {
  const [x, cy, z] = center;
  crimp(block, [x, cy + 15, z], Y);
  const mav = coupling(block, "mavEnd", valveSeat(first, -1), down);
  const top: Point = [x, cy + 32, z];
  // Keep the line forward of the OPV, turning only below the grille.
  const bend: Point = first ? [-189, -63, 30] : [-195, 14, 21];
  block.hose("graphite", [mav, along(mav, down, 20), bend, [x, cy + 41, z], top], 5);
  const head = coupling(block, "solenoidEnd", [193, y - 19, 0], X);
  // Both solenoid runs pass behind the canister, clear of the moving cover.
  crimp(block, [x, cy, z - 13], back);
  if (first) {
    block.hose("graphite", [
      [x, cy, z - 31], [-192, -111, -28], [-193, -203, -84], [-167, -268, -93],
      [0, -277, -90], [159, -268, -93], [210, -227, -75],
      [261, y - 1, -18], [246, y - 19, 0], head,
    ], 5);
  } else {
    block.hose("graphite", [
      [x, cy, z - 31], [-194, -56, -71], [-193, -111, -89], [-149, -138, -78],
      [0, -144, -73], [157, -139, -75], [220, -130, -59],
      [267, -104, -14], [248, -84, 0], head,
    ], 5);
  }
}

function diluent(hose: Piece, first: boolean, fitting: UnitOptions["fitting"], mount: Rig["mount"]) {
  const tip = coupling(hose, "diluentEnd", valveSeat(first, 1), down, fitting);
  const bend = along(tip, down, 21);
  const fork: Point = [217, first ? -95 : -15, -74];
  hose.hose("graphite", [tip, bend, first ? [205, -110, -34] : [202, -24, -28], fork], 5.5);
  const loose = hose.pose(false);
  loose.hose("graphite", [fork, [209, -27, -91], [193, -32, -102]], 5.5);
  crimp(loose, [177, -32, -102], X);
  const worn = hose.pose(true);
  const side = mount === "sidemount";
  const port: Point = side ? [305, 73, -294] : [mount === "single" ? 0 : 108, 237, -495];
  const tail = along(port, back, 17);
  worn.hose("graphite", side ? [
    fork, [234, -15, -121], [261, 42, -182], [284, 91, -260], [299, 88, -323], tail,
  ] : [
    fork, [243, -17, -156], [259, 64, -266], [230, 193, -347], [174, 282, -431],
    [port[0] + 36, 294, -499], [port[0], 263, -527], tail,
  ], 5.5);
  crimp(worn, port, back);
}

export function lines({ regulator, gasLines }: Unit, y: number, start: Point | undefined,
  first: boolean, fitting: UnitOptions["fitting"], mount: Rig["mount"]) {
  const block = gasLines.detail("Y-block & hoses");
  const clip = gasLines.detail("Safety clip");
  const center: Point = first ? [-191, -109, 42] : [-191, -43, -18];
  splitter(block, clip, center);
  inlet(start ? regulator : block, along(center, down, 47), start);
  outlets(block, center, y, first);
  diluent(gasLines.detail("Diluent hose"), first, fitting, mount);
}
