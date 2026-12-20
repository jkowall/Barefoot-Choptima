import { Box3, Raycaster, Vector3 } from "three";
import { expect, it } from "vitest";
import { buildUnit } from "./index";
import { waterTrapLength } from "./waterTraps";

it.each(["gen1", "gen2"] as const)("seats both long, hollow %s tubes inside the bag", generation => {
  const { counterlungs, bag } = buildUnit(generation);
  const first = generation === "gen1";
  const seat = first ? -.138 : .015;
  const length = waterTrapLength(first) / 1000;
  expect(length).toBeGreaterThan(first ? .18 : .12);
  for (const side of [-1, 1]) {
    const tube = counterlungs.getObjectByName(side > 0 ? "Inhale water trap" : "Exhale water trap")!;
    const bounds = new Box3().setFromObject(tube, true);
    expect(bounds.min.y).toBeCloseTo(seat, 3);
    expect(bounds.max.y).toBeCloseTo(seat + length, 3);
    const x = side * .14, z = -.014;
    const fromFront = new Raycaster(new Vector3(x, seat + .007, .3), new Vector3(0, 0, -1));
    const collar = fromFront.intersectObject(tube)[0];
    expect(collar.point.z).toBeCloseTo(z + .017, 4);
    expect(fromFront.intersectObject(bag)[0].distance).toBeLessThan(collar.distance);

    // Look down the full bore, then sample the narrow lip around it.
    const end = seat + length;
    const down = new Vector3(0, -1, 0);
    expect(new Raycaster(new Vector3(x, end + .05, z), down).intersectObject(tube)).toHaveLength(0);
    const rim = new Raycaster(new Vector3(x, end + .05, z + .013), down);
    expect(rim.intersectObject(tube)[0].point.y).toBeCloseTo(end, 3);

    // Look inward from just outside the lung, beneath the outer shell.
    const profile = new Raycaster(new Vector3(side * .158, end - .003, z), new Vector3(-side, 0, 0));
    expect(profile.intersectObject(bag)[0].distance).toBeLessThan(profile.intersectObject(tube)[0].distance);
  }
});
