import { BoxGeometry, Group, Mesh, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { diverAngle, fit, focusAngle, projectedBounds, rigRotation, shadowFrame, transition } from "./framing";

describe("diver pose", () => {
  it("keeps the prone diver horizontal with tanks above the chest and the stage side in view", () => {
    const eye = diverAngle("prone").normalize();
    for (const wide of [true, false]) for (const slung of [true, false]) {
      const pose = rigRotation(wide, slung, "prone");
      const head = new Vector3(0, 1, 0).applyEuler(pose);
      const chest = new Vector3(0, 0, 1).applyEuler(pose);
      const left = new Vector3(1, 0, 0).applyEuler(pose);
      expect(head.x).toBeCloseTo(-1);
      expect(head.y).toBeCloseTo(0);
      expect(head.dot(eye)).toBeGreaterThan(0);
      expect(chest.y).toBeLessThan(-.9);
      expect(chest.dot(eye)).toBeGreaterThan(0);
      expect(left.dot(eye)).toBeGreaterThan(.8);
    }
  });

  it("uses the wide angle only in Auto and keeps Upright vertical on a wide canvas", () => {
    const up = new Vector3(0, 1, 0);
    expect(up.clone().applyEuler(rigRotation(false, true))).toEqual(up);
    expect(up.clone().applyEuler(rigRotation(true, true, "auto")).x).toBeGreaterThan(.9);
    expect(up.clone().applyEuler(rigRotation(true, true, "upright"))).toEqual(up);
  });
});

describe("orthographic component focus", () => {
  it("faces the rear oxygen junction only when the back of the unit is visible", () => {
    const hoses = { part: "gasLines" } as const;
    expect(focusAngle(hoses, "oxygen-supply").z).toBeLessThan(0);
    expect(focusAngle({ ...hoses, detail: "Y-block & hoses" }).z).toBeLessThan(0);
    expect(focusAngle(hoses, undefined, false).z).toBeGreaterThan(0);
    expect(focusAngle({ ...hoses, detail: "Diluent hose" }).z).toBeGreaterThan(0);
  });

  it.each([.72, 1.95])("frames only visible selected surfaces on a rotated rig at aspect %s", aspect => {
    const world = new Group();
    world.rotation.set(0, .79, -1.42, "ZYX");
    const valve = new Mesh(new BoxGeometry(.06, .08, .05));
    valve.position.set(-.19, .07, .03);
    const hidden = new Mesh(new BoxGeometry(5, 5, 5));
    hidden.visible = false;
    world.add(valve, hidden, new Mesh(new BoxGeometry(.4, .55, .22)));
    const direction = focusAngle({ part: "opv" }).applyQuaternion(world.quaternion);
    const bounds = projectedBounds(world, direction, m => m === valve || m === hidden);
    const pose = fit(bounds, direction, aspect);
    expect(pose.target.distanceTo(valve.getWorldPosition(new Vector3()))).toBeLessThan(1e-6);
    const size = bounds.getSize(new Vector3());
    expect(Math.max(size.x / aspect, size.y) * pose.zoom).toBeCloseTo(1.82);
    const whole = projectedBounds(world, direction);
    expect(pose.zoom).toBeGreaterThan(fit(whole, direction, aspect).zoom * 3);
    const close = shadowFrame(bounds, direction, 1024);
    expect(close.center.distanceTo(pose.target)).toBeLessThan(1e-6);
    expect(close.half).toBeLessThan(shadowFrame(whole, direction, 1024).half);
    expect(close.bias).toBeLessThan(close.half * 2 / 1024);
  });

  it("takes the short arc across the rear, eases zoom by ratio and lands exactly on target", () => {
    const from = { target: new Vector3(), zoom: 2, direction: new Vector3(.1, 0, -1).normalize() };
    const to = { target: new Vector3(2, 3, -1), zoom: 32, direction: new Vector3(-.1, 0, -1).normalize() };
    const mid = transition(from, to, .5);
    expect(mid.direction.z).toBeCloseTo(-1);
    expect(mid.zoom).toBe(8);
    expect(mid.target.x).toBe(1);
    expect(transition(from, to, 0).target).toEqual(from.target);
    expect(transition(from, to, 1).direction.distanceTo(to.direction)).toBeLessThan(1e-8);
    expect(transition(from, to, 1).target).toEqual(to.target);
  });
});
