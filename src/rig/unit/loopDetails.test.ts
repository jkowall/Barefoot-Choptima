/// <reference types="node" />
import { readFileSync } from "node:fs";
import { Box3, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { defaultUnit } from "../config";
import { diver } from "../worn/diver";
import { poseMotion, type HudLensColors } from "./geometry";
import { buildUnit } from "./index";

const tokens = readFileSync(new URL("../../styles/tokens.css", import.meta.url), "utf8");
const colors = Object.fromEntries(["red", "yellow", "green"].map(color =>
  [color, new RegExp(`--bf-rig-led-${color}:\\s*(#[0-9a-f]{6});`).exec(tokens)![1]])) as HudLensColors;

describe.each(["gen1", "gen2"] as const)("%s DSV and HUD details", generation => {
  it("keeps the same open bite facing the wearer with or without the diver", () => {
    const mouth = buildUnit(generation).dsv.getObjectByName("Mouthpiece")!;
    const box = new Box3().setFromObject(mouth);
    expect(box.getSize(new Vector3()).x).toBeGreaterThan(.06);
    expect(box.max.z).toBeLessThan(.092); // Entire bite behind the DSV axis.
    expect(mouth.children.every(child => child.userData.worn === undefined)).toBe(true);
    // From the wearer, both tabs must be closer than the flange around the open center.
    const hits = (x: number) => new Raycaster(new Vector3(x, .340, 0), new Vector3(0, 0, 1)).intersectObject(mouth);
    expect(hits(0)).toHaveLength(0);
    for (const side of [-1, 1]) {
      expect(hits(side * .025)[0].distance).toBeLessThan(hits(side * .015)[0].distance);
    }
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

  it("puts both unlit NERD lenses in front of the mask, facing the wearer", () => {
    const unit = buildUnit(generation, "cartridge", { ...defaultUnit, controller: "nerd2", display: "nerd2" });
    const wearer = diver();
    wearer.updateMatrixWorld(true);
    for (const [part, side] of [["controller", -1], ["hud", 1]] as const) {
      const display = unit[part];
      display.updateMatrixWorld(true);
      const ray = new Raycaster(new Vector3(side * .0375, .401, .25), new Vector3(0, 0, -1));
      const mask = ray.intersectObject(wearer)[0];
      expect(mask.object.name).toBe("Diver · lens");
      const back = ray.intersectObject(display)[0];
      ray.set(mask.point, new Vector3(0, 0, 1));
      const lens = ray.intersectObject(display)[0];
      const material = (lens.object as Mesh).material as MeshStandardMaterial;
      expect(material.name).toBe("Display glass");
      expect(material.userData.hudLens).toBeUndefined();
      expect(material.emissive.getHex()).toBe(0);
      expect(lens.distance).toBeGreaterThan(.01);
      expect(back.point.z - lens.point.z).toBeGreaterThan(.07);
      expect(display.getObjectByName("Display bracket")?.userData.detail).toBe("Display bracket");
      const buttons = display.children.filter(child => child.userData.motion?.id === part + "Button");
      expect(buttons).toHaveLength(2);
      for (const button of buttons) poseMotion(button, 1);
      expect(buttons[0].position.x * buttons[1].position.x).toBeLessThan(0);
    }
  });
});
