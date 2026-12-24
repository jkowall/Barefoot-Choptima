import { useState } from "react";
import type { UnitGeneration } from "../checklists/types";
import { initialRig, type Rig } from "../rig/config";
import { drawsModel } from "../rig/webgl";
import type { StageModel } from "../ui/Stage";
import { StepModel } from "./runner/StepModel";

/**
 * The diver's whole unit in 3D for a screen's stage, in the place of its still picture. Nothing where the
 * device cannot draw it, or before a generation is chosen: the still picture stays. `apart` lays the parts
 * out, as on Status.
 */
export function useUnitModel(generation: UnitGeneration | undefined, rig: Rig = initialRig, apart = false): StageModel | undefined {
  const [live, setLive] = useState(false);
  const [draws] = useState(drawsModel);
  if (!draws || generation === undefined) return undefined;
  return {
    content: <StepModel apart={apart} generation={generation} media={rig.media ?? "cartridge"} onLive={setLive} rig={rig} scrolls step={undefined} />,
    large: false,
    live,
  };
}
