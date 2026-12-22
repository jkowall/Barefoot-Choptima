import { CatmullRomCurve3, ExtrudeGeometry, LatheGeometry, Matrix4, Path, Shape, Vector2, Vector3 } from "three";
import { boltSnap } from "./cylinder";
import { type Layer, sides, type Point } from "./geometry";

const tau = 2 * Math.PI;

/** Turn a stepped profile about local Y. Pairs are height and radius in mm. */
function turned(profile: [number, number][], sides = 24) {
  return new LatheGeometry(profile.map(([y, r]) => new Vector2(r, y)), sides);
}

// Raised seat around a recessed hex socket. A connected hose covers the socket.
function plug(d: Layer, position: Point, angle: number) {
  d.transformBy(new Matrix4().makeRotationZ(angle).setPosition(...position), () => {
    d.add("alloy", turned([[0, 8], [4.5, 8], [5.5, 7], [5.5, 4], [4, 3.5]], 6));
    d.rod("seal", [0, 3, 0], [0, 4.2, 0], 4, 4, 6);
  });
}

/** The valve supplies the actual front face of the outlet. The DIN wheel, post and
 * first stage share its axis, including on the smaller stage bottles. */
export function firstStage(d: Layer, outlet: Point, feed?: Point): Point {
  const [x, y, z] = outlet;
  const body: Point = [x, y, z + 40];
  d.rod("chrome", [x, y, z - 1], body, 11);
  // Scallop the grip between two smooth lips on the DIN handwheel.
  const wheel = turned([[2, 10], [2, 16], [4, 19], [15, 19], [17, 16], [17, 10]], 48);
  const pos = wheel.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) !== 4 && pos.getY(i) !== 15) continue;
    const scale = Math.cos(Math.atan2(pos.getX(i), pos.getZ(i)) * 12) * .075 + 1;
    pos.setXYZ(i, pos.getX(i) * scale, pos.getY(i), pos.getZ(i) * scale);
  }
  wheel.computeVertexNormals();
  d.add("seal", wheel.rotateX(Math.PI / 2).translate(x, y, z));
  d.transformBy(new Matrix4().makeTranslation(...body), () => {
    d.add("chrome", turned([
      [-23, 0], [-23, 17], [-19, 20], [-14, 20], [-13, 18], [-11, 18], [-10, 19],
      [7, 19], [9, 17], [10, 14], [13, 14], [14, 18], [15, 19], [27, 19], [30, 16], [30, 0],
    ]));
    d.add("seal", turned([[-26, 0], [-26, 17], [-24, 21], [-18, 21], [-17, 19]]));
    d.rod("alloy", [0, -27, 0], [0, -25, 0], 12, 14, 8);
    d.rod("trim", [0, -13.5, 0], [0, -11.5, 0], 19);
    d.rod("seal", [0, 10, 0], [0, 13, 0], 16);
    for (const s of sides) {
      plug(d, [s * 16, -2, 0], -s * Math.PI / 2);
      plug(d, [s * 15, 21, 0], -s * Math.PI / 2);
    }
    plug(d, [0, 27, 0], 0);
    d.pitch(21, 15, Math.PI / 2, () => plug(d, [0, 21, 15], 0));
  });
  // Bridge the change in tank depth to the unit's fixed diluent hose end.
  if (feed) {
    d.rod("chrome", body, [x, y, feed[2] - 4], 7);
    d.rod("alloy", [x, y, feed[2] - 8], feed, 9, 9, 6);
  }
  return [x, y + 21, body[2]];
}

export function ferrule(d: Layer, start: Point, axis: Point): Point {
  const p = (t: number): Point => [start[0] + t * axis[0], start[1] + t * axis[1], start[2] + t * axis[2]];
  d.rod("chrome", p(0), p(10), 9, 9, 6);
  d.rod("alloy", p(10), p(14), 7);
  d.rod("chrome", p(14), p(26), 8);
  for (const i of [16, 21]) d.rod("alloy", p(i), p(i + 1.4), 8.2);
  d.rod("trim", p(26), p(35), 8, 6);
  return p(33);
}

/** The slots cut through the grille to the dark diaphragm behind it. Their
 * sloped sides follow the narrowing thumb pad and the round outer rim. */
function purgeCover(d: Layer) {
  const grille = new Shape();
  grille.absarc(0, 0, 31, 0, tau, false);
  for (const s of sides) {
    // Recessed screws on the two flat lands of the retaining ring.
    d.rod("seal", [s * 33, 0, 15], [s * 33, 0, 17.2], 2.6, 2.5, 12);
    d.add("chrome", turned([[17, 2], [17.5, 2], [17.9, 1.7], [17.9, 1], [17, .8]], 6)
      .rotateX(Math.PI / 2).translate(s * 33, 0, 0));
    for (const [inner, outer, y] of [[3, 12, 25], [13, 22, 17], [15, 26, 9], [15, 27, 1],
      [13, 25, -7], [10, 20, -15], [3, 10, -23]]) {
      const hole = new Path();
      const x = s * inner, u = s * outer, v = y - (Math.abs(y) > 20 ? 1 : 3);
      hole.moveTo(x, y + 3).lineTo(u, v + 2.5).quadraticCurveTo(u + s * 3, v, u, v - 2.5)
        .lineTo(x, y - 3).quadraticCurveTo(x - s * 3, y, x, y + 3);
      grille.holes.push(hole);
    }
  }
  const bevel = { bevelThickness: .65, bevelSize: .65, bevelSegments: 1 };
  d.add("alloy", new ExtrudeGeometry(grille, { ...bevel, depth: 2.5, curveSegments: 7 }).translate(0, 0, 13));
  const pad = new Shape();
  pad.moveTo(-12, 8).bezierCurveTo(-13, 20, 13, 20, 12, 8)
    .quadraticCurveTo(11, -17, 0, -18).quadraticCurveTo(-11, -17, -12, 8);
  d.add("chrome", new ExtrudeGeometry(pad, { ...bevel, depth: 2, curveSegments: 8 }).translate(0, 0, 16));
  d.add("seal", new ExtrudeGeometry(pad, { ...bevel, depth: 4, curveSegments: 8 })
    .scale(.88, .91, 1).translate(0, 0, 18));
  for (const y of [-7, -2, 3, 8]) {
    const span = 8 - Math.abs(y - 5) * .26;
    d.tube("trim", 1.1, [[-span, y, 22.4], [0, y + 1.3, 22.7], [span, y, 22.4]]);
  }
}

/** An oval bite tube with an open bore. Curve the lip guard back on both
 * sides to meet the two bite tabs, within the bottle stowage depth. */
function mouthpiece(d: Layer) {
  const lip = turned([
    [-21, 10], [-39, 10], [-40, 12], [-40, 22], [-39, 24], [-36, 24],
    [-35, 21], [-35, 15], [-34, 14], [-22, 14], [-20, 16],
  ]).rotateX(Math.PI / 2).scale(1, .74, 1);
  const pos = lip.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, pos.getZ(i) - pos.getX(i) ** 2 / 88);
  lip.computeVertexNormals();
  d.add("seal", lip);
  d.add("trim", turned([[-29, 14], [-29, 15], [-25, 15], [-25, 14]], 16)
    .rotateX(Math.PI / 2).scale(1, .74, 1));
  for (const s of sides) {
    d.box("seal", [s * 16, 0, -47], [10, 7, 14], 2, 0, s * .12);
    d.box("seal", [s * 13, 0, -51], [5, 12, 6], 2);
  }
}

function exhaust(d: Layer) {
  d.box("seal", [0, -29, -7], [44, 21, 30], 8);
  d.box("trim", [0, -35, 7], [23, 6, 5], 2);
  for (const s of sides) {
    const wing = d.loft("seal", [
      [s * 12, -30, -5, 9, 13], [s * 28, -30, -5, 9, 12],
      [s * 37, -28, -9, 8, 10], [s * 43, -25, -14, 9, 10],
    ], [0, 1, 0], 12);
    wing.seam(s * Math.PI / 2, 0, 3, 1, "trim");
    // Flare the ends and turn the lip back in over the hollow exhaust.
    d.add("seal", turned([[-4, 10], [6, 11], [12, 12], [13, 11], [13, 9], [11, 8], [-1, 7]], 16)
      .rotateZ(-s * 1.15).rotateY(s * .65).translate(s * 42, -26, -13));
  }
}

/** One second stage in its own frame. The side control has a ribbed
 * adjustment knob and a short lever above the valve barrel. */
function demandValve(d: Layer) {
  d.add("seal", turned([
    [-23, 0], [-23, 15], [-17, 25], [-8, 33], [-4, 35], [6, 36], [9, 35], [9, 0],
  ], 36).rotateX(Math.PI / 2));
  d.add("trim", turned([[6, 35], [8, 37], [13, 36], [17, 33], [17, 30.5], [14, 29.5], [9, 30]], 36)
    .rotateX(Math.PI / 2));
  d.add("chrome", turned([[5, 36], [6, 36.7], [8, 36.7], [9, 36]], 36).rotateX(Math.PI / 2));
  d.rod("trim", [-36, 0, -3], [36, 0, -3], 11);
  d.rod("alloy", [35, 0, -3], [41, 0, -3], 10, 8, 8);
  d.rod("seal", [40, 0, -3], [53, 0, -3], 12, 11, 16);
  d.rod("trim", [53, 0, -3], [55, 0, -3], 10, 8, 16);
  for (let i = 0; i < 10; i++) {
    const a = tau * i / 10;
    d.rod("trim", [41, 12 * Math.sin(a), 12 * Math.cos(a) - 3],
      [52, 11 * Math.sin(a), 11 * Math.cos(a) - 3], 1.5, 1.5, 6);
  }
  d.box("trim", [34, 13, -3], [7, 22, 11], 3, 0, 0, .27);
  d.box("seal", [33, 23, -3], [10, 8, 15], 3, 0, 0, .27);
  purgeCover(d);
  mouthpiece(d);
  exhaust(d);
}

export function secondStage(d: Layer, center: Point, yaw: number, roll = 0): Point {
  const pose = new Matrix4().makeRotationY(yaw).multiply(new Matrix4().makeRotationZ(roll)).setPosition(...center);
  const inlet = d.transformBy(pose, () => {
    demandValve(d);
    return ferrule(d, [-34, 0, -3], [-1, 0, 0]);
  });
  return new Vector3(...inlet).applyMatrix4(pose).toArray();
}

export function necklace(d: Layer, turret: Point, side: boolean) {
  const [x, y, z] = turret;
  const hose = ferrule(d, [x, y + 9, z], [0, 1, 0]);
  const inlet = secondStage(d, [0, 232, 100], 0);
  const approach: Point[] = side
    ? [[x, 201, z], [254, 266, -240], [122, 287, -259]]
    : [[x, 316, z + 7], [x - 30, 330, z + 47], [x - 94, 309, -288]];
  d.tube("seal", 6, [hose, ...approach, [-100, 287, -246], [-123, 279, -152],
    [-109, 277, -60], [-95, 267, 17], [-93, 247, 78], [-83, 234, 95], inlet], false, 76);
  // The two sides of the bungee converge around the mouthpiece stem.
  d.tube("stitching", 3.6, [
    [-14, 232, 68], [-59, 250, 46], [-88, 256, -3], [-95, 268, -126], [-82, 272, -222],
    [0, 272, -264], [82, 272, -222], [95, 268, -126], [88, 256, -3], [59, 250, 46],
    [14, 232, 68], [0, 217, 68],
  ], true, 72);
  for (const s of sides) d.rod("alloy", [s * 32, 239, 61], [s * 42, 243, 56], 5);
}

/** Fit three turns of a seven-foot hose between the two crimps. Only the
 * coil radius varies when the first stage moves with the tank layout. */
function longHosePath(start: Point, inlet: Point, side: boolean): Point[] {
  const lead: Point[] = side
    ? [start, [-342, 213, -209], [-288, 259, -128]]
    : [start, [start[0] - 30, 260, start[2] + 3], [start[0] - 74, 271, start[2] + 45], [-223, 278, -267], [-250, 251, -126]];
  lead.push([-269, 221, -13], [-256, 204, 49]);
  const turns = (radius: number): Point[] => Array.from({ length: 49 }, (_, i) => {
    const a = tau * i / 16;
    const dx = radius * .91 * Math.sin(a);
    // Offset the turns along the normal to the coil so they stay distinct.
    const depth = 48 - i;
    return [inlet[0] + dx + .45 * depth, inlet[1] + radius * (Math.cos(a) - 1), inlet[2] - depth + .45 * dx];
  });
  const target = 7 * 304.8;
  let radius = 74;
  for (let pass = 0; pass < 3; pass++) {
    const path = [...lead, ...turns(radius)];
    const curve = new CatmullRomCurve3(path.map(p => new Vector3(...p)));
    curve.arcLengthDivisions = 512;
    radius += (target - curve.getLength()) / (3 * tau);
  }
  return [...lead, ...turns(radius)];
}

export function clippedRegulator(d: Layer, turret: Point, side: boolean) {
  const [x, y, z] = turret;
  const start = side ? ferrule(d, [x, y + 9, z], [0, 1, 0]) : ferrule(d, [x - 17, y, z], [-1, 0, 0]);
  const inlet = secondStage(d, [-184, 195, 153], -.4);
  d.tube("seal", 6, longHosePath(start, inlet, side), false, 240);
  // Webbing keeper around the crown of the coil, tethered to the shoulder ring.
  d.box("webbing", [-234, 195, 100], [20, 18, 70], 5, 0, -.42);
  d.box("alloy", [-249, 195, 132], [15, 12, 4], 2, 0, -.42);
  const eye: Point = [-206, 195, -64];
  d.tube("webbing", 4, [[-224, 195, 78], [-218, 191, 11], eye]);
  boltSnap(d, [-166, 203, -142], eye);
}
