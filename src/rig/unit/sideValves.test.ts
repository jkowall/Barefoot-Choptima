import { Box3, Raycaster, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { defaultUnit } from "../config";
import { poseMotion } from "./geometry";
import { buildUnit } from "./index";

describe.each(["gen1", "gen2"] as const)("%s side valves", generation => {
  it("shows two distinct valves on the diver's right and the diluent diaphragm on the left", () => {
    const unit = buildUnit(generation);
    const controls = [
      [unit.oxygenMav, "oxygenButton", -1],
      [unit.opv, "opvButton", -1],
      [unit.diluent, "diluentButton", 1],
    ] as const;
    expect(new Box3().setFromObject(unit.opv).max.y).toBeLessThan(new Box3().setFromObject(unit.oxygenMav).min.y);
    for (const [part, id, side] of controls) {
      const button = part.children.find(child => child.userData.motion?.id === id)!;
      const bounds = new Box3();
      for (const child of button.children) {
        if (!child.userData.motion) bounds.expandByObject(child);
      }
      const center = bounds.getCenter(new Vector3());
      expect(center.x * side).toBeGreaterThan(.19);
      // The side control and its silhouette should be pickable even with the
      // hoses and bag present. Sample above the cord attachment.
      const profile = new Raycaster(new Vector3(side * .5, center.y + .004, center.z), new Vector3(-side, 0, 0));
      const front = new Raycaster(new Vector3(center.x, center.y, .5), new Vector3(0, 0, -1));
      for (const ray of [profile, front]) {
        const hit = ray.intersectObjects(Object.values(unit))[0];
        expect(hit, id).toBeDefined();
        expect(part.getObjectById(hit.object.id), id).toBe(hit.object);
      }
      poseMotion(button, 1);
      expect(button.position.x * side).toBeLessThan(-.003);
    }
  });

  it.each(["lp", "qc6"] as const)("keeps both %s hose ends seated until disconnected", fitting => {
    const unit = buildUnit(generation, "cartridge", { ...defaultUnit, fitting });
    for (const [part, detail, id] of [
      [unit.oxygenMav, "Y-block & hoses", "mavEnd"],
      [unit.diluent, "Diluent hose", "diluentEnd"],
    ] as const) {
      const end = unit.gasLines.getObjectByName(detail)!.children.find(child => child.userData.motion?.id === id)!;
      const body = new Box3().setFromObject(part);
      const attached = new Box3().setFromObject(end);
      expect(attached.intersectsBox(body)).toBe(true);
      expect(attached.intersectsBox(new Box3().setFromObject(unit.opv))).toBe(false);
      poseMotion(end, 1);
      expect(new Box3().setFromObject(end).max.y).toBeLessThan(body.min.y);
    }
  });
});
