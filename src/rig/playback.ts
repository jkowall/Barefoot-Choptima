import { Vector3, type Object3D } from "three";
import { remaining, type Cue } from "./guide";
import { keyOf, type Selection } from "./parts";
import { poseMotion } from "./unit/geometry";

export interface Playback {
  percent: number;
  playing: boolean;
  reduced: boolean;
}

/** Bind once per clip. Only these nodes change, and sampling 1 restores
 * every seated transform before the explorer resumes its manual controls. */
export function bindClip(cue: Cue, tagged: ReadonlyMap<Object3D, Selection>, joints: Iterable<Object3D>) {
  const objects = new Map(Array.from(tagged, ([node, selection]) => [keyOf(selection), node]));
  const controls = Array.from(joints);
  const tracks = cue.tracks.map(track => {
    const moves: ((fraction: number) => void)[] = [];
    if ("joints" in track) {
      for (const node of controls) {
        if (track.joints.includes(node.userData.motion.id)) moves.push(value => poseMotion(node, value));
      }
    } else {
      const delta = new Vector3(...track.offset);
      for (const target of track.targets) {
        const node = objects.get(keyOf(target));
        if (!node) continue;
        const rest = node.position.clone();
        moves.push(value => { node.position.copy(rest).addScaledVector(delta, value); });
      }
    }
    return (progress: number) => {
      const value = remaining(progress, track.during);
      for (const move of moves) move(value);
    };
  });
  return (progress: number) => {
    for (const apply of tracks) apply(progress);
  };
}

export function playback(sample: (progress: number) => void, report: (state: Playback) => void,
  reduced: boolean, now: number, delay: number) {
  const duration = 2250;
  let playing = !reduced;
  let progress = reduced ? 1 : 0;
  let start = now + delay;
  let suspendedAt: number | undefined;
  const publish = () => {
    sample(progress);
    report({ percent: progress === 1 ? 100 : Math.min(99, Math.round(progress * 100)), playing, reduced });
  };
  publish();
  return {
    // Temporarily sample an endpoint for camera and shadow bounds.
    measure(bounds: () => void) {
      sample(0);
      bounds();
      sample(1);
      bounds();
      sample(progress);
    },
    visible(inView: boolean, time: number) {
      if (!inView) suspendedAt ??= time;
      else if (suspendedAt !== undefined) {
        start += time - suspendedAt;
        suspendedAt = undefined;
      }
    },
    tick(time: number) {
      if (!playing || suspendedAt !== undefined) return false;
      if (time >= start) {
        progress = Math.min(1, (time - start) / duration);
        if (progress === 1) playing = false;
        publish();
      }
      return playing;
    },
    control(action: "toggle" | number, time: number) {
      if (typeof action === "number") {
        playing = false;
        progress = Math.min(1, Math.max(0, action / 100));
      } else if (!reduced) {
        playing = !playing;
        if (playing && progress === 1) progress = 0;
        start = (suspendedAt ?? time) - progress * duration;
      }
      publish();
    },
    preference(value: boolean) {
      reduced = value;
      if (reduced) { playing = false; progress = 1; }
      publish();
    },
    restore() { sample(1); },
  };
}
