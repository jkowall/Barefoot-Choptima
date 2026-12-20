import { ExtrudeGeometry, MathUtils, Path, Shape, TorusGeometry } from "three";
import { TessellateModifier } from "three/addons/modifiers/TessellateModifier.js";
import { sides, type Layer } from "./geometry";

// Published standard plate envelope (304.8 x 393 mm including the bevel).
// The contour, channel, slot placement and harness fit are visual estimates.
function backplate(d: Layer) {
  const plate = new Shape();
  plate.moveTo(-87, 134.5);
  plate.lineTo(87, 134.5);
  plate.quadraticCurveTo(104, 134.5, 110, 114);
  plate.bezierCurveTo(132, 46, 111, -68, 143, -142);
  plate.quadraticCurveTo(151.4, -159, 151.4, -181);
  plate.lineTo(151.4, -211);
  plate.quadraticCurveTo(151.4, -221, 139, -226);
  plate.lineTo(47, -252);
  plate.quadraticCurveTo(38, -256.5, 25, -256.5);
  plate.lineTo(-25, -256.5);
  plate.quadraticCurveTo(-38, -256.5, -47, -252);
  plate.lineTo(-139, -226);
  plate.quadraticCurveTo(-151.4, -221, -151.4, -211);
  plate.lineTo(-151.4, -181);
  plate.quadraticCurveTo(-151.4, -159, -143, -142);
  plate.bezierCurveTo(-111, -68, -132, 46, -110, 114);
  plate.quadraticCurveTo(-104, 134.5, -87, 134.5);
  plate.closePath();

  // Through cuts remain open from both sides, including at grazing angles.
  function slot(x: number, y: number, length: number, width: number, angle = 0) {
    const hole = new Path();
    const r = width / 2, half = length / 2 - r;
    const dx = half * Math.cos(angle), dy = half * Math.sin(angle);
    const a = angle - Math.PI / 2;
    hole.absarc(x + dx, y + dy, r, a, a + Math.PI, false);
    hole.absarc(x - dx, y - dy, r, a + Math.PI, a + 2 * Math.PI, false);
    hole.closePath();
    plate.holes.push(hole);
  }
  for (const s of sides) {
    slot(s * 68, 117, 57, 9);
    slot(s * 78, 84, 58, 8, -s * .54);
    slot(s * 77, -174, 59, 9, Math.PI / 2);
    slot(s * 112, -180, 65, 12, Math.PI / 2);
    for (const [x, y] of [[109, 36], [109, -34], [115, -104], [137, -201], [67, -219]]) {
      const hole = new Path();
      hole.absarc(x * s, y, 5, 0, 2 * Math.PI, false);
      plate.holes.push(hole);
    }
  }
  slot(0, 74, 25, 10, Math.PI / 2);
  slot(0, -205, 32, 10, Math.PI / 2);
  slot(0, -237, 54, 7);

  const flat = new ExtrudeGeometry(plate, {
    depth: 3, curveSegments: 5, bevelThickness: 1, bevelSize: 1, bevelSegments: 2,
  });
  // Subdivide the long faces before forming the channel so the triangles
  // between the openings follow the bends. Keep the weave in plate coordinates.
  const shell = new TessellateModifier(19, 12).modify(flat);
  flat.dispose();
  const { position, normal, uv } = shell.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i);
    const t = MathUtils.clamp((Math.abs(x) - 22) / 33, 0, 1);
    const rise = 26 * t * t * (3 - 2 * t);
    const slope = Math.sign(x) * 26 * 6 * t * (1 - t) / 33;
    position.setZ(i, position.getZ(i) - 372 + rise);
    normal.setX(i, normal.getX(i) - slope * normal.getZ(i));
    uv.setXY(i, x / 11, y / 11);
  }
  shell.normalizeNormals();
  d.add("carbon", shell);
  for (const s of sides) {
    // Belt guides at the lower slots.
    d.rod("steel", [s * 112, -211, -338], [s * 112, -149, -338], 5);
    for (const y of [-211, -149]) {
      d.rod("alloy", [s * 112, y, -348], [s * 112, y, -333], 7);
    }
    d.loft("webbing", [
      [s * 78, -174, -351, 25, 3], [s * 98, -178, -330, 25, 3],
      [s * 134, -191, -318, 25, 3], [s * 160, -234, -287, 25, 3],
    ], [0, 1, 0], 12);
  }
}

export function halcyon(d: Layer, doubles: boolean) {
  backplate(d);
  // A low bridge and a fuller bottom lobe on each side of the center panel.
  // The single-cylinder preview has a narrower opening around the tank.
  const span = doubles ? 224 : 171;
  // The narrower lobes wrap further around the cylinder, behind the plate.
  const z = doubles ? -369 : -411;
  d.box("webbing", [0, -54, -377], [span * 1.65, 416, 8], 4);
  for (const y of [74, -205]) {
    d.add("steel", new TorusGeometry(9, 2, 8, 24).translate(0, y, -382));
    d.rod("seal", [0, y, -381], [0, y, -383], 8);
  }
  for (const s of sides) {
    const x = s * span;
    const wing = d.loft("suit", [
      [0, 164, -378, 20, 24], [x * .58, 160, -378, 24, 33],
      [x * .9, 131, z - 6, 38, 46], [x, 61, z - 1, 53, 56],
      [x, -44, z, 60, 61], [x, -154, z, 62, 67],
      [x * .96, -243, z + 2, 62, 73], [x * .73, -289, z + 1, 47, 59],
      [x * .4, -300, -376, 31, 42], [0, -297, -378, 23, 34],
    ], [0, 0, 1], 32);
    for (const sign of sides) {
      wing.seam(sign * 1.31, 0, 9, 3, "webbing");
      wing.seam(sign * 1.88, 0, 9, 3, "seal");
      wing.seam(sign * 1.23, 0, 9, .9, "stitching");
    }
    d.box("seal", [s * 46, -54, -382], [31, 444, 3], 1);
    d.tube("trim", 1, [[s * 57, 152, -384], [s * 57, -53, -384], [s * 57, -264, -384]]);
  }
  return { span, top: 195, dumpZ: z - 66 };
}
