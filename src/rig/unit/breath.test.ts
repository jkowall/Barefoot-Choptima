import { Box3, Group, Matrix3, Mesh, Vector3, type Object3D } from "three";
import { describe, expect, it } from "vitest";
import { UNIT_GENERATIONS } from "../../checklists";
import { partIds } from "../parts";
import { atOnce } from "../turns";
import { breathe, swell } from "./breath";
import { buildUnit } from "./index";

const at = (generation: (typeof UNIT_GENERATIONS)[number], x: number, y: number, z: number) => swell(generation, new Vector3(x, y, z), new Vector3());
/** Halfway up the counterlungs. */
const CHEST = { gen1: .03, gen2: .1 } as const;

describe.each(UNIT_GENERATIONS)("the %s loop as it swells and draws in", (generation) => {
  it("moves the front of the bag most, the back less, and the canister and cylinder not at all", () => {
    const front = at(generation, 0, CHEST[generation], .07).z, back = at(generation, 0, CHEST[generation], -.08).z;
    expect(front).toBeGreaterThan(.03);
    expect(back).toBeLessThan(0);
    expect(-back).toBeLessThan(front / 2);
    for (const y of [-.3, -.2]) expect(at(generation, .05, y, .06).length(), String(y)).toBe(0);
    // The mouthpiece rides up on the hoses.
    expect(at(generation, 0, .4, .1).y).toBeGreaterThan(.03);
  });

  it("is one smooth field, so the cloth never folds and nothing on it comes loose", () => {
    const step = .0005, slope = new Matrix3();
    for (let x = -.2; x <= .2; x += .025) for (let y = -.2; y <= .45; y += .0125) for (let z = -.12; z <= .16; z += .02) {
      const here = at(generation, x, y, z);
      const [byX, byY, byZ] = [at(generation, x + step, y, z), at(generation, x, y + step, z), at(generation, x, y, z + step)]
        .map(moved => moved.sub(here).divideScalar(step));
      for (const way of [1, -1]) {
        slope.set(1 + way * byX.x, way * byY.x, way * byZ.x, way * byX.y, 1 + way * byY.y, way * byZ.y, way * byX.z, way * byY.z, 1 + way * byZ.z);
        expect(slope.determinant(), [x, y, z, way].join(" ")).toBeGreaterThan(.2);
      }
    }
  });

  it("bends the model both ways, and leaves no trace when the clip is over or cut short", () => {
    const unit = buildUnit(generation);
    const world = new Group().add(...partIds.map(id => unit[id]));
    world.position.set(.3, -.2, .1);
    world.updateMatrixWorld(true);
    const meshes: Mesh[] = [];
    world.traverse(node => { if (node instanceof Mesh) meshes.push(node); });
    const shapes = () => meshes.map(({ geometry, morphTargetInfluences }) => [geometry.morphAttributes, morphTargetInfluences]);
    const resting = shapes();
    const box = (node: Object3D) => new Box3().setFromObject(node, true);
    // The points on the front of the bag, over the counterlungs.
    const chest: [Mesh, number][] = [];
    const point = new Vector3();
    unit.bag.traverse(node => {
      if (!(node instanceof Mesh)) return;
      for (let i = 0; i < node.geometry.attributes.position.count; i++) {
        world.worldToLocal(node.localToWorld(node.getVertexPosition(i, point)));
        if (Math.abs(point.x) < .06 && Math.abs(point.y - CHEST[generation]) < .03 && point.z > .03) chest.push([node, i]);
      }
    });
    const front = () => chest.reduce((sum, [mesh, i]) => sum + mesh.localToWorld(mesh.getVertexPosition(i, point)).z, 0) / chest.length;
    const mouthpiece = () => box(unit.dsv).max.y;
    const rest = { front: front(), mouthpiece: mouthpiece(), bag: box(unit.bag), canister: box(unit.scrubber) };
    expect(chest.length).toBeGreaterThan(20);

    const cut = breathe(generation, world, partIds.map(id => unit[id]));
    cut.sample(1);
    for (let i = 0; i < meshes.length / 2; i++) cut.pieces.next();
    expect(shapes()).not.toEqual(resting);
    cut.remove();
    expect(shapes()).toEqual(resting);

    const breath = breathe(generation, world, partIds.map(id => unit[id]));
    atOnce(breath.pieces);
    expect(front()).toBe(rest.front);
    breath.sample(1);
    expect(front() - rest.front).toBeGreaterThan(.02);
    expect(mouthpiece() - rest.mouthpiece).toBeGreaterThan(.02);
    breath.sample(-1);
    expect(front() - rest.front).toBeLessThan(-.02);
    expect(mouthpiece() - rest.mouthpiece).toBeLessThan(-.02);
    expect(box(unit.scrubber).equals(rest.canister)).toBe(true);

    let disposed = 0;
    for (const { geometry } of meshes) geometry.addEventListener("dispose", () => { disposed += 1; });
    breath.remove();
    shapes().forEach(([attributes, influences], i) => {
      expect(attributes).toBe(resting[i][0]);
      expect(influences).toBe(resting[i][1]);
    });
    // The renderer keeps one set of targets for each geometry until the geometry is let go.
    expect(disposed).toBeGreaterThan(10);
    expect(box(unit.bag).equals(rest.bag)).toBe(true);
  });
});
