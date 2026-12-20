import type { UnitOptions } from "../config";
import { type Piece, type Point, X, Y, tau } from "./geometry";
import type { Unit } from "./index";
import { mavStem } from "./mounting";

// -X is the diver's right. The lower Gen 1 ports clear the side elbows.
// Share the hose seat with the coupling so changing fitting never moves the valve.
export function valveSeat(first: boolean, side: -1 | 1): Point {
  return first ? [side * 187, 1, 11] : [side * 195, 89, 27];
}

function additionValve(valve: Piece, first: boolean, side: -1 | 1, fitting: UnitOptions["fitting"]) {
  const [x, y, z] = valveSeat(first, side);
  const tilt = first ? 0 : .35;
  const dx = Math.cos(tilt), dy = Math.sin(tilt);
  const axis: Point = [side * dx, dy, 0];
  // The upper shell slopes inward on Gen 2. Lean each face with its sidewall.
  const at = (depth: number, up = 0, front = 0): Point => [
    x + side * ((depth - 30) * dx - up * dy), y + 38 + (depth - 30) * dy + up * dx, z + front,
  ];
  valve.turn("rubber", at(0), axis, [
    [-18, 0], [-18, 23], [-5, 27], [-4, 32], [1, 32], [3, 26],
    [15, 26], [16, 29], [30, 29], [32, 24], [32, 0],
  ]);
  valve.cylinder("polymer", [x, y + 14, z], Y, 10, 15, 16);
  mavStem(valve, [x, y + 6, z], [0, -1, 0], fitting);
  const oxygen = side < 0;
  const button = valve.motion(oxygen ? "oxygenButton" : "diluentButton", [-4 * axis[0], -4 * axis[1], 0]);
  if (oxygen) {
    valve.turn("polymer", at(0), axis, [[28, 0], [28, 27], [33, 28], [40, 21], [42, 15], [42, 0]]);
    valve.ring("graphite", at(42), axis, 14, 1.6);
    button.cylinder("rubber", at(44), axis, 12, 5);
    button.ring("graphite", at(46), axis, 8, .8);
    for (let i = 0; i < 6; i++) {
      const a = tau * i / 6;
      valve.cylinder("rubber", at(39, 21 * Math.sin(a), 21 * Math.cos(a)), axis, 5, 3, 14);
    }
  } else {
    valve.turn("polymer", at(0), axis, [[20, 24], [21, 30], [24, 31], [46, 31], [48, 29], [48, 0]]);
    valve.ring("gasket", at(35), axis, 30.8, 1.1);
    valve.cylinder("graphite", at(49), axis, 23, 5);
    button.cylinder("rubber", at(52), axis, 18, 5);
    button.ring("polymer", at(54), axis, 14, 1);
    for (let i = 0; i < 44; i++) {
      const a = tau * i / 44;
      valve.cylinder("rubber", at(40, 31 * Math.sin(a), 31 * Math.cos(a)), axis, .85, 10, 6);
    }
  }
}

// The OPV sits aft of the oxygen hose on the same side as the oxygen MAV.
// Its grille and dial turn together. The center button has its own travel.
function dumpValve(opv: Piece, first: boolean) {
  const [x, y, z] = first ? [-164, -48, -33] : [-182, 46, -20];
  const at = (depth: number, up = 0, front = 0): Point => [x - depth, y + up, z + front];
  const axis: Point = [-1, 0, 0];
  const radius = first ? 26 : 30;
  opv.turn("rubber", at(0), axis, [
    [-16, 0], [-16, 22], [-3, radius], [4, radius], [7, radius - 4],
    [12, radius - 4], [13, 22], [19, 22], [19, 0],
  ]);
  const dial = opv.motion("opvDial", [0, 0, 0], at(0), [-1.27, 0, 0]);
  dial.turn("polymer", at(0), axis, [[13, 21], [14, 25], [24, 25], [29, 21], [29, 18], [18, 18], [13, 21]]);
  dial.ring("graphite", at(28), X, 20, 2);
  dial.cylinder("gasket", at(20), X, 18, 2);
  dial.box("graphite", at(20, 25), [12, 6, 9], 1.5);
  const ribs = first ? 12 : 16;
  for (let i = 0; i < ribs; ++i) {
    const a = i * tau / ribs;
    const radial = (d: number, r: number) => at(d, r * Math.cos(a), r * Math.sin(a));
    dial.hose("graphite", [radial(29, 6), radial(28, 13), radial(26, 19)], 1.4);
    dial.cylinder("graphite", radial(19, 25), X, 1.3, 9, 8);
  }
  const button = opv.motion("opvButton", [4, 0, 0]);
  button.cylinder("graphite", at(28), X, 7.5, 12);
  button.cylinder("rubber", at(34), X, 6, 2, 16);
  if (!first) {
    const cord = button.motion("opvCord", [0, 0, 0], at(34), [.26, 0, -.96]);
    cord.hose("rubber", [at(34), at(39, -12, -5), at(40, -34, -12), at(42, -48, -15)], 1.8);
    cord.turn("polymer", at(42, -51, -15), Y, [[-6, 0], [-6, 8], [-3, 9], [-1, 6], [6, 3], [6, 0]]);
  }
}

export function sideValves(unit: Unit, first: boolean, options: UnitOptions) {
  additionValve(unit.oxygenMav, first, -1, "lp");
  additionValve(unit.diluent, first, 1, options.fitting);
  dumpValve(unit.opv, first);
}
