import { Matrix4 } from "three";
import { pocketDepth } from "./pockets";
import type { UnitOptions } from "../config";
import { type Piece, type Point, X, Y, Z } from "./geometry";
import type { Unit } from "./index";

function pod(power: Piece, housing: Piece, name: string, side: number, y: number, z: number, slide: string, travel: Point) {
  const axis: Point = [side, 0, 0];
  const center: Point = [side * 66, y, z];
  housing.turn("polymer", center, axis, [
    [-54, 0], [-54, 16], [-49, 20], [46, 20], [46, 17], [-50, 17], [-50, 0],
  ], 24);
  const cap = power.detail(name + " cap").motion(slide, travel);
  cap.cylinder("graphite", [side * 120, y, z], X, 21, 17, 16);
  cap.ring("rubber", [side * 126, y, z], X, 19, 2, 20);
  for (const x of [109, 113]) cap.ring("gasket", [side * x, y, z], X, 18, 1.6, 20);
  const battery = power.detail(name + " battery").motion(slide, travel);
  if (name === "SOLO") {
    battery.box("alloy", center, [46, 26, 16], 2);
    battery.box("rubber", [side * 88, y, z], [8, 26, 16], 1);
    for (const offset of [-6, 6]) battery.cylinder("steel", [side * 93, y + offset, z], X, 3, 4, 8);
  } else {
    battery.cylinder("alloy", center, X, 7, 50);
    battery.cylinder("steel", [side * 92, y, z], X, 3, 3);
  }
}

function instrument(controller: Piece, battery: Piece, cap: Piece) {
  battery.cylinder("alloy", [323, 122, 246], X, 7, 49);
  battery.cylinder("steel", [348, 122, 246], X, 3, 3);
  cap.ring("gasket", [358, 122, 246], X, 7, 1);
  cap.cylinder("polymer", [362, 122, 246], X, 8, 6, 8);
  for (const delta of [-15, 15]) controller.turn("webbing", [323, 150 + delta, 210], Y,
    [[-7, 33], [-7, 36], [7, 36], [7, 33], [-7, 33]], 28);
  controller.box("rubber", [323, 150, 250], [81, 69, 25], 6);
  controller.box("steel", [323, 150, 262], [77, 64, 5], 2);
  // An unlit display avoids suggesting any live reading.
  controller.box("glass", [323, 152, 265], [62, 45, 2], 2);
  for (const sign of [-1, 1]) {
    controller.motion("controllerButton", [-sign * 3, 0, 0]).cylinder("alloy", [323 + sign * 41, 150, 251], X, 7, 5, 16);
    for (const cy of [124, 176]) {
      controller.cylinder("steel", [323 + sign * 33, cy, 265], Z, 2.4, 1.5, 12);
      controller.cylinder("rubber", [323 + sign * 33, cy, 265], Z, 1.3, 2, 6);
    }
  }
  controller.box("polymer", [323, 152, 264], [65, 48, 3], 2);
  controller.turn("rubber", [323, 122, 246], X, [[-37, 0], [-37, 9], [37, 9], [37, 0]]);
  controller.ring("graphite", [360, 122, 246], X, 8, 1);
}

/** Sight line is toward the diver (-Z). The two DiveCAN roles have mirrored mounts. */
export function nearEye(piece: Piece, side: number) {
  const x = side * 38;
  const bracket = piece.detail("Display bracket");
  bracket.ring("graphite", [x, 340, 92], X, 25, 3.5);
  bracket.box("rubber", [x, 363, 97], [11, 15, 23], 3);
  bracket.cylinder("steel", [x, 366, 103], X, 4, 15);
  bracket.box("graphite", [x, 366, 96], [30, 6, 31], 2);
  piece.box("rubber", [x, 383, 95], [44, 33, 61], 8);
  piece.box("graphite", [x, 384, 96], [45, 26, 53], 7);
  piece.box("polymer", [x, 383, 120], [41, 30, 14], 5);
  for (const offset of [-13, 13]) {
    piece.cylinder("alloy", [x + offset, 384, 127], Z, 2.2, 1.2, 12);
    piece.cylinder("gasket", [x + offset, 384, 127.8], Z, 1.1, 1, 6);
  }
  const lens: Point = [x, 383, 65];
  piece.turn("polymer", lens, Z, [[-23, 11], [-23, 15], [-20, 16], [-15, 15], [-6, 15], [1, 16], [4, 16], [4, 0]]);
  for (const z of [47, 50, 53, 56]) piece.ring("rubber", [x, 383, z], Z, 15, .9);
  piece.cylinder("glass", [x, 383, 44], Z, 11, 2);
  for (const z of [89, 107]) {
    piece.cylinder("gasket", [x, 399, z], Y, 6.5, 3);
    piece.motion(side < 0 ? "controllerButton" : "hudButton", [0, -2, 0])
      .cylinder("alloy", [x, 401, z], Y, 5, 3);
  }
  piece.cylinder("rubber", [side * 62, 379, 105], X, 5, 10);
}

// Display leads enter beside the shoulder fitting. For the second generation
// the junction lies on the rotation axis of the resting loop.
export function entry(first: boolean, side: number): Point {
  return first ? [side * 147, 139, -32] : [side * 105, 173, 2];
}

function displayLead(piece: Piece, first: boolean, side: number, y: number, z: number, wrist: boolean) {
  const wire = piece.pocketLead();
  const radius = side > 0 ? 2.4 : 2.9;
  const depth = pocketDepth(first) - 4;
  const at = (x: number, height: number, d: number): Point => [side * x, height, d];
  const junction: Point = wrist ? [-141, 121, -36] : entry(first, side);
  const end = at(74, y + (first ? 47 : 22), -28);
  // Two short lengths of slack sit behind the zipper lips. The lower
  // segment flexes independently as its canister leaves the sleeve.
  wire.hose("rubber", [junction, at(84, 137, -45), at(30, 141, depth + 36),
    at(6, 137, depth + 20), at(5, 128, depth + 1), at(5, 116, depth),
    at(5, 102, depth), at(6, 94, depth + 20), at(20, 85, depth + 36), end], radius);
  for (const h of [116, 120]) wire.ring("alloy", at(5, h, depth), Y, radius, .65, 12);
  const tail = (out: number): Point[] => [end, at(99 + out * .45, y + 19, -26),
    at(125 + out, y + 17, -12), at(128 + out, y, z)];
  wire.cable(side < 0 ? "soloSlide" : "oboeSlide", tail(0), tail(105), radius);
}

function wrist(unit: Unit) {
  const battery = unit.power.detail("Controller battery");
  const cap = unit.power.detail("Controller cap");
  for (const worn of [false, true]) {
    const body = unit.controller.pose(worn), cell = battery.pose(worn), lid = cap.pose(worn);
    instrument(body, cell, lid);
    // Match the diver's right forearm rotation about its elbow.
    const pose = worn ? new Matrix4().makeTranslation(-646, -33, 55)
      .multiply(new Matrix4().makeRotationX(.51)).multiply(new Matrix4().makeTranslation(0, 33, -55))
      : new Matrix4().makeTranslation(-223, 265, 18)
        .multiply(new Matrix4().makeRotationZ(Math.PI / 2))
        .multiply(new Matrix4().makeTranslation(-323, -150, -250));
    for (const piece of [body, cell, lid]) piece.transform(pose);
    const points: Point[] = worn
      ? [[-141, 121, -36], [-206, 102, -68], [-235, 41, -53], [-255, -14, 98], [-275, 2, 212], [-285, 29, 309]]
      : [[-141, 121, -36], [-174, 146, -55], [-213, 171, -30], [-211, 219, 18]];
    body.hose("rubber", points, 3.1);
    if (!worn) body.cylinder("polymer", [-211, 221, 18], Y, 7, 14, 16);
  }
}

export function displays(unit: Unit, y: number, first: boolean, options: UnitOptions) {
  const { electronics, power } = unit;
  const z = 0;
  for (const s of [-1, 1]) {
    displayLead(s < 0 ? unit.controller : unit.hud, first, s, y, z, s < 0 && options.controller === "petrel3");
    const name = s < 0 ? "SOLO" : "OBOE";
    const slide = name === "SOLO" ? "soloSlide" : "oboeSlide";
    const travel: Point = [s * 105, 0, 0];
    // Sleeve stays in place. Battery, cap and wiring travel with the housing.
    const shell = electronics.motion(slide, travel);
    pod(power, shell, name, s, y, z, slide, travel);
    const tether = (out: number): Point[] => [
      [181, y - 101, 32 * s], [195, y - 88, 32 * s], [170, y - 37, z],
      [85 + s * out * .22, y - 27, z - 22], [s * (out - 5), y - 19, z - 13], [s * (out + 14), y, z],
    ];
    electronics.cable(slide, tether(0), tether(105), 2.5);
    for (const x of [39, 83]) {
      unit.bag.turn("webbing", [s * x, y, z], X, [[-9, 20], [-9, 23], [9, 23], [9, 20], [-9, 20]]);
    }
    const connector = s < 0 ? "controllerPlug" : "hudPlug";
    const jack = shell.motion(connector, [0, -10, 0]);
    jack.cylinder("graphite", [s * 128, y - 7, z], Y, 7.5, 15, 16);
    jack.ring("steel", [s * 128, y, z], Y, 6, .8);
    for (const dy of [-12, -9, -6, -3]) jack.ring("rubber", [s * 128, y + dy, z], Y, 7.5, .65);
    shell.hose("rubber", [[s * 105, y - 16, z], [s * 118, y - 26, z], [s * 127, y - 24, z], [s * 128, y - 11, z]], 3);
  }
  if (options.controller === "petrel3") wrist(unit);
}
