import type { Rig } from "../config";
import { Layer, sides, type Section } from "./geometry";
import { halcyon } from "./halcyon";
import { hipRing, shoulderRing } from "./placement";

function shoulder(d: Layer, s: number, style: Rig["bcd"]) {
  const padded = style === "jacket" || style === "backInflate";
  const strap: Section[] = [
    [s * 123, -247, -131, 24, 4], [s * 154, -159, -154, 25, 5],
    [s * 184, -49, -164, 25, 6], [s * 178, 77, -139, padded ? 38 : 25, padded ? 18 : 7],
    [s * 164, 150, -131, padded ? 42 : 25, padded ? 19 : 8],
    [s * 146, 209, -148, padded ? 38 : 26, padded ? 16 : 8],
    [s * 135, 232, -201, 30, 8], [s * 117, 206, -276, 26, 7],
    [s * 81, 151, -328, 26, 7],
  ];
  if (style === "halcyon") {
    strap.push([s * 69, 119, -336, 25, 3], [s * 68, 117, -356, 25, 3]);
  } else strap.push([s * 68, 120, -362, 26, 7]);
  const harness = d.loft("webbing", strap, [1, 0, 0], 14);
  harness.seam(-0.6, 0, 9, 1.4, "stitching");
  harness.seam(-2.54, 0, 9, 1.4, "stitching");
  // Upper shoulder ring, in the same frame as the unit's short upper straps.
  d.tube("chrome", 3.25, [
    [s * 123, 211, -151], [s * 124, 219, -139], [s * 144, 210, -134],
    [s * 166, 203, -142], [s * 163, 201, -153], [s * 143, 206, -151],
  ], true);
  const x = s * 168, z = padded ? -110 : -119;
  d.box("alloy", [x, 119, z], [62, 21, 12], 3);
  d.box("seal", [x, 119, z + 6], [47, 11, 2], 1);
  d.tube("chrome", 3.3, s > 0 ? shoulderRing(padded) : [
    [x - 24, 112, z], [x - 22, 92, z + 10], [x, 81, z + 14],
    [x + 22, 92, z + 10], [x + 24, 112, z], [x, 112, z],
  ], true);
  d.box("seal", [s * 161, -128, -142], [63, 47, 15], 5, 0, 0, -s * 0.2);
  d.box("alloy", [s * 161, -128, -134], [40, 29, 4], 2, 0, 0, -s * 0.2);
}

function bladder(d: Layer, rig: Rig) {
  if (rig.bcd === "halcyon") return halcyon(d, rig.mount === "doubles");
  const isSide = rig.bcd === "sidemount";
  const jacket = rig.bcd === "jacket";
  const wide = rig.bcd === "wing" && rig.mount === "doubles";
  const span = wide ? 235 : 172, top = isSide ? 106 : 176;
  const depth = rig.bcd === "backInflate" ? 74 : isSide ? 42 : 60;
  if (rig.bcd === "wing") {
    d.box("alloy", [0, -60, -353], [235, 459, 20], 10);
    d.box("steel", [0, -60, -366], [88, 466, 20], 7);
    for (const s of sides) {
      for (let i = 0; i < 5; i++) {
        d.box("seal", [s * 75, 112 - i * 86, -364], [35, 16, 4], 2);
      }
    }
  } else {
    d.box("suit", [0, -60, -347], [245, 410, 38], 17);
  }
  for (const s of sides) {
    const wing = d.loft("suit", [
      [0, top - 22, -371, 29, 38], [s * span * 0.56, top - 24, -379, 40, 48],
      [s * span * 0.86, top - 65, -379, depth * 0.75, 45],
      [s * span, 4, -373, depth, 53], [s * span, -116, -366, depth * 1.07, 60],
      [s * span * 0.94, -228, -371, depth, 69],
      [s * span * 0.63, -282, -376, depth * 0.8, 59], [0, -291, -376, 34, 44],
    ], [0, 0, 1], 24);
    wing.seam(s * Math.PI / 2, 0, 7, 3, "seal");
    wing.seam(s * 1.75, 0, 7, 1.5, "stitching");
    wing.seam(-s * Math.PI / 2, 0, 7, 4, "webbing");
    wing.welt(3, 2, "trim");
    wing.welt(4, 2, "trim");
    if (jacket) {
      const panel = d.loft("trim", [
        [s * 157, -79, -333, 66, 32], [s * 190, -95, -268, 99, 48],
        [s * 197, -124, -204, 124, 47], [s * 164, -160, -122, 94, 40],
        [s * 98, -184, -96, 71, 28],
      ], [0, 1, 0]);
      panel.seam(0, 0, 4, 5, "seal");
      d.box("webbing", [s * 199, -159, -119], [98, 127, 48], 16, 0, s * 0.67);
    }
    if (isSide) {
      d.tube("trim", 12, [[s * 176, -3, -320], [s * 128, -86, -417], [s * 21, -253, -421]]);
      d.box("seal", [s * 164, -247, -401], [69, 22, 48], 9);
    }
  }
  return { span, top, dumpZ: -436 };
}

// Corrugated inflator and pull handle stay with the BCD layer.
function inflatorAndDump(d: Layer, span: number, top: number, dumpZ: number) {
  d.tube("seal", 14, [
    [137, top - 50, -369], [105, 203, -293], [104, 244, -218],
    [139, 221, -132], [203, 163, -103], [226, 73, -102],
  ]);
  for (let i = 0; i < 10; i++) {
    const y = 75 + i * 9, x = 226 - i * 2.2, z = -102 - i * .12;
    d.rod("trim", [x, y, z], [x - 1, y + 4, z - 0.7], 15.4);
  }
  d.box("seal", [226, 56, -102], [38, 64, 38], 11);
  d.rod("alloy", [236, 40, -102], [254, 40, -102], 11);
  d.rod("trim", [-span, -183, dumpZ + 34], [-span, -183, dumpZ], 24);
  d.tube("seal", 2, [[-span, -183, dumpZ], [-span - 8, -245, dumpZ - 5], [-span - 14, -302, dumpZ + 16]]);
  d.oval("seal", [-span - 14, -302, dumpZ + 16], [11, 19, 11]);
}

export function bcd(rig: Rig) {
  const d = new Layer();
  const { span, top, dumpZ } = bladder(d, rig);
  inflatorAndDump(d, span, top, dumpZ);
  const belt: Section[] = [];
  for (let i = 0; i <= 24; i++) {
    const a = i * Math.PI / 12;
    belt.push([185 * Math.sin(a), -243, 124 * Math.cos(a) - 222, 27, 7]);
  }
  const waist = d.loft("webbing", belt, [0, 1, 0], 12);
  waist.seam(-0.42, 0, 24, 1.6, "stitching");
  waist.seam(-Math.PI + 0.42, 0, 24, 1.6, "stitching");
  d.box("steel", [0, -243, -96], [76, 57, 15], 5);
  d.box("webbing", [0, -243, -87], [58, 39, 8], 3);
  for (const s of sides) {
    shoulder(d, s, rig.bcd);
    const x = s * 151;
    d.tube("chrome", 4, s > 0 ? hipRing : [
      [x - s * 15, -247, -146], [x, -273, -143], [x + s * 26, -262, -157],
      [x + s * 18, -235, -160], [x, -236, -151],
    ], true);
  }
  return d.finish("BCD");
}
