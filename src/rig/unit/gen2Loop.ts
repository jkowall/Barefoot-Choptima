import * as T from "three";
import { type Piece, type Point, X, Z, tau } from "./geometry";
import type { Unit } from "./index";
import type { UnitOptions } from "../config";
import { entry, nearEye } from "./instruments";

const drum: Point = [0, 340, 92];

function bite(mouth: Piece, worn: boolean) {
  const neck = [
    [40, 10], [40, 14], [48, 16], [57, 15], [60, 18], [74, 18], [74, 10], [40, 10],
  ];
  mouth.add("rubber", new T.LatheGeometry(neck.map(([s, r]) => new T.Vector2(r, s)), 40)
    .scale(1.4, 1, .85), [0, 340, 0], Z);
  // A broad silicone flange surrounds an open airway, with separate bite tabs.
  const lip = new T.Shape();
  lip.absellipse(0, 0, 30, 16, 0, tau, false, 0);
  const opening = new T.Path();
  opening.absellipse(0, 0, 19, 9, 0, tau, true, 0);
  lip.holes.push(opening);
  mouth.add("rubber", new T.ExtrudeGeometry(lip, { depth: 5, bevelEnabled: true,
    bevelSize: 1, bevelThickness: 1, bevelSegments: 2, steps: 1, curveSegments: 32 }), [0, 340, 40]);
  for (const side of [-1, 1]) {
    mouth.box("rubber", [side * 23, 340, 28], [13, 8, 30], 3);
    mouth.box("rubber", [side * 30, 340, 29], [4, 23, 30], 2);
    for (let i = 0; i < 5; i++) mouth.box("polymer", [side * 23, 344, 17 + 5 * i], [9, 1.5, 1.5], .6);
  }
  mouth.add("polymer", new T.TorusGeometry(18, 1.7, 7, 32).scale(1.4, .85, 1), [0, 340, 64]);
  if (!worn) {
    const pivot = new T.Matrix4().makeTranslation(...drum);
    mouth.transform(pivot.clone().multiply(new T.Matrix4().makeRotationX(1.85)).multiply(pivot.invert()));
  }
}

export function mouthpiece(dsv: Piece) {
  const mouth = dsv.detail("Mouthpiece");
  bite(mouth.pose(true), true);
  bite(mouth.pose(false), false);
  // The housing leaves a narrow track for the lever from below the barrel
  // (-Y) to the front (+Z). The dark inner barrel is visible in the track.
  const halfSlot = 5.5;
  for (const side of [-1, 1]) {
    dsv.turn("polymer", drum, [side, 0, 0], [
      [halfSlot, 14], [halfSlot, 26.5], [halfSlot + .5, 27], [29, 27], [34, 25],
      [35, 20], [47, 20], [49, 19], [49, 14], [halfSlot, 14],
    ]);
  }
  dsv.turn("rubber", drum, X, [
    [-halfSlot, 14], [-halfSlot, 23], [halfSlot, 23], [halfSlot, 14], [-halfSlot, 14],
  ]);
  const bridge = new T.Shape();
  const start = -Math.PI / 2 + .22, end = Math.PI - .22;
  bridge.absarc(0, 0, 27, start, end, false);
  bridge.absarc(0, 0, 22, end, start, true);
  bridge.closePath();
  dsv.add("polymer", new T.ExtrudeGeometry(bridge, {
    depth: halfSlot * 2, curveSegments: 24, bevelEnabled: false,
  }).translate(0, 0, -halfSlot).rotateY(Math.PI / 2), drum);

  const lever = dsv.motion("dsv", [0, 0, 0], drum, [-Math.PI / 2, 0, 0]);
  lever.turn("steel", drum, [0, -1, 0], [
    [22, 0], [22, 4.4], [27, 4.4], [28, 4.8], [40, 4.8], [41, 4.5],
    [44, 3.6], [47, 3.2], [49, 3.2], [51, 3.6], [53, 4.3], [54, 4.3],
    [55, 3.7], [55.5, 2.5], [55.5, 0],
  ]);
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
  bracket.box("polymer", [37, 365, 85], [8, 18, 9], 2);
  bracket.cylinder("steel", [37, 366, 85], X, 2.5, 10, 12);
  // Slim clear capsule and a recessed board. These nine colored lenses are
  // fixed equipment pigments, never a simulated PPO2 reading or blink pattern.
  hud.turn("clear", [37, 377, 82], X, [
    [-20, 0], [-20, 3], [-18, 5.5], [-15, 6.5], [12, 6.5], [14, 5.5], [14, 0],
  ]);
  hud.box("rubber", [37, 377, 80], [25, 11, 1.5], 1);
  for (const [row, finish] of (["hudRed", "hudYellow", "hudGreen"] as const).entries()) {
    for (const x of [44.2, 37, 29.8]) {
      const y = 380.5 - row * 3.5;
      hud.ring("alloy", [x, y, 78.7], Z, 1.55, .25, 16);
      hud.cylinder(finish, [x, y, 78.4], Z, 1.25, 1.2, 20);
    }
  }
  hud.ring("rubber", [23, 377, 82], X, 6, .6);
  hud.motion("hudButton", [2, 0, 0]).cylinder("steel", [16, 377, 82], X, 1.8, 4, 16);
  hud.cylinder("rubber", [54, 377, 82], X, 5, 9, 20);
  hud.ring("alloy", [58, 377, 82], X, 4.7, .8);
}

export function loopDisplay(unit: Unit, side: number, hose: Piece, path: T.CatmullRomCurve3, options: UnitOptions, first: boolean) {
  if (side < 0 && options.controller !== "nerd2") return;
  const display = side > 0 ? unit.hud : unit.controller;
  const nerd = side < 0 || options.display === "nerd2";
  if (nerd) nearEye(display, side);
  else ledDisplay(display);
  const cable: Point[] = nerd ? [[side * 66, 379, 105], [side * 79, 376, 102]] : [[58, 377, 82], [72, 376, 85]];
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
