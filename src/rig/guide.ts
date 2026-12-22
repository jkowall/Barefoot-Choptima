import type { Media } from "./config";
import type { UnitGeneration } from "../checklists/types";
import type { PartId, Selection } from "./parts";
import { waterTrapLength } from "./unit/waterTraps";

type Window = readonly [start: number, end: number];
type Track = {
  during: Window;
} & (
  | { joints: readonly string[] }
  | { targets: readonly Selection[]; offset: readonly [number, number, number]; threadTilt?: number }
);

export interface Cue {
  tracks: readonly Track[];
  duration?: number;
  extremes?: readonly number[];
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

function plug(threadTilt: number): Cue {
  return {
    bench: ["scrubber"], duration: 3200, extremes: [.12, .25, .4, .55, .75],
    tracks: [{ targets: [{ part: "scrubber", detail: "Bore plug nut" }], offset: [-.086, 0, -.008], during: [0, 1], threadTilt }],
  };
}
const granularPlug = plug(-.62);

const closeCanister: Cue = {
  bench: ["scrubber", "head", "cells", "solenoid", "lid"],
  tracks: [
    { targets: head, offset: [.092, 0, 0], during: [0, .72] },
    { targets: [{ part: "lid" }], offset: [-.092, 0, 0], during: [0, .72] },
    seat(["headLock", "lidLock"], [.72, 1]),
  ],
  extremes: [.86],
};

// Illustrative offsets in meters, relative to each object's seated position.
// Every clip is independent. There is no inference from earlier checklist steps.
export const cues: Readonly<Record<string, Cue>> = {
  "load-scrubber": {
    bench: ["scrubber"], duration: 4600,
    extremes: [.16, .18, .22, .24, .4, .5],
    tracks: [{ targets: [{ part: "scrubber", detail: "Absorbent cartridge" }], offset: [-.348, 0, 0], during: [.54, 1] }],
  },
  "bore-plug": plug(-1.95),
  "install-head": closeCanister,
  "install-lid": closeCanister,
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
  if (step === "bore-plug" && media === "granular") return granularPlug;
  if (step === "water-trap-tubes" && generation === "gen1") return firstTubes;
  return Object.hasOwn(cues, step) ? cues[step] : undefined;
}

/** Absolute sampling keeps dragging, pausing and replaying independent of frame rate. */
export function remaining(progress: number, [start, end]: Window) {
  const x = Math.min(1, Math.max(0, (progress - start) / (end - start)));
  return 1 - x * x * (3 - 2 * x);
}

// Loose media has a bench view without a playback timeline.
export function canisterStep(step?: string) {
  return step === "load-scrubber" || step === "bore-plug" || step === "install-head" || step === "install-lid";
}

export function benchFor(step?: string, cue?: Cue) {
  return canisterStep(step) ? cues[step].bench : cue?.bench;
}

export function hiddenForLoading(step?: string, detail?: string) {
  return step === "load-scrubber" && (detail === "Bore plug nut" || detail === "Top plate" || detail === "Wave spring");
}
