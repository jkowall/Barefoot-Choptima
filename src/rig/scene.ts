import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { UnitGeneration } from "../checklists/types";
import type { Media, Rig, UnitOptions } from "./config";
import { assemblyOf, canDetach, isRemoved, partIds, parts, type PartId, type Selection } from "./parts";
import { controlsFor } from "./controls";
import { coverAngle, diverAngle, fit, focusAngle, gearAngle, projectedBounds, rigRotation, shadowFrame, transition, wearerAngle, type DiverPose, type Pose } from "./framing";
import { markingFor } from "./marking";
import { bagSealReplay, sealReplay } from "./lubrication";
import { bagTiming, benchFor, canisterStep, hiddenForLoading, type Cue } from "./guide";
import { bindClip, playback, type Playback } from "./playback";
import { inTurns, turn } from "./turns";
import { unitInPieces } from "./unit";
import { breathe } from "./unit/breath";
import { lowerSocket } from "./unit/counterlungPorts";
import { poseMotion, tiltLoop } from "./unit/geometry";
import { webgl } from "./webgl";
import { bcd, diver, tanks } from "./worn";

export type Layers = { unit: boolean; diver: boolean; tanks: boolean; bcd: boolean };
export type Details = Partial<Record<PartId, string[]>>;
export interface View {
  rig: Rig;
  layers: Layers;
  diverPose?: DiverPose;
  selected?: Selection;
  tray: readonly Selection[];
  spread: number;
  isolated: boolean;
  actions?: readonly string[];
  step?: string;
  media?: Media;
  cue?: Cue;
  /** Other parts the checklist step covers, highlighted with the selected one. */
  alsoParts?: readonly PartId[];
  /** What the checklist step covers of the diver's tanks, highlighted when shown. */
  tanksLit?: "cylinders" | "all";
  /** The checklist step is about the diver's BCD, highlighted when shown. */
  bcdLit?: boolean;
}
export type Face = "Front" | "Rear" | "Diver’s left" | "Diver’s right" | "Top" | "Bottom";
export type CameraCommand = "home" | "rear" | "focus" | "in" | "out" | "left" | "right" | "up" | "down";

function sameSubject(a: View, b: View) {
  return a.selected?.part === b.selected?.part && a.selected?.detail === b.selected?.detail
    && a.step === b.step && a.cue === b.cue && a.isolated === b.isolated;
}

/** How long a changed view waits for the graphics card to compile, in milliseconds. Then it is drawn all the same. */
const COMPILE_MS = 4000;

const behindCover: Partial<Record<PartId, PartId[]>> = {
  scrubber: ["bag", "mounts"], lid: ["bag", "mounts"], head: ["bag", "mounts"],
  cells: ["bag", "mounts", "scrubber", "head", "lid", "solenoid"],
  power: ["bag", "mounts", "electronics", "controller"], electronics: ["bag", "mounts"],
  counterlungs: ["bag", "mounts", "electronics", "power", "lid", "head", "scrubber"],
  solenoid: ["bag", "mounts"], gasLines: ["bag", "mounts"],
};

// Positions in the exploded plate, in meters. No ordering or disassembly sequence.
const centers: Partial<Record<PartId, [number, number, number]>> = {
  dsv: [-.48, .47, .10], hud: [.37, .30, .08], loopHoses: [-.52, .24, -.04],
  bag: [0, .25, -.08], controller: [-.80, .24, .09], power: [-.46, -.09, .04],
  scrubber: [-.37, -.31, .08], lid: [-.60, -.31, .08], head: [.045, -.23, .08],
  cells: [-.13, -.30, .08], oxygen: [-.34, -.57, .06],
  regulator: [-.77, -.42, .06], gasLines: [.52, -.35, -.02],
};

// Box3.setFromObject includes hidden meshes. An unused wrist pose would move
// the controller and its battery well outside their row in the exploded view.
function restingBounds(root: T.Object3D) {
  const box = new T.Box3();
  root.updateWorldMatrix(true, true);
  root.traverseVisible(obj => { if (obj instanceof T.Mesh) box.expandByObject(obj); });
  return box;
}

// Reserve the depth of each piece as well as its width. Narrow seals and discs
// are nearly edge-on from the front, but still need clearance as the view turns.
function detailOffsets(group: T.Group, details: T.Object3D[], offsets: Map<T.Object3D, T.Vector3>) {
  if (!details.length) return;
  const bounds = restingBounds(group);
  const center = bounds.getCenter(new T.Vector3());
  const gap = .028;
  // The cartridge otherwise eclipses the nut at its inspection angle.
  const spacing = group.name === "scrubber" ? .095 : gap;
  const columns = Math.min(details.length, 4);
  let top = bounds.min.y - gap;
  for (let i = 0; i < details.length; i += columns) {
    const row = details.slice(i, i + columns).map(obj => {
      const box = restingBounds(obj);
      const size = box.getSize(new T.Vector3());
      return { obj, source: box.getCenter(new T.Vector3()), width: Math.hypot(size.x, size.z * .7), height: size.y };
    });
    const height = Math.max(...row.map(item => item.height));
    let x = center.x - (row.reduce((sum, item) => sum + item.width + spacing, 0) - spacing) / 2;
    for (const { obj, source, width } of row) {
      const dest = new T.Vector3(x + width / 2, top - height / 2, center.z);
      offsets.set(obj, group.worldToLocal(dest).sub(group.worldToLocal(source)));
      x += width + spacing;
    }
    top -= height + gap;
  }
}

function release(root: T.Object3D) {
  const materials = new Set<T.Material>();
  const textures = new Set<T.Texture>();
  const geometry = new Set<T.BufferGeometry>();
  root.traverse(obj => {
    if (!(obj instanceof T.Mesh || obj instanceof T.Line)) return;
    geometry.add(obj.geometry);
    for (const m of [obj.material].flat()) materials.add(m);
    if (obj instanceof T.InstancedMesh) obj.dispose();
  });
  materials.forEach(m => {
    for (const item of Object.values(m)) if (item instanceof T.Texture) textures.add(item);
    m.dispose();
  });
  geometry.forEach(g => g.dispose());
  textures.forEach(t => t.dispose());
}

/** Builds the unit in turns with the page's own work. Gives nothing once the model is not `wanted` any more. */
export async function createScene(canvas: HTMLCanvasElement, wanted: () => boolean, generation: UnitGeneration, media: Media,
  options: UnitOptions, mount: Rig["mount"],
  pick: (part: Selection) => void, report: (details: Details) => void, lost: () => void,
  hover?: (label: string) => void, onFace?: (face: Face) => void, onPlayback?: (state: Playback) => void,
  onDrawn?: () => void) {
  const equipmentStyle = getComputedStyle(canvas);
  const fabric = equipmentStyle.getPropertyValue("--bf-rig-" + options.bagColor).trim();
  const lensColor = (color: string) => equipmentStyle.getPropertyValue("--bf-rig-led-" + color).trim();
  const lenses = { red: lensColor("red"), yellow: lensColor("yellow"), green: lensColor("green") };
  const built = await inTurns(unitInPieces(generation, media, options, mount, fabric, lenses), wanted);
  if (!built) return;
  const unit = built, scene = new T.Scene(), world = new T.Group();
  const info: Details = {};
  const tagged = new Map<T.Object3D, Selection>();
  const start = new Map<T.Object3D, T.Vector3>();
  const offsets = new Map<T.Object3D, T.Vector3>();
  const actuators = new Map<T.Object3D, number>();
  type Surface = T.Material | T.Material[];
  const surfaces = new Map<T.Mesh, { selection: Selection; normal: Surface; motions: string[] }>();
  for (const part of partIds) {
    const group = unit[part];
    world.add(group);
    const selection = { part };
    tagged.set(group, selection);
    start.set(group, group.position.clone());
    const assembly = assemblyOf(part);
    const center = centers[assembly]!;
    offsets.set(group, new T.Vector3(...center).sub(restingBounds(unit[assembly]).getCenter(new T.Vector3())));
    const details: T.Object3D[] = [];
    group.traverse(obj => {
      if (obj.userData.motion) actuators.set(obj, 0);
      if (typeof obj.userData.detail === "string") {
        const detail = obj.userData.detail;
        tagged.set(obj, { part, detail });
        (info[part] ??= []).push(detail);
        if (canDetach({ part, detail })) details.push(obj);
      }
      if (!(obj instanceof T.Mesh)) return;
      let owner = obj as T.Object3D;
      const motions: string[] = [];
      while (owner.parent && !tagged.has(owner)) {
        if (owner.userData.motion) motions.push(owner.userData.motion.id);
        owner = owner.parent;
      }
      surfaces.set(obj, { selection: tagged.get(owner) ?? selection, normal: obj.material, motions });
    });
    for (const obj of details) start.set(obj, obj.position.clone());
    detailOffsets(group, details, offsets);
  }
  report(info);
  await turn();
  if (!wanted()) return;
  const context = webgl(canvas);
  if (!context) { release(world); throw new Error("WebGL 2 unavailable"); }
  const renderer = new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .95;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const ambient = new T.HemisphereLight(0xffffff, 0xc2b8a6, .53);
  const key = new T.DirectionalLight(0xfff9ef, 2.44);
  const keyOffset = new T.Vector3(3.6, 4.4, 4.1);
  key.position.copy(keyOffset);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(1024);
  key.shadow.camera = new T.OrthographicCamera(-1, 1, 1, -1, 4, 10);
  key.shadow.radius = 2.4;
  const rim = new T.DirectionalLight(0xdceafa, 4.05);
  rim.position.set(-4, 2, -3);
  scene.add(world, ambient, key, key.target, rim);
  const room = new RoomEnvironment();
  const generator = new T.PMREMGenerator(renderer);
  const lighting = generator.fromScene(room, .04, .1, 100, { size: 128 });
  scene.environment = lighting.texture;
  scene.environmentIntensity = .51;
  room.dispose();
  generator.dispose();

  const camera = new T.OrthographicCamera(-1, 1, 1, -1, .01, 20);
  camera.position.set(0, 0, 5);
  const controls = new OrbitControls(camera, canvas);
  controls.minZoom = .2;
  controls.maxZoom = 200;
  controls.rotateSpeed = .7;
  controls.zoomToCursor = true;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  // Highlights and ghosts take the theme's tokens: gold marks what is in focus, and the muted
  // neutral outlines a removed part. Lighting and physical finishes depict equipment and stay fixed.
  const accent = new T.Color();
  const ghost = new T.MeshBasicMaterial({ transparent: true, opacity: .09, depthWrite: false });
  const shell = ghost.clone();
  shell.opacity = .032;
  // Each highlighted material beside the finish it was made from.
  const highlights = new Map<T.Material, T.Material>();
  function tint(mat: T.Material, source: T.Material) {
    if (mat instanceof T.MeshStandardMaterial && source instanceof T.MeshStandardMaterial) {
      mat.emissive.copy(accent);
      // A glow at the rim is lost on bright metal, such as a cylinder, and on white plastic, such as a
      // cell. The finish itself takes the tint, more of it the brighter it is.
      const { r, g, b } = source.color;
      mat.color.copy(source.color).lerp(accent, source.metalness > .5 ? .62 : .3 + .35 * (.2 * r + .7 * g + .1 * b));
    } else if (mat instanceof T.MeshPhongMaterial) mat.emissive.copy(accent);
    else if (mat instanceof T.MeshBasicMaterial) mat.color.copy(accent);
  }
  function paint() {
    const style = getComputedStyle(canvas);
    accent.set(style.getPropertyValue("--bf-accent").trim());
    const muted = style.getPropertyValue("--bf-text-muted").trim();
    ghost.color.set(muted);
    shell.color.set(muted);
    highlights.forEach((mat, source) => tint(mat, source));
  }
  paint();
  function highlight(source: T.Material) {
    let mat = highlights.get(source);
    if (!mat) {
      mat = source.clone();
      tint(mat, source);
      if (mat instanceof T.MeshStandardMaterial || mat instanceof T.MeshPhongMaterial) {
        // Concentrate the warm selection tint at grazing angles. The pigment
        // and specular reflections remain visible across the face of the part.
        mat.emissiveIntensity = .32;
        mat.onBeforeCompile = shader => {
          shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>", `
            #include <emissivemap_fragment>
            float rim = 1.0 - abs(dot(normal, normalize(vViewPosition)));
            totalEmissiveRadiance *= 0.025 + rim * rim;`);
        };
      }
      highlights.set(source, mat);
    }
    return mat;
  }
  // The diver's tanks and BCD are not unit parts. A step that covers them lights them the same way.
  // Their pieces are batched by finish, and only the cylinders themselves are bare metal.
  const bareMetal = /· (steel|brushed)$/;
  function lightGear(gear: "tanks" | "bcd", lit: false | "cylinders" | "all") {
    worn[gear]?.traverse(obj => {
      if (!(obj instanceof T.Mesh)) return;
      const normal = (obj.userData.normal ??= obj.material) as T.Material;
      obj.material = lit === "all" || (lit && bareMetal.test(obj.name)) ? highlight(normal) : normal;
    });
  }
  function restoreGear() {
    for (const gear of [worn.tanks, worn.bcd]) gear?.traverse(obj => {
      const normal = obj.userData.normal as T.Material | undefined;
      if (!(obj instanceof T.Mesh) || !normal) return;
      obj.material = normal;
      highlights.get(normal)?.dispose();
      highlights.delete(normal);
    });
  }

  // Each is built when a view first shows it.
  const worn: Partial<Record<"diver" | "tanks" | "bcd", T.Group>> = {};
  let wornRig: Rig | undefined;
  let last: View | undefined;
  let raf = 0;
  let disposed = false;
  let animation: ((time: number) => boolean) | undefined;
  let flight: ((time: number) => boolean) | undefined;
  let mark: ReturnType<typeof markingFor> | undefined;
  let seal: ReturnType<typeof sealReplay | typeof bagSealReplay> | undefined;
  let sealFrame: (() => Pose) | undefined;
  let manualFrom: Pose | undefined;
  let breath: ReturnType<typeof breathe> | undefined;
  let clip: ReturnType<typeof playback> | undefined;
  let inView = false;
  // Set until the next picture is ready to be drawn.
  let preparing: symbol | undefined = Symbol();
  // Whether the graphics card can say when it is done compiling. Without this extension, nobody can ask.
  let asks = renderer.extensions.has("KHR_parallel_shader_compile");
  // The camera is on the selected part. Only a step, isolating a part, or Focus part moves it there.
  let focused = false;
  // The covers over the selected part are see-through, so it shows from where the camera already is.
  let uncovered = false;
  let face: Face | undefined;
  const schedule = () => {
    if (raf || disposed) return;
    raf = requestAnimationFrame(time => {
      raf = 0;
      if (preparing) return;
      if (animation?.(time)) schedule();
      else animation = undefined;
      if (flight?.(time)) schedule();
      else flight = undefined;
      if (clip?.tick(time)) schedule();
      renderer.render(scene, camera);
      onDrawn?.();
      onDrawn = undefined;
      if (onFace) {
        const v = camera.position.clone().sub(controls.target).applyQuaternion(world.quaternion.clone().invert());
        const next = Math.abs(v.y) > Math.max(Math.abs(v.x), Math.abs(v.z)) ? v.y > 0 ? "Top" : "Bottom"
          : Math.abs(v.x) > Math.abs(v.z) ? v.x > 0 ? "Diver’s left" : "Diver’s right"
          : v.z > 0 ? "Front" : "Rear";
        if (face !== next) {
          face = next;
          onFace(face);
        }
      }
    });
  };
  controls.addEventListener("change", schedule);

  /**
   * Draws a changed view once its shapes are worked out and the graphics card has compiled its finishes,
   * which it does on its own time. Until then the page is free, the last picture stays, and a clip waits.
   */
  async function prepare() {
    const mine = preparing = Symbol();
    clip?.visible(false, performance.now());
    if (breath) await inTurns(breath.pieces, () => preparing === mine);
    if (preparing !== mine) return;
    // A card that does not answer in time is not asked again, so that no step keeps the picture of the one before.
    if (asks) asks = await Promise.race([renderer.compileAsync(scene, camera).then(() => true), turn(COMPILE_MS).then(() => false)]);
    if (preparing !== mine) return;
    preparing = undefined;
    clip?.visible(inView, performance.now());
    schedule();
  }

  const direction = () => camera.position.clone().sub(controls.target).normalize();
  function applyPose(pose: Pose) {
    controls.target.copy(pose.target);
    camera.position.copy(pose.target).addScaledVector(pose.direction, 5);
    camera.zoom = pose.zoom;
    camera.updateProjectionMatrix();
    controls.update();
  }
  const stopFlight = () => {
    flight = undefined;
    manualFrom = sealFrame?.();
  };
  controls.addEventListener("start", stopFlight);

  // Keep the user's adjustments relative to the moving seal. A new replay
  // starts with the same close-up even after inspecting the seated end.
  function followSeal(pose: Pose) {
    if (!manualFrom) return applyPose(pose);
    const previous = manualFrom;
    manualFrom = pose;
    if (pose === previous) return;
    applyPose({
      direction: direction().applyQuaternion(new T.Quaternion().setFromUnitVectors(previous.direction, pose.direction)),
      target: controls.target.clone().sub(previous.target).add(pose.target),
      zoom: T.MathUtils.clamp(camera.zoom * pose.zoom / previous.zoom, controls.minZoom, controls.maxZoom),
    });
  }

  function subject(mesh: T.Mesh) {
    if (mark?.meshes.has(mesh)) return true;
    // The gauge would be lost in a view that takes in the tanks behind it.
    if (last?.tanksLit && worn.tanks && mesh.parent === worn.tanks) return !last.alsoParts?.length;
    const item = surfaces.get(mesh);
    const selection = last?.selected;
    if (!selection || !item) return false;
    const { part, detail } = selection;
    if (last?.isolated && !detail) return mesh.material !== shell;
    const bench = benchFor(last?.step, last?.cue);
    if (bench) return bench.includes(item.selection.part) && item.selection.part !== "bag";
    if (last?.step === "cover-and-cylinder") return item.selection.part === "oxygen" || item.motions.includes("cover");
    if (last?.step === "oxygen-supply") return item.motions.some(id => id === "solenoidEnd" || id === "mavEnd");
    // Close in on the loop and the top of the bag, down to the foot of the water traps: there the swelling shows.
    if (last?.cue?.breath) return ["dsv", "loopHoses", "counterlungs"].includes(item.selection.part);
    const own = item.selection.part;
    // Leave room above the bite for the optics on the same barrel.
    if (detail) return own === part && item.selection.detail === detail;
    const besideBite = part === "dsv" && !last?.step && !last?.spread &&
      (own === "hud" || (own === "controller" && options.controller === "nerd2"));
    if (own !== part && !besideBite && !last?.alsoParts?.includes(own)) return false;
    // Do not let a display lead or the internal cable slack dwarf the instrument.
    if (own === "controller" || own === "hud") return [item.normal].flat().some(m => m.name === "Display glass");
    if (own === "power" && !last?.isolated) return !item.selection.detail?.startsWith("Controller");
    return true;
  }

  function frame(mode: "current" | "home" | "rear" | "focus" | "cover", smooth = false) {
    if (!last || !canvas.clientWidth || !canvas.clientHeight) return;
    const ratio = canvas.clientWidth / canvas.clientHeight;
    camera.left = -ratio;
    camera.right = ratio;
    const selection = focused && last.selected;
    const inspectCover = mode === "cover" || (mode === "focus" && last.actions?.includes("cover")
      && !last.isolated && !last.spread && (selection && (selection.part === "bag" || selection.part === "electronics")));
    // The diver's head would hide the bite and lenses from behind.
    const wearer = selection && (!last.layers.diver || last.isolated) && wearerAngle(selection, options, last.step);
    const rearClear = last.isolated || !(last.layers.diver || last.layers.bcd || last.layers.tanks);
    const angle = mode === "current" ? direction()
      : mode === "rear" ? new T.Vector3(0, 0, -1).applyQuaternion(world.quaternion)
      : inspectCover ? coverAngle()
      : mode === "focus" && wearer ? wearer.applyQuaternion(unit.dsv.quaternion)
      : mode === "focus" && selection ? focusAngle(selection, last.step, rearClear).applyQuaternion(world.quaternion)
      : last.layers.diver && !last.isolated ? diverAngle(last.diverPose)
      : last.step && (last.tanksLit || last.bcdLit) && !last.selected ? gearAngle(!!last.tanksLit)
      : last.spread > 0 && !last.isolated ? new T.Vector3(.09, .05, 1)
      : new T.Vector3(-.26, .12, 1);
    const bounds = new T.Box3();
    const cover = (mesh: T.Mesh) => {
      const item = surfaces.get(mesh);
      return !!item && (item.motions.includes("cover") || item.selection.part === "scrubber" || item.selection.part === "electronics");
    };
    const include = inspectCover ? cover : selection ? subject : undefined;
    let seated: T.Box3 | undefined;
    const measure = (progress?: number) => {
      const box = projectedBounds(world, angle, include, worn.diver);
      if (seal && mode === "focus" && progress === 1) seated = box;
      bounds.union(box);
    };
    if (clip) clip.measure(measure);
    else measure();
    if (bounds.isEmpty()) bounds.copy(projectedBounds(world, angle, undefined, worn.diver));
    if (bounds.isEmpty()) return;
    const display = selection && !selection.detail && (selection.part === "controller" || selection.part === "hud");
    const coverage = canisterStep(last.step) || last.cue?.apart ? .93 : last.cue?.breath ? .82 : inspectCover ? .61 : !selection ? .915 : last.cue ? .78 : last.isolated ? .84 : .65;
    const overview = fit(bounds, angle, ratio, coverage);
    if (selection && !last.isolated) {
      const minSpan = display ? .155 : selection.part === "dsv" ? .205 : .115;
      overview.zoom = Math.min(overview.zoom, 2 * Math.min(1, ratio) / minSpan);
    }
    flight = undefined;
    manualFrom = undefined;
    sealFrame = seal && seated ? seal.frame(overview, fit(seated, angle, ratio, coverage), ratio) : undefined;
    const end = sealFrame?.() ?? overview;
    if (smooth && !motion.matches) {
      const start = { direction: direction(), target: controls.target.clone(), zoom: camera.zoom };
      let begin: number | undefined;
      flight = time => {
        begin ??= time;
        const t = Math.min(1, (time - begin) / 540);
        applyPose(transition(start, sealFrame?.() ?? end, t));
        return t < 1;
      };
    } else applyPose(end);
    schedule();
  }

  function lightSubject() {
    const bounds = new T.Box3();
    const measure = () => bounds.union(projectedBounds(world, keyOffset,
      obj => obj.castShadow && (!focused || surfaces.has(obj) || !!mark?.meshes.has(obj) || !!seal?.meshes.has(obj))));
    if (clip) clip.measure(measure);
    else measure();
    if (bounds.isEmpty()) return;
    const { center, half, bias } = shadowFrame(bounds, keyOffset, key.shadow.mapSize.x);
    key.target.position.copy(center);
    key.position.copy(center).add(keyOffset);
    Object.assign(key.shadow.camera, { left: -half, right: half, top: half, bottom: -half });
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.normalBias = bias;
    renderer.shadowMap.needsUpdate = true;
  }

  // Only the bag and its tubes are on the bench during the two close-ups.
  // Bring the mating parts into view as the camera pulls back.
  function showParts(view: View, close: boolean) {
    const bench = benchFor(view.step, view.cue);
    for (const id of partIds) unit[id].visible = (view.isolated || view.layers.unit)
      && (close ? id === "bag" || id === "counterlungs" : !bench || bench.includes(id));
  }

  function showSurfaces(view: View) {
    const { layers, isolated, selected, rig, spread, tray, cue, alsoParts } = view;
    const fittings = new Set(isolated && selected ? controlsFor(selected, rig, generation)
      .map(([id]) => id).filter(id => id.endsWith("End") || id.endsWith("Plug")) : []);
    const reveal = uncovered && !isolated && !spread && selected
      ? [selected.part, ...alsoParts ?? []].flatMap(part => behindCover[part] ?? []) : undefined;
    const lungsShown = selected?.part === "counterlungs" || !!alsoParts?.includes("counterlungs");
    const onDiver = (layers.diver || layers.bcd) && !isolated && spread === 0;
    showParts(view, false);
    for (const [obj, { selection, normal, motions }] of surfaces) {
      const covered = !isolated && !!alsoParts?.includes(selection.part);
      const active = covered || (selection.part === selected?.part && (!selected.detail || selection.detail === selected.detail));
      const detached = isRemoved(selection, tray);
      const empty = selection.detail === "Granular absorbent" && view.actions?.includes("empty");
      // Retain the mating fitting when it belongs to an adjacent assembly.
      const context = isolated && (
        (selected?.part === "counterlungs" && selection.part === "bag")
        || (selected?.part === "electronics" && (selection.part === "head" || selection.part === "solenoid"))
      );
      const within = !isolated || selection.part === selected?.part || context
        || (selected?.part === "bag" && (assemblyOf(selection.part) === "bag" || obj.name === "Pocket lead"))
        || (selected?.part === "head" && selection.part === "solenoid")
        || (selected?.part === "electronics" && selection.part === "power" && !selection.detail?.startsWith("Controller"))
        || motions.some(id => fittings.has(id));
      const cutaway = context || (reveal?.includes(selection.part) && !covered && !(view.actions?.includes("cover") && motions.includes("cover"))
        && !(cue?.bagSeal === "canister" && obj.name === lowerSocket))
        || (isolated && selected?.detail === "Granular absorbent" && !active);
      obj.visible = within && !empty && (!detached || active) && !hiddenForLoading(view.step, selection.detail, cue);
      obj.receiveShadow = !detached && !cutaway;
      // The depth pass treats the clear HUD capsule as opaque and would shade the lenses inside.
      const capsule = selection.part === "hud" && [normal].flat().some(material => material.transparent);
      obj.castShadow = obj.receiveShadow && !capsule;
      const loadBody = view.step === "load-scrubber" && !selection.detail;
      const named = cue?.lit ? cue.lit.some(item => item.part === selection.part && item.detail === selection.detail) : active;
      const lit = named && !loadBody && (!isolated || !!selected?.detail) && selection.part !== "bag";
      if (detached) obj.material = ghost;
      else if (cutaway) obj.material = selection.part === "bag" && (lungsShown || view.step === "mount-canister") ? ghost : shell;
      else obj.material = lit ? (Array.isArray(normal) ? normal.map(highlight) : highlight(normal)) : normal;
    }
    const connected = layers.tanks && rig.regulators !== false;
    for (const id of partIds) unit[id].traverse(node => {
      if (node.userData.worn !== undefined) {
        const pose = id === "mounts" ? onDiver : (id === "gasLines" ? connected : layers.diver) && !isolated && spread === 0;
        node.visible = node.userData.worn === pose && (!(node instanceof T.Mesh) || node.visible);
      }
    });
  }

  const update = (view: View, resize = false) => {
    if (view.layers.unit && canisterStep(view.step)) {
      view = { ...view, layers: { unit: true, diver: false, bcd: false, tanks: false } };
    }
    const { layers, isolated, rig, selected, spread } = view;
    const was = last;
    const newSubject = !was || !sameSubject(was, view);
    const layerChange = !was || (Object.keys(layers) as (keyof Layers)[]).some(k => was.layers[k] !== layers[k]);
    const poseChange = !!was && was.diverPose !== view.diverPose;
    // Timer, hover and face updates can re-render the parent. Never restart
    // camera or joint movement when the underlying view is unchanged.
    if (!resize && was && !newSubject && !layerChange && !poseChange && was.rig === rig && was.tray === view.tray
      && was.spread === spread && was.actions === view.actions) return;
    last = view;
    const showingGear = !isolated && (layers.diver || layers.bcd || layers.tanks);
    if (wornRig !== rig) {
      restoreGear();
      for (const gear of ["tanks", "bcd"] as const) {
        if (!worn[gear]) continue;
        world.remove(worn[gear]);
        release(worn[gear]);
        worn[gear] = undefined;
      }
      wornRig = rig;
    }
    for (const [gear, build] of [["diver", diver], ["tanks", tanks], ["bcd", bcd]] as const) {
      const shown = !isolated && layers[gear];
      if (shown && !worn[gear]) world.add(worn[gear] = build(rig));
      if (worn[gear]) worn[gear].visible = shown;
    }
    lightGear("tanks", !isolated && (view.tanksLit ?? false));
    // A BCD on its own needs no light to be found.
    lightGear("bcd", !isolated && !!view.bcdLit && (layers.unit || layers.tanks || layers.diver) && "all");
    const wide = canvas.clientWidth > canvas.clientHeight * 1.06;
    const pose = !isolated && layers.diver ? view.diverPose : "upright";
    world.rotation.copy(rigRotation(wide, layers.tanks && !!rig.stages?.length, pose));
    const onDiver = (layers.diver || layers.bcd) && !isolated && spread === 0;
    if (generation === "gen2") {
      // Pivot the resting loop around the shoulder sockets.
      const loop = [unit.dsv, unit.loopHoses, unit.hud];
      if (options.controller === "nerd2") loop.push(unit.controller);
      for (const group of loop) {
        start.get(group)!.copy(tiltLoop(group, onDiver || isolated || spread ? 0 : -.38));
      }
    }
    const changed = (key: string) => was && !!was.actions?.includes(key) !== !!view.actions?.includes(key);
    const pocket = selected?.part === "bag" && (changed("rearZipper") || changed("zipper"));
    const operate = !view.step && !was?.step && (pocket || changed("cover"));
    // Selecting a part lights it where it stands. The model holds still in every view of the explorer.
    const picked = !!was && newSubject && !view.step && !was.step && !isolated && !was.isolated && !layerChange;
    const subjectChange = newSubject && !picked;
    const refit = resize || subjectChange || layerChange || poseChange || (showingGear && was?.rig !== rig);
    if (operate || poseChange) focused = false;
    else if (newSubject || layerChange) {
      // With the diver shown, the whole diver stays in the middle, whatever is selected or followed.
      focused = !!selected && layers.unit
        && (isolated ? newSubject && (!spread || !!selected.detail) : !!view.step && !layers.diver);
    } else if (was?.spread !== spread) focused = false;
    if (operate || poseChange || newSubject || layerChange || was?.spread !== spread) {
      uncovered = focused || (!operate && !poseChange && newSubject && !!selected && layers.unit);
    }
    if (clip && newSubject) {
      clip.restore();
      for (const overlay of [mark, seal]) {
        if (!overlay) continue;
        overlay.props.removeFromParent();
        release(overlay.props);
      }
      mark = undefined;
      seal = undefined;
      sealFrame = undefined;
      manualFrom = undefined;
      breath?.remove();
      breath = undefined;
      clip = undefined;
    }
    showSurfaces(view);
    const moves: ((progress: number) => void)[] = [];
    let fitMotion = was?.spread !== spread;
    for (const [node, from] of actuators) {
      const to = view.actions?.includes(node.userData.motion.id) ? 1 : 0;
      if (from === to) continue;
      if (["soloSlide", "oboeSlide", "cover"].includes(node.userData.motion.id)) fitMotion = true;
      moves.push(t => {
        const value = from + (to - from) * t;
        poseMotion(node, value);
        actuators.set(node, value);
      });
    }
    for (const [obj, offset] of offsets) {
      const isDetail = !!tagged.get(obj)?.detail;
      const scale = isDetail ? (isolated && selected?.part === tagged.get(obj)?.part ? spread : 0) : (isolated ? 0 : spread);
      const to = start.get(obj)!.clone().addScaledVector(offset, scale);
      if (!to.equals(obj.position)) {
        const from = obj.position.clone();
        moves.push(t => { obj.position.lerpVectors(from, to, t); });
      }
    }
    animation = undefined;
    const moveTo = (t: number) => {
      for (const move of moves) move(t);
      renderer.shadowMap.needsUpdate = true;
    };
    // Fit the destination once. Recomputing mesh bounds on every frame
    // would both chase the moving subject and fight manual camera input.
    moveTo(1);
    if (view.cue && !clip) {
      mark = markingFor(view.step, unit.scrubber);
      const cue = view.cue;
      if (cue.seal) seal = sealReplay(cue.seal, unit[cue.seal.end], accent);
      if (cue.bagSeal) seal = bagSealReplay(cue.bagSeal, generation === "gen1", unit.bag);
      const sample = bindClip(cue, tagged, actuators.keys());
      breath = cue.breath && breathe(generation, world, partIds.map(id => unit[id]));
      clip = playback(t => {
        sample(t);
        mark?.sample(t);
        seal?.sample(t);
        if (cue.bagSeal) showParts(view, t < (bagTiming.pullBack + bagTiming.travel) / 2);
        if (cue.breath) breath?.sample(cue.breath(t));
      }, state => {
        if (sealFrame && !flight) followSeal(sealFrame());
        renderer.shadowMap.needsUpdate = true;
        onPlayback?.(state);
      }, motion.matches, performance.now(), was ? 600 : 350, view.cue);
    }
    const cover = operate && changed("cover");
    const animate = !!was && !motion.matches && !resize && (!refit || cover) && !view.cue;
    if (operate) {
      frame(cover ? "cover" : changed("rearZipper") ? "rear" : "home", animate && !layerChange);
    } else if (refit || fitMotion) {
      const home = subjectChange || layerChange || poseChange;
      const mode = focused ? resize && !flight && !sealFrame ? "current" : "focus" : home ? "home" : "current";
      frame(mode, !!was && (!resize || !!flight) && !layerChange && !poseChange);
    }
    lightSubject();
    if (animate && moves.length) {
      moveTo(0);
      // Bring the rear seam into view before releasing the straps.
      const wait = cover && flight ? 460 : 0;
      let begin: number | undefined;
      animation = time => {
        begin ??= time + wait;
        const t = Math.max(0, Math.min(1, (time - begin) / (cover ? 780 : 360)));
        moveTo(1 - (1 - t) ** 3);
        return t < 1;
      };
    }
    if (resize) schedule();
    else void prepare();
  };

  function command(action: CameraCommand) {
    stopFlight();
    if (action === "home" || action === "rear" || action === "focus") {
      if (!last) return;
      focused = action === "focus" && !!last.selected && last.layers.unit;
      uncovered = focused;
      showSurfaces(last);
      lightSubject();
      return frame(action, focused);
    }
    if (action === "in" || action === "out") {
      camera.zoom = T.MathUtils.clamp(camera.zoom * (action === "in" ? 1.28 : 1 / 1.28), controls.minZoom, controls.maxZoom);
      camera.updateProjectionMatrix();
    } else {
      const sphere = new T.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      if (action === "left" || action === "right") sphere.theta += action === "left" ? -.28 : .28;
      else sphere.phi += action === "up" ? -.2 : .2;
      camera.position.setFromSpherical(sphere.makeSafe()).add(controls.target);
      controls.update();
    }
    schedule();
  }

  const ray = new T.Raycaster();
  let down: { x: number; y: number } | undefined;
  const hitAt = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    const uv = new T.Vector2((e.clientX - rect.left) / rect.width * 2 - 1, 1 - (e.clientY - rect.top) / rect.height * 2);
    ray.setFromCamera(uv, camera);
    const visible: T.Object3D[] = [];
    world.traverseVisible(obj => { if (obj instanceof T.Mesh && !mark?.meshes.has(obj) && !seal?.meshes.has(obj) && obj.material !== ghost && obj.material !== shell) visible.push(obj); });
    const first = ray.intersectObjects(visible, false)[0]?.object;
    return first instanceof T.Mesh ? surfaces.get(first)?.selection : undefined;
  };
  let hoverFrame = 0;
  const clearHover = () => { cancelAnimationFrame(hoverFrame); hover?.(""); };
  const move = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || e.buttons || animation || flight) return;
    cancelAnimationFrame(hoverFrame);
    hoverFrame = requestAnimationFrame(() => {
      const hit = hitAt(e);
      hover?.(hit ? hit.detail ?? parts[hit.part] : "");
    });
  };
  const begin = (e: PointerEvent) => {
    clearHover();
    down = e.isPrimary ? { x: e.clientX, y: e.clientY } : undefined;
  };
  const end = (e: PointerEvent) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5 || e.button !== 0) return;
    down = undefined;
    const hit = hitAt(e);
    if (hit) pick(hit);
  };
  if (hover) {
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerleave", clearHover);
    canvas.addEventListener("wheel", clearHover);
    canvas.addEventListener("pointerdown", begin);
    canvas.addEventListener("pointerup", end);
  }
  const contextLost = (e: Event) => { e.preventDefault(); lost(); };
  canvas.addEventListener("webglcontextlost", contextLost);
  const preference = () => {
    if (motion.matches) {
      animation?.(Infinity);
      animation = undefined;
      flight?.(Infinity);
      flight = undefined;
      manualFrom = undefined;
    }
    clip?.preference(motion.matches);
    schedule();
  };
  motion.addEventListener("change", preference);
  let width = 0, height = 0;
  const onResize = () => {
    if (!canvas.clientWidth || !canvas.clientHeight) return;
    if (width === canvas.clientWidth && height === canvas.clientHeight) return;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    renderer.setSize(width, height, false);
    if (last) update(last, true);
  };
  const observer = new ResizeObserver(onResize);
  observer.observe(canvas);
  // On phones the step card can fill the screen above an already mounted
  // preview. Start its clock when the illustration comes into view.
  const visibility = new IntersectionObserver(entries => {
    inView = entries[entries.length - 1].intersectionRatio >= .35;
    clip?.visible(inView && !preparing, performance.now());
    if (inView && clip) schedule();
  }, { threshold: .35 });
  visibility.observe(canvas);
  // A theme switch changes the tokens without a new view.
  const theme = new MutationObserver(() => { paint(); schedule(); });
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  onResize();
  await turn();
  return { update, command, play(action: number | "toggle") {
    if (seal && (action === 0 || (action === "toggle" && seal.atEnd))) {
      manualFrom = undefined;
      if (!sealFrame) command("focus");
    }
    clip?.control(action, performance.now());
    schedule();
  }, dispose() {
    disposed = true;
    preparing = undefined;
    observer.disconnect();
    visibility.disconnect();
    theme.disconnect();
    cancelAnimationFrame(raf);
    cancelAnimationFrame(hoverFrame);
    canvas.removeEventListener("pointermove", move);
    canvas.removeEventListener("pointerleave", clearHover);
    canvas.removeEventListener("wheel", clearHover);
    canvas.removeEventListener("pointerdown", begin);
    canvas.removeEventListener("pointerup", end);
    canvas.removeEventListener("webglcontextlost", contextLost);
    motion.removeEventListener("change", preference);
    controls.removeEventListener("start", stopFlight);
    controls.dispose();
    for (const [obj, { normal }] of surfaces) obj.material = normal;
    restoreGear();
    release(world);
    highlights.forEach(m => m.dispose());
    ghost.dispose();
    shell.dispose();
    key.shadow.dispose();
    lighting.dispose();
    renderer.dispose();
    if (!context.isContextLost()) renderer.forceContextLoss();
  } };
}
