import { BufferGeometry, Float32BufferAttribute, Vector3 } from "three";
import type { Layer } from "./geometry";

type Quad = { corners: number[]; nail: boolean };
type Section = [x: number, y: number, z: number, radius: number];

// One closed control mesh. Catmull-Clark rounds the webs between fingers as
// well as the fingers themselves, without overlapping knuckles or end caps.
function subdivide(points: Vector3[], faces: Quad[]) {
  const vertices = points.map(() => new Vector3());
  const valence = points.map(() => 0);
  const edges = new Map<number, number>();
  const quads: Quad[] = [];
  for (const { corners, nail } of faces) {
    const center = new Vector3();
    for (const i of corners) center.add(points[i]);
    const middle = vertices.push(center.multiplyScalar(.25)) - 1;
    const sides = corners.map((i, j) => {
      const next = corners[(j + 1) % 4];
      vertices[i].add(center).add(points[next]);
      valence[i]++;
      const key = Math.min(i, next) * points.length + Math.max(i, next);
      let index = edges.get(key);
      if (index === undefined) {
        index = vertices.push(points[i].clone().add(points[next]).multiplyScalar(.25)) - 1;
        edges.set(key, index);
      }
      vertices[index].addScaledVector(center, .25);
      return index;
    });
    corners.forEach((i, j) => quads.push({ corners: [i, sides[j], middle, sides[(j + 3) % 4]], nail }));
  }
  valence.forEach((n, i) => {
    vertices[i].multiplyScalar(1 / (n * n)).addScaledVector(points[i], 1 - 2 / n);
  });
  return { points: vertices, faces: quads };
}

// Local axes run out through the back of the hand, along the forearm and
// across the palm from index to little finger. The origin is inside the seal.
function palm(pointing: boolean) {
  const points: Vector3[] = [], faces: Quad[] = [];
  const point = (x: number, y: number, z: number) => points.push(new Vector3(x, y, z)) - 1;
  function join(a: number[], b: number[], skipThumb = false, nailAt = -1) {
    a.forEach((v, i) => {
      if (skipThumb && (i === 8 || i === 9)) return;
      const j = (i + 1) % a.length;
      faces.push({ corners: [v, a[j], b[j], b[i]], nail: i === nailAt || j === nailAt });
    });
  }
  function close(ring: number[], center: number) {
    for (let i = 0; i < ring.length; i += 2) {
      faces.push({ corners: [ring[i], ring[i + 1], ring[(i + 2) % ring.length], center], nail: false });
    }
  }

  // The palm widens above the wrist. Its edges cup inward and the line
  // of knuckles falls away toward the shorter little finger.
  const rows = [
    [-5, 27, 23], [12, 27, 21], [24, 30, 21], [44, 35, 20],
    [65, 39, 18], [81, 42, 16], [96, 42, 12],
  ].map(([height, halfWidth, depth], row) => {
    const back: number[] = [], pad: number[] = [];
    const arch = Math.max(0, (height - 46) / 50);
    for (let j = 0; j <= 8; j++) {
      const t = (j - 4) / 4;
      const z = halfWidth * t;
      const y = height + arch * (1 - 8 * t * t - 4 * t);
      const x = arch * (2 - 8 * t * t);
      const thickness = depth * Math.sqrt(1 - .76 * t * t);
      const knuckle = j % 2 ? arch * 4 : 0;
      back.push(point(x + thickness + knuckle, y, z));
      const heel = row >= 2 && row <= 4 ? 10 * Math.exp(-8 * (t + .65) ** 2) : 0;
      pad.push(point(x - thickness - heel, y, z));
    }
    // Row 3 is open at the thumb root.
    const thumb = row === 3 ? -1 : point(row === 2 ? -7 : -6 * arch, height - 3 * arch, -halfWidth - 2);
    const outer = point(-7 * arch, height - 11 * arch, halfWidth + 2);
    return { back, pad, thumb, outer, loop: [...back.slice().reverse(), thumb, ...pad, outer] };
  });
  close(rows[0].loop.slice().reverse(), point(0, -5, 0));
  for (let i = 1; i < rows.length; i++) join(rows[i - 1].loop, rows[i].loop, i === 3 || i === 4);

  // Each digit starts from a shared eight-edge opening. The nail is a
  // patch of the same surface, so it follows the tip through every bend.
  function digit(base: number[], path: Section[], thumb = false) {
    const nail = thumb ? 2 : 0;
    let loop = base;
    const centers = path.map(([x, y, z]) => new Vector3(x, y, z));
    centers.forEach((center, i) => {
      // The thumb leaves the side of the palm before turning toward the
      // index finger. Align its first ring to the opening at the thumb base.
      const tangent = i === 0 && thumb ? new Vector3(-.4, .28, -1).normalize()
        : centers[Math.min(i + 1, path.length - 1)].clone().sub(centers[Math.max(0, i - 1)]).normalize();
      const dorsal = new Vector3(1, 0, 0).projectOnPlane(tangent).normalize();
      const side = new Vector3().crossVectors(tangent, dorsal);
      const r = path[i][3];
      const cuticle = i === path.length - 3, tip = i === path.length - 2;
      const ring = Array.from({ length: 8 }, (_, j) => {
        const angle = j * Math.PI / 4;
        const v = center.clone().addScaledVector(dorsal, r * Math.cos(angle))
          .addScaledVector(side, r * .95 * Math.sin(angle));
        if (j === nail && (cuticle || tip)) v.addScaledVector(tangent, tip ? 1.2 : -2);
        return point(v.x, v.y, v.z);
      });
      join(loop, ring, false, tip ? nail : -1);
      loop = ring;
    });
    close(loop, point(...centers.at(-1)!.toArray()));
  }

  const { back, pad, thumb, outer } = rows.at(-1)!;
  const webs = [thumb, point(-1, 98, -21), point(1, 97, 0), point(-1, 93, 21), outer];
  // Root height, length beyond the web, radius and resting curl (radians).
  const curl = pointing ? [.18, 1.94, 2.16, 2.32] : [.49, .66, .8, .98];
  const fingers = [[95, 75, 10.6], [97, 82, 10.9], [94, 76, 10.2], [87, 61, 8.9]];
  fingers.forEach(([y, length, radius], i) => {
    const k = 2 * i;
    const base = [back[k + 1], back[k], webs[i], pad[k], pad[k + 1], pad[k + 2], webs[i + 1], back[k + 2]];
    const center = points[back[k + 1]].clone().lerp(points[pad[k + 1]], .5);
    center.y = y;
    let previous = 0;
    const path: Section[] = [];
    for (const [at, bend, scale] of [[.13, .18, 1.05], [.35, .22, .98], [.43, .32, 1.06],
      [.51, .62, .96], [.67, .71, .86], [.74, .83, .91], [.8, .98, .86], [.95, 1, .83], [1, 1, .49]]) {
      const distance = length * (at - previous);
      center.x -= distance * Math.sin(curl[i] * bend);
      center.y += distance * Math.cos(curl[i] * bend);
      center.z += distance * (i - 1.5) * .009;
      path.push([center.x, center.y, center.z, radius * scale]);
      previous = at;
    }
    digit(base, path);
  });

  const [lower, mid, upper] = rows.slice(2, 5);
  digit([mid.back[0], lower.back[0], lower.thumb, lower.pad[0], mid.pad[0], upper.pad[0], upper.thumb, upper.back[0]], [
    [-12, 46, -45, 16], [-20, 58, -51, 15], [-25, 68, -55, 13],
    [-28, 81, -56, 11.5], [-29, 88, -55, 12], [-30, 94, -54, 11],
    [-31, 108, -48, 10], [-31, 113, -46, 5],
  ], true);
  const first = subdivide(points, faces);
  // Bring the four corners of each nail in along the surface before the
  // final smoothing pass. All the neighbouring skin faces share these points.
  const count = first.points.map(() => 0);
  for (const face of first.faces) if (face.nail) for (const i of face.corners) count[i]++;
  for (const { nail, corners } of first.faces) {
    if (!nail) continue;
    corners.forEach((i, j) => {
      if (count[i] !== 1) return;
      const a = first.points[corners[(j + 1) % 4]], b = first.points[corners[(j + 3) % 4]];
      first.points[i].lerp(a.clone().lerp(b, .5), .68);
    });
  }
  return subdivide(first.points, first.faces);
}

export function hand(layer: Layer, sign: number, pose: "rest" | "point" = "rest") {
  const { points, faces } = palm(pose === "point");
  const skin: number[] = [], nails: number[] = [];
  for (const { corners: [a, b, c, d], nail } of faces) {
    const indices = nail ? nails : skin;
    if (sign > 0) indices.push(a, b, c, a, c, d);
    else indices.push(a, c, b, a, d, c);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(points.flatMap(p => [sign * p.x, p.y, p.z]), 3));
  geometry.setIndex([...skin, ...nails]);
  geometry.computeVertexNormals();
  const plate = new BufferGeometry();
  for (const name of ["position", "normal"]) {
    const v = geometry.getAttribute(name);
    const coords = nails.flatMap(i => [v.getX(i), v.getY(i), v.getZ(i)]);
    plate.setAttribute(name, new Float32BufferAttribute(coords, 3));
  }
  geometry.setIndex(skin);
  layer.add("skin", geometry);
  layer.add("nail", plate);
}
