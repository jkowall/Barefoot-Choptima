import { Group } from "three";
import type { UnitGeneration } from "../../checklists/types";
import { defaultUnit, type Media, type Rig } from "../config";
import { partIds, type PartId } from "../parts";
import { flexHose, Piece, surfaces } from "./geometry";
import { canister } from "./canister";
import { displays } from "./instruments";
import { electronicsHeight } from "./pockets";
import { firstGenerationLoop, firstGenerationBody } from "./loop";
import { gen2Shell } from "./gen2Shell";
import { gen2Loop } from "./gen2Loop";
import { oxygenSupply } from "./gas";

export type Unit = Record<PartId, Piece>;

/** Original study of the CM silhouette, not a measured mechanical assembly.
 * The taller Gen 1 bag lowers the complete canister and oxygen module. */
export function buildUnit(generation: UnitGeneration, media: Media = "cartridge", options = defaultUnit,
  mount: Rig["mount"] = "doubles", fabric?: string): Record<PartId, Group> {
  const unit = Object.fromEntries(partIds.map(id => [id, new Piece()])) as Unit;
  const first = generation === "gen1";
  const y = first ? -218 : -65;
  canister(unit, y, media);
  displays(unit, electronicsHeight(first), first, options);
  if (first) {
    firstGenerationLoop(unit, options);
    firstGenerationBody(unit, y, options);
  } else {
    gen2Loop(unit, options);
    gen2Shell(unit, options);
  }
  oxygenSupply(unit, y, options, mount, first);
  const materials = surfaces(!first, fabric);
  return Object.fromEntries(partIds.map(id => {
    const body = unit[id].build(materials);
    if (id === "loopHoses") body.children.forEach(flexHose);
    const lock = id === "lid" ? "lidLock" : id === "head" || id === "solenoid" || id === "cells" ? "headLock" : undefined;
    const group = lock ? new Group() : body;
    if (lock) {
      body.userData.motion = { id: lock, shift: [0, 0, 0], pivot: [0, y, 0], rotation: [id === "lid" ? -.58 : .58, 0, 0] };
      group.add(body);
    }
    group.name = id;
    return [id, group];
  })) as Record<PartId, Group>;
}
