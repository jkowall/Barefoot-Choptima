import type { Media } from "./config";
import type { UnitGeneration } from "../checklists/types";
import type { PartId, Selection } from "./parts";
import type { Connection } from "./unit/counterlungPorts";
import { waterTrapLength } from "./unit/waterTraps";

type Window = readonly [start: number, end: number];
type Offset = readonly [number, number, number];
type Track = {
  during: Window;
} & (
  | { joints: readonly string[] }
  // `lead`: the point a part passes on its way, so that it clears its neighbor before it turns aside.
  | { targets: readonly Selection[]; offset: Offset; lead?: Offset; threadTilt?: number }
);

export interface Cue {
  tracks: readonly Track[];
  /** One end of the canister, with the seal in close-up before it moves. */
  seal?: { end: "head" | "lid"; travel: number };
  /** Two stationary sealing faces on the bag, before either connection moves. */
  bagSeal?: Connection;
  /** What the clip shows, beside its position. "Assembly" unless it says otherwise. */
  label?: string | ((progress: number) => string);
  /** The clip takes the parts away from their seats, and ends with them apart. */
  apart?: boolean;
  /** How far the bag and hoses are swollen (above 0, at most 1) or drawn in (below 0, at least -1). */
  breath?: (progress: number) => number;
  /** The parts to highlight, where the step names pieces of an assembly. */
  lit?: readonly Selection[];
  /** Pieces that are not there at this step. */
  hidden?: readonly string[];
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

// Start with the long premix tube just clear of the canister rim.
const headTravel = .251;
export const sealLubricant = "Tribolube 71";
export const sealTiming = { contact: .12, lift: .38, clear: .46, pullBack: .60, travel: .73, lock: .91 };
export const bagTiming = { wipe: .25, second: .37, pullBack: .62, travel: .76 };

// Sample the same hand motion at each port, with time to move between the two.
export function bagStroke(t: number) {
  const second = t >= bagTiming.second;
  const local = t - (second ? bagTiming.second : 0);
  return { side: second ? 1 : -1, progress: Math.min(1, local / bagTiming.wipe) * sealTiming.clear };
}

export function lubricantLabel(cue: Cue, percent: number) {
  const t = percent / 100;
  if (cue.bagSeal && bagStroke(t).progress < sealTiming.clear) return `${cueLabel(cue, percent)} on the bag, ${sealLubricant}`;
  if (cue.seal && t < sealTiming.clear) return `${sealLubricant}, ${cueLabel(cue, percent)}`;
}

function bagCloseUps(bagSeal: Connection) {
  return {
    bagSeal, duration: 9400,
    extremes: [.14, bagTiming.wipe, bagTiming.second, .51, bagTiming.pullBack, bagTiming.travel],
    label: (t: number) => {
      if (t >= bagTiming.pullBack) return bagSeal === "canister" ? "Canister" : "Loop hoses";
      if (t >= bagTiming.wipe && t < bagTiming.second) return "Bag seals";
      return bagStroke(t).side < 0 ? "Exhale seal" : "Inhale seal";
    },
  };
}

function installEnd(end: "head" | "lid"): Cue {
  const isHead = end === "head";
  // Keep the canister clear of the seal and the bottle in the initial close-up.
  const travel = isHead ? .4 : -.4;
  return {
    seal: { end, travel },
    bench: isHead ? ["scrubber", "head", "cells", "solenoid"] : ["scrubber", "head", "cells", "solenoid", "lid"],
    label: t => {
      if (t < sealTiming.clear) return "as needed";
      if (t < sealTiming.pullBack) return isHead ? "Premix tube O-ring" : "Water trap";
      return isHead ? "Head" : "Lid";
    },
    duration: 7200,
    extremes: [sealTiming.contact, .25, sealTiming.lift, .5, .95],
    tracks: [
      { targets: isHead ? head : [{ part: "lid" }], offset: [travel, 0, 0], during: [sealTiming.travel, sealTiming.lock] },
      seat([isHead ? "headLock" : "lidLock"], [sealTiming.lock, 1]),
    ],
  };
}

// The canister taken apart in two rows: the canister and the head above, what goes in or on them
// below. Each part clears the canister along its axis before it moves down to its place.
function canisterApart(more: Pick<Cue, "lit" | "hidden"> = {}): Cue {
  // Leave room to pull the tube out of the head before it drops beside the cartridge.
  const pull = .055;
  const inside = (detail: string, x: number, exit: number, during: Window): Track =>
    ({ targets: [{ part: "scrubber", detail }], offset: [x, -.178, 0], lead: [exit, 0, 0], during });
  return {
    apart: true, label: "Parts", duration: 3200, extremes: [.2, .35, .5, .6, .8],
    bench: ["scrubber", "head", "cells", "solenoid", "lid"],
    tracks: [
      { targets: head, offset: [headTravel + pull + .02, 0, 0], during: [0, .3] },
      { targets: [{ part: "lid" }], offset: [-.09, -.178, 0], lead: [-.11, 0, 0], during: [0, .4] },
      inside("Bore plug nut", -.036, -.06, [.25, .6]),
      inside("Wave spring", -.002, -.05, [.35, .7]),
      inside("Top plate", .036, -.04, [.45, .8]),
      inside("Absorbent cartridge", .008, -.235, [.45, .95]),
      { targets: [{ part: "head", detail: "Premix tube" }], offset: [-pull, -.178, 0], lead: [-pull, 0, 0], during: [.5, .95] },
    ],
    ...more,
  };
}
const media: Selection[] = ["Absorbent cartridge", "Granular absorbent"].map(detail => ({ part: "scrubber", detail }));

// Swell, or draw in, and hold there. The amounts are exaggerated to show from across a phone.
const ease = (progress: number, [start, end]: Window) => 1 - remaining(progress, [start, end]);
const bagAndLoop: readonly PartId[] = ["bag", "dsv", "loopHoses"];
const pressure = (breath: NonNullable<Cue["breath"]>, label: Cue["label"], duration: number, extremes: readonly number[]): Cue =>
  ({ tracks: [], breath, label, duration, extremes, uses: bagAndLoop });
const positive = "Positive", negative = "Negative";

// The same for the loop before it is assembled: the DSV and the hoses alone, close up.
const loopParts: Cue = {
  apart: true, label: "Parts", duration: 2200,
  bench: ["loopHoses", "dsv"],
  tracks: [
    { targets: [{ part: "dsv" }], offset: [0, .05, .03], during: [0, .6] },
    { targets: [{ part: "loopHoses", detail: "Inhale hose" }], offset: [.05, -.02, 0], during: [.2, 1] },
    { targets: [{ part: "loopHoses", detail: "Exhale hose" }], offset: [-.05, -.02, 0], during: [.2, 1] },
  ],
};

const loopApart: Cue = {
  apart: true, label: "Parts", duration: 2600,
  bench: ["bag", "counterlungs", "loopHoses", "dsv", "oxygenMav", "diluent", "opv"],
  tracks: [
    { targets: [{ part: "dsv" }], offset: [0, .075, .03], during: [0, .5] },
    { targets: [{ part: "loopHoses", detail: "Inhale hose" }], offset: [.1, .035, .02], during: [.2, .75] },
    { targets: [{ part: "loopHoses", detail: "Exhale hose" }], offset: [-.1, .035, .02], during: [.2, .75] },
    { targets: ["Inhale", "Exhale"].map(side => ({ part: "counterlungs", detail: side + " water trap" })), offset: [0, -.19, 0], during: [.45, 1] },
  ],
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
  "install-head": installEnd("head"),
  "install-lid": installEnd("lid"),
  "water-trap-tubes": tubes(false),
  "mount-canister": {
    ...bagCloseUps("canister"),
    bench: ["bag", "counterlungs", "scrubber", "lid", "head", "cells", "solenoid"],
    tracks: [{ targets: [{ part: "scrubber" }, { part: "lid" }, ...head], offset: [0, -.104, .035], during: [bagTiming.travel, 1] }],
  },
  "dsv-stereo-check": { uses: ["dsv", "loopHoses"], tracks: [seat(["inhaleDsv", "exhaleDsv"])] },
  "connect-loop-hoses": {
    ...bagCloseUps("hoses"),
    uses: ["bag", "dsv", "loopHoses"], tracks: [seat(["inhaleLung", "exhaleLung"], [bagTiming.travel, 1])],
  },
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
  // The canister is still empty at step 7: what goes in it comes at step 9.
  "inspect-canister": canisterApart({ hidden: media.map(item => item.detail!) }),
  "scrubber-record": canisterApart({ lit: media }),
  "scrubber-installed": canisterApart({ lit: [...media, { part: "scrubber", detail: "Bore plug nut" }, { part: "head", detail: "Premix tube" }] }),
  "scrubber-out": canisterApart({ lit: media }),
  "inspect-loop-parts": loopParts,
  "disassemble-loop": loopApart,
  "negative-test": pressure(t => -ease(t, [0, .8]), negative, 2600, []),
  "positive-test": pressure(t => ease(t, [0, .8]), positive, 2600, []),
  // The order the step names them in.
  "valves-and-pressure-checks": pressure(t => ease(t, [0, .3]) - ease(t, [.42, .58]) - ease(t, [.62, .92]),
    t => t < .6 ? positive : negative, 6000, [.36]),
};

export function inTray(cue: Cue, tray: readonly Selection[]) {
  return tray.some(item => (cue.bench ?? cue.uses)?.includes(item.part));
}

export function cueLabel(cue: Cue, percent: number): string {
  return typeof cue.label === "function" ? cue.label(percent / 100) : cue.label ?? "Assembly";
}

/** Sampling this fraction of a clip puts every part back in its seat. */
export const seatedAt = (cue: Cue) => cue.apart || cue.breath ? 0 : 1;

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

// The flush before calibration is done on the closed canister, off the unit. It has no motion.
const closedCanister: readonly PartId[] = ["scrubber", "head", "cells", "solenoid", "lid"];

export function benchFor(step?: string, cue?: Cue) {
  if (step === "oxygen-flush") return closedCanister;
  return canisterStep(step) ? cues[step].bench : cue?.bench;
}

export function hiddenForLoading(step?: string, detail?: string, cue?: Cue) {
  return step === "load-scrubber" && (detail === "Bore plug nut" || detail === "Top plate" || detail === "Wave spring")
    || (detail !== undefined && !!cue?.hidden?.includes(detail));
}
