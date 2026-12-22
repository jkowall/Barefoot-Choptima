/** What the 3D model on the runner's stage shows for a step, and the words under it. */
import type { UnitGeneration } from "../../checklists/types";
import { laterFirst } from "../../engine/stats/types";
import { mediaNames, type Media, type Rig } from "../../rig/config";
import { recordedMedia } from "../../rig/media";
import { shortNames, stepPart } from "../../rig/parts";
import { highlightedNames, runnerView } from "../../rig/stepView";
import { countedRuns } from "../standing";
import { workLabel } from "../stills";
import type { LoadedRun } from "../store";
import { STAGE } from "../words";

export interface ScrubberMedia {
  readonly media: Media;
  readonly from: "run" | "build" | "rig";
}

/**
 * What the model shows in the canister: what this run recorded, else what the last finished build
 * of the same generation did, else the diver's equipment setup.
 */
export function scrubberMedia(run: LoadedRun, runs: readonly LoadedRun[], rig: Rig): ScrubberMedia {
  const own = recordedMedia(run.state);
  if (own !== undefined) return { media: own, from: "run" };
  // Assembly records a scrubber of its own at step 8, which may not be the last one.
  if (run.state.kind !== "assembly") {
    const [last] = countedRuns(runs).map(({ state }) => state)
      .filter((state) => state.kind === "assembly" && state.status === "completed" && state.generation === run.state.generation)
      .sort(laterFirst);
    const built = last && recordedMedia(last);
    if (built !== undefined) return { media: built, from: "build" };
  }
  return { media: rig.media ?? "cartridge", from: "rig" };
}

/** The words under the model: what is highlighted, and which scrubber it shows where the step looks into the canister. */
export function stepCaption(generation: UnitGeneration, step: string | undefined, rig: Rig, { media, from }: ScrubberMedia): { readonly label?: string; readonly note?: string } {
  const view = runnerView(generation, step, rig, media);
  const work = workLabel(step, media);
  const label = work ?? (step === "cover-and-cylinder" && view.cue ? STAGE.coverAndCylinder : highlightedNames(view, shortNames).join(", "));
  const note = work !== undefined && view.selected?.part === "scrubber" ? STAGE.mediaFrom[from](mediaNames[media])
    : step !== undefined && stepPart(step) !== undefined && view.selected === undefined ? STAGE.offboard : undefined;
  return { ...(label === "" ? {} : { label }), ...(note === undefined ? {} : { note }) };
}
