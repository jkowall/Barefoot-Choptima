/**
 * The still pictures that lead the screens, rendered from the 3D model by
 * scripts/render-rig-stills.mjs. Which part a step shows comes from the explorer's own map
 * (src/rig/parts.ts), so the still and the 3D view never point at different parts.
 */
import type { UnitGeneration } from "../checklists/types";
import { defaultUnit, type Media, type UnitOptions } from "../rig/config";
import { parts, partsForStep, type PartId } from "../rig/parts";
import type { StagePicture } from "../ui";
import { STAGE } from "./words";

const FILES = import.meta.glob<string>("../rig/stills/*.webp", { eager: true, import: "default", query: "?url" });

/** The parts with a picture of their own. */
const PICTURED = ["cells", "power", "hud", "scrubber", "head", "lid", "counterlungs", "loopHoses", "dsv", "electronics", "gasLines", "oxygen", "regulator", "controller"] as const satisfies readonly PartId[];
type PicturedPart = (typeof PICTURED)[number];

/** Cropped below the instrument, where its cable runs on. */
const GROUNDED: ReadonlySet<string> = new Set(["hud", "controller"]);

/** Drawn once for each theme: these parts sit in a see-through outline of the unit. */
const SEE_THROUGH: ReadonlySet<string> = new Set(["counterlungs", "electronics"]);

function file(generation: UnitGeneration, name: string): string {
  const src = FILES[`../rig/stills/${generation}-${name}.webp`];
  if (src === undefined) throw new Error(`No still for ${generation}-${name}`);
  return src;
}

/** The whole unit, in the bag color the diver chose in the equipment setup. */
export function unitStill(generation: UnitGeneration, unit: UnitOptions = defaultUnit): StagePicture {
  return { src: file(generation, `unit-${unit.bagColor}`), label: STAGE.wholeUnit };
}

/** The unit with its assemblies apart. */
export function partsStill(generation: UnitGeneration): StagePicture {
  return { src: file(generation, "exploded"), label: STAGE.unitParts };
}

export function partStill(generation: UnitGeneration, part: PicturedPart): StagePicture {
  return {
    src: file(generation, part),
    label: parts[part],
    ...(SEE_THROUGH.has(part) ? { sunlight: file(generation, `${part}-sunlight`) } : {}),
    ...(GROUNDED.has(part) ? { grounded: true } : {}),
  };
}

/** One oxygen cell. */
export function cellStill(generation: UnitGeneration): StagePicture {
  return { src: file(generation, "cell"), label: STAGE.oneCell };
}

/** Whether the diver's equipment setup replaces the part these stills show. */
function replaced(part: PartId, unit: UnitOptions): boolean {
  switch (part) {
    case "oxygen": case "regulator": return unit.oxygen === "offboard";
    case "controller": return unit.controller !== defaultUnit.controller;
    case "hud": return unit.display !== defaultUnit.display;
    default: return false;
  }
}

/** A picture of the work itself, off the unit, for each kind of scrubber the run can record. */
type WorkPictures = Readonly<Record<Media, { readonly name: string; readonly label: string }>>;

/**
 * The Assembly steps done on the canister before it is mounted. What goes in, and which way the bore
 * plug faces, differ between an EAC and sorb.
 */
const WORK: Readonly<Record<string, WorkPictures>> = {
  "load-scrubber": {
    cartridge: { name: "load-eac", label: STAGE.loadEac },
    granular: { name: "load-sorb", label: STAGE.loadSorb },
  },
  "bore-plug": {
    cartridge: { name: "bore-plug-eac", label: STAGE.borePlugEac },
    granular: { name: "bore-plug-sorb", label: STAGE.borePlugSorb },
  },
  "install-head": {
    cartridge: { name: "install-head", label: parts.head },
    granular: { name: "install-head", label: parts.head },
  },
  "install-lid": {
    cartridge: { name: "install-lid-eac", label: parts.lid },
    granular: { name: "install-lid-sorb", label: parts.lid },
  },
};

/**
 * The part a checklist step is about, or the whole unit for a step with no part of its own.
 * `media` is what the run recorded in its canister. Until it has, the
 * steps that depend on it show the canister as every other step does.
 */
export function stepStill(generation: UnitGeneration, stepId: string | undefined, unit: UnitOptions = defaultUnit, media?: Media): StagePicture {
  const work = stepId !== undefined && media !== undefined && Object.hasOwn(WORK, stepId) ? WORK[stepId]?.[media] : undefined;
  if (work) return { src: file(generation, work.name), label: work.label };
  const covered = stepId === undefined ? [] : partsForStep(stepId);
  const [first] = covered;
  if (covered.length > 1) return { src: file(generation, "valves"), label: covered.map((part) => parts[part]).join(", ") };
  const pictured = PICTURED.find((part) => part === first);
  return pictured === undefined || replaced(pictured, unit) ? unitStill(generation, unit) : partStill(generation, pictured);
}
