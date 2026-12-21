import { LatheGeometry, Vector2 } from "three";
import { profile, type Rig } from "../config";
import { Layer, type Point } from "./geometry";
import { regulator } from "./regulators";
import { stages } from "./stages";

const halfSpacing = 0.2159 * 500; // Half the example doubles center spacing, in mm.

export function valve(d: Layer, x: number, y: number, z: number, sign: number) {
  const at = (u: number, v: number, w = 0): Point => [x + sign * u, y + v, z + w];
  d.rod("chrome", at(0, -2), at(0, 30), 16);
  d.rod("alloy", at(0, 4), at(0, 10), 19, 19, 6);
  d.rod("chrome", at(-11, 33), at(51, 33), 13);
  d.rod("chrome", at(0, 33, 13), at(0, 33, -24), 19);
  d.rod("seal", at(0, 33, -22), at(0, 33, -30), 15);
  d.rod("alloy", at(0, 33, -29), at(0, 33, -39), 12, 12, 6);
  d.rod("seal", at(41, 33), at(70, 33), 18, 20);
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    const v = 33 + 18.8 * Math.sin(a), w = 18.8 * Math.cos(a);
    d.rod("trim", at(44, v, w), at(69, v, w), 2.2, 2.2, 6);
  }
  d.rod("alloy", at(69, 33), at(71, 33), 7);
}

function bridge(d: Layer, y: number, z: number) {
  d.rod("chrome", [-halfSpacing, y, z], [halfSpacing, y, z], 9);
  d.rod("chrome", [0, y - 15, z], [0, y + 25, z], 14);
  d.rod("seal", [0, y + 24, z], [0, y + 50, z], 20, 22);
  for (let i = 0; i < 14; i++) {
    const x = 20 * Math.sin(i * Math.PI / 7), w = z + 20 * Math.cos(i * Math.PI / 7);
    d.rod("trim", [x, y + 26, w], [x, y + 49, w], 2.4, 2.4, 6);
  }
  for (const x of [-85, -31, 31, 85]) {
    d.rod("alloy", [x - 5, y, z], [x + 5, y, z], 13, 13, 6);
  }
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
  const body = new LatheGeometry(shape.map(([radius, height]) => new Vector2(radius, height)), 40);
  d.add(steel ? "steel" : "brushed", body.translate(x, y - h, z));
}

/**
 * The regulator on one back-gas or sidemount cylinder. Its first stage sits on the valve outlet,
 * which faces away from the diver. The second-stage hose runs over the shoulder on the same side
 * to the chest; the gauge hose runs down the cylinder's outer side to the hip.
 */
function backGasRegulator(d: Layer, t: { x: number; y: number; z: number; r: number; h: number; s: number; sidemount: boolean }) {
  const { x, y, z, r, h, s, sidemount } = t;
  const outlet: Point = [x, y + 33, z - 39];
  const side = x + s * (r + 30);
  if (sidemount) {
    regulator(d, {
      outlet, direction: [0, 0, -1],
      secondVia: [[x + s * 20, y + 120, z - 60], [s * 260, 260, -150], [s * 230, 240, -20]],
      second: [s * 205, 170, 40],
      gaugeVia: [[side, y - 120, z - 60], [side, y - h * 0.55, z - 20]],
      gauge: [side, y - h * 0.55 - 60, z + 20],
    });
    return;
  }
  regulator(d, {
    outlet, direction: [0, 0, -1],
    secondVia: [[x + s * 30, y + 95, z - 80], [s * 230, y + 105, -260], [s * 250, 255, -110]],
    second: [s * 215, 175, 10],
    gaugeVia: [[side, y - 60, z - 70], [side, y - h * 0.6, z - 40]],
    gauge: [side, y - h * 0.6 - 60, z - 10],
  });
}

export function tanks(rig: Rig) {
  const d = new Layer();
  const double = rig.mount === "doubles", sidemount = rig.mount === "sidemount";
  const left = profile(rig.left), right = profile(rig.right);
  const y = sidemount ? 40 : 204;
  const z = sidemount ? -256 : -383 - 500 * (double ? Math.max(left.diameter, right.diameter) : left.diameter);
  const spacing = double ? halfSpacing : sidemount ? 305 : 0;
  const referenceLength = Math.min(left.length, right.length) * 1000;
  for (const s of spacing ? [1, -1] : [1]) {
    const cylinder = s > 0 ? rig.left : rig.right;
    const { diameter, length } = profile(cylinder);
    const x = s * spacing, r = diameter * 500, h = length * 1000;
    tankBody(d, x, y, z, r, h, cylinder.material === "steel");
    valve(d, x, y, z, s);
    if (rig.regulators !== false) backGasRegulator(d, { x, y, z, r, h, s, sidemount });
    if (sidemount) {
      const level = y - h * 0.66;
      d.rod("webbing", [x, level - 12, z], [x, level + 12, z], r + 3, r + 3, 36);
      d.box("alloy", [x, level, z + r], [37, 28, 9]);
      d.tube("seal", 5, [[x, level, z + r], [x - s * 71, level + 15, z + r], [s * 167, -242, -173]]);
      d.tube("seal", 5, [[x, y + 12, z], [s * 250, y + 15, -273], [s * 193, 48, -334]]);
    } else {
      for (const level of [y - 130, y - (double ? referenceLength : h) + 145]) {
        const mat = double ? "chrome" : "webbing";
        d.rod(mat, [x, level - 17, z], [x, level + 17, z], r + 3, r + 3, 40);
        d.rod("seal", [x, level - 19, z], [x, level - 17, z], r + 2, r + 2, 40);
        d.rod("seal", [x, level + 17, z], [x, level + 19, z], r + 2, r + 2, 40);
        if (!double) {
          d.box("seal", [x, level, z - r - 4], [56, 44, 13], 4);
          d.box("alloy", [x, level, z - r - 12], [41, 33, 7], 3);
        }
      }
    }
  }
  if (double) {
    if (rig.manifold) bridge(d, y + 33, z);
    for (const level of [y - 130, y - referenceLength + 145]) {
      d.box("steel", [0, level, z], [215, 34, 18]);
      d.rod("chrome", [0, level, z - 8], [0, level, -355], 6);
      d.rod("chrome", [0, level, z - 18], [0, level, z - 7], 12, 12, 6);
    }
  }
  // Stages clip outside a left sidemount cylinder; on a back-mounted rig, just outside the wing.
  const stageLabels = stages(d, rig.stages ?? [], rig.regulators !== false, sidemount ? spacing + left.diameter * 500 + 40 : undefined);
  const group = d.finish("Tanks");
  for (const label of stageLabels) group.add(label);
  return group;
}
