import { describe, expect, it } from "vitest";
import { Box3, Group, Mesh, Raycaster, Vector3, type BufferGeometry } from "three";
import { canDetach, partIds } from "../parts";
import { defaultUnit, initialRig, unitChoices } from "../config";
import { available, controlsFor } from "../controls";
import { poseMotion } from "./geometry";
import { buildUnit } from "./index";

function names(group: Group) {
  const list: string[] = [];
  group.traverse(child => { if (child.userData.detail) list.push(child.userData.detail); });
  return list;
}

describe("CM preview geometry", () => {
  it.each(["gen1", "gen2"] as const)("provides independent, pickable %s assemblies and details", generation => {
    const model = buildUnit(generation);
    expect(Object.keys(model)).toHaveLength(20);
    expect(new Set(Object.values(model)).size).toBe(20);
    for (const id of partIds) {
      const root = model[id];
      expect(root.parent).toBeNull();
      const bounds = new Box3().setFromObject(root);
      expect(bounds.isEmpty()).toBe(false);
      const labels = new Set<string>();
      root.traverse(obj => {
        if (obj instanceof Group && obj !== root && !obj.userData.motion) {
          expect(obj.userData.detail).not.toMatch(/o-ring|seal|counterlung|fitting/i);
          expect(canDetach({ part: id, detail: obj.userData.detail })).toBe(true);
          expect(obj.userData.detail).toMatch(/\S/);
          expect(labels.has(obj.userData.detail)).toBe(false);
          labels.add(obj.userData.detail);
          expect(new Box3().setFromObject(obj).isEmpty()).toBe(false);
        }
        if (obj instanceof Mesh) {
          const geometry: BufferGeometry = obj.geometry;
          expect(geometry.index?.count).toBeGreaterThan(0);
          for (const attribute of Object.values(geometry.attributes)) {
            expect(attribute.array.every(Number.isFinite)).toBe(true);
          }
        }
      });
    }
    expect(names(model.cells)).toEqual(["Cell 1", "Cell 2", "Cell 3C", "Cell 3H"]);
    // Only the long premix tube crosses the center of the scrubber.
    model.head.getObjectByName("Premix tube")!.removeFromParent();
    expect(new Box3().setFromObject(model.head).min.x).toBeGreaterThan(0);
    expect(new Box3().setFromObject(model.lid).max.x).toBeLessThan(0);
  });

  it("moves the canister and bottle together for the taller first generation", () => {
    const one = buildUnit("gen1");
    const two = buildUnit("gen2");
    for (const id of ["scrubber", "oxygen", "lid", "head"] as const) {
      const bottom = new Box3().setFromObject(one[id]).min.y;
      expect(new Box3().setFromObject(two[id]).min.y - bottom).toBeCloseTo(.153);
    }
  });

  it.each(["gen1", "gen2"] as const)("opens the %s wrap at the rear and keeps the front plate seated", generation => {
    const { bag, mounts, scrubber, head, lid, oxygen } = buildUnit(generation, "cartridge",
      { ...defaultUnit, skidPlate: true, scooterRing: true, oxygen: "HP32" });
    const plate = mounts.getObjectByName("Skid plate")!;
    const ring = mounts.getObjectByName("Scooter ring")!;
    const plateAtRest = new Box3().setFromObject(plate, true);
    const ringAtRest = new Box3().setFromObject(ring, true);
    const y = new Box3().setFromObject(scrubber).getCenter(new Vector3()).y;
    const front = (x: number, dy = 0) => new Raycaster(new Vector3(x, y + dy, .5), new Vector3(0, 0, -1));
    // Front-to-back order also matters away from the center, where a narrow
    // guard or the original stepped shoulders would expose the bag.
    const edge = generation === "gen1" ? .157 : .179;
    for (const x of [-edge, -.12, 0, .12, edge]) {
      for (const dy of [-.055, 0, .045]) {
        const ray = front(x, dy);
        const guard = ray.intersectObject(plate)[0];
        expect(guard.point.z).toBeGreaterThan(0);
        const cloth = ray.intersectObject(bag)[0];
        if (Math.abs(x) < edge) {
          expect(cloth.distance).toBeLessThan(ray.intersectObjects([scrubber, head, lid])[0].distance);
        }
        if (cloth) expect(guard.distance).toBeLessThan(cloth.distance);
      }
    }
    // Sample the largest cylinder's cross-section between the retaining bands.
    const up = new Vector3(0, 1, 0), down = up.clone().negate();
    const bottom = new Raycaster(new Vector3(0, y - .4, .007), up).intersectObject(oxygen)[0].point.y;
    const top = new Raycaster(new Vector3(0, y, .007), down).intersectObject(oxygen)[0].point.y;
    const cy = (top + bottom) / 2, radius = (top - bottom) / 2;
    const vertex = new Vector3();
    const rear = new Raycaster(new Vector3(.102, y, -.55), new Vector3(0, 0, 1));
    const clothAtRest = front(.06).intersectObject(bag)[0].point;
    const barrelVisible = () => {
      const hit = rear.intersectObjects([bag, mounts, scrubber])[0].object;
      return scrubber.getObjectById(hit.id) === hit;
    };
    expect(barrelVisible()).toBe(false);
    for (const fraction of [.25, .5, .75, 1]) {
      for (const root of [bag, mounts]) {
        root.traverse(child => {
          if (child.userData.motion?.id === "cover") poseMotion(child, fraction);
        });
        root.updateMatrixWorld(true);
      }
      let nearest = Infinity;
      expect(new Box3().setFromObject(plate, true)).toEqual(plateAtRest);
      expect(new Box3().setFromObject(ring, true)).toEqual(ringAtRest);
      expect(front(.06).intersectObject(bag)[0].point).toEqual(clothAtRest);
      for (const root of [bag, mounts]) root.traverse(child => {
        if (child.userData.motion?.id !== "cover") return;
        child.traverse(mesh => {
          if (!(mesh instanceof Mesh)) return;
          const points = mesh.geometry.attributes.position;
          for (let i = 0; i < points.count; i++) {
            vertex.fromBufferAttribute(points, i).applyMatrix4(mesh.matrixWorld);
            nearest = Math.min(nearest, Math.hypot(vertex.y - cy, vertex.z - .007));
          }
        });
      });
      expect(Number.isFinite(nearest)).toBe(true);
      expect(nearest).toBeGreaterThan(radius);
    }
    expect(barrelVisible()).toBe(true);
  });

  it.each(["gen1", "gen2"] as const)("moves the %s front zipper across and the rear zipper down", generation => {
    const { bag } = buildUnit(generation);
    function travel(id: string) {
      const center = new Vector3();
      for (const child of bag.children) {
        if (child.userData.motion?.id !== id) continue;
        const closed = new Box3().setFromObject(child).getCenter(new Vector3());
        poseMotion(child, 1);
        const delta = new Box3().setFromObject(child).getCenter(new Vector3()).sub(closed);
        // The slider travels farther than its moving tape.
        if (delta.length() > center.length()) center.copy(delta);
      }
      return center;
    }
    const front = travel("zipper"), rear = travel("rearZipper");
    expect(Math.abs(front.x)).toBeGreaterThan(.12);
    expect(front.y).toBeCloseTo(0, 4);
    // The slider finishes just above the seam on the long and short bags.
    const seam = generation === "gen1" ? -.155 : -.002;
    const stop = .142 + rear.y;
    expect(stop - seam).toBeGreaterThan(.01);
    expect(stop - seam).toBeLessThan(.03);
    expect(rear.x).toBeCloseTo(0, 4);
    expect(names(bag)).toEqual([]);
  });

  it("leaves a strip of Gen 1 bag above each side collar and pivots the hose at its socket", () => {
    const { bag, loopHoses } = buildUnit("gen1");
    const top = new Box3().setFromObject(bag).max.y;
    for (const side of ["Inhale", "Exhale"]) {
      const hose = loopHoses.getObjectByName(side + " hose")!;
      const fitting = new Box3().setFromObject(hose);
      const joint = hose.children.find(child => child.userData.motion?.id === side.toLowerCase() + "Dsv")!;
      const socket = new Vector3(...joint.userData.motion.pivot).multiplyScalar(.001);
      const radius = socket.y - fitting.min.y;
      expect(radius).toBeCloseTo(.03, 3);
      expect(top - socket.y - radius).toBeGreaterThan(.02);
      poseMotion(joint, 1);
      expect(joint.localToWorld(socket.clone()).distanceTo(socket)).toBeCloseTo(0, 6);
    }
  });

  it("keeps the Gen 2 outer shell in front of the scrubber and both inlets on top", () => {
    const unit = buildUnit("gen2");
    const bag = new Box3().setFromObject(unit.bag);
    const canister = new Box3().setFromObject(unit.scrubber);
    expect(bag.max.z).toBeGreaterThan(canister.max.z);
    expect(bag.min.y).toBeLessThan(canister.min.y);
    expect(bag.min.x).toBeLessThan(canister.min.x);
    expect(bag.max.x).toBeGreaterThan(canister.max.x);
    expect(new Box3().setFromObject(unit.oxygenMav).min.x).toBeLessThan(bag.min.x);
    expect(new Box3().setFromObject(unit.diluent).max.x).toBeGreaterThan(bag.max.x);
    for (const side of ["Inhale", "Exhale"]) {
      const fitting = unit.loopHoses.getObjectByName(side + " hose")!;
      const bounds = new Box3().setFromObject(fitting);
      expect(bounds.max.y).toBeGreaterThan(bag.max.y);
      expect(bounds.min.y).toBeLessThan(bag.max.y);
      expect(Math.max(Math.abs(bounds.min.x), Math.abs(bounds.max.x))).toBeLessThan(.19);
    }
  });

  it("keeps the controller battery with the instrument in each Gen 2 pose", () => {
    const unit = buildUnit("gen2");
    const cell = unit.power.getObjectByName("Controller battery")!;
    for (const worn of [false, true]) {
      function pose(group: Group) {
        const bounds = new Box3();
        group.traverse(obj => {
          if (obj instanceof Mesh && obj.userData.worn === worn) {
            expect(obj.visible).toBe(!worn);
            bounds.expandByObject(obj);
          }
        });
        expect(bounds.isEmpty()).toBe(false);
        return bounds;
      }
      const battery = pose(cell as Group);
      expect(pose(unit.controller).intersectsBox(battery)).toBe(true);
      expect(battery.max.x).toBeLessThan(0);
      expect(battery.min.z > .2).toBe(worn);
    }
  });

  it.each(["gen1", "gen2"] as const)("keeps the two %s scrubber variants separate", generation => {
    const cartridge = buildUnit(generation, "cartridge");
    const granular = buildUnit(generation, "granular");
    expect(names(cartridge.scrubber)).toEqual(["Absorbent cartridge", "Bore plug nut", "Mesh screen & filter disc"]);
    expect(names(granular.scrubber)).toEqual(["Granular absorbent", "Bore plug nut", "Mesh screen & filter disc", "Top plate", "Wave spring"]);
    expect(names(granular.head)).toEqual(["Sensor plate", "Premix tube"]);
    expect(names(granular.lid)).toEqual(["Water trap"]);
    expect(names(granular.loopHoses)).toEqual(["Exhale hose", "Inhale hose"]);
    expect(names(granular.counterlungs)).toEqual(["Exhale water trap", "Inhale water trap"]);
    expect(names(granular.gasLines)).toEqual(["Y-block & hoses", "Safety clip", "Diluent hose"]);
  });

  it.each(["gen1", "gen2"] as const)("maps each %s preview control to geometry and keeps the two display roles separate", generation => {
    const nerd = { ...defaultUnit, controller: "nerd2", fitting: "qc6", skidPlate: true, scooterRing: true } as const;
    for (const unit of [defaultUnit, nerd, { ...nerd, oxygen: "offboard", display: "nerd2" } as const]) {
      const model = buildUnit(generation, "cartridge", unit);
      const rig = { ...initialRig, unit };
      const ids = new Set<string>();
      for (const part of partIds) {
        expect(new Box3().setFromObject(model[part]).isEmpty()).toBe(!available(part, rig));
        model[part].traverse(obj => {
          if (!obj.userData.motion) return;
          ids.add(obj.userData.motion.id);
          poseMotion(obj, 1);
          obj.updateMatrix();
          expect(obj.matrix.elements.every(Number.isFinite)).toBe(true);
          poseMotion(obj, 0);
          expect(obj.position.length()).toBeCloseTo(0);
        });
      }
      for (const part of partIds.filter(part => available(part, rig))) {
        for (const [action] of controlsFor({ part }, rig, generation)) expect(ids.has(action), action).toBe(true);
      }
      expect([...ids].filter(id => id.endsWith("Snap"))).toHaveLength(4);
      expect(ids.has("opvCord")).toBe(generation === "gen2");
      expect(names(model.power).includes("Controller cap")).toBe(unit.controller === "petrel3");
      expect(names(model.power).includes("Controller battery")).toBe(unit.controller === "petrel3");
      expect(names(model.mounts)).toEqual(unit.skidPlate ? ["Skid plate", "Scooter ring"] : []);
      expect(new Box3().setFromObject(model.hud).min.x).toBeGreaterThan(0);
      expect(new Box3().setFromObject(model.controller).max.x).toBeLessThan(0);
    }
  });

  it("changes the bottle envelope for each onboard option", () => {
    const sizes = new Set<string>();
    for (const oxygen of Object.keys(unitChoices.oxygen) as (keyof typeof unitChoices.oxygen)[]) {
      if (oxygen === "offboard") continue;
      const model = buildUnit("gen2", "cartridge", { ...defaultUnit, oxygen });
      const box = new Box3().setFromObject(model.oxygen);
      sizes.add([box.min.x, box.min.y].join());
    }
    expect(sizes.size).toBe(6);
  });

  it.each(["gen1", "gen2"] as const)("flexes the %s bellows independently at either coupling", generation => {
    const { loopHoses } = buildUnit(generation);
    const bellows = loopHoses.getObjectByName("Inhale hose")!.getObjectByName("Bellows") as Mesh;
    const lower = bellows.parent!, upper = lower.parent!;
    expect(bellows.morphTargetInfluences).toEqual([0, 0]);
    poseMotion(upper, 1);
    expect(bellows.morphTargetInfluences).toEqual([1, 0]);
    poseMotion(lower, 1);
    expect(bellows.morphTargetInfluences).toEqual([1, 1]);
    const other = loopHoses.getObjectByName("Exhale hose")!.getObjectByName("Bellows") as Mesh;
    expect(other.morphTargetInfluences).toEqual([0, 0]);
  });
});
