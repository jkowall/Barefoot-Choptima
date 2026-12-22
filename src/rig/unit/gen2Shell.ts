import { pillow, pucker } from "./loop";
import { CatmullRomCurve3, PlaneGeometry, Vector3 } from "three";
import { type Piece, type Point, Y, Z, tau } from "./geometry";
import type { Unit } from "./index";
import type { UnitOptions } from "../config";
import { boltSnap, coverClip, frontAccessories, rearCover } from "./mounting";
import { sideValves } from "./sideValves";
import { waterTrap } from "./waterTraps";
import { electronicsPocket, pockets } from "./pockets";

const origin: Point = [0, 0, 0];
const sides = [-1, 1] as const;
const section = (stations: Point[]) => new CatmullRomCurve3(stations.map(p => new Vector3(...p)));
type Surface = (u: number, v: number) => Point;

function upperShell(bag: Piece) {
  // The side panels widen towards the scrubber. The rear edge is cut higher
  // than the front, leaving the electronics and rear straps exposed.
  const shape = section([
    [0, 176, 0], [93, 177, 44], [137, 172, 59], [155, 159, 69],
    [168, 123, 75], [180, 84, 80], [188, 66, 82], [180, 51, 75],
    [152, 49, 66], [102, 54, 45], [0, 57, 0],
  ]);
  const cross = (x: number) => Math.sign(x) * Math.abs(x) ** .49;
  const upper: Surface = (u, v) => {
    const { x: width, y, z: depth } = shape.getPointAt(v);
    const a = tau * (u - .5);
    const dx = cross(Math.sin(a)), dz = cross(Math.cos(a));
    const x = dx * width;
    const lift = Math.max(0, -dz) ** 2 * Math.max(0, 1 - y / 109) * 45;
    const crease = pucker(width - Math.abs(x), y + .24 * x) * dx ** 4 + .35 * Math.sin(.042 * x + .12 * y);
    const pocket = pucker(Math.abs(y - 95), x) * Math.exp(-((x / 132) ** 8)) * Math.max(0, dz);
    const sag = -3 * Math.cos(x * .025) * Math.exp(-((y - 154) ** 2) / 830);
    return [x, y + lift + sag, dz * (depth + crease + pocket + .75 * Math.sin(x * .046))];
  };
  bag.panel(128, 64, upper);
  for (const s of sides) {
    const edge = Array.from({ length: 27 }, (_, i) => upper(.5 + s * .167, .238 + i * .019));
    bag.hose("webbing", edge, 3.3);
    bag.hose("rubber", edge.map(([x, y, z]) => [x - 2 * s, y, z + 1.7]), 1.3);
    bag.hose("webbing", edge.map(([x, y, z]) => [x, y + Math.max(0, 1 - y / 105) * 21, -z]), 3.3);
  }
}

function shroud({ bag, mounts }: Unit, options: UnitOptions) {
  // A sling wraps under the canister, open across its back. End gussets
  // cover the lower halves of the two end caps, with bound diagonal hems.
  const shape = section([
    [171, 64, 68], [177, 40, 78], [179, -17, 81], [181, -66, 84],
    [176, -113, 70], [171, -145, 44], [169, -151, 0], [173, -141, -46], [181, -104, -77],
  ]);
  const cover: Surface = (u, v) => {
    const { x: width, y, z } = shape.getPointAt(v);
    const x = width * (u * 2 - 1);
    const ripple = .75 * Math.sin(x * .083 + y * .1) + .38 * Math.sin(x * .05 - y * .17);
    const hem = pucker(width - Math.abs(x), y + .1 * x);
    const eye = Math.hypot(Math.abs(x) - 132, y + 17);
    const dimple = Math.exp(-(eye ** 2) / 400) * (2.8 + Math.sin(.18 * x + .28 * y));
    const fold = 2.4 * Math.cos(x * .038 + y * .13) * Math.exp(-((y + 120) ** 2) / 490);
    return [x, y + .6 * Math.cos(x * .08), z + ripple + fold + hem - dimple];
  };
  // The front and side gussets stay seated. Preserve the rear opening
  // between the two straps above the short bound lip.
  const split = .605;
  frontAccessories(mounts, -65, false, options);
  bag.box("webbing", [75, 34, 81], [119, 31, 4], 1);
  bag.box("fabric", [75, 34, 84], [112, 26, 2], 1);
  for (const s of sides) {
    bag.stitches([[22, 34 + 10 * s, 85], [128, 34 + 10 * s, 85]]);
    bag.stitches([[75 + 53 * s, 24, 85], [75 + 53 * s, 44, 85]]);
  }
  bag.panel(80, 34, (u, v) => cover(u, v * split));
  bag.panel(80, 23, (u, v) => cover(u, split + v * (1 - split)));
  // The bound upper lip tucks beneath the front pocket.
  bag.hose("webbing", Array.from({ length: 35 }, (_, i) => cover(i / 34, .066)), 3.4);
  bag.stitches(Array.from({ length: 45 }, (_, i) => {
    const [x, y, z] = cover(i / 44, .087);
    return [x, y, z + .45];
  }));
  bag.hose("webbing", Array.from({ length: 35 }, (_, i) => cover(i / 34, split)), 3.3);
  for (const s of sides) {
    const end = (v: number) => cover(s < 0 ? 0 : 1, v);
    const rim: Point[] = [[s * 171, 64, 68], [s * 178, 36, -14], [s * 181, -50, 20],
      [s * 182, -78, -24], [s * 182, -104, -77]];
    const lip = section(rim);
    bag.panel(10, 36, (u, v) => {
      const p = new Vector3(...end(v)).lerp(lip.getPointAt(v), u);
      return [p.x + s * Math.sin(Math.PI * u) * 5, p.y, p.z];
    });
    bag.hose("webbing", Array.from({ length: 13 }, (_, i) => end(i * split / 12)), 3.6);
    bag.hose("rubber", Array.from({ length: 17 }, (_, i) => {
      const [x, y, z] = end(i * split / 16);
      return [x - 6 * s, y, z + 1];
    }), 1.25);
    bag.stitches(Array.from({ length: 33 }, (_, i) => {
      const [x, y, z] = cover(.5 + s * .47, i / 64);
      return [x, y, z + .56];
    }));
    bag.hose("webbing", Array.from({ length: 15 }, (_, i) => end(split + i * (1 - split) / 14)), 3.6);
    bag.hose("rubber", rim, 4.3);
    const eye: Point = [s * 132, -17, 79];
    const normal: Point = [0, .34, .94];
    bag.cylinder("webbing", eye, normal, 16, 5);
    bag.ring("rubber", [eye[0], eye[1] + 1, 81], normal, 14.5, 1.2);
    bag.cylinder("rubber", eye, normal, 10, 5);
    bag.ring("brushed", [eye[0], eye[1] + 1, 82], normal, 7.25, 2.2);
    bag.cylinder("gasket", [eye[0], eye[1] + 1, 82], normal, 5.6, 2);
  }
  bag.hose("webbing", [[-181, -104, -77], [-93, -102, -76], [0, -102, -77],
    [93, -102, -76], [181, -104, -77]], 4);
  const rear = rearCover(bag, false);
  const lip: Surface = (u, v) => {
    const x = (u * 2 - 1) * (180 - v * 8);
    return [x, -104 + (16 + 8 * Math.exp(-(((Math.abs(x) - 102) / 38) ** 2))) * v,
      -77 - v * (1.4 + .55 * Math.sin(x * .07))];
  };
  rear.panel(64, 6, lip);
  rear.hose("webbing", Array.from({ length: 41 }, (_, i) => lip(i / 40, 1)), 2.8);
  rear.stitches(Array.from({ length: 41 }, (_, i) => lip(i / 40, .72)), -1);
  // The upper facing joins the two strap landings beneath the cable
  // zipper. Keep an opening over the center of the canister.
  const facing: Surface = (u, v) => {
    const x = (2 * u - 1) * (147 - 8 * v);
    const rise = 18 + 5 * (x / 147) ** 2;
    return [x, -2 - rise * v, -70 - (6 + .7 * Math.sin(x * .12)) * v];
  };
  rear.panel(60, 8, facing);
  rear.hose("webbing", Array.from({ length: 41 }, (_, i) => facing(i / 40, 1)), 2.4);
  rear.stitches(Array.from({ length: 41 }, (_, i) => facing(i / 40, .7)), -1);
  for (const s of sides) {
    const side: Surface = (u, v) => {
      const x = 87 + (52 - 13 * Math.sin(Math.PI * v)) * u;
      const top = facing(.5 + s * x / 278, 1);
      const bottom = lip(.5 + s * x / 344, 1);
      return [s * x, top[1] + v * (bottom[1] - top[1]),
        top[2] + v * (bottom[2] - top[2]) - .75 * Math.sin(Math.PI * v) * Math.sin(.19 * x)];
    };
    rear.panel(12, 18, side);
    for (const u of [0, 1]) rear.hose("webbing", Array.from({ length: 19 }, (_, i) => side(u, i / 18)), 2.3);
  }
  electronicsPocket(bag, rear, false);
}

// A webbing strip follows the rolled top edge and runs continuously into
// the rear buckle. The two bound edges keep it visible from either side.
function rearStrap(mounts: Piece, s: number) {
  const path = section([[134, 180, -44], [131, 180, -55], [125, 165, -69],
    [116, 141, -78], [109, 98, -81], [105, 78, -82], [102, 56, -84], [102, 42, -85]]);
  const strap = new PlaneGeometry(1, 1, 1, 32);
  const { position, uv } = strap.attributes;
  const edges: Point[][] = [[], []];
  for (let j = 0; j <= 32; j++) {
    const p = path.getPointAt(j / 32);
    const halfWidth = 13 + 4 * Math.sin(Math.PI * j / 32);
    for (const u of [0, 1]) {
      const point: Point = [s * p.x + (1 - 2 * u) * halfWidth, p.y, p.z];
      position.setXYZ(2 * j + u, ...point);
      uv.setXY(2 * j + u, u * halfWidth * 2 / 5, j / 32 * path.getLength() / 5);
      edges[u].push(point);
    }
  }
  strap.computeVertexNormals();
  mounts.add("webbing", strap, origin);
  for (const [i, edge] of edges.entries()) {
    mounts.hose("rubber", edge, 1.4);
    mounts.stitches(edge.map(([x, y, z]) => [x + (2 * i - 1) * 3, y, z - .2]), -1);
  }
  mounts.hose("steel", [[s * 117, 179, -60], [s * 112, 180, -51],
    [s * 116, 185, -46], [s * 148, 185, -46], [s * 149, 180, -60], [s * 117, 179, -60]], 2.4);
}

function harness(mounts: Piece, s: number) {
  mounts.box("webbing", [s * 125, 168, -47], [24, 53, 6], 2, -s * .32);
  mounts.box("polymer", [s * 131, 180, -43], [34, 16, 9], 2, -s * .32);
  mounts.box("webbing", [s * 131, 181, -37], [24, 12, 4], 1, -s * .32);
  const rest = mounts.pose(false), worn = mounts.pose(true);
  boltSnap(rest, true, [s * 137, 192, -47], -s * .69);
  worn.hose("webbing", [[s * 127, 174, -46], [s * 134, 190, -65], [s * 138, 196, -89]], 6);
  boltSnap(worn, true, [s * 138, 196, -89], -s * .32, -1.26);
  rearStrap(mounts, s);
  const strap = rearCover(mounts, false);
  strap.box("webbing", [s * 102, -47, -80], [25, 121, 5], 2);
  coverClip(mounts, strap, [s * 102, 29, -85], -1);
  for (const edge of [-1, 1]) {
    const x = s * 102 + edge * 10;
    strap.stitches([[x, -98, -82.5], [x, 7, -82.5]], -1);
  }
  mounts.box("webbing", [s * 183, -139, -6], [39, 30, 6], 2, -.52 * s);
  mounts.ring("steel", [s * 192, -144, -1], Z, 7.5, 2);
  // In the worn pose the right tether bends inside the upright first stage.
  worn.hose("webbing", [[s * 191, -143, -5], [s < 0 ? -163 : 192, -164, -42], [s < 0 ? -163 : 184, -194, -88],
    [s * 171, -222, -118]], 4.1);
  boltSnap(worn, false, [s * 171, -222, -118], 2.83 * s, -.4);
  // The diver's right lanyard passes outside the oxygen valve and DIN fitting.
  const x = s < 0 ? -262 : 218, z = s < 0 ? -7 : 11;
  rest.hose("webbing", [[s * 191, -143, -5], [s * 219, -161, z], [x + 4 * s, -208, z],
    [x + s, -258, z], [x - 6 * s, -290, z + 1], [x - 24 * s, -307, z - 2]], 3.9);
  rest.cylinder("polymer", [x, -252, z], Y, 14, 7, 20);
  rest.hose("webbing", [[x - 10 * s, -280, z], [x - s, -287, z + 5], [x - 7 * s, -292, z - 5],
    [x - 13 * s, -287, z - 3], [x - 5 * s, -282, z + 3]], 3.7);
  boltSnap(rest, false, [x - 3 * s, -252, z + 3], s * 2.45);
}

export function* gen2Shell(unit: Unit, options: UnitOptions) {
  upperShell(unit.bag);
  yield;
  pockets(unit.bag, false);
  yield;
  shroud(unit, options);
  yield;
  sideValves(unit, false, options);
  for (const s of sides) {
    yield;
    harness(unit.mounts, s);
    const lung = unit.bag;
    pillow(lung, [s * 79, 114, -4], [156, 110, 109], false, false);
    const neck: Point = [s * .56, .8, .23];
    lung.cylinder("polymer", [s * 70, 165, 0], neck, 30, 26);
    lung.ring("graphite", [s * 76, 173, 2], neck, 30, 3);
    lung.cylinder("gasket", [s * 78, 176, 2.8], neck, 20, 1);
    lung.cylinder("graphite", [s * 140, 34, -14], Y, 22, 42);
    lung.ring("polymer", [s * 140, 25, -14], Y, 23, 3);
    waterTrap(unit.counterlungs, s, false);
  }
}
