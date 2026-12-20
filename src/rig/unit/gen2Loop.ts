import * as T from "three";
import { type Piece, type Point, X, Z, tau } from "./geometry";
import type { Unit } from "./index";
import type { UnitOptions } from "../config";
import { entry, nearEye } from "./instruments";

const drum: Point = [0, 340, 92];

function bite(mouth: Piece, worn: boolean) {
  mouth.turn("rubber", [0, 340, 0], Z, [
    [40, 10], [40, 14], [48, 16], [57, 15], [60, 18], [74, 18], [74, 10], [40, 10],
  ]);
  mouth.box("rubber", [0, 340, 43], [43, 22, 8], 4);
  for (const side of [-1, 1]) {
    mouth.box("rubber", [side * 17, 340, 34], [9, 12, 22], 3);
    mouth.box("rubber", [side * 13, 340, 28], [6, 17, 13], 2);
    for (let i = 0; i < 4; i++) mouth.cylinder("polymer", [side * 13, 340, 23 + 3 * i], [0, 1, 0], 1, 18, 8);
  }
  mouth.ring("polymer", [0, 340, 64], Z, 18, 1.7);
  if (!worn) {
    const pivot = new T.Matrix4().makeTranslation(...drum);
    mouth.transform(pivot.clone().multiply(new T.Matrix4().makeRotationX(1.85)).multiply(pivot.invert()));
  }
}

export function mouthpiece(dsv: Piece) {
  const mouth = dsv.detail("Mouthpiece");
  bite(mouth.pose(true), true);
  bite(mouth.pose(false), false);
  dsv.turn("polymer", drum, X, [
    [-49, 14], [-49, 19], [-47, 20], [-35, 20], [-34, 25], [-29, 27],
    [29, 27], [34, 25], [35, 20], [47, 20], [49, 19], [49, 14], [-49, 14],
  ]);
  const lever = dsv.motion("dsv", [0, 0, 0], drum, [1.28, 0, 0]);
  lever.box("graphite", [0, 361, 105], [53, 18, 27], 6);
  for (let i = -3; i <= 3; ++i) lever.box("rubber", [i * 6, 369, 107], [3, 5, 18], 1);
  dsv.box("rubber", [0, 314, 97], [27, 8, 14], 3);
  dsv.hose("steel", [[-10, 315, 98], [-10, 304, 98], [-7, 301, 98],
    [7, 301, 98], [10, 304, 98], [10, 315, 98]], 1.8);
}

// Closely spaced axial flutes on the moving portion of each coupling.
function grip(piece: Piece, p: Point, axis: Point, radius: number, width: number, count: number) {
  const rotation = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(...axis));
  for (let i = 0; i < count; ++i) {
    const a = i * tau / count;
    const v = new T.Vector3(radius * Math.cos(a), 0, radius * Math.sin(a)).applyQuaternion(rotation);
    piece.cylinder("polymer", [p[0] + v.x, p[1] + v.y, p[2] + v.z], axis, 1.25, width, 6);
  }
}

// Both release motions pivot the whole hose at the opposite socket.
// Fittings, sealing rings and cable retainers stay with their hose.
export function hoseAssembly({ dsv, loopHoses }: Unit, s: number, port: Point) {
  const label = s > 0 ? "Inhale" : "Exhale";
  const id = label.toLowerCase();
  dsv.ring("graphite", [s * 31, 340, 92], X, 25, 2.3);
  const tab = dsv.motion(id + "Dsv", [0, 3, 0]);
  tab.cylinder("ceramic", [s * 29, 313, 92], [0, 1, 0], 3.5, 6);
  for (let i = 0; i < 4; ++i) {
    const a = i * Math.PI / 4;
    dsv.hose("graphite", [[s * 38, 340 - 14 * Math.sin(a), 92 - 14 * Math.cos(a)],
      [s * 38, 340 + 14 * Math.sin(a), 92 + 14 * Math.cos(a)]], 1);
  }
  const mushroom = dsv.detail(label + " mushroom valve");
  mushroom.cylinder("rubber", [s * 41, 340, 92], X, 13, 2.4);
  mushroom.cylinder("trim", [s * 41, 340, 92], X, 3, 10, 12);
  return loopHoses.detail(label + " hose")
    .motion(id + "Dsv", [0, 0, 0], port, [0, 0, -s * .21])
    .motion(id + "Lung", [0, 0, 0], [s * 43, 340, 92], [0, 0, s * .28]);
}

function couplings(hose: Piece, port: Point, s: number) {
  const axis: Point = [s, 0, 0];
  hose.turn("rubber", drum, axis, [
    [40, 20], [40, 23], [42, 25], [54, 25], [56, 23], [57, 22], [62, 22],
    [63, 23.5], [67, 23.5], [68, 21], [70, 19], [70, 15], [49, 15], [49, 20], [40, 20],
  ]);
  const name = s > 0 ? "inhale" : "exhale";
  grip(hose.motion(name + "Dsv", [0, 0, 0], drum, [s * .78, 0, 0]), [s * 48, 340, 92], axis, 25, 12, 28);
  hose.ring("graphite", [s * 60, 340, 92], X, 22, 1.4);

  const normal = new T.Vector3(s * .56, .8, .23).normalize();
  const outward = normal.toArray();
  const along = (distance: number) => new T.Vector3(...port).addScaledVector(normal, distance).toArray();
  hose.turn("rubber", port, outward, [
    [-18, 16], [-18, 22], [-12, 22], [-10, 28], [-6, 30], [-1, 30], [1, 28],
    [1, 23], [11, 23], [12, 26], [14, 27], [27, 27], [29, 25], [30, 23],
    [36, 23], [38, 21], [40, 19], [40, 16], [-18, 16],
  ]);
  const twist = new T.Euler().setFromQuaternion(new T.Quaternion().setFromAxisAngle(normal, .83));
  grip(hose.motion(name + "Lung", [0, 0, 0], port, [twist.x, twist.y, twist.z]), along(20.5), outward, 27, 13, 40);
  hose.ring("graphite", along(33), outward, 23, 1.3);
  for (const n of [1, 2]) {
    hose.ring("gasket", along(4.3 * n), outward, 23.5, 1.8);
  }

  // Straight approaches keep the end planes normal to the two sockets.
  const points: Point[] = [
    [s * 67, 340, 92], [s * 88, 340, 92], [s * 119, 330, 88],
    [s * 142, 301, 71], [s * 149, 278, 57], [s * 145, 258, 44],
    [s * 128, 234, 26], along(55), along(37),
  ];
  return new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)));
}

function ledDisplay(hud: Piece) {
  const bracket = hud.detail("Display bracket");
  bracket.ring("polymer", [37, 340, 92], X, 22, 3);
  bracket.box("polymer", [37, 364, 88], [9, 24, 13], 3);
  bracket.cylinder("steel", [37, 366, 88], X, 3, 11, 12);
  hud.box("graphite", [37, 377, 85], [33, 16, 24], 4);
  hud.box("rubber", [37, 377, 74], [31, 15, 6], 2);
  for (const x of [46, 37, 28]) {
    hud.ring("graphite", [x, 377, 71], Z, 3.4, .7, 12);
    hud.cylinder("glass", [x, 377, 71], Z, 2.9, 2, 12);
  }
  hud.ring("rubber", [37, 377, 97], Z, 5.5, 1.4);
  hud.motion("hudButton", [0, 0, -3]).cylinder("polymer", [37, 377, 98], Z, 4.4, 5);
  hud.cylinder("rubber", [56, 377, 86], X, 4, 10, 14);
}

export function loopDisplay(unit: Unit, side: number, hose: Piece, path: T.CatmullRomCurve3, options: UnitOptions, first: boolean) {
  if (side < 0 && options.controller !== "nerd2") return;
  const display = side > 0 ? unit.hud : unit.controller;
  const nerd = side < 0 || options.display === "nerd2";
  if (nerd) nearEye(display, side);
  else ledDisplay(display);
  const cable: Point[] = nerd ? [[side * 66, 379, 105], [side * 79, 376, 102]] : [[60, 377, 86], [72, 376, 90]];
  const radius = first ? 19.3 : 24.5;
  // Follow the corresponding bellows to the shoulder, then pass inside.
  const outside = (t: number, distance: number) =>
    path.getPointAt(t).addScaledVector(new T.Vector3(...Z).cross(path.getTangentAt(t)).normalize(), side * distance);
  for (let i = 3; i <= 28; ++i) cable.push(outside(i / 32, radius + 1.5).toArray());
  if (first) cable.push([side * 218, 157, -8], [side * 192, 143, -38], [side * 163, 141, -40]);
  else cable.push([side * 127, 203, 6], [side * 120, 187, -2]);
  cable.push(entry(first, side));
  display.hose("rubber", cable, side > 0 ? 2.4 : 2.9);
  for (const t of [.26, .70]) {
    const arc = new T.CatmullRomCurve3([-2, -1, 0, 1, 2].map(i => outside(t + i * .02, 1.9)));
    hose.add("webbing", new T.TubeGeometry(arc, 6, radius + 2.3, 28), [0, 0, 0]);
    for (const end of [0, 1]) {
      hose.ring("rubber", arc.getPointAt(end).toArray(), arc.getTangentAt(end).toArray(), radius + 1.2, 1.6);
    }
  }
}

export function gen2Loop(unit: Unit, options: UnitOptions) {
  mouthpiece(unit.dsv);
  for (const side of [-1, 1]) {
    const port: Point = [side * 76, 173, 2];
    const hose = hoseAssembly(unit, side, port);
    const path = couplings(hose, port, side);
    hose.corrugations(path, 40, [19, 19.6, 21.8, 23.9, 24.5, 23.9, 21.8, 19.6]);
    loopDisplay(unit, side, hose, path, options, false);
  }
}
