import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { armorMaps, grain, hoseGrain, turnedUV, winding, wrapper } from "../finishes";

export type Point = [number, number, number];
export const X: Point = [1, 0, 0];
export const Y: Point = [0, 1, 0];
export const Z: Point = [0, 0, 1];
export const tau = 2 * Math.PI;
const up = new T.Vector3(...Y);

// The weave runs across the curved fabric, including the edges. A tiny tile of
// alternating raised strands keeps glancing highlights independent of screen size.
export function weave(repeatX = 62, repeatY = 28) {
  const n = 32;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; ++y) {
    for (let x = 0; x < n; ++x) {
      const vertical = ((x >> 3) + (y >> 3)) % 2 === 0;
      const slope = Math.sin(tau * (vertical ? x : y) / 8);
      data.set([128 + (vertical ? 65 * slope : 0), 128 + (vertical ? 0 : 65 * slope), 238, 255], (y * n + x) * 4);
    }
  }
  const texture = new T.DataTexture(data, n, n);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 4;
  texture.magFilter = T.LinearFilter;
  texture.minFilter = T.LinearMipMapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

// Neutral swatches from tokens.css. Bake color into the vertices to keep
// different shades of the same material in a single draw call.
const finishes = {
  armor: ["armor", 0x36322b], brushed: ["brushed", 0xe9e2d2],
  fabric: ["cloth", 0x25221d], webbing: ["cloth", 0x14120f],
  polymer: ["resin", 0x25221d], rubber: ["resin", 0x14120f], graphite: ["resin", 0x36322b],
  jacket: ["hose", 0x36322b], thread: ["matte", 0x7d7566],
  steel: ["metal", 0xc2b8a6], alloy: ["metal", 0xa39985],
  gasket: ["matte", 0x0c0b09], ceramic: ["matte", 0xf4eee2], trim: ["matte", 0xa39985],
  winding: ["winding", 0xf4eee2], wrap: ["wrap", 0xf4eee2], core: ["core", 0xf4eee2],
  glass: ["glass", 0x0c0b09],
  optic: ["glass", new T.Color(0x14120f).lerp(new T.Color(0x5aa2ec), .055).getHex()],
  clear: ["clear", 0xffffff],
  hudRed: ["hudRed", 0xffffff], hudYellow: ["hudYellow", 0xffffff], hudGreen: ["hudGreen", 0xffffff],
} as const;

export type HudLensColors = Record<"red" | "yellow" | "green", string>;

export function surfaces(gen2 = false, fabric?: string, lenses?: HudLensColors) {
  const finish = (roughness: number, metalness = 0) =>
    new T.MeshStandardMaterial({ vertexColors: true, roughness, metalness });
  const materials = {
    // Only the cartridge requests these batches. Scene teardown owns the maps.
    get winding() {
      const map = winding();
      return Object.assign(finish(.84), { map, bumpMap: map, bumpScale: .18 });
    },
    get wrap() {
      const map = wrapper();
      map.repeat.set(42, 1);
      return Object.assign(finish(.56), { map, bumpMap: map, bumpScale: .09 });
    },
    get core() { return Object.assign(finish(.34), { transparent: true, opacity: .88, color: new T.Color(.70, .76, .8) }); },
    armor: finish(.63, .05), brushed: finish(.53, .82), hose: finish(.55), cloth: finish(.84),
    resin: finish(.58, .05), metal: finish(.38, .73), matte: finish(.66), glass: finish(.11, .35),
    clear: finish(.16), hudRed: finish(.25), hudYellow: finish(.25), hudGreen: finish(.25),
  };
  Object.assign(materials.clear, { transparent: true, opacity: .22, depthWrite: false });
  for (const color of ["red", "yellow", "green"] as const) {
    const lens = materials[({ red: "hudRed", yellow: "hudYellow", green: "hudGreen" } as const)[color]];
    if (lenses) lens.color.set(lenses[color]);
    lens.name = "Display glass"; // Focus on the lens array, excluding its long cable.
    lens.userData.hudLens = color;
  }
  const { armor, brushed, resin, metal, glass, hose, cloth } = materials;
  cloth.normalMap = weave(1, 1);
  cloth.normalScale.setScalar(.72);
  armor.side = T.DoubleSide;
  brushed.roughnessMap = brushed.bumpMap = grain(true);
  brushed.bumpScale = .028;
  brushed.color.setRGB(.58, .64, .73);
  metal.roughnessMap = grain(false);
  hose.roughnessMap = hose.bumpMap = hoseGrain();
  hose.bumpScale = .09;
  resin.roughnessMap = resin.bumpMap = hose.bumpMap;
  resin.bumpScale = .045;
  if (gen2) {
    armor.color.setRGB(1.35, 1.62, 2.36);
    cloth.color.setRGB(.82, .94, 1.25);
    resin.color.setRGB(.78, .92, 1.22);
    hose.color.copy(resin.color);
    metal.color.setRGB(.78, .91, 1.10);
    glass.color.setRGB(.95, 1.24, 1.42);
  }
  if (fabric) {
    // The colored shell uses woven fabric in place of the black dot pattern.
    const pigment = new T.Color(fabric), base = new T.Color(finishes.armor[1]);
    armor.color.setRGB(pigment.r / base.r, pigment.g / base.g, pigment.b / base.b);
    // Submillimeter fibers filter together in the overview on a phone.
    armor.normalMap = weave(13, 13);
    armor.normalScale.setScalar(.68);
    armor.roughness = .84;
  } else Object.assign(armor, armorMaps());
  glass.name = "Display glass";
  return materials;
}

type Finish = keyof typeof finishes;

// Physical repeats in millimeters. Round the wrap direction to a whole
// number of tiles so an axial seam stays invisible as a hose bends.
function scaleUV(g: T.BufferGeometry, u: number, v: number) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
}

function tubeUV(g: T.TubeGeometry, pitch: number, radius = g.parameters.radius) {
  scaleUV(g, g.parameters.path.getLength() / pitch, Math.max(1, Math.round(tau * radius / pitch)));
}

export interface Motion {
  id: string;
  shift: Point;
  pivot: Point;
  rotation: Point;
}
const flexTargets = new WeakMap<T.Object3D, { mesh: T.Mesh; target: number }>();

/** Geometry is authored in millimeters in a common frame. Keep each moving
 * section's pivot in that frame so nested hinge motions compose naturally. */
export function poseMotion(group: T.Object3D, fraction: number) {
  if (group instanceof T.Mesh && group.morphTargetInfluences) {
    group.morphTargetInfluences[0] = fraction;
    return;
  }
  const { pivot, shift, rotation } = group.userData.motion as Motion;
  const anchor = new T.Vector3(...pivot).multiplyScalar(.001);
  group.rotation.set(rotation[0] * fraction, rotation[1] * fraction, rotation[2] * fraction);
  group.position.copy(anchor).applyQuaternion(group.quaternion).negate().add(anchor)
    .addScaledVector(new T.Vector3(...shift), .001 * fraction);
  const flex = flexTargets.get(group);
  if (flex?.mesh.morphTargetInfluences) flex.mesh.morphTargetInfluences[flex.target] = fraction;
}

// The rigid collars turn about the socket at the other end. Bend only the
// corrugated section between them. Both released ends can contribute sag.
export function flexHose(hose: T.Object3D) {
  const mesh = hose.getObjectByName("Bellows");
  if (!(mesh instanceof T.Mesh) || !mesh.parent?.parent) return;
  const lower = mesh.parent, upper = mesh.parent.parent;
  const { geometry } = mesh;
  const base = geometry.attributes.position;
  const { tubularSegments, radialSegments } = geometry.parameters;
  geometry.morphAttributes.position = [upper, lower].map((joint, target) => {
    flexTargets.set(joint, { mesh, target });
    const shape = base.clone();
    for (let i = 0; i < shape.count; i++) {
      const t = Math.floor(i / (radialSegments + 1)) / tubularSegments;
      const weight = Math.sin(Math.PI * t) ** 2 * (target ? t : 1 - t);
      shape.setY(i, base.getY(i) - .024 * weight);
      shape.setZ(i, base.getZ(i) + .015 * weight);
    }
    return shape;
  });
  mesh.updateMorphTargets();
}

// In the resting pose the loop and its displays tilt back around the two
// shoulder sockets. Counter-rotate only the part of each lead inside the bag.
export function tiltLoop(group: T.Group, angle: number) {
  const pivot = new T.Vector3(0, .173, .002);
  group.rotation.x = angle;
  for (const child of group.children) {
    if (child.name !== "Pocket lead") continue;
    child.rotation.x = -angle;
    child.position.copy(pivot).sub(pivot.clone().applyQuaternion(child.quaternion));
  }
  return pivot.clone().sub(pivot.applyQuaternion(group.quaternion));
}

/** Work in millimeters. Batch every finish within a pick target, retaining the
 * independently removable nodes even when they share a material. */
export class Piece {
  private batches = new Map<keyof ReturnType<typeof surfaces>, T.BufferGeometry[]>();
  private details = new Map<string, Piece>();
  private poses = new Map<boolean, Piece>();
  private motions = new Map<Motion, Piece>();
  private flexible: { id: string; geometry: T.BufferGeometry }[] = [];
  private bellows?: T.TubeGeometry;
  private internal?: Piece;

  // Fixed wiring stays in the bag as the upper lead tilts with the loop.
  // It still belongs to the display for picking, isolation and removal.
  pocketLead() {
    return this.internal ??= new Piece();
  }

  private finishGeometry<G extends T.BufferGeometry>(geometry: G, surface: "rubber" | "graphite" = "rubber") {
    const colors = new Float32Array(geometry.attributes.position.count * 3);
    const color = new T.Color(finishes[surface][1]);
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
    geometry.setAttribute("color", new T.BufferAttribute(colors, 3));
    return geometry.scale(.001, .001, .001);
  }

  // Bake the dark recesses into the same flexible skin as the raised ribs.
  // Texture spacing follows the section radius and length around each bend.
  corrugations(path: T.CatmullRomCurve3, folds: number, profile: number[]) {
    const sides = 24;
    const skin = new T.TubeGeometry(path, folds * profile.length, 1, sides);
    const { position, normal } = skin.attributes;
    const low = Math.min(...profile), high = Math.max(...profile);
    tubeUV(skin, 12, high);
    const v = new T.Vector3(), n = new T.Vector3(), rubber = new T.Color(finishes.rubber[1]);
    const colors = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; ++i) {
      const ring = Math.floor(i / (sides + 1));
      const radius = profile[ring % profile.length];
      v.fromBufferAttribute(position, i).addScaledVector(n.fromBufferAttribute(normal, i), radius - 1);
      position.setXYZ(i, v.x, v.y, v.z);
      const light = .32 + .86 * (radius - low) / (high - low);
      colors.set([rubber.r * light, rubber.g * light, rubber.b * light], 3 * i);
    }
    skin.setAttribute("color", new T.BufferAttribute(colors, 3));
    skin.computeVertexNormals();
    // Average the two copies of each vertex at the UV seam.
    for (let i = 0; i < position.count; i += sides + 1) {
      v.fromBufferAttribute(normal, i).add(n.fromBufferAttribute(normal, i + sides)).normalize();
      normal.setXYZ(i, v.x, v.y, v.z);
      normal.setXYZ(i + sides, v.x, v.y, v.z);
    }
    this.bellows = skin.scale(.001, .001, .001);
  }

  // Bend a cable or hose between two known routes without shifting its fixed end.
  cable(id: string, rest: Point[], extended: Point[], radius: number, surface: "rubber" | "graphite" = "rubber") {
    const tube = (route: Point[]) => {
      const curve = new T.CatmullRomCurve3(route.map(p => new T.Vector3(...p)));
      const skin = new T.TubeGeometry(curve, 44, radius, 9);
      if (surface === "graphite") tubeUV(skin, 12);
      return skin;
    };
    this.flex(id, tube(rest), tube(extended), surface);
  }

  flex(id: string, rest: T.BufferGeometry, extended: T.BufferGeometry, surface: "rubber" | "graphite") {
    const geometry = this.finishGeometry(rest, surface), target = extended.scale(.001, .001, .001);
    for (const name of ["position", "normal"] as const) geometry.morphAttributes[name] = [target.attributes[name]];
    this.flexible.push({ id, geometry });
  }

  motion(id: string, shift: Point, pivot: Point = [0, 0, 0], rotation: Point = [0, 0, 0]) {
    const piece = new Piece();
    this.motions.set({ id, shift, pivot, rotation }, piece);
    return piece;
  }

  // The wrist instrument and flexible tethers occupy different places when
  // worn. Keep both poses under the same removable target and share materials.
  pose(worn: boolean) {
    const pose = this.poses.get(worn) ?? new Piece();
    this.poses.set(worn, pose);
    return pose;
  }

  transform(matrix: T.Matrix4) {
    for (const batch of this.batches.values()) {
      for (const geometry of batch) geometry.applyMatrix4(matrix);
    }
    for (const [motion, child] of this.motions) {
      child.transform(matrix);
      const moved = new T.Vector3(...motion.pivot).add(new T.Vector3(...motion.shift)).applyMatrix4(matrix);
      const pivot = new T.Vector3(...motion.pivot).applyMatrix4(matrix);
      motion.pivot = pivot.toArray();
      motion.shift = moved.sub(pivot).toArray();
    }
  }

  detail(label: string) {
    const piece = new Piece();
    this.details.set(label, piece);
    return piece;
  }

  add(surface: Finish, geometry: T.BufferGeometry, [x, y, z]: Point, axis: Point = Y) {
    if (axis !== Y) geometry.applyQuaternion(new T.Quaternion().setFromUnitVectors(up, new T.Vector3(...axis).normalize()));
    geometry.translate(x, y, z);
    if (!geometry.index) geometry.setIndex(Array.from({ length: geometry.attributes.position.count }, (_, i) => i));
    const [key, hex] = finishes[surface];
    const color = new T.Color(hex);
    const colors = new Float32Array(geometry.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
    geometry.setAttribute("color", new T.BufferAttribute(colors, 3));
    if (key === "cloth") {
      if (geometry instanceof T.TubeGeometry) tubeUV(geometry, 5);
      if (geometry instanceof T.BoxGeometry) scaleUV(geometry, geometry.parameters.width / 5, geometry.parameters.height / 5);
    }
    if (key === "resin") {
      if (geometry instanceof T.TubeGeometry) tubeUV(geometry, 24);
      else if (geometry instanceof T.LatheGeometry) turnedUV(geometry, 24);
      else if (geometry instanceof T.BoxGeometry) scaleUV(geometry, geometry.parameters.width / 24, geometry.parameters.height / 24);
      else if (geometry instanceof T.ExtrudeGeometry) scaleUV(geometry, 1 / 24, 1 / 24);
    }
    if (key === "matte" || key === "glass") geometry.deleteAttribute("uv");
    const batch = this.batches.get(key) ?? [];
    batch.push(geometry);
    this.batches.set(key, batch);
  }

  box(surface: Finish, p: Point, [w, h, d]: Point, bevel = 0, roll = 0) {
    const g = bevel ? new RoundedBoxGeometry(w, h, d, 1, bevel) : new T.BoxGeometry(w, h, d);
    this.add(surface, g.rotateZ(roll), p);
  }

  // Each stitch rises slightly between punctures. Batch a row as one indexed
  // mesh so the thread can follow curved hems and move with a zipper lip.
  stitches(points: Point[], face: 1 | -1 = 1) {
    const path = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)));
    const count = Math.max(1, Math.round(path.getLength() / 4));
    const vertices: number[] = [], indices: number[] = [];
    for (let i = 0; i < count; ++i) {
      const start = path.getPointAt((i + .1) / count);
      const end = path.getPointAt((i + .9) / count);
      const normal = new T.Vector3(0, 0, face);
      const across = normal.cross(end.clone().sub(start)).normalize().multiplyScalar(.38);
      const k = vertices.length / 3;
      vertices.push(start.x, start.y, start.z - face * .24);
      for (const t of [.17, .83]) {
        const p = start.clone().lerp(end, t);
        vertices.push(p.x - across.x, p.y - across.y, p.z, p.x, p.y, p.z + face * .43,
          p.x + across.x, p.y + across.y, p.z);
      }
      vertices.push(end.x, end.y, end.z - face * .24);
      indices.push(k, k + 1, k + 2, k, k + 2, k + 3,
        k + 1, k + 4, k + 5, k + 1, k + 5, k + 2, k + 2, k + 5, k + 6, k + 2, k + 6, k + 3,
        k + 4, k + 7, k + 5, k + 5, k + 7, k + 6);
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    this.add("thread", g, [0, 0, 0]);
  }

  // Accumulate arc lengths over both axes, keeping a 48 mm tile at the
  // gussets and wrapped corners as well as on the flat center of the cover.
  panel(cols: number, rows: number, point: (u: number, v: number) => Point) {
    const g = new T.PlaneGeometry(1, 1, cols, rows);
    const { position, uv } = g.attributes;
    const previous = new T.Vector3(), here = new T.Vector3();
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        const n = i + j * (cols + 1), above = n - cols - 1;
        here.fromArray(point(i / cols, j / rows));
        position.setXYZ(n, here.x, here.y, here.z);
        const u = i ? uv.getX(n - 1) + previous.fromBufferAttribute(position, n - 1).distanceTo(here) / 48 : 0;
        const v = j ? uv.getY(above) - previous.fromBufferAttribute(position, above).distanceTo(here) / 48 : 0;
        uv.setXY(n, u, v);
      }
    }
    g.computeVertexNormals();
    this.add("armor", g, [0, 0, 0]);
  }

  cylinder(surface: Finish, p: Point, axis: Point, radius: number, length: number, n = 24) {
    this.add(surface, new T.CylinderGeometry(radius, radius, length, n), p, axis);
  }

  ring(surface: Finish, p: Point, axis: Point, radius: number, thickness: number, n = 32) {
    this.add(surface, new T.TorusGeometry(radius, thickness, 7, n).rotateX(-Math.PI / 2), p, axis);
  }

  // Revolve a profile specified as longitudinal station and radius.
  turn(surface: Finish, p: Point, axis: Point, profile: [number, number][], n = 40) {
    const stations = profile.map(([s, r]) => new T.Vector2(r, s));
    const g = new T.LatheGeometry(stations, n);
    if (surface === "webbing") turnedUV(g, 5);
    this.add(surface, g, p, axis);
  }

  hose(surface: Finish, points: Point[], radius: number) {
    const spline = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)));
    const g = new T.TubeGeometry(spline, points.length * 4, radius, 9);
    if (surface === "graphite") {
      tubeUV(g, 12);
      surface = "jacket";
    }
    this.add(surface, g, [0, 0, 0]);
  }

  build(materials: ReturnType<typeof surfaces>) {
    const group = new T.Group();
    if (this.bellows) {
      const mesh = new T.Mesh(this.bellows, materials.hose);
      mesh.name = "Bellows";
      group.add(mesh);
    }
    for (const { id, geometry } of this.flexible) {
      const mesh = new T.Mesh(geometry, materials.resin);
      mesh.userData.motion = { id };
      group.add(mesh);
    }
    for (const [key, batch] of this.batches) {
      const g = batch.length === 1 ? batch[0] : mergeGeometries(batch);
      g.scale(.001, .001, .001);
      group.add(new T.Mesh(g, materials[key]));
    }
    if (this.internal) {
      for (const node of [...this.internal.build(materials).children]) {
        node.name = "Pocket lead";
        group.add(node);
      }
    }
    for (const [worn, piece] of this.poses) {
      for (const child of [...piece.build(materials).children]) {
        child.userData.worn = worn;
        child.visible = !worn;
        group.add(child);
      }
    }
    for (const [label, piece] of this.details) {
      const child = piece.build(materials);
      child.name = child.userData.detail = label;
      group.add(child);
    }
    for (const [motion, piece] of this.motions) {
      const child = piece.build(materials);
      child.userData.motion = motion;
      group.add(child);
    }
    return group;
  }
}
