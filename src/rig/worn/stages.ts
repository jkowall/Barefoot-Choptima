import { CanvasTexture, CylinderGeometry, Mesh, MeshStandardMaterial, SRGBColorSpace } from "three";
import { stageProfile, type Stage } from "../config";
import type { Layer, Point } from "./geometry";
import { regulator } from "./regulators";
import { tankBody, valve } from "./tanks";

// Physical shades for the label band and its lettering, from tokens.css (--bf-text and the seal finish).
const BAND = "#e9e2d2";
const INK = "#14120f";

/** Clearance between neighboring stages (mm), wide enough for the gauge hose that runs down each one's outer side. */
export const STAGE_GAP = 40;

/**
 * Where a stage hangs: on the diver's left, stacked outward from `inner` (mm), the valve at chest
 * height. Each stage starts past the full width of those inside it, so no two bodies meet whatever
 * the mix of sizes.
 */
export function stagePlace(index: number, list: readonly Stage[], inner = 262) {
  const { diameter, length } = stageProfile(list[index]?.size ?? 40);
  const r = diameter * 500, h = length * 1000;
  const before = list.slice(0, index).reduce((sum, stage) => sum + stageProfile(stage.size).diameter * 1000 + STAGE_GAP, 0);
  const x = inner + before + r;
  const top = 120;
  const z = -40 - index * 30;
  return { x, top, z, r, h };
}

/**
 * The lettering on a stage's band: the diver's own text, drawn on a canvas and wrapped round the
 * band three times so a whole label faces every side. Undefined without a document (tests and workers), and
 * the band then stays plain.
 */
function lettering(text: string, r: number, height: number, center: Point): Mesh | undefined {
  if (typeof document === "undefined" || text === "") return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (context === null) return undefined;
  context.fillStyle = BAND;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = INK;
  context.font = "600 64px 'IBM Plex Mono', monospace";
  context.textAlign = "center";
  context.textBaseline = "middle";
  for (const x of [171, 512, 853]) context.fillText(text, x, 68, 320);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const geometry = new CylinderGeometry(r + 1.2, r + 1.2, height, 48, 1, true).scale(0.001, 0.001, 0.001).translate(center[0] / 1000, center[1] / 1000, center[2] / 1000);
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ map: texture, roughness: 0.7, metalness: 0 }));
  mesh.name = "Tanks · stage label";
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/**
 * Slung bailout or stage cylinders: each body, its valve and regulator, the bolt snaps and
 * leashes at the neck and the base, and a plain label band. Returns the lettering meshes, which
 * carry their own texture and so sit outside the batched finishes.
 */
export function stages(d: Layer, list: readonly Stage[], withRegulators: boolean, inner?: number): Mesh[] {
  const labels: Mesh[] = [];
  list.forEach((stage, index) => {
    const { x, top, z, r, h } = stagePlace(index, list, inner);
    tankBody(d, x, top, z, r, h, false);
    valve(d, x, top, z, 1);
    if (withRegulators) {
      // A short hose to a second stage bungeed along the cylinder, and a gauge clipped at its base.
      regulator(d, {
        outlet: [x, top + 33, z - 39], direction: [0, 0, -1],
        secondVia: [[x + r * 0.4, top + 40, z + r + 20], [x + r * 0.5, top - h * 0.25, z + r + 18]],
        second: [x + r * 0.5, top - h * 0.38, z + r + 30],
        gaugeVia: [[x + r + 20, top - 60, z - 40], [x + r + 18, top - h * 0.7, z]],
        gauge: [x + r + 24, top - h * 0.78, z + 20],
      });
      d.rod("seal", [x, top - h * 0.18, z], [x, top - h * 0.18 + 10, z], r + 3, r + 3, 32);
    }
    // Neck and base clamps, each with a leash and a bolt snap toward the diver's D-rings.
    const clamps: [number, Point][] = [[top - 28, [210, 150, -30]], [top - h * 0.82, [205, -260, -60]]];
    for (const [level, ring] of clamps) {
      d.rod("webbing", [x, level - 10, z], [x, level + 10, z], r + 3, r + 3, 32);
      const clip: Point = [x - r - 8, level, z];
      d.rod("chrome", clip, [clip[0] - 30, level, z], 5);
      d.tube("webbing", 6, [clip, [(clip[0] + ring[0]) / 2, (level + ring[1]) / 2, (z + ring[2]) / 2], ring]);
      d.rod("chrome", ring, [ring[0], ring[1] - 40, ring[2]], 6);
    }
    // The label band, plain in the batch, lettered on top when a document exists.
    const bandCenter: Point = [x, top - h * 0.3, z];
    d.rod("label", [x, bandCenter[1] - 40, z], [x, bandCenter[1] + 40, z], r + 0.8, r + 0.8, 40);
    const label = lettering(stage.label, r, 80, bandCenter);
    if (label !== undefined) labels.push(label);
  });
  return labels;
}
