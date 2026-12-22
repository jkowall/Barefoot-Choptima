/// <reference types="node" />
import { readFileSync } from "node:fs";
import { Box3, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { defaultUnit } from "../config";
import { poseMotion, type HudLensColors } from "./geometry";
import { buildUnit } from "./index";

const tokens = readFileSync(new URL("../../styles/tokens.css", import.meta.url), "utf8");
const colors = Object.fromEntries(["red", "yellow", "green"].map(color =>
  [color, new RegExp(`--bf-rig-led-${color}:\\s*(#[0-9a-f]{6});`).exec(tokens)![1]])) as HudLensColors;

describe.each(["gen1", "gen2"] as const)("%s DSV and HUD details", generation => {
  it("keeps a broad mouthpiece open through the flange in both poses", () => {
    const mouth = buildUnit(generation).dsv.getObjectByName("Mouthpiece")!;
    const worn = mouth.children.find(child => child.userData.worn === true)!;
    const resting = mouth.children.find(child => child.userData.worn === false)!;
    expect(new Box3().setFromObject(worn).getSize(new Vector3()).x).toBeGreaterThan(.06);
    expect(new Box3().setFromObject(resting).getSize(new Vector3()).x).toBeGreaterThan(.06);
    // A ray down the airway must not hit a solid lip plate or bite tab.
    const ray = new Raycaster(new Vector3(0, .340, 0), new Vector3(0, 0, 1), 0, .065);
    expect(ray.intersectObject(worn)).toHaveLength(0);
    expect(new Raycaster(new Vector3(.025, .340, 0), new Vector3(0, 0, 1), 0, .065)
      .intersectObject(worn).length).toBeGreaterThan(0);
    const pivot = new Vector3(0, .340, .092);
    ray.ray.origin.sub(pivot).applyAxisAngle(new Vector3(1, 0, 0), 1.85).add(pivot);
    ray.ray.direction.applyAxisAngle(new Vector3(1, 0, 0), 1.85);
    expect(ray.intersectObject(resting)).toHaveLength(0);
  });

  it("swings a single steel lever from the underside to the front and back", () => {
    const dsv = buildUnit(generation).dsv;
    const lever = dsv.children.find(child => child.userData.motion?.id === "dsv")!;
    const bounds = new Box3().setFromObject(lever);
    expect(bounds.getSize(new Vector3()).x).toBeLessThan(.012);
    // Any separate steel hook left on the housing would stay behind as the lever moves.
    dsv.traverse(object => {
      if (object instanceof Mesh && (object.material as MeshStandardMaterial).metalness > .7) {
        expect(lever.getObjectById(object.id)).toBe(object);
      }
    });
    const center = new Vector3(0, .340, .092);
    for (const fraction of [0, .25, .5, .75, 1]) {
      poseMotion(lever, fraction);
      dsv.updateMatrixWorld(true);
      const angle = fraction * Math.PI / 2;
      const radial = new Vector3(0, -Math.cos(angle), Math.sin(angle));
      const ray = new Raycaster(center.clone().addScaledVector(radial, .1), radial.negate());
      const tip = ray.intersectObject(dsv)[0];
      expect(lever.getObjectById(tip.object.id)).toBe(tip.object);
      expect(((tip.object as Mesh).material as MeshStandardMaterial).metalness).toBeGreaterThan(.7);
      expect(tip.point.distanceTo(center)).toBeGreaterThan(.05);
    }
    poseMotion(lever, 0);
    expect(new Box3().setFromObject(lever).equals(bounds)).toBe(true);
  });

  it("exposes nine fixed colored lenses through the small clear HUD capsule", () => {
    const hud = buildUnit(generation, "cartridge", defaultUnit, "doubles", undefined, colors).hud;
    hud.updateMatrixWorld(true);
    const opaque: Mesh[] = [];
    hud.traverse(object => {
      if (object instanceof Mesh && !(object.material as MeshStandardMaterial).transparent) opaque.push(object);
    });
    for (const [row, color] of (["red", "yellow", "green"] as const).entries()) {
      for (const x of [.0442, .037, .0298]) {
        const ray = new Raycaster(new Vector3(x, .3805 - row * .0035, 0), new Vector3(0, 0, 1));
        const hit = ray.intersectObjects(opaque, false)[0];
        const lens = (hit.object as Mesh).material as MeshStandardMaterial;
        expect(lens.userData.hudLens).toBe(color);
        expect(lens.color.getHexString()).toBe(colors[color].slice(1));
        expect(lens.emissive.getHex()).toBe(0);
        expect(lens.name).toBe("Display glass");
      }
    }
    const shell = hud.children.find(object => object instanceof Mesh &&
      (object.material as MeshStandardMaterial).transparent)!;
    const size = new Box3().setFromObject(shell).getSize(new Vector3());
    expect(size.y).toBeLessThan(.014);
    expect(size.z).toBeLessThan(.014);
    expect(hud.children.filter(child => child.userData.detail).map(child => child.name)).toEqual(["Display bracket"]);
  });

  it("leaves the NERD option without LED lens geometry", () => {
    const hud = buildUnit(generation, "cartridge", { ...defaultUnit, display: "nerd2" }).hud;
    let glass = 0;
    hud.traverse(object => {
      if (!(object instanceof Mesh)) return;
      const material = object.material as MeshStandardMaterial;
      expect(material.userData.hudLens).toBeUndefined();
      if (material.name === "Display glass") glass++;
    });
    expect(glass).toBeGreaterThan(0);
  });
});
