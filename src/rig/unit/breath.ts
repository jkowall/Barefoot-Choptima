import { Box3, BufferAttribute, Matrix3, Matrix4, Mesh, Vector3, type Object3D } from "three";
import type { UnitGeneration } from "../../checklists/types";

/** The counterlungs' height in the bag, in meters. Around it, and across the bag, the movement fades out. */
const lungs = { gen1: [-.1, .17], gen2: [.045, .165] } as const;
/** How far under the counterlungs the bag still moves with them. */
const skirt = .035;

const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/**
 * How far a point of the unit moves when the loop is full. One smooth field moves the bag and
 * everything on it: the valves, zippers and straps ride on the cloth, so nothing comes loose.
 * The amounts are illustrative. No pressure or volume is implied.
 */
export function swell(generation: UnitGeneration, { x, y, z }: Vector3, out: Vector3) {
  const [bottom, top] = lungs[generation];
  const height = smooth(bottom - skirt, bottom + .045, y) * (1 - smooth(top - .05, top + .02, y));
  const across = 1 - smooth(.12, .2, Math.abs(x));
  // The front bulges. The back lies against the diver, and moves less.
  const depth = Math.min(1, Math.max(-.45, (z + .01) / .07));
  // The hoses ride up from the shoulders and carry the mouthpiece.
  const rise = Math.min(.18, Math.max(0, y - top));
  return out.set(
    .11 * height * Math.min(.2, Math.max(-.2, x)),
    .24 * rise,
    .052 * height * across * depth + .06 * rise,
  );
}

/**
 * Lets the unit swell and draw in while a clip shows it. Each mesh takes the full swell as one more
 * morph target, so the graphics card does the work of every frame. Working the targets out comes in
 * `pieces`, one for each mesh. `remove` leaves no trace, whether or not all of them were done.
 */
export function breathe(generation: UnitGeneration, unit: Object3D, groups: readonly Object3D[]) {
  const undo: (() => void)[] = [];
  const targets: { mesh: Mesh; index: number }[] = [];
  let now = 0;
  const toUnit = new Matrix4(), rotation = new Matrix3(), inverse = new Matrix3(), slope = new Matrix3();
  const point = new Vector3(), moved = new Vector3(), near = new Vector3(), normal = new Vector3(), box = new Box3();
  const byX = new Vector3(), byY = new Vector3(), byZ = new Vector3();
  const still = lungs[generation][0] - skirt;
  const step = .001;
  unit.updateWorldMatrix(true, true);
  const base = unit.matrixWorld.clone().invert();
  function bend(mesh: Mesh) {
    const { geometry } = mesh;
    const { position, normal: normals } = geometry.attributes;
    toUnit.multiplyMatrices(base, mesh.matrixWorld);
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    if (box.copy(geometry.boundingBox!).applyMatrix4(toUnit).max.y <= still) return;
    rotation.setFromMatrix4(toUnit);
    inverse.copy(rotation).invert();
    const positions = new Float32Array(position.array), turned = new Float32Array(normals.array);
    let moves = false;
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(toUnit);
      swell(generation, point, moved);
      if (moved.lengthSq() < 1e-12) continue;
      moves = true;
      // The surface turns with the slope of the field, so the light shows the bulge.
      swell(generation, near.copy(point).setX(point.x + step), byX).sub(moved).divideScalar(step);
      swell(generation, near.copy(point).setY(point.y + step), byY).sub(moved).divideScalar(step);
      swell(generation, near.copy(point).setZ(point.z + step), byZ).sub(moved).divideScalar(step);
      slope.set(1 + byX.x, byY.x, byZ.x, byX.y, 1 + byY.y, byZ.y, byX.z, byY.z, 1 + byZ.z).invert().transpose();
      normal.fromBufferAttribute(normals, i).applyMatrix3(rotation).applyMatrix3(slope).applyMatrix3(inverse).normalize().toArray(turned, 3 * i);
      moved.applyMatrix3(inverse);
      positions[3 * i] += moved.x;
      positions[3 * i + 1] += moved.y;
      positions[3 * i + 2] += moved.z;
    }
    if (!moves) return;
    const { morphAttributes } = geometry, influences = mesh.morphTargetInfluences;
    const index = influences?.length ?? 0;
    geometry.morphAttributes = {
      position: [...morphAttributes.position ?? [], new BufferAttribute(positions, 3)],
      // The hoses bend by position alone. Every target needs a normal once one has it.
      normal: [...morphAttributes.normal ?? morphAttributes.position?.map(() => normals) ?? [], new BufferAttribute(turned, 3)],
    };
    mesh.morphTargetInfluences = [...influences ?? [], now];
    targets.push({ mesh, index });
    undo.push(() => {
      geometry.morphAttributes = morphAttributes;
      mesh.morphTargetInfluences = influences;
      // The graphics card's copy of the targets goes too. What stays is sent again with the next picture.
      geometry.dispose();
    });
  }
  const meshes: Mesh[] = [];
  for (const group of groups) group.traverse(node => { if (node instanceof Mesh) meshes.push(node); });
  function* pieces() {
    for (const mesh of meshes) {
      bend(mesh);
      yield;
    }
  }
  return {
    pieces: pieces(),
    /** From 1, swollen, through 0, at rest, to -1, drawn in. */
    sample(amount: number) {
      now = amount;
      for (const { mesh, index } of targets) mesh.morphTargetInfluences![index] = amount;
    },
    remove() { for (const restore of undo) restore(); },
  };
}
