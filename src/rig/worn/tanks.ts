import { profile, type Rig } from "../config";
import { tankBody, valve } from "./cylinder";
import { Layer } from "./geometry";
import { diluentPort, halfSpacing, sideSpacing } from "./placement";
import { clippedRegulator, firstStage, necklace } from "./regulators";
import { stages } from "./stages";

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

export function tanks(rig: Rig) {
  const d = new Layer();
  const double = rig.mount === "doubles", sidemount = rig.mount === "sidemount";
  const left = profile(rig.left), right = profile(rig.right);
  const y = sidemount ? 40 : 204;
  const z = sidemount ? -280 : -383 - 500 * (double ? Math.max(left.diameter, right.diameter) : left.diameter);
  const spacing = double ? halfSpacing : sidemount ? sideSpacing : 0;
  const referenceLength = Math.min(left.length, right.length) * 1000;
  for (const s of spacing ? [1, -1] : [1]) {
    const cylinder = s > 0 ? rig.left : rig.right;
    const { diameter, length } = profile(cylinder);
    const x = s * spacing, r = diameter * 500, h = length * 1000;
    tankBody(d, x, y, z, r, h, cylinder.material === "steel");
    const outlet = valve(d, x, y, z, s);
    if (rig.regulators !== false) {
      const turret = firstStage(d, outlet, s > 0 ? diluentPort(rig.mount) : undefined);
      if (s > 0) necklace(d, turret, sidemount);
      if (s < 0 || rig.mount === "single") clippedRegulator(d, turret, sidemount);
    }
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
  const stageLabels = stages(d, rig.stages ?? [], rig.regulators !== false, sidemount);
  const group = d.finish("Tanks");
  for (const label of stageLabels) group.add(label);
  return group;
}
