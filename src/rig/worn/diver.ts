import { ExtrudeGeometry, Shape } from "three";
import { Layer, sides, type Section } from "./geometry";

// The hand rises from a flexed elbow, with fingers curling in towards the palm.
// Each digit has a tapered distal joint. The thumb opposes the other fingers.
function hand(d: Layer, s: number) {
  const x = 323 * s;
  d.loft("skin", [
    [x, 157, 211, 26, 30], [x, 182, 213, 23, 30], [x, 204, 218, 22, 37],
    [x, 237, 221, 19, 44], [x, 254, 222, 16, 41], [x, 263, 222, 11, 34],
  ], [1, 0, 0], 16);
  const lengths = [79, 87, 78, 63];
  for (let i = 0; i < lengths.length; i++) {
    const z = 255 - 21 * i;
    const r = 10 - 0.55 * i, y = 250 + lengths[i];
    const curl = 24 + 6 * i;
    const tipY = y - i * 3;
    d.loft("skin", [
      [x, 243, z, r + 2, r + 1], [x + 2 * s, 263, z, r, r],
      [x - 4 * s, y - 39, z + 1, r, r], [x - s * curl * 0.52, tipY - 14, z + 1, r * 0.86, r * 0.86],
      [x - s * curl, tipY - 3, z, r * 0.81, r * 0.8], [x - s * (curl + 5), tipY, z, 3, 4],
    ], [0, 0, 1], 10);
    d.oval("nail", [x - s * (curl - 6), tipY, z], [3, 7, r * 0.6], 0, 0, s);
    d.oval("skin", [x + s * 9, 249 - 2 * i, z], [10, 13, r + 1]);
  }
  d.oval("skin", [x - 12 * s, 218, 243], [18, 30, 19], 0.45);
  d.loft("skin", [
    [x - 9 * s, 207, 237, 18, 15], [x - 20 * s, 230, 258, 16, 15],
    [x - 31 * s, 247, 273, 12, 12], [x - 38 * s, 269, 275, 11, 11],
    [x - 39 * s, 285, 270, 9, 9], [x - 39 * s, 290, 268, 4, 4],
  ], [1, 0, 0], 12);
  d.oval("nail", [x - 38 * s, 279, 282], [6, 8, 3], -0.34);
}

function arm(d: Layer, s: number) {
  // The right hand hangs below the loop. Keep the left arm straight at
  // the controller wrist. Blend the flexion into the middle of the elbow.
  const bend = s < 0 ? 0.51 : 0;
  const sections: Section[] = [
    [166 * s, 196, -216, 49, 57], [209 * s, 169, -199, 72, 73],
    [243 * s, 126, -162, 68, 68], [269 * s, 74, -114, 57, 61],
    [290 * s, 16, -56, 56, 62], [310 * s, -25, 4, 49, 51],
    [321 * s, -33, 55, 49, 47], [323 * s, -9, 106, 51, 54],
    [323 * s, 32, 158, 48, 48], [323 * s, 79, 194, 39, 40],
    [323 * s, 109, 207, 35, 34], [323 * s, 145, 210, 33, 32],
    [323 * s, 169, 211, 32, 31],
  ];
  const sleeve = d.loft("suit", sections.map(([x, y, z, a, b], i) => {
    const angle = Math.min(1, Math.max(0, (i - 5) / 3)) * bend;
    return [x, -33 + (y + 33) * Math.cos(angle) - (z - 55) * Math.sin(angle),
      55 + (z - 55) * Math.cos(angle) + (y + 33) * Math.sin(angle), a, b];
  }), [1, 0, 0], 22);
  sleeve.seam(s > 0 ? 0.7 : Math.PI - 0.7, 1, 11, 1.55, "stitching");
  sleeve.seam(s > 0 ? -0.85 : Math.PI + 0.85, 1, 11, 1.65, "seal");
  sleeve.welt(3, 1.8, "trim");
  sleeve.welt(5, 2, "trim");
  sleeve.welt(7, 2, "trim");
  sleeve.welt(10, 2.5, "seal");
  // Compression folds at the elbow and the cuff.
  d.oval("seal", [324 * s, -49, 43], [47, 37, 68], 0.08);
  for (const n of [-1, 0, 1]) {
    d.tube("trim", 2.6, [
      [286 * s, -61, 42 + n * 16], [309 * s, -82, 42 + n * 18],
      [336 * s, -84, 42 + n * 18], [360 * s, -62, 42 + n * 16],
    ]);
  }
  d.pitch(-33, 55, bend, () => {
    d.rod("seal", [323 * s, 159, 211], [323 * s, 178, 212], 34, 30, 24);
    d.rod("trim", [323 * s, 171, 212], [323 * s, 174, 212], 32, 32, 24);
    hand(d, s);
  });
}

function foot(d: Layer, s: number, y: number, z: number) {
  const x = 227 * s;
  // Heel to ball. Splay the toes outwards and separate their tips.
  d.loft("skin", [
    [x, y + 48, z, 16, 21], [x, y + 30, z - 9, 34, 43],
    [x, y, z - 3, 37, 52], [x + 2 * s, y - 40, z + 3, 37, 51],
    [x + 10 * s, y - 77, z - 4, 42, 40], [x + 21 * s, y - 122, z - 7, 53, 34],
    [x + 25 * s, y - 148, z - 8, 56, 30], [x + 30 * s, y - 166, z - 10, 44, 24],
  ]);
  d.oval("skin", [x + 22 * s, y - 1, z + 30], [18, 21, 24]);
  for (let i = 0; i < 5; i++) {
    const tx = x + s * (-12 + 25 * i - 1.2 * i * i), ty = y - 177 + 6 * i;
    const r = 14 - 1.6 * i;
    d.oval("skin", [tx, ty, z - 10], [r, 32 - 3 * i, r + 4], -0.15, 0, s * 0.27);
    d.oval("nail", [tx + s * 3, ty - 14 + i, z + r - 7], [r * 0.69, r * 0.77, 3], -0.2, 0, s * 0.27);
  }
}

function leg(d: Layer, s: number) {
  // Offset the two ankles to break symmetry in the diver's resting pose.
  const y = -884 + 25 * s, z = -581 + 18 * s;
  const suit = d.loft("suit", [
    [82 * s, -292, -223, 90, 101], [91 * s, -356, -222, 99, 118],
    [112 * s, -446, -207, 96, 104], [140 * s, -551, -182, 89, 91],
    [158 * s, -640, -169, 73, 78], [171 * s, -707, -159, 64, 66],
    [178 * s, -757, -172, 63, 63], [184 * s, -788, -209, 61, 58],
    [190 * s, -807, -261, 60, 60], [204 * s, -825 + 8 * s, -333, 67, 72],
    [215 * s, -850 + 15 * s, -423, 56, 57], [223 * s, y + 12, z + 103, 43, 46],
    [226 * s, y + 5, z + 57, 39, 40], [227 * s, y, z + 23, 37, 39],
  ], [1, 0, 0], 24);
  suit.seam(s > 0 ? 0.38 : Math.PI - 0.38, 1, 13, 1.7, "stitching");
  suit.seam(s > 0 ? -0.52 : Math.PI + 0.52, 2, 13, 1.7, "seal");
  suit.welt(5, 2.5, "trim");
  suit.welt(8, 2.5, "seal");
  suit.welt(12, 2.5, "trim");
  // A continuous padded sleeve around the bend avoids the dark flat edge
  // of a separate kneecap viewed at a grazing angle.
  const pad = d.loft("trim", [
    [168 * s, -686, -161, 66, 68], [172 * s, -713, -160, 67, 71],
    [177 * s, -746, -168, 68, 72], [181 * s, -774, -187, 67, 71],
    [185 * s, -794, -219, 65, 67], [189 * s, -804, -250, 62, 63],
    [191 * s, -809, -268, 61, 61],
  ], [1, 0, 0], 26);
  pad.welt(0, 2.4, "seal");
  pad.welt(6, 2.4, "seal");
  pad.seam(s > 0 ? 0.38 : Math.PI - 0.38, 0, 6, 1.7, "stitching");
  for (const ring of [1, 2, 3, 4, 5]) pad.welt(ring, 2.3, "suit");
  d.rod("seal", [227 * s, y, z + 48], [227 * s, y, z + 20], 41, 39, 26);
  d.rod("trim", [227 * s, y, z + 31], [227 * s, y, z + 26], 40, 41, 26);
  foot(d, s, y, z);
}

function visor(d: Layer, s: number) {
  // Low-volume split lens with a scallop along the nose pocket.
  const shape = new Shape();
  shape.moveTo(10 * s, 25);
  shape.bezierCurveTo(17 * s, 34, 59 * s, 34, 74 * s, 23);
  shape.bezierCurveTo(86 * s, 14, 81 * s, -12, 69 * s, -19);
  shape.bezierCurveTo(54 * s, -29, 33 * s, -36, 26 * s, -29);
  shape.bezierCurveTo(19 * s, -23, 18 * s, -9, 11 * s, -4);
  shape.bezierCurveTo(6 * s, 1, 4 * s, 18, 10 * s, 25);
  for (const [finish, bevel, offset] of [["trim", 5, 66], ["lens", 1.5, 73]] as const) {
    const geometry = new ExtrudeGeometry(shape, {
      depth: 5, curveSegments: 6, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2,
    });
    d.add(finish, geometry.rotateY(0.23 * s).translate(0, 401, offset));
  }
}

function hood(d: Layer) {
  d.loft("seal", [
    [0, 166, -198, 106, 76], [0, 221, -169, 87, 78],
    [0, 281, -125, 73, 83], [0, 327, -101, 70, 71],
  ]);
  d.pitch(340, 45, -0.32, () => head(d));
}

function head(d: Layer) {
  d.loft("suit", [
    [0, 245, -102, 53, 60], [0, 284, -70, 77, 90], [0, 340, -61, 91, 105],
    [0, 401, -65, 98, 108], [0, 448, -78, 93, 100], [0, 481, -80, 75, 83],
    [0, 506, -80, 42, 47], [0, 514, -80, 10, 12],
  ], [1, 0, 0], 32);
  d.oval("seal", [0, 361, 8], [81, 98, 34], -0.16);
  d.loft("skin", [
    [0, 280, 19, 25, 15], [0, 297, 23, 42, 27], [0, 331, 20, 57, 29],
    [0, 375, 19, 70, 39], [0, 411, 9, 65, 35], [0, 440, 5, 50, 27],
  ], [1, 0, 0], 28);
  d.oval("seal", [0, 338, 47], [24, 7, 5]);
  d.loft("seal", [[0, 353, 52, 17, 15], [0, 361, 58, 21, 23], [0, 391, 55, 14, 18], [0, 407, 50, 11, 17]]);
  for (const s of sides) {
    d.tube("trim", 2.2, [
      [56 * s, 266, -75], [88 * s, 350, -85], [94 * s, 418, -80],
      [62 * s, 475, -32], [34 * s, 488, -17], [20 * s, 462, 14], [17 * s, 440, 31],
    ]);
    d.loft("webbing", [
      [80 * s, 399, 35, 14, 5], [98 * s, 396, -31, 15, 5], [96 * s, 403, -106, 16, 5],
      [78 * s, 412, -141, 18, 6], [42 * s, 414, -165, 22, 5], [0, 415, -174, 24, 5],
    ], [0, 1, 0], 10);
    d.box("trim", [89 * s, 399, 17], [16, 33, 37], 5, 0, -s * 0.23);
    d.box("alloy", [98 * s, 400, 19], [4, 23, 17], 2, 0, -s * 0.23);
    const yaw = 0.22 * s, roll = -0.09 * s;
    d.box("seal", [43 * s, 400, 34], [87, 77, 53], 22, 0, yaw, roll);
    visor(d, s);
    d.tube("alloy", 1.5, [[14 * s, 431, 70], [30 * s, 435, 67], [63 * s, 431, 60], [78 * s, 422, 56]]);
  }
  d.box("seal", [0, 417, 61], [24, 26, 21], 8);
}

export function diver() {
  const d = new Layer();
  d.loft("suit", [
    [0, -416, -225, 92, 54], [0, -376, -224, 159, 96], [0, -316, -222, 184, 116],
    [0, -230, -225, 172, 107], [0, -154, -226, 157, 102], [0, -66, -223, 174, 108],
    [0, 20, -221, 193, 118], [0, 110, -216, 210, 122], [0, 168, -217, 215, 105],
    [0, 199, -213, 184, 92], [0, 220, -202, 133, 74], [0, 237, -187, 75, 57],
  ], [1, 0, 0], 32);
  for (const s of sides) {
    d.tube("trim", 2.6, [[66 * s, 230, -159], [133 * s, 186, -139], [199 * s, 103, -174], [169 * s, -61, -202], [154 * s, -176, -193], [175 * s, -295, -184]]);
    d.tube("stitching", 1.6, [[72 * s, 229, -204], [125 * s, 223, -204], [173 * s, 205, -204], [202 * s, 185, -206]]);
    for (const y of [-191, -175, -159]) {
      d.tube("trim", 3, [[118 * s, y, -142], [148 * s, y + 6, -180],
        [161 * s, y + 9, -220], [151 * s, y + 3, -265], [128 * s, y, -290]]);
    }
    arm(d, s);
    leg(d, s);
  }
  hood(d);
  return d.finish("Diver");
}
