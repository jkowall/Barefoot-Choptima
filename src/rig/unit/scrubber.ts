import * as T from "three";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { type Piece, type Point, X, tau } from "./geometry";

export function steelTube(body: Piece, y: number) {
  // Keep the socket at the head end clear for the premix tube.
  body.turn("steel", [0, y, 0], X, [
    [-120, 6], [-120, 7.4], [-119.5, 7.5], [-93, 7.5], [-93, 8], [102, 8], [102, 6],
  ]);
  body.turn("gasket", [0, y, 0], X, [[102, 6], [-120, 6]]);
  // Advance each crest by one pitch per turn. Adjacent rows alternate
  // between the bright ridge and its root even in the close-up.
  const thread = new T.CylinderGeometry(8, 8, 24, 32, 54, true);
  const points = thread.attributes.position;
  for (let i = 0; i < points.count; i++) {
    const u = thread.attributes.uv.getX(i), a = tau * u;
    const row = Math.floor(i / 33), r = row % 3 === 1 ? 8 : 7.46;
    const h = points.getY(i) + u * 24 / 18;
    points.setXYZ(i, r * Math.sin(a), h, r * Math.cos(a));
  }
  thread.computeVertexNormals();
  body.add("steel", thread, [-107.5, y, 0], X);
}

export function cartridge(media: Piece, y: number) {
  const pivot: Point = [0, y, 0];
  media.turn("wrap", pivot, X, [
    [-96, 61], [-95, 62], [95, 62], [96, 61],
  ], 72);
  for (const side of [-1, 1]) {
    const face = new T.RingGeometry(14, 61, 72);
    media.add("winding", face.rotateX(-Math.PI / 2), [96 * side, y, 0], [side, 0, 0]);
  }
  media.turn("core", pivot, X, [
    [-101, 12.2], [-101, 13.6], [-100.5, 14], [96, 14], [96, 12.2], [94, 12.2],
  ], 48);
  media.turn("trim", pivot, X, [[94, 12.2], [-101, 12.2]], 48);
}

export function granules(media: Piece, y: number) {
  media.turn("ceramic", [0, y, 0], X, [
    [-93, 8.3], [-93, 62], [95, 62], [96, 60], [96, 8.3], [-93, 8.3],
  ]);
  // Irregular facets on the exposed surface, all behind the plate.
  for (let i = 0; i < 850; i++) {
    const a = i * 2.39996, r = Math.sqrt(121 + i * 4.03);
    const grain = new T.OctahedronGeometry(1).scale(2.1, 1.65 + .55 * Math.sin(i), 2.45);
    grain.rotateX(a).rotateY(i).rotateZ(3 * a);
    media.add(i % 9 === 0 ? "trim" : "ceramic", grain, [-93.4, y + r * Math.sin(a), r * Math.cos(a)]);
  }
}

function hole(radius: number, sides: number, y = 0, z = 0) {
  const path = new T.Path();
  for (let i = 0; i < sides; i++) {
    const a = i * tau / sides;
    const u = y + radius * Math.cos(a), v = z + radius * Math.sin(a);
    if (!i) path.moveTo(u, v);
    else path.lineTo(u, v);
  }
  return path;
}

// The axis points from the recessed collar towards the tapered plug.
// Mirror the entire fitting, including the through bore, for loose media.
export function boreNut(nut: Piece, y: number, eac: boolean) {
  const axis: Point = [eac ? 1 : -1, 0, 0];
  const center: Point = [eac ? -107 : -108.5, y, 0];
  nut.turn("polymer", center, axis, [
    [-5, 8.2], [-5, 12.6], [-7.7, 12.6], [-8, 12.9], [-8, 14], [-7.5, 14.5], [-4, 14.5],
    [-4, 14], [4, 14], [4, 14.5], [5.6, 14.5], [6, 14], [6, 12.1],
    [6.4, 12], [10.1, 10.6], [10.5, 10.2], [10.5, 8.2], [-5, 8.2],
  ], 40);
  // A short flat between two round shoulders, then a shallow finger recess.
  // Match the tangents where each shoulder meets the next scallop.
  const outline = new T.Shape();
  function at(lobe: number, x: number, y: number): [number, number] {
    const a = tau * (lobe % 6) / 6;
    return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
  }
  outline.moveTo(24.7, -3.8);
  for (let i = 0; i < 6; i++) {
    outline.lineTo(...at(i, 24.7, 3.8));
    outline.quadraticCurveTo(...at(i, 24.7, 5.8), ...at(i, 22.5, 6.4));
    outline.bezierCurveTo(...at(i, 18.1, 7.6), ...at(i + 1, 18.1, -7.6), ...at(i + 1, 22.5, -6.4));
    outline.quadraticCurveTo(...at(i + 1, 24.7, -5.8), ...at(i + 1, 24.7, -3.8));
  }
  outline.holes.push(hole(14, 40));
  // Blend neighboring wall facets below the first bevel's crease angle.
  const grip = toCreasedNormals(new T.ExtrudeGeometry(outline, {
    depth: 6.6, curveSegments: 6, bevelSegments: 2, bevelThickness: .7, bevelSize: .65,
  }), .36);
  nut.add("polymer", grip.translate(0, 0, -3.3).rotateX(-Math.PI / 2), center, axis);
}

export function retainer(plate: Piece, spring: Piece, y: number) {
  const disc = new T.Shape(hole(62, 64).getPoints());
  disc.holes.push(hole(8.5, 32));
  for (const [r, count] of [[19, 10], [30, 16], [41, 22], [52, 28]]) {
    for (let i = 0; i < count; i++) {
      const a = tau * (i + .5) / count;
      disc.holes.push(hole(4.45, 12, r * Math.cos(a), r * Math.sin(a)));
    }
  }
  const top = new T.ExtrudeGeometry(disc, { depth: 2.5, bevelEnabled: false });
  plate.add("polymer", top.rotateX(-Math.PI / 2), [-98.5, y, 0], X);

  // Recess the screen just behind the perforations.
  plate.turn("rubber", [0, y, 0], X, [[-95.95, 8.5], [-95.95, 61.5]], 48);

  // Fold the bail towards the rim, clear of both the turning grip and the
  // sloping water trap. The feet sit between rows of perforations.
  const wire = Array.from({ length: 21 }, (_, i) => {
    const a = Math.PI * i / 20;
    return new T.Vector3(-98.5 - 11 * Math.sin(a), y + 46.5 * Math.cos(a), -41 * Math.sin(a));
  });
  plate.add("steel", new T.TubeGeometry(new T.CatmullRomCurve3(wire), 40, .85, 7), [0, 0, 0]);
  for (const sign of [-1, 1]) plate.cylinder("steel", [-99, y + sign * 46.5, 0], X, 1.65, 1, 12);

  const wave = Array.from({ length: 48 }, (_, i) => {
    const a = tau * i / 48;
    return new T.Vector3(-101 + 1.6 * Math.cos(4 * a), y + 10.5 * Math.cos(a), 10.5 * Math.sin(a));
  });
  const wireForm = new T.TubeGeometry(new T.CatmullRomCurve3(wave, true), 64, .9, 8, true);
  // The octagonal wire rotates with the curve. Fit its actual crests,
  // rather than the ideal circular cross-section, to the two seats.
  wireForm.computeBoundingBox();
  const { min, max } = wireForm.boundingBox!;
  wireForm.translate(-min.x, 0, 0).scale(5 / (max.x - min.x), 1, 1);
  spring.add("steel", wireForm, [-103.5, 0, 0]);
}
