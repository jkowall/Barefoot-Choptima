import { CatmullRomCurve3, TubeGeometry, Vector3 } from "three";
import type { Rig, UnitOptions } from "../config";
import { type Piece, type Point, X, Y, Z, tau } from "./geometry";
import type { Unit } from "./index";
import { bottle, crimp, din, lines } from "./supply";

// The pressure hose sweeps around the diver's right side, from the rear
// first stage to the outward-facing gauge. Both ends stay in their ferrules.
function pressureHose(regulator: Piece, [x, y, z]: Point, [gx, gy, gz]: Point) {
  crimp(regulator, [x - 19, y + 11, z], [-1, 0, 0]);
  crimp(regulator, [gx, gy - 26, gz], [0, -1, 0]);
  const curve = new CatmullRomCurve3([
    new Vector3(x - 36, y + 11, z), new Vector3(x - 49, y + 12, z),
    new Vector3(x - 62, y + 25, z + 18), new Vector3(x - 59, y + 51, 12),
    new Vector3(gx - 7, gy - 79, gz - 7), new Vector3(gx, gy - 60, gz),
    new Vector3(gx, gy - 43, gz),
  ]);
  const braid = new TubeGeometry(curve, 108, 3.8, 24);
  const { position, normal } = braid.attributes;
  for (let i = 0; i < position.count; i++) {
    const weave = .17 * Math.cos(i % 25 * tau / 4) * Math.sin(Math.floor(i / 25) * tau / 4);
    position.setXYZ(i, position.getX(i) + weave * normal.getX(i),
      position.getY(i) + weave * normal.getY(i), position.getZ(i) + weave * normal.getZ(i));
  }
  braid.computeVertexNormals();
  regulator.add("steel", braid, [0, 0, 0]);
}

function gauge(regulator: Piece, face: Point) {
  const [x, y, z] = face;
  regulator.turn("steel", face, Z, [
    [-11, 0], [-11, 18], [-9, 21], [-6, 22], [6, 22], [7, 23],
    [11, 23], [12, 22], [12, 20], [9, 19], [9, 0],
  ], 48);
  regulator.ring("alloy", [x, y, z - 6], Z, 21.5, 1);
  regulator.ring("rubber", [x, y, z + 11], Z, 19.5, 1);
  // Index marks only. No pressure, units or pointer.
  regulator.cylinder("ceramic", [x, y, z + 9], Z, 19, 2, 48);
  for (let i = -12; i <= 12; ++i) {
    const a = i * tau / 30;
    const length = i % 3 ? 2 : 4.5;
    const r = 17.5 - length / 2;
    regulator.box("gasket", [x + r * Math.sin(a), y + r * Math.cos(a), z + 10.3],
      [1, length, .65], 0, -a);
  }
  regulator.cylinder("steel", [x, y, z + 10], Z, 2.5, 1.5);
}

function firstStage(regulator: Piece, valve: Point, canisterY: number): Point {
  const body = din(regulator, valve);
  const [x, y, z] = body;
  regulator.turn("steel", body, Y, [
    [-19, 0], [-19, 14], [-17, 16], [-12, 17], [18, 17],
    [22, 18], [30, 18], [34, 13], [34, 0],
  ], 32);
  regulator.cylinder("graphite", [x, y + 25, z], Y, 19, 10, 16);
  regulator.ring("alloy", [x, y + 30, z], Y, 17.5, 1.4);
  regulator.cylinder("alloy", [x + 17, y + 9, z], X, 8, 6, 6);
  regulator.cylinder("gasket", [x + 20, y + 9, z], X, 4, 1, 6);
  for (const dy of [-9, 10]) {
    regulator.cylinder("alloy", [x, y + dy, z - 17], Z, 7.5, 6, 6);
    regulator.cylinder("gasket", [x, y + dy, z - 20], Z, 3.5, 1, 6);
  }
  // Gauge stays beside the cover as different cylinders move the valve.
  const dial: Point = [-231, canisterY + 14, 56];
  pressureHose(regulator, body, dial);
  gauge(regulator, dial);
  crimp(regulator, [x, y + 36, z], Y);
  return [x, y + 53, z];
}

export function oxygenSupply(unit: Unit, y: number, options: UnitOptions, mount: Rig["mount"], first: boolean) {
  const start = options.oxygen === "offboard" ? undefined :
    firstStage(unit.regulator, bottle(unit, y, options.oxygen, first), y);
  lines(unit, y, start, first, options.fitting, mount);
}
