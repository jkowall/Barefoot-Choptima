import { Box3, Vector3, type Object3D } from "three";
import { remaining, seatedAt, type Cue } from "./guide";
import { keyOf, type Selection } from "./parts";
import { poseMotion } from "./unit/geometry";

export interface Playback {
  percent: number;
  playing: boolean;
  reduced: boolean;
}

/** Bind once per clip. Only these nodes change, and sampling 1 restores
 * every seated transform before the explorer resumes its manual controls.
 * A clip that takes parts away does so at 0 instead (`seatedAt`). */
export function bindClip(cue: Cue, tagged: ReadonlyMap<Object3D, Selection>, joints: Iterable<Object3D>) {
  const objects = new Map(Array.from(tagged, ([node, selection]) => [keyOf(selection), node]));
  const controls = Array.from(joints);
  const tracks = cue.tracks.map(track => {
    const moves: ((fraction: number, progress: number) => void)[] = [];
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
        const tilt = track.threadTilt;
        if (track.lead) {
          // Out of the seat along the lead first, then across to its place.
          const lead = new Vector3(...track.lead), turn = new Vector3();
          moves.push(value => {
            node.position.copy(rest).add(value < .5 ? turn.copy(lead).multiplyScalar(2 * value) : turn.lerpVectors(lead, delta, 2 * value - 1));
          });
          continue;
        }
        if (tilt === undefined) {
          moves.push(value => { node.position.copy(rest).addScaledVector(delta, value); });
          continue;
        }
        // Vertices share the unit frame. Pivot around the fitting itself,
        // squaring it to the shaft before the first thread engages.
        node.updateWorldMatrix(true, false);
        const pivot = node.worldToLocal(new Box3().setFromObject(node).getCenter(new Vector3()));
        const orientation = node.quaternion.clone();
        // Take up the lateral offset while the nut is clear of the tube.
        // Only the final axial travel accompanies the threading rotation.
        const axial = new Vector3(delta.x * .3, 0, 0);
        const approachDelta = delta.clone().sub(axial);
        moves.push((_, progress) => {
          const approach = remaining(progress, [0, .55]);
          const spin = remaining(progress, [.55, 1]);
          node.quaternion.copy(orientation);
          node.rotateY(tilt * remaining(progress, [.08, .44]));
          node.rotateX(-Math.PI * 3 * spin);
          node.position.copy(rest).add(pivot).sub(pivot.clone().applyQuaternion(node.quaternion))
            .addScaledVector(approachDelta, approach).addScaledVector(axial, spin);
        });
      }
    }
    return (progress: number) => {
      const away = remaining(progress, track.during);
      const value = cue.apart ? 1 - away : away;
      for (const move of moves) move(value, progress);
    };
  });
  return (progress: number) => {
    for (const apply of tracks) apply(progress);
  };
}

export function playback(sample: (progress: number) => void, report: (state: Playback) => void,
  reduced: boolean, now: number, delay: number, cue?: Cue) {
  const { duration = 2250, extremes = [] } = cue ?? {};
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
    // Temporarily sample endpoints and any intermediate extremes for camera and shadow bounds.
    measure(bounds: (progress: number) => void) {
      for (const t of [0, ...extremes, 1]) {
        sample(t);
        bounds(t);
      }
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
    restore() { sample(cue ? seatedAt(cue) : 1); },
  };
}
