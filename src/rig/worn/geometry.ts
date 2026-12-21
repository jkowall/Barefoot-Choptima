import {
  BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, Float32BufferAttribute, LatheGeometry,
  Group, Matrix4, Mesh, MeshStandardMaterial,
  Quaternion, SphereGeometry, TubeGeometry, Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { carbonTwill, grain, hoseGrain, textile, turnedUV } from "../finishes";

// Physical shades from tokens.css. The model can be built without a DOM or WebGL context.
const skin = new Color(0xc2b8a6).offsetHSL(-0.052, 0.22, -0.15);
const finishes = {
  seal: [0x14120f, 0.68, 0.03],
  suit: [0x25221d, 0.78, 0.02],
  trim: [0x36322b, 0.74, 0.03],
  webbing: [0x1c1a16, 0.89, 0],
  stitching: [0x7d7566, 0.77, 0],
  chrome: [new Color(0xe9e2d2).offsetHSL(0, -.34, -.09), 0.23, 0.88],
  steel: [new Color(0xa39985).offsetHSL(0, -.10, -.04), 0.51, 0.64],
  brushed: [new Color(0xe9e2d2).offsetHSL(0, -.34, -.17), 0.48, 0.82],
  alloy: [new Color(0xa39985).offsetHSL(0, -.13, -.16), 0.38, 0.72],
  carbon: [0x265799, 0.29, 0.18], // --bf-rig-blue
  skin: [skin, 0.65, 0],
  nail: [skin.clone().lerp(new Color(0xe9e2d2), 0.3), 0.5, 0],
  label: [0xe9e2d2, 0.7, 0],
  lens: [new Color(0x14120f).lerp(new Color(0x5aa2ec), 0.035), 0.22, 0.38],
} as const;

export type Finish = keyof typeof finishes;
export type Point = [number, number, number];
export type Section = [...Point, number, number];
export const sides = [-1, 1] as const;
const up = new Vector3(0, 1, 0);
const vec = (p: Point) => new Vector3(...p);

/**
 * Draft in millimetres and bake each independent visibility layer in metres.
 * Batching the seams, valves and other small details by finish avoids a draw
 * call per primitive. The finished meshes own all their GPU resources.
 */
export class Layer {
  private readonly batches = new Map<Finish, BufferGeometry[]>();
  private transform?: Matrix4;

  /** Bake a complete fitting in its local coordinate frame, including its hose port. */
  transformBy<T>(matrix: Matrix4, draw: () => T): T {
    const previous = this.transform;
    this.transform = previous ? previous.clone().multiply(matrix) : matrix;
    try {
      return draw();
    } finally {
      this.transform = previous;
    }
  }

  /** Rotate a group of features together without moving the attachment point. */
  pitch(y: number, z: number, angle: number, draw: () => void) {
    this.transformBy(new Matrix4().makeTranslation(0, y, z)
      .multiply(new Matrix4().makeRotationX(angle)).multiply(new Matrix4().makeTranslation(0, -y, -z)), draw);
  }

  add(finish: Finish, geometry: BufferGeometry) {
    if (this.transform) geometry.applyMatrix4(this.transform);
    if (!geometry.index) {
      const count = geometry.getAttribute("position").count;
      geometry.setIndex(Array.from({ length: count }, (_, i) => i));
    }
    if (finish === "seal" || finish === "trim" || finish === "webbing" || finish === "suit") {
      const pitch = finish === "webbing" || finish === "suit" ? 48 : 24;
      const uv = geometry.attributes.uv;
      const repeat = (u: number, v: number) => {
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
      };
      if (geometry instanceof TubeGeometry) {
        const { path, radius } = geometry.parameters;
        repeat(path.getLength() / pitch, Math.max(1, Math.round(2 * Math.PI * radius / pitch)));
      } else if (geometry instanceof LatheGeometry) turnedUV(geometry, pitch);
      else if (geometry instanceof CylinderGeometry) {
        const { radiusTop, height } = geometry.parameters;
        repeat(Math.max(1, Math.round(2 * Math.PI * radiusTop / pitch)), height / pitch);
      } else if (geometry instanceof RoundedBoxGeometry) {
        const { width, height } = geometry.parameters;
        repeat(width / pitch, height / pitch);
      } else if (geometry.type === "ExtrudeGeometry") repeat(1 / pitch, 1 / pitch);
    } else if (!["steel", "brushed", "carbon", "alloy"].includes(finish)) geometry.deleteAttribute("uv");
    const batch = this.batches.get(finish);
    if (batch) batch.push(geometry);
    else this.batches.set(finish, [geometry]);
  }

  oval(finish: Finish, point: Point, radii: Point, pitch = 0, yaw = 0, roll = 0) {
    const sphere = new SphereGeometry(1, 20, 14);
    this.add(finish, sphere.scale(...radii).rotateX(pitch).rotateY(yaw).rotateZ(roll).translate(...point));
  }

  box(finish: Finish, center: Point, size: Point, radius = 2, pitch = 0, yaw = 0, roll = 0) {
    const box = new RoundedBoxGeometry(...size, 1, radius);
    this.add(finish, box.rotateX(pitch).rotateY(yaw).rotateZ(roll).translate(...center));
  }

  rod(finish: Finish, a: Point, b: Point, radius: number, end = radius, segments = 16) {
    const direction = vec(b).sub(vec(a));
    const cylinder = new CylinderGeometry(end, radius, direction.length(), segments);
    cylinder.applyQuaternion(new Quaternion().setFromUnitVectors(up, direction.normalize()));
    this.add(finish, cylinder.translate(...vec(a).lerp(vec(b), 0.5).toArray()));
  }

  tube(finish: Finish, radius: number, path: Point[], closed = false, segments = Math.max(8, path.length * 3)) {
    const curve = new CatmullRomCurve3(path.map(vec), closed);
    this.add(finish, new TubeGeometry(curve, segments, radius, 7, closed));
  }

  // A swept ellipse with a consistently oriented width axis. The returned surface
  // sampler lets piping follow the exact contour of the suit through each bend.
  loft(finish: Finish, rings: Section[], axis: Point = [1, 0, 0], steps = 18) {
    const curve = new CatmullRomCurve3(rings.map(([x, y, z]) => new Vector3(x, y, z)));
    const centers: Vector3[] = [], widths: Vector3[] = [], depths: Vector3[] = [];
    const positions: number[] = [], indices: number[] = [], uvs: number[] = [];
    const last = (rings.length - 1) * 2;
    const pitch = finish === "suit" || finish === "webbing" ? 48 : 24;
    // Duplicate the seam for texture wrapping. Use length along the curve
    // rather than the row index to keep the cloth density stable at joints.
    const stride = steps + 1, cap = (last + 1) * stride;
    let distance = 0;
    const circumference = Math.PI * rings.reduce((sum, row) => sum + row[3] + row[4], 0) / rings.length;
    const sample = (row: number, angle: number): Point =>
      centers[row].clone().addScaledVector(widths[row], Math.cos(angle))
        .addScaledVector(depths[row], Math.sin(angle)).toArray();
    for (let i = 0; i <= last; i++) {
      const n = i / last;
      const a = rings[Math.floor(i / 2)], b = rings[Math.ceil(i / 2)];
      const tangent = curve.getTangent(n);
      const width = vec(axis).projectOnPlane(tangent).normalize();
      centers.push(curve.getPoint(n));
      depths.push(tangent.cross(width).multiplyScalar((a[4] + b[4]) * 0.5));
      widths.push(width.multiplyScalar((a[3] + b[3]) * 0.5));
      if (i) distance += centers[i].distanceTo(centers[i - 1]);
      for (let j = 0; j <= steps; j++) {
        positions.push(...sample(i, Math.PI * 2 * j / steps));
        uvs.push(j / steps * Math.max(1, Math.round(circumference / pitch)), distance / pitch);
        if (j === steps) continue;
        const k = i * stride + j;
        if (i < last) indices.push(k, k + 1, k + stride, k + 1, k + 1 + stride, k + stride);
        if (i === 0) indices.push(cap, k + 1, k);
        if (i === last) indices.push(cap + 1, k, k + 1);
      }
    }
    positions.push(...centers[0].toArray(), ...centers[last].toArray());
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new Float32BufferAttribute([...uvs, 0, 0, 1, 1], 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const normals = geometry.getAttribute("normal");
    for (let j = 0; j < cap; j += stride) {
      const normal = new Vector3().fromBufferAttribute(normals, j)
        .add(new Vector3().fromBufferAttribute(normals, j + steps)).normalize();
      normals.setXYZ(j, ...normal.toArray());
      normals.setXYZ(j + steps, ...normal.toArray());
    }
    this.add(finish, geometry);
    return {
      seam: (angle: number, first: number, end: number, radius = 1.25, material: Finish = "trim") => {
        const path: Point[] = [];
        for (let i = first * 2; i <= end * 2; i++) path.push(sample(i, angle));
        this.tube(material, radius, path);
      },
      welt: (ring: number, radius: number, material: Finish) => {
        const path = Array.from({ length: 14 }, (_, j) => sample(2 * ring, Math.PI * j / 7));
        this.tube(material, radius, path, true);
      },
    };
  }

  finish(name: string): Group {
    const group = new Group();
    group.name = name;
    let rubber: ReturnType<typeof hoseGrain> | undefined;
    let satin: ReturnType<typeof grain> | undefined;
    for (const [key, batch] of this.batches) {
      const [color, roughness, metalness] = finishes[key];
      const geometry = mergeGeometries(batch).scale(0.001, 0.001, 0.001);
      const material = new MeshStandardMaterial({ color, roughness, metalness });
      if (key === "suit" || key === "webbing") {
        Object.assign(material, textile(key === "webbing"));
        material.roughnessMap = material.map;
        material.normalScale.setScalar(key === "suit" ? .65 : .88);
      } else if (key === "seal" || key === "trim") {
        material.bumpMap = material.roughnessMap = rubber ??= hoseGrain();
        material.bumpScale = key === "seal" ? .08 : .045;
      } else if (key === "alloy" || key === "steel") {
        material.roughnessMap = satin ??= grain(false);
        if (key === "steel") {
          material.bumpMap = satin;
          material.bumpScale = .022;
        }
      } else if (key === "carbon") {
        material.map = material.bumpMap = carbonTwill();
        material.bumpScale = .006;
      } else if (key === "brushed") {
        material.roughnessMap = material.bumpMap = grain(true);
        material.bumpScale = .01;
      }
      const mesh = new Mesh(geometry, material);
      mesh.name = name + " · " + key;
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      for (const item of batch) item.dispose();
    }
    this.batches.clear();
    return group;
  }
}
