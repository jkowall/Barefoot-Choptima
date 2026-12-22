import { DataTexture, LatheGeometry, Mesh, Vector2, Vector3, type MeshStandardMaterial, type TubeGeometry } from "three";
import { describe, expect, it } from "vitest";
import { grain, turnedUV } from "./finishes";
import { initialRig } from "./config";
import { bcd, diver, tanks } from "./worn";
import { buildUnit } from "./unit";
import { Piece, surfaces } from "./unit/geometry";

describe("equipment surfaces", () => {
  it("keeps the same grain scale on a short cylinder lip and a long wall", () => {
    const surface = new LatheGeometry([new Vector2(79, 0), new Vector2(82, 4), new Vector2(82, 504)]);
    turnedUV(surface, 50);
    const uv = surface.attributes.uv;
    expect(uv.getY(1)).toBeCloseTo(.1);
    expect(uv.getY(2)).toBeCloseTo(10.1);
    expect(uv.getX(uv.count - 1) % 1).toBe(0);
  });

  it("retains texture coordinates after batching and gives the suit and harness different weaves", () => {
    const rig = { ...initialRig, stages: [{ size: 80, label: "" }] } as const;
    const worn = { diver: diver(), tanks: tanks(rig), bcd: bcd(rig) };
    for (const layer of Object.values(worn)) {
      for (const mesh of layer.children as Mesh[]) {
        const material = mesh.material as MeshStandardMaterial;
        if (!material.map && !material.bumpMap && !material.roughnessMap && !material.normalMap) continue;
        const { uv, position } = mesh.geometry.attributes;
        expect(uv.count).toBe(position.count);
        expect(uv.array.every(Number.isFinite)).toBe(true);
      }
    }
    const finish = (name: string) => (worn.diver.getObjectByName("Diver · " + name) as Mesh).material as MeshStandardMaterial;
    expect(finish("suit").normalMap).toBeTruthy();
    expect(finish("webbing").normalMap).toBeTruthy();
    const suit = finish("suit").map, webbing = finish("webbing").map;
    if (!(suit instanceof DataTexture && webbing instanceof DataTexture)) throw new Error("Missing fabric textures");
    expect(suit.image.data).not.toEqual(webbing.image.data);
    expect(finish("seal").bumpMap).toBeTruthy();
  });

  it("keeps fine aluminum relief directional and repeatable between scenes", () => {
    const { data, width, height } = grain(true).image;
    const copy = grain(true).image.data;
    if (!data || !copy) throw new Error("Missing metal texture pixels");
    expect(data.every((v, i) => v === copy[i])).toBe(true);
    let along = 0, across = 0;
    for (let row = 1; row < height; row++) {
      for (let x = 1; x < width; x++) {
        const i = 4 * (row * width + x);
        along += Math.abs(data[i] - data[i - 4]);
        across += Math.abs(data[i] - data[i - 4 * width]);
      }
    }
    expect(across).toBeGreaterThan(along * 1.5);
  });

  it("measures the shell texture along a sloped panel and attaches the stitch to its flap", () => {
    const piece = new Piece();
    const flap = piece.motion("cover", [0, 0, 0]);
    flap.panel(4, 2, (u, v) => [96 * u, -28.8 * v, 38.4 * v]);
    flap.stitches([[0, 0, 0], [96, 0, 0]]);
    const materials = surfaces();
    const [cover] = piece.build(materials).children;
    const [panel, seam] = cover.children as Mesh[];
    const uv = panel.geometry.attributes.uv;
    expect(uv.getX(uv.count - 1)).toBeCloseTo(2);
    expect(uv.getY(uv.count - 1)).toBeCloseTo(-1);
    expect(seam.material).toBe(materials.matte);
    expect(seam.parent?.userData.motion.id).toBe("cover");
    expect(seam.userData.detail).toBeUndefined();
    expect(seam.geometry.attributes.position.array.every(Number.isFinite)).toBe(true);
  });

  it.each(["gen1", "gen2"] as const)("keeps the %s hose texture continuous around both flexible skins", generation => {
    const { loopHoses } = buildUnit(generation);
    const hoses = loopHoses.children.map(part => part.getObjectByName("Bellows") as Mesh<TubeGeometry, MeshStandardMaterial>);
    expect(hoses).toHaveLength(2);
    expect(hoses[0].material).toBe(hoses[1].material);
    expect(hoses[0].material.bumpMap).toBeTruthy();
    for (const { geometry } of hoses) {
      const { normal, uv, color } = geometry.attributes;
      const sides = geometry.parameters.radialSegments;
      const a = new Vector3(), b = new Vector3();
      let largestGap = 0;
      for (let i = 0; i < normal.count; i += sides + 1) {
        largestGap = Math.max(largestGap, a.fromBufferAttribute(normal, i).distanceTo(b.fromBufferAttribute(normal, i + sides)));
      }
      expect(largestGap).toBeLessThan(1e-5);
      expect(uv.getY(sides) % 1).toBe(0);
      expect(color.getX(0)).not.toEqual(color.getX(sides + 1));
    }
  });
});
