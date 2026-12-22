import { Box3, Euler, InstancedMesh, Matrix4, Mesh, Quaternion, Spherical, Vector3, type Object3D } from "three";
import type { UnitOptions } from "./config";
import type { PartId, Selection } from "./parts";

export interface Pose {
  direction: Vector3;
  target: Vector3;
  zoom: number;
}

export type DiverPose = "auto" | "upright" | "prone";

export function diverAngle(pose: DiverPose = "auto") {
  // Look toward the mask from the head end when the diver faces left.
  return new Vector3(pose === "prone" ? -.48 : .4, -.12, 1);
}

export function rigRotation(wide: boolean, slung: boolean, pose: DiverPose = "auto") {
  // Head (+Y) to screen left, chest (+Z) down, with a slight roll to
  // show the chest unit and the near side of the harness (+X).
  if (pose === "prone") return new Euler(0, -1.28, Math.PI / 2, "ZYX");
  // Auto keeps the stage label and valve clear of the forearm on wide screens.
  return pose === "auto" && wide ? new Euler(0, slung ? -.1 : .79, -1.42, "ZYX") : new Euler();
}

const angles: Partial<Record<PartId, [number, number, number]>> = {
  oxygenMav: [-1, .1, .39], opv: [-1, -.08, .36], diluent: [1, .14, .37],
  head: [.78, .26, 1], lid: [-.8, .22, 1], regulator: [-.85, .09, 1],
  cells: [-1, .22, .38], solenoid: [1, -.18, .48], electronics: [-.08, .14, 1],
  oxygen: [-.16, -.08, 1], hud: [.32, .16, 1], controller: [-.3, .11, 1],
  dsv: [.28, .2, 1], scrubber: [-.4, .19, 1],
};

export function coverAngle() {
  return new Vector3(-.57, .46, -1);
}

/** The diver's own gear, for a step about no part of the unit: the tanks from behind, the BCD from the front. */
export function gearAngle(tanksLit: boolean) {
  return tanksLit ? new Vector3(.5, .12, -1) : new Vector3(-.3, .1, 1);
}

/** The steps whose view depends on more than the part they center on. */
const stepAngles: Partial<Record<string, [number, number, number]>> = {
  ...Object.fromEntries(["inspect-canister", "scrubber-record", "scrubber-installed", "scrubber-out"].map(step => [step, [-.42, .2, 1]])),
  // The gauge faces forward beside the cover, and the cylinder lies across the front.
  ...Object.fromEntries(["oxygen-on", "leak-down", "oxygen-and-dive-time"].map(step => [step, [-.3, .06, 1]])),
  // With the diver's tanks behind the unit, straight on keeps them clear of the gauge.
  ...Object.fromEntries(["cylinder-contents", "gas-on", "close-valves"].map(step => [step, [.1, .06, 1]])),
  // From above, the HUD clears the mouthpiece and the controller clears the hose.
  ...Object.fromEntries(["calibrate", "handsets-and-hud", "power-off", "remove-electronics"].map(step => [step, [-.34, .5, 1]])),
  "voltages-and-cells-air": [-.5, .16, 1],
  // From the side enough for the front of the bag to show as it swells and draws in.
  ...Object.fromEntries(["negative-test", "positive-test", "valves-and-pressure-checks"].map(step => [step, [-1.25, .22, 1]])),
};

/** In the loop's own frame, so the camera follows the resting Gen 2 tilt. */
export function wearerAngle({ part, detail }: Selection, options: UnitOptions, step?: string) {
  if (part === "dsv" && (!detail || detail === "Mouthpiece") && !(step && stepAngles[step])) return new Vector3(.54, .12, -1);
  if (detail) return;
  if (part === "controller" && options.controller === "nerd2") return new Vector3(-.64, .16, -1);
  if (part === "hud") return new Vector3(options.display === "nerd2" ? .64 : .36, .16, -1);
}

export function focusAngle({ part, detail }: Selection, step?: string, rearClear = true) {
  // The Y-block sits on the wearer side. Retain the outside view
  // when the diver or back-mounted gear would obscure the fittings.
  if (rearClear && part === "gasLines" && detail !== "Diluent hose") return new Vector3(.12, .08, -1);
  const named = step === undefined ? undefined : stepAngles[step];
  if (named) return new Vector3(...named);
  if (step === "bore-plug") return new Vector3(-1, .08, .31);
  if (detail === "Bore plug nut") return new Vector3(-.88, .33, 1);
  if (detail === "Absorbent cartridge") return new Vector3(-1, .46, .91);
  if (step === "oxygen-supply" || step === "water-trap-tubes") return new Vector3(.04, .04, 1);
  if (step === "cover-and-cylinder") return coverAngle();
  if (step === "load-scrubber") return new Vector3(-1, .46, 1.04);
  if (step === "install-lid") return new Vector3(-.32, .24, 1);
  if (step === "install-head") return new Vector3(.32, .24, 1);
  // The ADV and the oxygen MAV sit on opposite sides, so the front shows both.
  if (step === "adv-and-mavs") return new Vector3(0, .14, 1);
  return new Vector3(...(angles[part] ?? [-.2, .1, 1]));
}

// Measure in the requested view, without mutating the live camera. This also
// lets a clip include the bounds at both ends without chasing the moving part.
export function projectedBounds(root: Object3D, direction: Vector3, include?: (mesh: Mesh) => boolean, diver?: Object3D) {
  const bounds = new Box3(), box = new Box3(), local = new Matrix4(), vertex = new Vector3();
  const projection = new Matrix4().lookAt(direction, new Vector3(), new Vector3(0, 1, 0)).transpose();
  root.updateMatrixWorld(true);
  root.traverseVisible(o => {
    if (!(o instanceof Mesh) || (include && !include(o))) return;
    local.multiplyMatrices(projection, o.matrixWorld);
    // The diver's bent legs leave large empty corners in a transformed box.
    if (diver && o.parent === diver) {
      const position = o.geometry.getAttribute("position");
      for (let i = 0; i < position.count; i++) {
        bounds.expandByPoint(vertex.fromBufferAttribute(position, i).applyMatrix4(local));
      }
      return;
    }
    const source = o instanceof InstancedMesh ? o : o.geometry;
    if (!source.boundingBox) source.computeBoundingBox();
    if (source.boundingBox) bounds.union(box.copy(source.boundingBox).applyMatrix4(local));
  });
  return bounds;
}

export function fit(bounds: Box3, direction: Vector3, aspect: number, coverage = .91): Pose {
  const rotation = new Matrix4().lookAt(direction, new Vector3(), new Vector3(0, 1, 0));
  const extent = bounds.getSize(new Vector3());
  return {
    direction: direction.clone().normalize(),
    target: bounds.getCenter(new Vector3()).applyMatrix4(rotation),
    zoom: Math.min(100, 2 * coverage / Math.max(extent.y, extent.x / aspect, .01)),
  };
}

// Interpolate azimuth across its seam. OrbitControls keeps the horizon level,
// including on the way to the opposite side. Log zoom gives equal ratios equal time.
export function transition(from: Pose, to: Pose, progress: number): Pose {
  const t = progress * progress * (3 - 2 * progress);
  const start = new Spherical().setFromVector3(from.direction);
  const end = new Spherical().setFromVector3(to.direction);
  const delta = end.theta - start.theta;
  const angle = Math.atan2(Math.sin(delta), Math.cos(delta));
  return {
    direction: new Vector3().setFromSphericalCoords(1, start.phi + t * (end.phi - start.phi), start.theta + t * angle),
    target: from.target.clone().lerp(to.target, t),
    zoom: from.zoom * (to.zoom / from.zoom) ** t,
  };
}

// Concentrate the shadow map on the subject. Leave space for hardware that
// swings away from the bag, and scale the normal offset with the texel size.
export function shadowFrame(bounds: Box3, direction: Vector3, resolution: number) {
  const size = bounds.getSize(new Vector3());
  const span = Math.max(.18, Math.max(size.x, size.y) * 1.15 + .035);
  const rotation = new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(direction, new Vector3(), new Vector3(0, 1, 0)));
  return { center: bounds.getCenter(new Vector3()).applyQuaternion(rotation), half: span / 2, bias: .42 * span / resolution };
}
