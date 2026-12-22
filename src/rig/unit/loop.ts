import * as T from "three";
import { type Piece, type Point, X, Y } from "./geometry";
import type { Unit } from "./index";
import type { UnitOptions } from "../config";
import { mouthpiece, hoseAssembly, loopDisplay } from "./gen2Loop";
import { boltSnap, coverClip, frontAccessories, rearCover } from "./mounting";
import { sideValves } from "./sideValves";
import { waterTrap } from "./waterTraps";
import { electronicsPocket, pockets } from "./pockets";

// Compression at a stitched edge makes a narrow channel with soft diagonal
// puckers that die away towards the center of the panel.
export function pucker(inset: number, along: number) {
  const gathers = Math.sin(along * .18 + inset * .12) + .58 * Math.cos(along * .31 - inset * .10);
  return 1.4 * gathers * Math.exp(-inset / 33) - 1.6 * Math.exp(-((inset - 9) ** 2) / 32);
}

export function pillow(piece: Piece, center: Point, [w, h, d]: Point, shell: boolean, flat: boolean) {
  // A soft rectangular cross section. A few shallow radial creases pick up the
  // studio light near the corners and where the panels meet the side seams.
  const cols = shell ? 80 : 48, rows = shell ? 44 : 32;
  const g = new T.SphereGeometry(1, cols, rows);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; ++i) {
    // Redistribute the same rounded envelope evenly across the front. Raising
    // each coordinate directly to a power left wide triangles at the center.
    const a = p.getX(i), b = p.getY(i), c = p.getZ(i);
    const r = Math.hypot(Math.abs(a) ** (1 / .44), Math.abs(b) ** (1 / .44), Math.abs(c) ** (1 / .55));
    const x = a / r ** .44, y = b / r ** .44, z = c / r ** .55;
    const folds = Math.sin(15 * x + 8 * y) + .5 * Math.cos(25 * y - 8 * x);
    const ripple = (x ** 4 + y ** 4) * folds * .045;
    const offset = (1 - y * y) * .025;
    const thickness = flat ? 1 : 1 + .12 * Math.cos(2.4 * y) - .05 * Math.sin(6 * x + y);
    const seam = shell ? pucker((1 - Math.abs(x)) * w / 2, y * h / 2 + 13 * x) : 0;
    p.setXYZ(i, x * w * (.5 - offset), y * h * .5, z * (d * .5 * (thickness + ripple) + seam));
  }
  if (shell) {
    // Use one reference circumference and meridian so the weave stays
    // aligned all the way around the pocket, including its UV seam.
    const span = (start: number, step: number, count: number) => {
      const arc = [0];
      const here = new T.Vector3(), prev = new T.Vector3().fromBufferAttribute(p, start);
      for (let i = 1; i <= count; ++i) {
        here.fromBufferAttribute(p, start + step * i);
        arc.push(arc[i - 1] + here.distanceTo(prev) / 48);
        prev.copy(here);
      }
      return arc;
    };
    const u = span((cols + 1) * rows / 2, 1, cols), v = span(cols / 4, cols + 1, rows);
    const wrap = Math.round(u[cols]) / u[cols];
    for (let i = 0; i < p.count; i++) g.attributes.uv.setXY(i, wrap * u[i % (cols + 1)], -v[Math.floor(i / (cols + 1))]);
  }
  g.computeVertexNormals();
  piece.add(shell ? "armor" : "rubber", g, center);
}

// The fixed textile continues under the canister to the rear hinge.
function sleeve(bag: Piece, mounts: Piece, y: number, options: UnitOptions) {
  const seam = -1.08;
  // The front continues above the barrel, over the two electronics sleeves.
  const upper = new T.CatmullRomCurve3([[22, 75], [45, 64], [74, 34], [104, 36], [120, 38], [133, 22]]
    .map(([dy, z]) => new T.Vector3(0, dy, z)));
  const profile = (u: number, angle: number, lift = 0): Point => {
    const x = u * (158 - 6 * Math.sin(angle) ** 2);
    const fold = .5 * Math.sin(.06 * x - angle * 8) + pucker((1 - Math.abs(u)) * 156, 73 * angle + .14 * x);
    if (angle > .29) {
      const p = upper.getPointAt(Math.min(1, (angle - .29) / .9));
      // The corners extend over the ends of the sleeve beside each trap.
      return [x, y + p.y + 16 * u ** 4 * ((angle - .29) / .9) ** 2, p.z + fold + lift];
    }
    const r = 78 + fold + lift;
    return [x, y + r * Math.sin(angle), r * Math.cos(angle)];
  };
  function panel(piece: Piece, start: number, end: number) {
    piece.panel(64, 36, (u, v) => profile(2 * u - 1, start + (end - start) * v));
    for (const s of [-1, 1]) {
      const hem = (u: number) => Array.from({ length: 24 }, (_, i) =>
        profile(s * u, start + (end - start) * i / 23, 1));
      piece.hose("webbing", hem(1), 3.8);
      piece.hose("rubber", hem(.96), 1.3);
      piece.stitches(hem(.935), end === seam ? 1 : -1);
    }
    piece.hose("webbing", Array.from({ length: 33 }, (_, i) => profile(i / 16 - 1, start)), 3);
  }
  frontAccessories(mounts, y, true, options);
  const rear = rearCover(bag, true);
  const fold = -2.72;
  panel(bag, 1.19, seam);
  panel(bag, seam, fold);
  // Above the widest part of the barrel, the fabric continues up to
  // the electronics pocket instead of curling back into the canister.
  const shoulder = -3.46;
  panel(rear, fold, shoulder);
  rear.panel(64, 12, (u, v) => {
    const [x, height, z] = profile(2 * u - 1, shoulder);
    return [x, height + (y + 63 - height) * v, z + (-70 - z) * v * v];
  });
  rear.hose("webbing", [[-155, y + 63, -69], [0, y + 63, -70], [155, y + 63, -69]], 2.25);

  electronicsPocket(bag, rear, true);
  for (const side of [-1, 1]) {
    const x = side * 92;
    rear.box("webbing", [x, y + 71, -77], [26, 87, 6], 2);
    coverClip(bag, rear, [x, y + 130, -79], -1);
    for (const edge of [-9, 9]) {
      rear.stitches([[x + edge, y + 36, -80], [x + edge, y + 102, -80]], -1);
    }
  }
  bag.box("webbing", [0, y, 78.5], [188, 21, 4], 2);
  for (const dy of [-7, 7]) bag.stitches([[-90, y + dy, 80.5], [90, y + dy, 80.5]]);
}

function* coat({ bag, mounts }: Unit, y: number, options: UnitOptions) {
  const h = 181 - (y + 125), mid = 181 - h / 2;
  pillow(bag, [0, mid, -20], [350, h + 12, 113], true, true);
  pillow(bag, [0, mid, 34], [282, h - 42, 34], true, true);
  yield;
  pockets(bag, true);
  yield;
  sleeve(bag, mounts, y, options);
  for (const s of [-1, 1]) {
    yield;
    bag.hose("graphite", [[s * 27, 180, 14], [s * 115, 174, 14], [s * 157, 153, 9],
      [s * 168, mid, 12], [s * 155, y + 110, 10], [s * 132, y + 88, 0]], 3.7);
    const x = s * 92;
    bag.box("webbing", [x, 52, -77], [26, 257, 6], 2);
    bag.box("webbing", [x, 176, -60], [26, 6, 38], 2);
    for (const edge of [-9, 9]) bag.stitches([[x + edge, -67, -80], [x + edge, 171, -80]], -1);
    // Upper attachment tabs, eyes and sliders.
    mounts.box("webbing", [s * 106, 176, -42], [24, 50, 7], 3, -.30 * s);
    mounts.box("polymer", [s * 111, 187, -39], [34, 15, 10], 2, -.30 * s);
    mounts.box("webbing", [s * 111, 187, -33], [24, 12, 2], 0, -.30 * s);
    const rest = mounts.pose(false), worn = mounts.pose(true);
    boltSnap(rest, true, [s * 115, 203, -43], -s * .36);
    worn.hose("webbing", [[s * 115, 192, -43], [s * 123, 199, -66], [s * 137, 198, -94]], 5);
    boltSnap(worn, true, [s * 137, 198, -94], -s * .48, -1.32);
    mounts.hose("webbing", [[s * 131, y, -22], [s * 154, y - 46, -44], [s * 166, y - 95, -65],
      [s * 160, y - 103, -69], [s * 126, y - 61, -40]], 6);
    boltSnap(rest, false, [s * 168, y - 100, -70], s * 2.85);
    worn.hose("webbing", [[s * 168, y - 100, -70], [s * 166, y - 86, -96],
      [s * 164, y - 56, -119]], 5);
    boltSnap(worn, false, [s * 164, y - 56, -119], 0, -.68);
  }
}

// The Gen 1 elbows enter the sides below the shoulder seam. Keep the fixed
// sockets, hose ends and disconnect pivots on the same estimated centerline.
const sidePortY = 122;

export function* firstGenerationBody(unit: Unit, y: number, options: UnitOptions) {
  const { counterlungs } = unit;
  const mid = (y + 302) / 2;
  yield* coat(unit, y, options);
  yield;
  sideValves(unit, true, options);
  for (const s of [-1, 1]) {
    yield;
    const lung = unit.bag;
    lung.cylinder("polymer", [s * 166, sidePortY, -11], X, 31, 21);
    lung.ring("graphite", [s * 174, sidePortY, -11], X, 29, 3);
    lung.cylinder("gasket", [s * 177, sidePortY, -11], X, 20, 1);
    pillow(lung, [s * 79, mid, -21], [159, 57 - y, 94], false, true);
    lung.cylinder("graphite", [s * 140, y + 94, -14], Y, 22, 28);
    lung.ring("polymer", [s * 140, y + 89, -14], Y, 23, 3);
    waterTrap(counterlungs, s, true);
  }
}

export function firstGenerationLoop(unit: Unit, options: UnitOptions) {
  mouthpiece(unit.dsv);
  for (const s of [-1, 1]) {
    const at = (x: number, rise = 0, z = -11): Point => [s * x, sidePortY + rise, z];
    const port = at(158);
    const hose = hoseAssembly(unit, s, port);
    hose.turn("graphite", [0, 340, 92], [s, 0, 0], [
      [47, 14], [47, 23], [54, 23], [55, 21], [78, 21], [78, 14], [47, 14],
    ]);
    hose.ring("alloy", [s * 71, 340, 92], X, 21, 1.65);
    hose.cylinder("polymer", port, X, 27, 43);
    hose.ring("graphite", at(176), X, 27, 3);
    hose.hose("graphite", [port, at(184, 0, -9), at(201, 0, 9), at(203, 23, 18)], 22);
    hose.cylinder("polymer", at(203, 22, 18), [s * .08, 1, .4], 24, 19);
    hose.ring("alloy", at(204, 29, 21), [s * .08, 1, .4], 24, 1.5);
    for (const n of [1, 2]) hose.ring("gasket", at(154 + n * 5), X, 26, 1.8);
    const points: Point[] = [
      [s * 72, 340, 92], [s * 121, 339, 95], [s * 174, 317, 92],
      [s * 206, 254, 65], [s * 207, 194, 38], at(203, 24, 19),
    ];
    const path = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)));
    hose.corrugations(path, 28, [19.3, 18.8, 17.5, 16.2, 15.7, 16.2, 17.5, 18.8]);
    loopDisplay(unit, s, hose, path, options, true);
  }
}
