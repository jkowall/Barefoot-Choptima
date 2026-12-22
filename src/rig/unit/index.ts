import { Group } from "three";
import type { UnitGeneration } from "../../checklists/types";
import { defaultUnit, type Media, type Rig } from "../config";
import { partIds, type PartId } from "../parts";
import { atOnce } from "../turns";
import { flexHose, Piece, surfaces, type HudLensColors } from "./geometry";
import { canister } from "./canister";
import { addSockets, lowerSocket } from "./counterlungPorts";
import { displays } from "./instruments";
import { electronicsHeight } from "./pockets";
import { firstGenerationLoop, firstGenerationBody } from "./loop";
import { gen2Shell } from "./gen2Shell";
import { gen2Loop } from "./gen2Loop";
import { oxygenSupply } from "./gas";

export type Unit = Record<PartId, Piece>;

/** Original study of the CM silhouette, not a measured mechanical assembly.
 * The taller Gen 1 bag lowers the complete canister and oxygen module.
 * It comes in pieces, so that a screen can stay quick while it is built. */
export function* unitInPieces(generation: UnitGeneration, media: Media = "cartridge", options = defaultUnit,
  mount: Rig["mount"] = "doubles", fabric?: string, lenses?: HudLensColors): Generator<undefined, Record<PartId, Group>> {
  const unit = Object.fromEntries(partIds.map(id => [id, new Piece()])) as Unit;
  const first = generation === "gen1";
  const y = first ? -218 : -65;
  canister(unit, y, media);
  yield;
  displays(unit, electronicsHeight(first), first, options);
  yield;
  if (first) {
    firstGenerationLoop(unit, options);
    yield;
    yield* firstGenerationBody(unit, y, options);
  } else {
    gen2Loop(unit, options);
    yield;
    yield* gen2Shell(unit, options);
  }
  oxygenSupply(unit, y, options, mount, first);
  addSockets(unit.bag, "hoses", first);
  yield;
  const materials = surfaces(!first, fabric, lenses);
  const groups: Partial<Record<PartId, Group>> = {};
  for (const id of partIds) {
    yield;
    const body = unit[id].build(materials);
    if (id === "bag") {
      // Only the lower pair stays opaque in the canister cutaway.
      const sockets = new Piece();
      addSockets(sockets, "canister", first);
      for (const mesh of [...sockets.build(materials).children]) {
        mesh.name = lowerSocket;
        body.add(mesh);
      }
    }
    if (id === "loopHoses") body.children.forEach(flexHose);
    const lock = id === "lid" ? "lidLock" : id === "head" || id === "solenoid" || id === "cells" ? "headLock" : undefined;
    const group = lock ? new Group() : body;
    if (lock) {
      body.userData.motion = { id: lock, shift: [0, 0, 0], pivot: [0, y, 0], rotation: [id === "lid" ? -.58 : .58, 0, 0] };
      group.add(body);
    }
    group.name = id;
    groups[id] = group;
  }
  return groups as Record<PartId, Group>;
}

export function buildUnit(...unit: Parameters<typeof unitInPieces>): Record<PartId, Group> {
  return atOnce(unitInPieces(...unit));
}
