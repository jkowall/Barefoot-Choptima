import type { Media } from "./config";
import type { UnitGeneration } from "../checklists/types";
import type { PartId, Selection } from "./parts";
import { waterTrapLength } from "./unit/waterTraps";

type Window = readonly [start: number, end: number];
type Track = {
  during: Window;
} & (
  | { joints: readonly string[] }
  | { targets: readonly Selection[]; offset: readonly [number, number, number] }
);

export interface Cue {
  tracks: readonly Track[];
  // Only show the relevant subassembly for a bench view.
  bench?: readonly PartId[];
  // Other views keep the surrounding unit intact.
  uses?: readonly PartId[];
}

const seat = (joints: string[], during: Window = [0, 1]): Track => ({ joints, during });
const head: Selection[] = [{ part: "head" }, { part: "cells" }, { part: "solenoid" }];

// Begin with each tip just below its socket. Cache both clips so ordinary
// renders do not restart playback while the diver is inspecting a tube.
function tubes(first: boolean): Cue {
  return {
    bench: ["bag", "counterlungs"],
    tracks: [{ targets: ["Inhale", "Exhale"].map(side => ({ part: "counterlungs", detail: side + " water trap" })),
      offset: [0, -(waterTrapLength(first) + 9) / 1000, 0], during: [0, 1] }],
  };
}
const firstTubes = tubes(true);

// Illustrative offsets in meters, relative to each object's seated position.
// Every clip is independent. There is no inference from earlier checklist steps.
export const cues: Readonly<Record<string, Cue>> = {
  "load-scrubber": {
    bench: ["scrubber"],
    tracks: [{ targets: [{ part: "scrubber", detail: "Absorbent cartridge" }], offset: [-.185, 0, 0], during: [0, 1] }],
  },
  "install-head": {
    bench: ["scrubber", "head", "cells", "solenoid"],
    tracks: [
      { targets: head, offset: [.092, 0, 0], during: [0, .72] },
      seat(["headLock"], [.7, 1]),
    ],
  },
  "install-lid": {
    bench: ["scrubber", "head", "cells", "solenoid", "lid"],
    tracks: [
      { targets: [{ part: "lid" }], offset: [-.092, 0, 0], during: [0, .72] },
      seat(["lidLock"], [.7, 1]),
    ],
  },
  "water-trap-tubes": tubes(false),
  "mount-canister": {
    bench: ["bag", "counterlungs", "scrubber", "lid", "head", "cells", "solenoid"],
    tracks: [{ targets: [{ part: "scrubber" }, { part: "lid" }, ...head], offset: [0, -.104, .035], during: [0, 1] }],
  },
  "dsv-stereo-check": { uses: ["dsv", "loopHoses"], tracks: [seat(["inhaleDsv", "exhaleDsv"])] },
  "connect-loop-hoses": { uses: ["dsv", "loopHoses"], tracks: [seat(["inhaleLung", "exhaleLung"])] },
  "route-cables": {
    uses: ["controller", "hud", "head", "power"],
    tracks: [seat(["controllerPlug", "hudPlug"], [0, .42]), seat(["soloSlide", "oboeSlide"], [.33, 1])],
  },
  "oxygen-supply": { uses: ["gasLines", "head"], tracks: [seat(["mavEnd", "solenoidEnd"])] },
  "cover-and-cylinder": {
    uses: ["oxygen", "regulator", "gasLines", "scrubber"],
    tracks: [
      seat(["cover"], [0, .52]),
      { targets: [{ part: "oxygen" }, { part: "regulator" }], offset: [-.09, 0, 0], during: [.47, .85] },
      seat(["camLeft", "camRight", "supplyEnd"], [.81, 1]),
    ],
  },
};

export function inTray(cue: Cue, tray: readonly Selection[]) {
  return tray.some(item => (cue.bench ?? cue.uses)?.includes(item.part));
}

export function cueFor(step: string, media: Media, onboard: boolean, generation: UnitGeneration): Cue | undefined {
  if ((step === "load-scrubber" && media === "granular") || (step === "cover-and-cylinder" && !onboard)) return;
  if (step === "water-trap-tubes" && generation === "gen1") return firstTubes;
  return Object.hasOwn(cues, step) ? cues[step] : undefined;
}

/** Absolute sampling keeps dragging, pausing and replaying independent of frame rate. */
export function remaining(progress: number, [start, end]: Window) {
  const x = Math.min(1, Math.max(0, (progress - start) / (end - start)));
  return 1 - x * x * (3 - 2 * x);
}
