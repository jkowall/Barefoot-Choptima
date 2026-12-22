import { Mesh, Raycaster, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Layer, sides } from "./geometry";
import { hand } from "./hand";

describe.each(sides)("hand on side %i", side => {
  const layer = new Layer();
  hand(layer, side);
  const model = layer.finish("Hand");

  it("joins the palm, fingers and nails into one closed surface", () => {
    // The two finishes are batched separately. Identify shared vertices by
    // position, then require a matching reversed edge for every triangle edge.
    const vertices = new Map<string, number>();
    const edges = new Set<string>();
    let triangles = 0;
    for (const mesh of model.children) {
      if (!(mesh instanceof Mesh)) throw new Error("Expected a hand mesh");
      const { index, attributes: { position } } = mesh.geometry;
      const ids = Array.from({ length: position.count }, (_, i) => {
        const key = new Vector3().fromBufferAttribute(position, i).toArray().join();
        if (!vertices.has(key)) vertices.set(key, vertices.size);
        return vertices.get(key)!;
      });
      for (let i = 0; i < index.count; i += 3) {
        triangles++;
        for (let j = 0; j < 3; j++) {
          const a = ids[index.getX(i + j)], b = ids[index.getX(i + (j + 1) % 3)];
          if (!edges.delete(b + "/" + a)) edges.add(a + "/" + b);
        }
      }
    }
    expect(edges.size).toBe(0);
    expect(vertices.size - triangles / 2).toBe(2);
  });

  it("places the thumb on the index side and curls four separate fingers toward the palm", () => {
    // Probe from the back of the hand. The thumb opposes the index finger
    // on the palm side, and the little finger curls farther than the index.
    const hit = (y: number, z: number) => new Raycaster(
      new Vector3(side * .1, y / 1000, z / 1000), new Vector3(-side, 0, 0),
    ).intersectObject(model);
    const thumb = hit(101, -51);
    expect(thumb.length).toBe(1);
    expect(side * thumb[0].point.x).toBeLessThan(-.015);
    expect(hit(101, 51).length).toBe(0);
    expect(hit(54, -32).length).toBe(1);
    const fingers = [-31, -10, 10, 32].map(z => hit(128, z));
    expect(fingers.map(ray => ray.length)).toEqual([1, 1, 1, 1]);
    for (const z of [-21, 0, 22]) expect(hit(128, z).length).toBe(0);
    expect(side * fingers[3][0].point.x).toBeLessThan(side * fingers[0][0].point.x);
  });
});
