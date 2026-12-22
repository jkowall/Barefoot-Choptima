import { ExtrudeGeometry, Shape } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { type Piece, type Point, X, Y, Z, tau } from "./geometry";

// Extrude the side outline across the instrument, with a small moulded edge.
function shell(outline: [number, number][], width: number, bevel: number) {
  const shape = new Shape();
  shape.moveTo(...outline[0]);
  for (const point of outline.slice(1)) shape.lineTo(...point);
  shape.closePath();
  return new ExtrudeGeometry(shape, {
    depth: width, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3,
  }).translate(0, 0, -width / 2).rotateY(-Math.PI / 2);
}

function mount(bracket: Piece, x: number, side: number) {
  // Narrow band between the DSV and the hose collar, with a dogleg up to
  // the split yoke under the barrel. Keep the entire mount removable.
  bracket.turn("polymer", [x, 340, 92], X, [
    [-2.5, 20], [-2.5, 23], [-2, 24], [2, 24], [2.5, 23], [2.5, 20], [-2.5, 20],
  ]);
  bracket.add("graphite", shell([[94, 362], [99, 373], [94, 378], [99, 381],
    [109, 373], [107, 366], [101, 361]], 4, 1), [x, 0, 0]);
  bracket.turn("graphite", [x, 401, 107], Z, [
    [-6, 15], [-6, 16.5], [-5.5, 17], [5.5, 17], [6, 16.5], [6, 15], [-6, 15],
  ]);
  for (const sign of [-1, 1]) {
    bracket.add("polymer", shell([[95, 380], [102, 388], [112, 388], [111, 382],
      [103, 376], [96, 375]], 3, .6), [x + sign * 5, 0, 0]);
  }
  for (const [y, z] of [[365, 102], [378, 97]]) {
    bracket.cylinder("polymer", [x, y, z], X, 5.6, 15);
    bracket.cylinder("steel", [x - side * 7.6, y, z], X, 3.9, .9);
    bracket.cylinder("gasket", [x - side * 8, y, z], X, 1.9, .6, 6);
    bracket.cylinder("rubber", [x + side * 9, y, z], X, 6.2, 4);
    for (let i = 0; i < 28; i++) {
      const angle = tau * i / 28;
      bracket.cylinder("polymer", [x + side * 9, y + 6.2 * Math.sin(angle), z + 6.2 * Math.cos(angle)], X, .32, 3.6, 5);
    }
  }
}

/** NERD 2. Both eyepieces face the wearer (-Z). Only the mount and lead change sides. */
export function nearEye(piece: Piece, side: number): Point[] {
  const x = side * 37.5;
  const eye: Point = [x, 401, 80];
  mount(piece.detail("Display bracket"), x, side);

  // Recess a curved, unlit lens behind the lip. The two banks of ribs
  // leave a smooth seat between them for the mounting collar.
  piece.turn("optic", eye, Z, [
    [.9, 0], [.98, 2], [1.21, 4], [1.6, 6], [2.16, 8], [2.92, 10], [3.83, 12], [4.85, 13.8],
  ], 64);
  piece.turn("rubber", eye, Z, [
    [5, 13], [2, 13], [1.6, 13.6], [.5, 13.6], [0, 14.1], [0, 15.9], [.6, 16.5], [7, 16.5], [7.6, 15.4],
    [45, 15.4], [45.5, 16.5], [49.5, 16.5], [50, 16], [50, 0],
  ], 64);
  for (const z of [10, 14, 18, 35, 39, 43]) {
    piece.turn("polymer", [x, 401, 80 + z], Z, [[-1.1, 15], [-1, 16.2], [-.7, 16.5], [.7, 16.5], [1, 16.2], [1.1, 15]]);
  }

  // Rounded end housing and angled foot, with a recessed push pad on each side.
  piece.turn("polymer", eye, Z, [
    [49, 0], [49, 16], [72, 16], [74, 15.6], [78, 13], [80, 10], [80, 0],
  ]);
  piece.add("polymer", new RoundedBoxGeometry(23, 16, 33, 3, 4).rotateX(-.25), [x, 385, 148]);
  for (const sign of [-1, 1]) {
    const pad: Point = [x, 401, 143];
    const axis: Point = [sign, 0, 0];
    piece.turn("rubber", pad, axis, [
      [10, 0], [10, 9.8], [14, 9.8], [16, 9.1], [16.5, 8.4], [16.5, 7], [15.5, 6.6], [15.5, 0],
    ]);
    piece.motion(side < 0 ? "controllerButton" : "hudButton", [-sign, 0, 0])
      .turn("graphite", pad, axis, [[15, 0], [15, 6.5], [16.4, 6.5], [17, 6], [17, 0]]);
  }

  // The cable bends out from below the foot before joining the hose.
  piece.cylinder("alloy", [x, 376, 144], Y, 6, 7, 8);
  piece.turn("rubber", [x, 373, 144], Y, [[-7, 0], [-7, 4.1], [-2, 5], [-2, 5.7], [1, 5.7], [1, 0]]);
  return [[x, 367, 144], [side * 40, 355, 143], [side * 59, 354, 135], [side * 78, 364, 110]];
}
