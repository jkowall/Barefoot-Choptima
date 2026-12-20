import { Box3, Mesh, Raycaster, Vector3, type Group } from "three";
import { describe, expect, it } from "vitest";
import { defaultUnit, unitChoices } from "../config";
import { poseMotion } from "./geometry";
import { buildUnit } from "./index";

function wheelBounds(part: Group, id: string) {
  const wheel = part.children.find(child => child.userData.motion?.id === id)!;
  const rest = new Box3().setFromObject(wheel);
  poseMotion(wheel, 1);
  const moved = new Box3().setFromObject(wheel, true);
  expect(moved.getCenter(new Vector3()).distanceTo(rest.getCenter(new Vector3()))).toBeLessThan(.001);
  return rest;
}

describe.each(["gen1", "gen2"] as const)("%s oxygen geometry", generation => {
  it("keeps the handwheel down, first stage up behind the valve and gauge facing out on every bottle", () => {
    for (const oxygen of Object.keys(unitChoices.oxygen) as (keyof typeof unitChoices.oxygen)[]) {
      if (oxygen === "offboard") continue;
      const unit = buildUnit(generation, "cartridge", { ...defaultUnit, oxygen, skidPlate: true });
      const bottle = new Box3().setFromObject(unit.oxygen);
      const size = bottle.getSize(new Vector3());
      expect(size.x).toBeGreaterThan(2 * size.y);
      const handwheel = wheelBounds(unit.oxygen, "oxygenWheel");
      const din = wheelBounds(unit.regulator, "dinWheel");
      expect(handwheel.max.y).toBeLessThan(din.min.y);
      expect(din.max.z).toBeLessThan(handwheel.min.z);
      expect(din.max.x).toBeLessThan(0);
      const hub = din.getCenter(new Vector3());
      const fromFront = (x: number, y: number) => new Raycaster(new Vector3(x, y, .5), new Vector3(0, 0, -1));
      const stage = fromFront(hub.x + .012, hub.y + .026).intersectObject(unit.regulator)[0];
      expect(stage.point.z).toBeLessThan(hub.z);

      // Sample the unmarked interior either side of the dial hub with the
      // bag, plate, valve, hoses and straps all present in the light path.
      const cy = new Box3().setFromObject(unit.scrubber).getCenter(new Vector3()).y;
      for (const x of [-.24, -.222]) {
        const hit = fromFront(x, cy + .014).intersectObjects(Object.values(unit))[0];
        expect(hit.object.parent === unit.regulator).toBe(true);
        expect(hit.face?.normal.z).toBeCloseTo(1);
        expect(hit.object).toBeInstanceOf(Mesh);
        if (hit.object instanceof Mesh) {
          expect(hit.object.geometry.attributes.color.getX(hit.face!.a)).toBeGreaterThan(.8);
        }
      }
    }
  });
});
