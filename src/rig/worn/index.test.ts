import { Box3, Mesh, Vector3, type Group, type BufferGeometry, type MeshStandardMaterial } from "three";
import { describe, expect, it } from "vitest";
import { bcdNames, changeLayout, initialRig, profile, type Cylinder, type Rig } from "../config";
import { bcd, diver, tanks } from "./index";
import { stagePlace } from "./stages";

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
          // Bodies and valves alone: the regulators have their own test below.
          const layer = tanks({ ...changeLayout(initialRig, layout), left, right, matched: !split, regulators: false });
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

  it("draws regulators on every back-gas layout unless turned off, and each stage on the diver's left", () => {
    for (const layout of ["single", "manifold", "independent", "sidemount"] as const) {
      const rig = changeLayout(initialRig, layout);
      const withRegulators = new Box3().setFromObject(tanks(rig));
      const without = new Box3().setFromObject(tanks({ ...rig, regulators: false }));
      // The regulators reach past the bare cylinders and valves.
      expect(withRegulators.containsBox(without)).toBe(true);
      expect(withRegulators.equals(without)).toBe(false);
    }
    const bare = new Box3().setFromObject(tanks(initialRig));
    const staged = checkGeometry(tanks({ ...initialRig, stages: [{ size: 40, label: "EAN50" }, { size: 80, label: "21/35" }] }));
    // Stages hang on the diver's left, which is +x in the model.
    expect(staged.max.x).toBeGreaterThan(bare.max.x + 0.1);
    expect(staged.min.x).toBeCloseTo(bare.min.x, 3);
  });

  it("keeps every pair of neighboring stages apart, whatever the mix of sizes", () => {
    const sizes = [40, 80] as const;
    for (const a of sizes) for (const b of sizes) for (const c of sizes) {
      const list = [a, b, c].map((size) => ({ size, label: "" }));
      for (let index = 1; index < list.length; index += 1) {
        const inside = stagePlace(index - 1, list), outside = stagePlace(index, list);
        expect(Math.hypot(outside.x - inside.x, outside.z - inside.z)).toBeGreaterThan(inside.r + outside.r);
      }
    }
  });
});
