import type { Rig } from "../config";
import { diver } from "./diver";
import { tanks } from "./tanks";
import { bcd } from "./bcd";

export { bcd, diver, tanks };

export function buildWorn(rig: Rig) {
  return { diver: diver(), tanks: tanks(rig), bcd: bcd(rig) };
}
