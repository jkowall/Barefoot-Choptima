import { Box3, Group, Mesh, Raycaster, TubeGeometry, Vector3 } from "three";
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
  it.each(["AL13", "offboard"] as const)("keeps the %s oxygen junction above the scrubber and the hoses under the rear straps", oxygen => {
    const unit = buildUnit(generation, "cartridge", { ...defaultUnit, oxygen });
    const block = unit.gasLines.getObjectByName("Y-block & hoses")!;
    const supply = oxygen === "offboard" ? block : unit.regulator;
    const port = supply.children.find(child => child.userData.motion?.id === "supplyEnd")!;
    const clip = new Box3().setFromObject(unit.gasLines.getObjectByName("Safety clip")!);
    const y = new Box3().setFromObject(unit.scrubber).max.y;
    expect(clip.min.y).toBeGreaterThan(y);
    expect(clip.max.z).toBeLessThan(0);
    expect(Math.abs(clip.getCenter(new Vector3()).x)).toBeLessThan(.05);
    const joint = new Box3().setFromObject(port).getCenter(new Vector3());
    expect(joint.y).toBeGreaterThan(y);
    expect(joint.x).toBeLessThan(clip.min.x);

    // No strand should cross the barrel, even when the sleeve is hidden.
    let lowest = Infinity;
    for (const part of [block, unit.regulator]) part.traverse(obj => {
      if (!(obj instanceof Mesh)) return;
      const positions = obj.geometry.attributes.position;
      for (let i = 0; i < positions.count; ++i) {
        if (Math.abs(positions.getX(i)) < .12) lowest = Math.min(lowest, positions.getY(i));
      }
    });

    expect(lowest).toBeGreaterThan(y);
    const strap = generation === "gen1" ? .092 : .102;
    const shutoff = block.children.find(child => child.userData.motion?.id === "shutoff")!;
    const level = new Box3().setFromObject(shutoff).getCenter(new Vector3()).y;
    for (const [x, height, line] of [[strap, level, block], [-strap, level + .01, block], [-strap, level - .01, supply]] as const) {
      const ray = new Raycaster(new Vector3(x, height, -.5), new Vector3(0, 0, 1));
      const hose = ray.intersectObject(line)[0];
      const keeper = ray.intersectObjects([unit.bag, unit.mounts])[0];
      expect(keeper.distance).toBeLessThan(hose.distance);
      expect(hose.point.z).toBeLessThan(-.08);
    }
  });

  it.each(["lp", "qc6"] as const)("keeps the solenoid hose on its elbow and clear of the %s diluent hose during travel", fitting => {
    const { gasLines, solenoid } = buildUnit(generation, "cartridge", { ...defaultUnit, fitting });
    const joint = gasLines.getObjectByName("Y-block & hoses")!.children.filter(o => o.userData.motion?.id === "solenoidEnd");
    const elbow = joint.find(o => o instanceof Group)!;
    const hose = joint.find(o => o instanceof Mesh)!;
    const diluent = gasLines.getObjectByName("Diluent hose")!.children.find(
      o => o instanceof Mesh && !("worn" in o.userData) && o.geometry instanceof TubeGeometry,
    ) as Mesh<TubeGeometry>;
    const { path, radius } = diluent.geometry.parameters;
    const axis = path.getSpacedPoints(80);
    const port = new Box3().setFromObject(solenoid);
    const last = hose.geometry.attributes.position.count - 1;
    const start = hose.getVertexPosition(0, new Vector3());
    const end = hose.getVertexPosition(last, new Vector3());
    for (const fraction of [0, .5, 1]) {
      for (const node of joint) poseMotion(node, fraction);
      expect(new Box3().setFromObject(elbow).intersectsBox(port)).toBe(fraction === 0);
      expect(hose.getVertexPosition(0, new Vector3()).distanceTo(start)).toBeLessThan(.001);
      const tip = hose.getVertexPosition(last, new Vector3());
      expect(tip.distanceTo(end.clone().add(elbow.position))).toBeLessThan(.001);
      const point = new Vector3();
      let closest = Infinity;
      for (let i = 0; i <= last; ++i) {
        hose.getVertexPosition(i, point).multiplyScalar(1000);
        for (const sample of axis) closest = Math.min(closest, point.distanceTo(sample));
      }
      expect(closest).toBeGreaterThan(radius);
    }
  });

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
