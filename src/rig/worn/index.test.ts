import { Box3, Mesh, Quaternion, Raycaster, TubeGeometry, Vector3, type Group, type BufferGeometry, type MeshStandardMaterial } from "three";
import { describe, expect, it, vi } from "vitest";
import { bcdNames, changeLayout, initialRig, profile, type Cylinder, type Rig } from "../config";
import { diverAngle, rigRotation } from "../framing";
import { Layer } from "./geometry";
import { bcd, diver, tanks } from "./index";
import { diluentPort } from "./placement";
import { secondStage } from "./regulators";
import { stageClips, stagePlace } from "./stages";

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

  it("faces the first stage toward the diver and meets the diluent feed across cylinder depths", () => {
    const large = { material: "aluminum", size: 100 } as const;
    for (const layout of ["single", "manifold", "independent", "sidemount"] as const) {
      const rig = changeLayout(initialRig, layout);
      const port = new Vector3(...diluentPort(rig.mount)).multiplyScalar(.001);
      const ray = new Raycaster(new Vector3(port.x, port.y, 0), new Vector3(0, 0, -1));
      for (const right of [rig.right, large]) {
        const matched = layout !== "independent" && layout !== "sidemount";
        const setup = { ...rig, left: matched ? right : rig.left, right, matched };
        const bare = ray.intersectObject(tanks({ ...setup, regulators: false }))[0];
        const fitted = ray.intersectObject(tanks(setup))[0];
        expect(fitted.point.z).toBeCloseTo(port.z, 5);
        expect(fitted.point.z).toBeGreaterThan(bare.point.z + .04);
      }
    }
  });

  it("keeps one neck loop and a seven-foot hose coiled on the diver's right, with no tank gauges", () => {
    // Inspect tube centerlines in mm before the layer batches them by finish.
    using capture = vi.spyOn(Layer.prototype, "add");
    for (const layout of ["single", "manifold", "independent", "sidemount"] as const) {
      capture.mockClear();
      const rig = { ...changeLayout(initialRig, layout), stages: [{ size: 80, label: "" }] } as const;
      const layer = tanks(rig);
      expect(layer.getObjectByName("Tanks · lens")).toBeUndefined();
      const tubes = capture.mock.calls.map(([, shape]) => shape).filter(shape => shape instanceof TubeGeometry);
      const necklace = tubes.filter(t => t.parameters.closed && t.parameters.path.getLength() > 500);
      expect(necklace).toHaveLength(1);
      const loop = new Box3().setFromPoints(necklace[0].parameters.path.getPoints(64));
      expect(loop.containsPoint(new Vector3(0, 250, -110))).toBe(true);
      const hoses = tubes.filter(t => t.parameters.path.getLength() > 1500);
      expect(hoses).toHaveLength(1);
      const hose = hoses[0].parameters.path;
      expect(Math.abs(hose.getLengths(1000)[1000] - 7 * 304.8)).toBeLessThan(1);
      // Count downward crossings of the right chest at mid-coil height.
      const path = hose.getSpacedPoints(200);
      const turns = path.filter((p, i) => i > 0 && p.z > 0 && p.x < 0 && path[i - 1].y > 120 && p.y <= 120);
      expect(turns).toHaveLength(3);
      expect(tanks({ ...rig, regulators: false }).getObjectByName("Tanks · stitching")).toBeUndefined();
    }
  });

  it("tucks the stage against the thigh while keeping the barrel clear of the body", () => {
    const body = diver();
    for (const side of [false, true]) for (const size of [40, 80] as const) {
      const { r, h, pose, at } = stagePlace(0, [{ size, label: "" }], side);
      const inverse = pose.clone().invert();
      let gap = Infinity;
      const p = new Vector3();
      for (const mesh of body.children as Mesh[]) {
        const positions = mesh.geometry.attributes.position;
        for (let i = 0; i < positions.count; i++) {
          p.fromBufferAttribute(positions, i).multiplyScalar(1000).applyMatrix4(inverse);
          if (p.y <= 0 && p.y >= -h) gap = Math.min(gap, Math.hypot(p.x, p.z) - r);
        }
      }
      expect(gap).toBeGreaterThan(5);
      expect(gap).toBeLessThan(95);
      expect(at(0, -h, 0)[2]).toBeLessThan(at(0, 0, 0)[2]);
    }
  });

  it("keeps both bands on the tilted cylinder with or without a regulator", () => {
    for (const size of [40, 80] as const) for (const regulators of [false, true]) {
      const stages = [{ size, label: "" }];
      const layer = tanks({ ...initialRig, stages, regulators });
      const { h, r, at, pose } = stagePlace(0, stages);
      for (const level of [.18, .65]) {
        const origin = new Vector3(...at(0, -h * level, r + 40)).multiplyScalar(.001);
        const ray = new Raycaster(origin, new Vector3(0, 0, -1).transformDirection(pose));
        const hit = ray.intersectObject(layer)[0];
        expect(hit.object.name).toBe("Tanks · seal");
        expect(hit.distance).toBeLessThan(.04);
      }
    }
  });

  it("seats each short snap on the shoulder and hip rings of the visible harness", () => {
    const stages = ([40, 80, 40] as const).map(size => ({ size, label: "" }));
    const barrel = tanks({ ...initialRig, stages, regulators: false });
    const hooks = barrel.getObjectByName("Tanks · chrome") as Mesh;
    for (const style of ["wing", "jacket"] as const) {
      const rings = bcd({ ...initialRig, bcd: style }).getObjectByName("BCD · chrome") as Mesh;
      const seats = new Set<string>();
      stages.forEach((_, i) => {
        const clips = stageClips(stagePlace(i, stages), i, false);
        expect(clips).toHaveLength(2);
        for (const { ring, path } of clips) {
          seats.add(ring.join());
          const eye = new Vector3(...path[path.length - 1]);
          const point = new Vector3(...ring);
          expect(eye.distanceTo(point)).toBeLessThan(90);
          if (i === 0) expect(eye.distanceTo(new Vector3(...path[0]))).toBeLessThan(75);
          // Both pieces of metal have to reach this seat in the finished meshes.
          const distance = (mesh: Mesh) => {
            const vertices = mesh.geometry.attributes.position, v = new Vector3();
            let nearest = Infinity;
            for (let n = 0; n < vertices.count; n++) {
              v.fromBufferAttribute(vertices, n).multiplyScalar(1000);
              nearest = Math.min(nearest, v.distanceTo(point));
            }
            return nearest;
          };
          expect(distance(rings)).toBeLessThan(6);
          expect(distance(hooks)).toBeLessThan(10);
        }
      });
      expect(seats.size).toBe(6);
    }
  });

  it("leaves openings in the metal grille over a recessed rubber diaphragm", () => {
    const layer = new Layer();
    secondStage(layer, [0, 0, 0], 0);
    const reg = layer.finish("Regulator");
    for (const x of [-.021, .021]) {
      const hit = (y: number) => new Raycaster(new Vector3(x, y, .05), new Vector3(0, 0, -1)).intersectObject(reg)[0];
      const vent = hit(-.0005), face = hit(.0035);
      expect(vent.object.name).toBe("Regulator · seal");
      expect(face.object.name).toBe("Regulator · alloy");
      expect(face.point.z - vent.point.z).toBeGreaterThan(.005);
    }
  });

  it("keeps the arm clear of the label, handwheel and first stage in each home view", () => {
    const body = diver();
    for (const pose of ["auto", "upright", "prone"] as const) {
      const rotation = new Quaternion().setFromEuler(rigRotation(true, true, pose));
      const towardEye = diverAngle(pose).normalize().applyQuaternion(rotation.invert());
      for (const side of [false, true]) for (const size of [40, 80] as const) {
        const { h, r, at } = stagePlace(0, [{ size, label: "" }], side);
        for (const point of [at(0, 33, 0), at(0, 54, 64), at(66, 33, 0), at(0, -.3 * h, r), at(-.6 * r, -.3 * h, .8 * r)]) {
          const origin = new Vector3(...point).multiplyScalar(.001);
          expect(new Raycaster(origin, towardEye).intersectObject(body)).toHaveLength(0);
        }
      }
    }
  });
});
