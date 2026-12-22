import { BoxGeometry, LatheGeometry, Vector2 } from "three";
import type { Rig, UnitOptions } from "../config";
import { type Piece, type Point, X, Y, Z, tau } from "./geometry";
import type { Unit } from "./index";
import { diluentPort } from "../worn/placement";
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

const disconnectTravel = 18;

// Straight ferrules slide over the hose. The angled solenoid fitting
// takes the end of the hose with it. Both carry their own seal.
function coupling(part: Piece, id: string, seat: Point, axis: Point,
  { fitting, elbow }: { fitting?: UnitOptions["fitting"]; elbow?: Point } = {}) {
  const tip = part.motion(id, along(origin, axis, disconnectTravel));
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
  if (elbow) {
    const corner = along(seat, axis, length);
    tip.cylinder("steel", corner, axis, 8, 13);
    crimp(tip, along(corner, elbow, 9), elbow);
    return along(corner, elbow, 26);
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

// A raised section of the fixed rear webbing holds one hose on the
// solenoid side and two on the supply side, above the moving buckles.
function keeper(strap: Piece, x: number, y: number, z: number, base: number) {
  const half = x < 0 ? 16 : 7;
  const band = new BoxGeometry(25, 2 * (half + 10), 2.5, 1, 24, 1);
  const { position } = band.attributes;
  for (let i = 0; i < position.count; ++i) {
    const dy = Math.abs(position.getY(i));
    const rise = Math.min(1, Math.max(0, (dy - half) / 9));
    position.setZ(i, position.getZ(i) + (base - z + 8) * rise * rise * (3 - 2 * rise));
  }
  band.computeVertexNormals();
  strap.add("webbing", band, [x, y, z - 8]);
  for (const s of [-1, 1]) {
    const h = y + s * (half + 10);
    strap.stitches([[x - 11, h, base - 1.3], [x + 11, h, base - 1.3]], -1);
  }
}

function splitter(block: Piece, clip: Piece, center: Point) {
  const [x, y, z] = center;
  block.box("alloy", center, [18, 37, 18], 5);
  block.cylinder("steel", [x, y, z - 9], Z, 5, 3, 6);
  block.cylinder("gasket", [x, y, z - 11], Z, 2.5, 1, 6);
  shutoff(block, along(center, X, 9), X, "shutoff");
  // Horseshoe clip in the annular gap, with a flat pull tab and lanyard eye.
  const slot = x + 34;
  for (const dx of [-1.7, 1.7]) {
    clip.hose("trim", Array.from({ length: 16 }, (_, i): Point => {
      const a = (i / 15 - .5) * 4.45;
      return [slot + dx, y - 10 * Math.cos(a), z + 10 * Math.sin(a)];
    }), 2.2);
  }
  clip.box("trim", [slot, y - 14, z], [7, 10, 10], 2);
  clip.ring("steel", [slot, y - 21, z], X, 5, 1.6, 18);
}

function inlet(hose: Piece, seat: Point, strap: Point, start?: Point) {
  const tip = coupling(hose, "supplyEnd", seat, left);
  const [x, y, z] = strap;
  const run: Point[] = [tip, along(tip, left, 20), strap, [x - 33, y - 2, z + 4]];
  if (start) {
    // The first stage moves with the cylinder size. Stay outside the
    // cover until the last straight section above its crimp.
    hose.hose("graphite", [...run, [-179, y - 21, -83], [-203, y - 62, -72],
      [Math.min(-199, start[0]), start[1] + 55, -56], along(start, Y, 19), start], 5.1);
  } else {
    // Offboard feed ends at a loose connection. No onboard regulator.
    const end: Point = [-279, y - 105, -124];
    const axis: Point = [.48, .64, .6];
    hose.hose("graphite", [...run, [-193, y - 22, -95], along(end, axis, 32), end], 5.1);
    crimp(hose, along(end, axis, -17), axis);
  }
}

function outlets(block: Piece, center: Point, strap: Point, y: number, first: boolean) {
  const [x, cy, z] = center;
  const [sx, , sz] = strap;
  crimp(block, [x - 12, cy + 10, z], left);
  const mav = coupling(block, "mavEnd", valveSeat(first, -1), down);
  // The MAV branch turns around the side above the supply line and
  // passes forward of the OPV before rising to the valve.
  const bend: Point[] = first
    ? [[-165, -42, -86], [-199, -56, -63], [-211, -71, -30], [-203, -75, -2]]
    : [[-170, 75, -89], [-207, 51, -62], [-234, 25, -35], [-219, 11, 9]];
  block.hose("graphite", [[x - 29, cy + 10, z], [-sx, cy + 10, sz],
    [-sx - 32, cy + 10, sz], ...bend, along(mav, down, 20), mav], 5);

  crimp(block, [x + 47, cy, z], X);
  const elbow: Point = first ? [0, .8, -.6] : [0, .6, -.8];
  const head = coupling(block, "solenoidEnd", [193, y - 19, 0], X, { elbow });
  // The elbow withdraws along the head's axis. Only the free length
  // beyond the keeper follows it, so the hose stays seated at both ends.
  const run = (travel: number): Point[] => {
    const end = along(head, X, travel);
    return [
      [x + 64, cy, z], [63, cy, z], strap, [sx + 24, cy, sz + 2],
      [153, cy - 14, -87], [180 + travel * .12, first ? -109 : -7, -75],
      along(end, elbow, first ? 30 : 36), end,
    ];
  };
  block.cable("solenoidEnd", run(0), run(disconnectTravel), 5, "graphite");
}

function diluent(hose: Piece, first: boolean, fitting: UnitOptions["fitting"], mount: Rig["mount"]) {
  const tip = coupling(hose, "diluentEnd", valveSeat(first, 1), down, { fitting });
  const bend = along(tip, down, 21);
  const fork: Point = [217, first ? -95 : -15, -74];
  hose.hose("graphite", [tip, bend, first ? [205, -110, -34] : [202, -24, -28], fork], 5.5);
  const loose = hose.pose(false);
  loose.hose("graphite", [fork, [209, -27, -91], [193, -32, -102]], 5.5);
  crimp(loose, [177, -32, -102], X);
  const worn = hose.pose(true);
  const side = mount === "sidemount";
  const port = diluentPort(mount);
  const tail = along(port, Z, 17);
  worn.hose("graphite", side ? [
    fork, [235, -43, -128], [277, -66, -153], [362, -33, -147], [376, 43, -139], [350, 73, -157], tail,
  ] : [
    fork, [241, -35, -165], [274, 38, -255], [252, 172, -302], [156, 258, -309],
    [port[0] + 12, 246, -318], tail,
  ], 5.5);
  crimp(worn, port, Z);
}

export function lines({ regulator, gasLines, bag, mounts }: Unit, y: number, start: Point | undefined,
  first: boolean, fitting: UnitOptions["fitting"], mount: Rig["mount"]) {
  const block = gasLines.detail("Y-block & hoses");
  const clip = gasLines.detail("Safety clip");
  // The rear straps sit above the electronics pocket at different
  // heights. The Y-block spans the zipper between them.
  const strap: Point = first ? [92, -42, -103] : [102, 78, -107];
  const [x, cy, z] = strap;
  const center: Point = [-16, cy, z - 1];
  for (const side of [-1, 1]) keeper(first ? bag : mounts, x * side, cy, z, first ? -80 : -82);
  splitter(block, clip, center);
  inlet(start ? regulator : block, along(along(center, left, 9), down, 10), [-x, cy - 10, z], start);
  outlets(block, center, strap, y, first);
  diluent(gasLines.detail("Diluent hose"), first, fitting, mount);
}
