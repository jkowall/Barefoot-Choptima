import { CanvasTexture, CylinderGeometry, LatheGeometry, Matrix4, Mesh, MeshStandardMaterial, SRGBColorSpace, Vector2, Vector3 } from "three";
import { stageProfile, type Stage } from "../config";
import type { Layer, Point } from "./geometry";
import { ferrule, firstStage, secondStage } from "./regulators";
import { boltSnap, tankBody, valve } from "./cylinder";
import { hipRing, shoulderRing } from "./placement";

// Physical shades for the label band and its lettering, from tokens.css (--bf-text and the seal finish).
const BAND = "#e9e2d2";
const INK = "#14120f";

// Hang the neck below the shoulder, then rake the base back toward the
// thigh. With sidemount the slings run in front of the side cylinder.
export function stagePlace(index: number, list: readonly Stage[], side = false) {
  const { diameter, length } = stageProfile(list[index]?.size ?? 40);
  const r = diameter * 500, h = length * 1000;
  const before = list.slice(0, index).reduce((sum, stage) => sum + stageProfile(stage.size).diameter * 1000 + 32, 0);
  const x = (side ? 265 : 250) + before + r, top = 6 - index * 12, z = side ? -7 : -52;
  const pose = new Matrix4().makeRotationZ(-.020).multiply(new Matrix4().makeRotationX(side ? .055 : .13))
    .setPosition(x, top, z);
  const at = (u: number, v: number, w: number): Point => new Vector3(u, v, w).applyMatrix4(pose).toArray();
  return { x, top, z, r, h, pose, at };
}

/**
 * The lettering on a stage's band: the diver's own text, drawn on a canvas and wrapped round the
 * band three times so a whole label faces every side. Undefined without a document (tests and workers), and
 * the band then stays plain.
 */
function lettering(text: string, r: number, y: number, pose: Matrix4): Mesh | undefined {
  if (typeof document === "undefined" || text === "") return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (context === null) return undefined;
  context.fillStyle = BAND;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = INK;
  context.font = "600 64px 'IBM Plex Sans', sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  for (const x of [171, 512, 853]) context.fillText(text, x, 68, 320);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const geometry = new CylinderGeometry(r + 1.2, r + 1.2, 80, 48, 1, true)
    .rotateY(-Math.PI / 3).translate(0, y, 0).applyMatrix4(pose).scale(.001, .001, .001);
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ map: texture, roughness: 0.7, metalness: 0 }));
  mesh.name = "Tanks · stage label";
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

type Placement = ReturnType<typeof stagePlace>;
const outgoing = 1.23, returning = .12;
const upperBand = .18, lowerBand = .65;

/** Raise the rubber over the hose runs. The rolled edges follow the same
 * contour, so each band still lies against the aluminum when the hose is hidden. */
function retainer(d: Layer, { r, h }: Placement, level: number, hoses: number[]) {
  const profile = [[0, -16], [2, -16], [3, -15], [3, 15], [2, 16], [0, 16]];
  const band = new LatheGeometry(profile.map(([lip, y]) => new Vector2(r + lip, y)), 96);
  const pos = band.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const a = Math.atan2(pos.getX(i), pos.getZ(i));
    const lift = Math.max(0, ...hoses.map(angle => 14 * Math.exp(-(((a - angle) * r / 16) ** 2))));
    const scale = 1 + lift / r;
    pos.setXYZ(i, pos.getX(i) * scale, pos.getY(i), pos.getZ(i) * scale);
  }
  band.computeVertexNormals();
  const y = -h * level;
  d.add("seal", band.translate(0, y, 0));
  d.box("webbing", [-r * .69, y, r * .73], [18, 40, 7], 2, 0, -.76);
}

function stageRegulator(d: Layer, outlet: Point, { r, h }: Placement) {
  const [, y, depth] = firstStage(d, outlet);
  const start = ferrule(d, [17, y, depth], [1, 0, 0]);
  const at = (angle: number, level: number, lift = 7): Point =>
    [(r + lift) * Math.sin(angle), -h * level, (r + lift) * Math.cos(angle)];
  const inlet = secondStage(d, at(returning, .45, 56), returning, Math.PI / 2);
  // Stow the hose under both bands, turn below the lower one and return
  // through it to the second stage. Leave the front of the label exposed.
  d.tube("seal", 6, [start, [64, y - 3, depth], [78, y - 21, depth - 6],
    at(outgoing, .06, 11), at(outgoing, .14), at(outgoing, .22), at(outgoing, .58),
    at(outgoing, .7), at(1.15, .754, 12), at(.95, .78, 21), at(.68, .79, 26),
    at(.40, .78, 21), at(.21, .754, 12), at(returning, .7), at(returning, .62),
    at(returning, .59, 20), at(returning, .56, 49), inlet], false, 104);
}

// The clamp carries the lower snap at the hip. The two wider rubber hose
// bands remain independent of the sling when regulators are hidden.
const clamp = -350;
function sling(d: Layer, r: number) {
  d.rod("webbing", [0, clamp - 11, 0], [0, clamp + 11, 0], r + 3, r + 3, 48);
  for (const dy of [-9, 9]) {
    d.rod("trim", [0, clamp + dy - 1, 0], [0, clamp + dy + 1, 0], r + 3.6, r + 3.6, 48);
  }
  d.box("alloy", [-r, clamp, 0], [12, 27, 39], 4);
  d.rod("chrome", [-r - 6, clamp, -19], [-r - 6, clamp, 19], 5);
  d.rod("steel", [-r - 6, clamp, 17], [-r - 6, clamp, 24], 6, 6, 6);
  d.rod("seal", [0, -3, 0], [0, 4, 0], 23);
  for (const offset of [-4, 4]) {
    d.tube("webbing", 3.6, [[-21, 2, offset], [-r * .72, -r * .17, offset],
      [-r - 4, -r * .67, offset], [-r - 10, -193, offset], [-r - 5, clamp, offset]], false, 36);
  }
  d.rod("trim", [-r - 9, -136, 0], [-r - 10, -239, 0], 8);
}

// Choose a seat on each D-ring, then run the leash back through the swivel
// eye. Extra bottles route behind the previous necks and clamp straps.
export function stageClips(place: Placement, index: number, side: boolean) {
  const { at, r, x, z } = place;
  const clip = (bow: Point[], seat: number, path: Point[]) => ({
    ring: bow[seat], tangent: new Vector3(...bow[seat + 1]).sub(new Vector3(...bow[seat - 1])), path,
  });
  const eyes: Point[] = [[276, 40, side ? -11 : -32], [231, 12, -47], [201, 21, -81]];
  const offset = index === 2 ? 21 : 0;
  const upper: Point[] = index ? [
    [x - 54, 21 + offset, z - 41], [355, 37 + offset, z - 66], [262, 9 + offset, -66],
  ] : [];
  const lower: Point[] = index ? [
    [x - r - 28, -349 - offset, z - 132], [308, -320 - offset, side ? -146 : -213],
  ] : [];
  return [
    clip(shoulderRing(false), 4 - index, [at(-21, 2, 0), ...upper, eyes[index]]),
    clip(hipRing, 3 - index, [at(-r - 5, clamp, 0), ...lower, [223 - index * 34, -309 - 19 * index, (side ? -91 : -121) + index * 9]]),
  ];
}

function attach(d: Layer, place: Placement, index: number, side: boolean) {
  for (const { ring, tangent, path } of stageClips(place, index, side)) {
    const eye = path[path.length - 1];
    boltSnap(d, ring, eye, tangent);
    const toward = new Vector3(...ring).sub(new Vector3(...eye)).normalize();
    const knot = (distance: number): Point => new Vector3(...eye).addScaledVector(toward, distance).toArray();
    d.tube("webbing", 4.2, [...path, knot(6)], false, 32);
    d.rod("trim", knot(-15), knot(-4), 6);
    for (const t of [-14, -10, -6]) d.rod("webbing", knot(t), knot(t + 2), 6.5);
  }
}

export function stages(d: Layer, list: readonly Stage[], withRegulators: boolean, side: boolean): Mesh[] {
  const labels: Mesh[] = [];
  list.forEach((stage, index) => {
    const place = stagePlace(index, list, side);
    const { r, h, pose } = place;
    d.transformBy(pose, () => {
      tankBody(d, 0, 0, 0, r, h, false);
      const outlet = valve(d, 0, 0, 0, 1);
      if (withRegulators) stageRegulator(d, outlet, place);
      retainer(d, place, upperBand, withRegulators ? [outgoing] : []);
      retainer(d, place, lowerBand, withRegulators ? [outgoing, returning] : []);
      sling(d, r);
      const y = -h * .3;
      d.rod("label", [0, y - 40, 0], [0, y + 40, 0], r + .8, r + .8, 48);
      // Lettering is a separate canvas mesh, outside the batched layer.
      const label = lettering(stage.label, r, y, pose);
      if (label) labels.push(label);
    });
    attach(d, place, index, side);
  });
  return labels;
}
