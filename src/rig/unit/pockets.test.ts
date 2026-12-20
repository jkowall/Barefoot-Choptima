import { Box3, Mesh, Raycaster, Vector3, type Object3D } from "three";
import { describe, expect, it } from "vitest";
import { defaultUnit } from "../config";
import { poseMotion, tiltLoop } from "./geometry";
import { buildUnit } from "./index";

function move(root: Object3D, id: string, fraction: number) {
  root.traverse(node => {
    if (node.userData.motion?.id === id) poseMotion(node, fraction);
  });
  root.updateMatrixWorld(true);
}

function view(x: number, y: number, direction: "front" | "rear" = "front") {
  const z = direction === "front" ? 1 : -1;
  return new Raycaster(new Vector3(x, y, z * .5), new Vector3(0, 0, -z));
}

describe.each(["gen1", "gen2"] as const)("%s bag", generation => {
  const first = generation === "gen1";

  it("keeps the cutter above the front track and hides both pods until the cover opens", () => {
    const { bag, electronics } = buildUnit(generation);
    const trackY = first ? .064 : .095;
    const cutter = view(-.015, trackY + .043).intersectObject(bag)[0];
    const teeth = view(-.015, trackY).intersectObject(bag)[0];
    const opening = view(.038, trackY + .043).intersectObject(bag)[0];
    expect(teeth.point.z).toBeGreaterThan(first ? .054 : .08);
    expect(cutter.point.z).toBeGreaterThan(teeth.point.z);
    expect(cutter.point.z - opening.point.z).toBeGreaterThan(.01);

    for (const x of [-.06, .06]) {
      const y = first ? -.117 : .036;
      for (const side of ["front", "rear"] as const) {
        const ray = view(x, y, side);
        const firstHit = ray.intersectObjects([bag, electronics])[0].object;
        expect(bag.getObjectById(firstHit.id)).toBe(firstHit);
      }
    }
    move(bag, "cover", 1);
    for (const x of [-.06, .06]) {
      const y = first ? -.117 : .036;
      const hit = view(x, y, "rear").intersectObjects([bag, electronics])[0].object;
      expect(electronics.getObjectById(hit.id)).toBe(hit);
      const front = view(x, y).intersectObjects([bag, electronics])[0].object;
      expect(bag.getObjectById(front.id)).toBe(front);
    }
  });

  it("leaves exposed bag fabric immediately beside the zipped rear track", () => {
    const { bag } = buildUnit(generation);
    const tape = view(0, .105, "rear").intersectObject(bag)[0].point.z;
    for (const side of [-1, 1]) {
      const fabric = view(side * .014, .105, "rear").intersectObject(bag)[0];
      expect(fabric.point.z - tape).toBeGreaterThan(.009);
      expect(fabric.object.userData.motion).toBeUndefined();
    }
  });

  it.each(["hud", "nerd2"] as const)("reveals the %s and controller leads only through the open rear zip", display => {
    const { bag, controller, hud } = buildUnit(generation, "cartridge",
      { ...defaultUnit, controller: display === "hud" ? "petrel3" : "nerd2", display });
    for (const side of [-1, 1]) {
      const part = side > 0 ? hud : controller;
      const cable = part.children.filter(obj => obj.name === "Pocket lead");
      const ray = view(side * .006, .12, "rear");
      const wire = ray.intersectObjects(cable)[0];
      expect(wire.point.z).toBeLessThan(-.08);
      expect(ray.intersectObject(bag)[0].distance).toBeLessThan(wire.distance);
      move(bag, "rearZipper", 1);
      expect(ray.intersectObject(bag)[0].distance).toBeGreaterThan(wire.distance);
      move(bag, "rearZipper", 0);
      // The lower cable stays seated even when the Gen 2 loop pivots.
      if (!first && (side > 0 || display === "nerd2")) {
        const before = new Box3().setFromObject(part.getObjectByName("Pocket lead")!, true);
        part.position.copy(tiltLoop(part, -.38));
        part.updateMatrixWorld(true);
        const after = new Box3().setFromObject(part.getObjectByName("Pocket lead")!, true);
        expect(after.min.distanceTo(before.min)).toBeCloseTo(0, 6);
        expect(after.max.distanceTo(before.max)).toBeCloseTo(0, 6);
        expect(ray.intersectObjects(cable)[0].distance).toBeCloseTo(wire.distance, 6);
      }
      const tail = cable.find(obj => obj instanceof Mesh && obj.morphTargetInfluences)!;
      const seated = new Box3().setFromObject(tail, true);
      move(part, side < 0 ? "soloSlide" : "oboeSlide", 1);
      const extended = new Box3().setFromObject(tail, true);
      expect(extended.getSize(new Vector3()).x - seated.getSize(new Vector3()).x).toBeCloseTo(.105, 2);
    }
  });
});
