export const parts = {
  cells: "Oxygen cells", power: "Batteries", scrubber: "Scrubber", lid: "Scrubber lid",
  dsv: "Mouthpiece & DSV", loopHoses: "Breathing hoses", counterlungs: "Counterlungs",
  head: "Head & connections", oxygen: "Oxygen cylinder & valve", regulator: "First stage & SPG",
  gasLines: "Gas hoses & fittings", oxygenMav: "Oxygen MAV", diluent: "Diluent ADV / MAV",
  opv: "Loop OPV", solenoid: "Solenoid", controller: "Controller", hud: "HUD",
  electronics: "Electronics canisters", bag: "Outer bag & cover", mounts: "Mounting hardware",
};
export type PartId = keyof typeof parts;
export const partIds = Object.keys(parts) as PartId[];

/** Independent preview objects. The tray remembers children when a parent is restored. */
export type Selection = { part: PartId; detail?: string };
export const keyOf = ({ part, detail }: Selection) => detail ? part + "/" + detail : part;
// Only these assemblies and their named service details can enter the tray.
// A selectable surface may belong to a larger, inseparable assembly.
const removable: readonly PartId[] = ["scrubber", "lid", "dsv", "head", "oxygen", "regulator", "controller", "hud"];
const removableDetails: Partial<Record<PartId, readonly string[]>> = {
  cells: ["Cell 1", "Cell 2", "Cell 3C", "Cell 3H"],
  power: ["Controller battery", "Controller cap", "SOLO battery", "SOLO cap", "OBOE battery", "OBOE cap"],
  scrubber: ["Absorbent cartridge", "Bore plug nut", "Mesh screen & filter disc", "Top plate", "Wave spring"],
  lid: ["Water trap"],
  dsv: ["Mouthpiece", "Inhale mushroom valve", "Exhale mushroom valve"],
  loopHoses: ["Inhale hose", "Exhale hose"],
  counterlungs: ["Inhale water trap", "Exhale water trap"],
  head: ["Sensor plate", "Premix tube"],
  gasLines: ["Y-block & hoses", "Safety clip", "Diluent hose"],
  controller: ["Display bracket"], hud: ["Display bracket"],
  mounts: ["Skid plate", "Scooter ring"],
};

export function canDetach({ part, detail }: Selection) {
  return detail ? !!removableDetails[part]?.includes(detail) : removable.includes(part);
}

export function attachedTo({ part, detail }: Selection): Selection | undefined {
  if (part === "cells") return { part: "head", detail: "Sensor plate" };
  if (part === "solenoid" || part === "electronics") return { part: "head" };
  if (part === "power" && detail) return { part: detail.startsWith("Controller") ? "controller" : "electronics" };
  if (part === "gasLines" && detail === "Safety clip") return { part, detail: "Y-block & hoses" };
  return detail ? { part } : undefined;
}

export function trayOwner(selection: Selection, tray: readonly Selection[]): Selection | undefined {
  const parent = attachedTo(selection);
  return (parent && trayOwner(parent, tray)) ?? tray.find(item => keyOf(item) === keyOf(selection));
}
export function isRemoved(selection: Selection, tray: readonly Selection[]): boolean {
  return !!trayOwner(selection, tray);
}
export function togglePart(tray: readonly Selection[], selection: Selection): readonly Selection[] {
  if (!canDetach(selection)) return tray;
  const owner = trayOwner(selection, tray);
  if (owner && keyOf(owner) !== keyOf(selection)) return tray;
  return owner ? tray.filter(item => keyOf(item) !== keyOf(selection)) : [...tray, selection];
}

/** Shared translations prevent the exploded plate from pulling apart fixed hardware. */
export function assemblyOf(part: PartId): PartId {
  switch (part) {
    case "counterlungs": case "mounts": case "opv": case "oxygenMav": case "diluent": return "bag";
    case "solenoid": case "electronics": return "head";
    default: return part;
  }
}

export type RecordGroup = "cells" | "electronics" | "gas" | "scrubber";
export const recordLinks: Partial<Record<PartId, RecordGroup>> = {
  cells: "cells", power: "electronics", electronics: "electronics", controller: "electronics",
  oxygen: "gas", regulator: "gas", gasLines: "gas", scrubber: "scrubber",
};

// Stable IDs from the shipped content packs. No procedure or change to the run is encoded here.
// A step that covers several parts lists each one. The view centers on the first.
const stepParts: Record<string, PartId | readonly [PartId, ...PartId[]]> = {
  "fill-cylinders": "oxygen", "analyze-gas": "oxygen", "cells-in-air": "cells", "battery-voltages": "power", "hud-check": "hud",
  "inspect-canister": "scrubber", "scrubber-record": "scrubber", "load-scrubber": "scrubber",
  "bore-plug": "scrubber", "install-head": "head", "install-lid": "lid", "calibrate": "cells",
  "cells-in-oxygen": "cells", "water-trap-tubes": "counterlungs", "mount-canister": "scrubber",
  "inspect-loop-parts": "loopHoses", "dsv-stereo-check": "dsv", "connect-loop-hoses": "loopHoses",
  "route-cables": "electronics", "oxygen-supply": "gasLines", "cover-and-cylinder": "oxygen",
  "oxygen-on": "oxygen", "leak-down": "regulator", "computer-gases": "controller",
  "scrubber-installed": "scrubber", "voltages-and-cells-air": "cells", "oxygen-flush-and-calibration": "cells",
  "adv-and-mavs": ["diluent", "oxygenMav"], "handsets-and-hud": "hud", "close-dsv": "dsv", "setpoint-low": "controller",
  "oxygen-and-dive-time": "oxygen", "remove-electronics": "electronics", "scrubber-out": "scrubber",
  "wipe-head": "head", "sanitize-counterlungs": "counterlungs", "flush-loop-parts": "loopHoses",
};

// Steps that also cover the diver's own cylinders: the bailout and diluent tanks, which are not unit parts.
const tankSteps: ReadonlySet<string> = new Set(["fill-cylinders", "analyze-gas"]);

/** Every unit part a step covers, the one the view centers on first. */
export function partsForStep(stepId: string): readonly PartId[] {
  if (!Object.hasOwn(stepParts, stepId)) return [];
  const mapped = stepParts[stepId];
  return typeof mapped === "string" ? [mapped] : mapped;
}

export function stepPart(stepId: string): PartId | undefined {
  return partsForStep(stepId)[0];
}

/** Whether a step also covers the diver's tanks. */
export function coversTanks(stepId: string): boolean {
  return tankSteps.has(stepId);
}

/** Every step the map names, so tests can hold it to the shipped lists. */
export const mappedSteps: readonly string[] = [...new Set([...Object.keys(stepParts), ...tankSteps])];
