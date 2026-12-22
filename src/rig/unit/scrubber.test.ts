import { Box3, Mesh, Raycaster, Vector3, type Object3D } from "three";
import { describe, expect, it } from "vitest";
import { fit, focusAngle, projectedBounds } from "../framing";
import { cueFor } from "../guide";
import { bindClip, playback } from "../playback";
import { buildUnit } from "./index";

function profile(part: Object3D, y: number) {
  const result: { x: number; r: number }[] = [];
  const point = new Vector3();
  part.updateWorldMatrix(true, true);
  part.traverse(mesh => {
    if (!(mesh instanceof Mesh)) return;
    const vertices = mesh.geometry.attributes.position;
    for (let i = 0; i < vertices.count; i++) {
      point.fromBufferAttribute(vertices, i).applyMatrix4(mesh.matrixWorld).multiplyScalar(1000);
      result.push({ x: point.x, r: Math.hypot(point.y - y, point.z) });
    }
  });
  return result;
}

describe.each(["cartridge", "granular"] as const)("%s retainer", media => {
  it.each(["gen1", "gen2"] as const)("shows the hollow %s premix tip just beyond the threaded center tube", generation => {
    const { head, scrubber, lid } = buildUnit(generation, media);
    const tube = head.getObjectByName("Premix tube")!;
    const y = generation === "gen1" ? -218 : -65;
    const points = profile(tube, y);
    const tip = Math.min(...points.map(v => v.x));
    // Sight along the steel rim itself, independent of the nut's orientation.
    const rim = new Raycaster(new Vector3(-.2, y / 1000, .0067), new Vector3(1, 0, 0));
    const end = rim.intersectObject(scrubber)[0].point.x * 1000;
    expect(end - tip).toBeCloseTo(6);
    const nut = scrubber.getObjectByName("Bore plug nut")!;
    expect(tip).toBeLessThan(new Box3().setFromObject(nut).min.x * 1000);
    const alongShaft = new Raycaster(new Vector3(0, y / 1000, .0055), new Vector3(-1, 0, 0));
    expect(alongShaft.intersectObject(nut)).toHaveLength(0);
    expect(tip).toBeGreaterThan(alongShaft.intersectObject(lid)[0].point.x * 1000);
    expect(points.some(v => v.x > 140)).toBe(true);
    // The shaft clears the steel bore. Only the captive O-ring projects beyond it.
    expect(points.every(v => v.x >= 102 || v.r < 6)).toBe(true);
    expect(points.some(v => v.x > 102 && v.r > 7)).toBe(true);
    const axis = new Raycaster(new Vector3(-.2, y / 1000, 0), new Vector3(1, 0, 0));
    expect(axis.intersectObject(tube)).toHaveLength(0);
  });

  it("has six broad flats, shallow recesses and continuous wall normals up to the bevel", () => {
    const { scrubber } = buildUnit("gen2", media);
    const nut = scrubber.getObjectByName("Bore plug nut")!;
    const normals = new Map<string, Vector3>();
    const wall: Vector3[] = [];
    let beveled = false;
    nut.traverse(mesh => {
      if (!(mesh instanceof Mesh)) return;
      const { position, normal } = mesh.geometry.attributes;
      for (let i = 0; i < position.count; i++) {
        const point = new Vector3().fromBufferAttribute(position, i).multiplyScalar(1000);
        point.y += 65;
        if (Math.hypot(point.y, point.z) < 16) continue;
        const n = new Vector3().fromBufferAttribute(normal, i);
        if (Math.abs(n.x) > .001) {
          if (Math.abs(n.x) < .99) beveled = true;
          continue;
        }
        const key = point.toArray().map(v => v.toFixed(4)).join(",");
        const previous = normals.get(key);
        if (previous) expect(n.distanceTo(previous)).toBeLessThan(1e-5);
        else {
          normals.set(key, n);
          wall.push(point);
        }
      }
    });
    expect(beveled).toBe(true);
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      const radial = new Vector3(0, Math.cos(a), Math.sin(a));
      const across = new Vector3(0, -Math.sin(a), Math.cos(a));
      const end = wall.filter(p => p.dot(radial) > 25.34).map(p => p.dot(across));
      expect(Math.max(...end) - Math.min(...end)).toBeCloseTo(7.66, 2);
    }
    const valley = Math.min(...wall.map(p => Math.hypot(p.y, p.z)));
    expect(valley).toBeGreaterThan(20);
    expect(valley).toBeLessThan(22);
  });

  it("keeps the entire bench in frame and the knob at least a quarter of the height throughout", () => {
    const { scrubber } = buildUnit("gen2", media);
    const nut = scrubber.getObjectByName("Bore plug nut")!;
    const cue = cueFor("bore-plug", media, true, "gen2")!;
    const selection = { part: "scrubber", detail: nut.name } as const;
    const sample = bindClip(cue, new Map([[nut, selection]]), []);
    const direction = focusAngle(selection, "bore-plug");
    const bounds = new Box3();
    playback(sample, () => {}, false, 0, 0, cue).measure(() => bounds.union(projectedBounds(scrubber, direction)));
    const up = new Vector3(0, 1, 0).projectOnPlane(direction).normalize();
    const point = new Vector3();
    let minHeight = Infinity;
    for (let percent = 0; percent <= 100; percent++) {
      sample(percent / 100);
      const frame = projectedBounds(scrubber, direction);
      expect(bounds.containsBox(frame)).toBe(true);
      // Measure the silhouette itself, since a rotated bounding box overstates its height.
      let top = -Infinity, bottom = Infinity;
      nut.traverse(mesh => {
        if (!(mesh instanceof Mesh)) return;
        const vertices = mesh.geometry.attributes.position;
        for (let i = 0; i < vertices.count; i++) {
          const v = point.fromBufferAttribute(vertices, i).applyMatrix4(mesh.matrixWorld).dot(up);
          top = Math.max(top, v);
          bottom = Math.min(bottom, v);
        }
      });
      minHeight = Math.min(minHeight, top - bottom);
    }
    for (const [w, h] of [[560, 440], [360, 300]]) {
      const { zoom } = fit(bounds, direction, w / h, .93);
      expect(minHeight * zoom / 2).toBeGreaterThanOrEqual(.25);
    }
  });

  it.each(["gen1", "gen2"] as const)("presents the taper, aligns, threads and clears the seated %s lid", generation => {
    const { scrubber, lid } = buildUnit(generation, media);
    const nut = scrubber.getObjectByName("Bore plug nut")!;
    const cue = cueFor("bore-plug", media, true, generation)!;
    const sample = bindClip(cue, new Map([[nut, { part: "scrubber", detail: nut.name }]]), []);
    const y = generation === "gen1" ? -218 : -65;
    const box = () => new Box3().setFromObject(nut, true);
    const rest = box();
    sample(0);
    const start = box();
    const pivot = rest.getCenter(new Vector3());
    const offset = nut.localToWorld(pivot.clone()).sub(pivot);
    expect(offset.x).toBeCloseTo(-.086, 7);
    expect(offset.z).toBeCloseTo(-.008, 7);
    const taper = new Vector3(media === "cartridge" ? 1 : -1, 0, 0).applyQuaternion(nut.quaternion);
    const eye = focusAngle({ part: "scrubber" }, "bore-plug").normalize();
    expect(taper.dot(eye)).toBeGreaterThan(.55);
    expect(taper.dot(eye)).toBeLessThan(.7);
    expect(start.max.x).toBeLessThan(-.165);
    expect(Math.abs(nut.rotation.y)).toBeGreaterThan(.2);
    // The whole tilted knob stays in front of the tube tip until coaxial.
    for (let percent = 0; percent <= 55; percent++) {
      sample(percent / 100);
      expect(box().max.x).toBeLessThan(-.122);
    }
    const aligned = box();
    sample(.8);
    expect(box().min.x).toBeGreaterThan(aligned.min.x);
    expect(box().min.x).toBeLessThan(rest.min.x);
    expect(Math.abs(nut.rotation.x)).toBeGreaterThan(.2);
    // Once aligned the knob stays between the shaft and the canister rim.
    for (let percent = 55; percent <= 100; percent++) {
      sample(percent / 100);
      const radii = profile(nut, y).map(v => v.r);
      expect(Math.min(...radii)).toBeGreaterThan(8);
      expect(Math.max(...radii)).toBeLessThan(63);
    }
    expect(box()).toEqual(rest);
    expect(nut.position.toArray()).toEqual([0, 0, 0]);
    expect(nut.quaternion.toArray()).toEqual([0, 0, 0, 1]);

    // The plug narrows towards the tip. Its opposite face is a larger
    // collar with a recess for the wave spring.
    const points = profile(nut, y);
    const radiusAt = (x: number) => Math.max(...points.filter(v => Math.abs(v.x - x) < .01).map(v => v.r));
    const left = rest.min.x * 1000, right = rest.max.x * 1000;
    const eac = media === "cartridge";
    expect(radiusAt(eac ? right : left)).toBeCloseTo(10.2);
    expect(radiusAt(eac ? right - 4.1 : left + 4.1)).toBeCloseTo(12);
    expect(radiusAt(eac ? left : right)).toBeCloseTo(14);
    const grip = Math.max(...points.map(v => v.r));
    expect(grip).toBeGreaterThan(24);
    expect(grip).toBeLessThan(27);

    // Probe the actual trap along the axis, including the changing slope
    // beyond the narrow neck. Its inner face must stay outside the nut.
    const trap = lid.getObjectByName("Water trap")!;
    lid.updateMatrixWorld();
    for (let r = 8.5; r < grip; r += .5) {
      const ray = new Raycaster(new Vector3(0, y / 1000, r / 1000), new Vector3(-1, 0, 0));
      const hit = ray.intersectObject(trap)[0];
      expect(hit).toBeDefined();
      const nearest = Math.min(...points.filter(v => v.r >= r - .5).map(v => v.x));
      expect(nearest).toBeGreaterThan(hit.point.x * 1000);
    }

    if (eac) {
      const roll = profile(scrubber.getObjectByName("Absorbent cartridge")!, y);
      expect(Math.min(...roll.map(v => v.r))).toBeCloseTo(12.2);
      expect(Math.min(...roll.map(v => v.x))).toBeCloseTo(-101);
      expect(right).toBeGreaterThan(-101);
      expect(points.every(v => v.x < -100.99 || v.r < 12.2)).toBe(true);
    } else {
      const wave = profile(scrubber.getObjectByName("Wave spring")!, y);
      expect(wave.every(v => v.r > 8 && v.r < 12.6)).toBe(true);
      expect(Math.min(...wave.map(v => v.x))).toBeCloseTo(right - 3);
      expect(Math.max(...wave.map(v => v.x))).toBeCloseTo(-98.5);
      const plate = profile(scrubber.getObjectByName("Top plate")!, y);
      expect(plate.every(v => v.r > 8 && v.x > -111)).toBe(true);
      const bail = plate.filter(v => v.x < -99);
      expect(bail.length).toBeGreaterThan(0);
      expect(bail.every(v => v.r > grip)).toBe(true);
    }
    let triangles = 0;
    scrubber.traverse(mesh => {
      if (mesh instanceof Mesh) triangles += mesh.geometry.index.count / 3;
    });
    expect(triangles).toBeLessThan(25000);
  });
});
