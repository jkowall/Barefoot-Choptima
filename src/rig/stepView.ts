import type { UnitGeneration } from "../checklists/types";
import { initialRig, type Media, type Rig } from "./config";
import { available } from "./controls";
import { cueFor, inTray } from "./guide";
import { coversBcd, coversTanks, parts, partsForStep, tanksForStep, type PartId, type Selection } from "./parts";
import type { Layers, View } from "./scene";

// The same list each time, so a view made again for the same step is not a change to the scene.
const emptyTray: readonly Selection[] = [];
const unitAlone: Layers = { unit: true, tanks: false, bcd: false, diver: false };

/** What the model shows for a checklist step: the parts it covers, and its motion when it has one. */
export function checklistView(base: View, generation: UnitGeneration, step?: string, media?: Media): View & { blocked: boolean } {
  const covered = step ? partsForStep(step).filter(part => available(part, base.rig)) : [];
  const [part, ...alsoParts] = covered;
  const selected: Selection | undefined = part && { part, detail: step === "bore-plug" ? "Bore plug nut" : undefined };
  const cue = step && selected && base.layers.unit
    ? cueFor(step, media ?? base.rig.media ?? "cartridge", available("oxygen", base.rig), generation) : undefined;
  const blocked = !!cue && inTray(cue, base.tray);
  return {
    ...base, selected, alsoParts, step, media, blocked, cue: blocked ? undefined : cue,
    tanksLit: step ? tanksForStep(step) : undefined, bcdLit: !!step && coversBcd(step),
  };
}

/**
 * The layers a step's own preview shows, which has no layer controls: the unit, with the tanks or
 * the BCD for a step that covers them. A step about the diver's gear alone leaves the unit out.
 */
export function stepLayers(step?: string): Layers {
  if (!step) return unitAlone;
  const tanks = coversTanks(step), bcd = coversBcd(step);
  return { unit: partsForStep(step).length > 0 || !(tanks || bcd), tanks, bcd: bcd || (tanks && partsForStep(step).length === 0), diver: false };
}

/** The runner's view of a step, or of the whole unit without one. */
export function runnerView(generation: UnitGeneration, step: string | undefined, rig: Rig = initialRig, media?: Media): View {
  return checklistView({ rig, layers: stepLayers(step), isolated: false, spread: 0, tray: emptyTray }, generation, step, media);
}

export const layerNames = { unit: "Rebreather", tanks: "Tanks", bcd: "BCD", diver: "Diver" };

export function partLabel(item: Selection, names: Readonly<Record<PartId, string>> = parts): string {
  return item.detail ?? names[item.part];
}

/** What a step's view highlights: the part in focus, the other covered parts, the tanks, and the BCD. */
export function highlightedNames(view: View, names?: Readonly<Record<PartId, string>>): readonly string[] {
  return [...view.selected ? [view.selected] : [], ...(view.alsoParts ?? []).map((part): Selection => ({ part }))]
    .map(item => partLabel(item, names))
    .concat(view.tanksLit ? layerNames.tanks : [], view.bcdLit ? layerNames.bcd : []);
}
