import { Box3, Mesh, Vector3, type Group, type BufferGeometry, type MeshStandardMaterial } from "three";
import { describe, expect, it } from "vitest";
import { bcdNames, changeLayout, initialRig, profile, type Cylinder, type Rig } from "../config";
import { bcd, diver, tanks } from "./index";

function checkGeometry(group: Group) {
  const box = new Box3().setFromObject(group);
  expect(box.isEmpty()).toBe(false);
  expect([...box.min.toArray(), ...box.max.toArray()].every(Number.isFinite)).toBe(true);
  for (const child of group.children) {
    expect(child).toBeInstanceOf(Mesh);
    if (child instanceof Mesh) expect(child.geometry.index.count).toBeGreaterThan(0);
  }
  return box;
}

describe("worn equipment geometry", () => {
  it("has separate diver and BCD layers and a distinct bladder for each style", () => {
    const body = checkGeometry(diver());
    expect(body.max.y).toBeGreaterThan(.34);
    const bladders = (Object.keys(bcdNames) as Rig["bcd"][]).map(style => {
      const layer = bcd({ ...initialRig, bcd: style });
      checkGeometry(layer);
      return new Box3().setFromObject(layer.getObjectByName("BCD · suit")!).min.toArray().join();
    });
    expect(new Set(bladders).size).toBe(bladders.length);
  });

  it("keeps blue twill on the standard Halcyon plate and narrows only the black wing for singles", () => {
    expect(bcd(initialRig).getObjectByName("BCD · carbon")).toBeUndefined();
    const widths = (["independent", "single"] as const).map(layout => {
      const layer = bcd({ ...changeLayout(initialRig, layout), bcd: "halcyon" });
      const plate = layer.getObjectByName("BCD · carbon") as Mesh<BufferGeometry, MeshStandardMaterial>;
      const wing = layer.getObjectByName("BCD · suit") as Mesh<BufferGeometry, MeshStandardMaterial>;
      const size = new Box3().setFromObject(plate).getSize(new Vector3());
      expect(size.x).toBeCloseTo(.3048, 4);
      expect(size.y).toBeCloseTo(.393, 4);
      expect(size.z).toBeGreaterThan(.025);
      expect(plate.material.color.getHexString()).toBe("265799");
      expect(plate.material.map).toBeTruthy();
      expect(wing.material.color.getHexString()).toBe("25221d");
      for (const key of ["position", "normal", "uv"]) {
        expect(plate.geometry.getAttribute(key).array.every(Number.isFinite)).toBe(true);
      }
      return new Box3().setFromObject(wing).getSize(new Vector3()).x;
    });
    expect(widths[0]).toBeGreaterThan(widths[1]);
  });

  it("scales cylinder bodies and preserves the diver's left and right across all layouts", () => {
    const profiles: Cylinder[] = [];
    for (const material of ["steel", "aluminum"] as const) {
      for (const size of [50, 80, 100] as const) profiles.push({ material, size });
    }
    for (const layout of ["single", "manifold", "independent", "sidemount"] as const) {
      const split = layout === "independent" || layout === "sidemount";
      for (const left of profiles) {
        for (const right of split ? profiles : [left]) {
          const layer = tanks({ ...changeLayout(initialRig, layout), left, right, matched: !split });
          const box = checkGeometry(layer);
          const shoulder = layout === "sidemount" ? .04 : .204;
          expect(box.min.y).toBeCloseTo(shoulder - Math.max(profile(left).length, profile(right).length), 4);
          expect(box.max.y).toBeCloseTo(shoulder + (layout === "manifold" ? .083 : .053), 2);
          if (left.material !== right.material) {
            const aluminum = new Box3().setFromObject(layer.getObjectByName("Tanks · brushed")!);
            expect(aluminum.min.x > 0).toBe(left.material === "aluminum");
            expect(aluminum.max.x < 0).toBe(right.material === "aluminum");
          }
        }
      }
    }
  });
});
