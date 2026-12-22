import type { UnitGeneration } from "../checklists/types";
import { defaultUnit, type Rig } from "./config";
import type { PartId, Selection } from "./parts";

// The labels describe changes to the illustration. These controls have no
// access to the checklist engine or to recorded readings.
type Control = readonly [id: string, action: string, undo: string];
const button = (id: string, label: string): Control => [id, "Press " + label, "Release " + label];
const connection = (id: string, label: string): Control => [id, "Disconnect " + label, "Connect " + label];
const screw = (id: string, label: string): Control => [id, "Turn " + label, "Reset " + label];
const slide = (id: string, label: string): Control => [id, "Slide out " + label, "Return " + label];
const snap = (id: string, label: string): Control => [id, "Unclip " + label, "Clip " + label];
const cover: Control = ["cover", "Open cover", "Close cover"];
const actions: Partial<Record<PartId, Control[]>> = {
  lid: [["lidLock", "Rotate lid", "Reset lid"]],
  head: [["headLock", "Rotate head", "Reset head"], ...["1", "2", "3C", "3H"].map(id => connection("cell" + id, id))],
  dsv: [["dsv", "Push DSV lever", "Pull DSV lever"]],
  oxygen: [screw("oxygenWheel", "handwheel")],
  regulator: [screw("dinWheel", "DIN wheel")],
  oxygenMav: [button("oxygenButton", "MAV"), connection("mavEnd", "hose")],
  diluent: [button("diluentButton", "diaphragm"), connection("diluentEnd", "hose"), ["diluentShutoff", "Slide shutoff", "Reset shutoff"]],
  solenoid: [connection("solenoidEnd", "hose")],
  controller: [connection("controllerPlug", "cable"), button("controllerButton", "buttons")],
  hud: [connection("hudPlug", "cable"), button("hudButton", "button")],
  electronics: [cover, slide("soloSlide", "SOLO"), slide("oboeSlide", "OBOE"),
    connection("controllerPlug", "controller"), connection("hudPlug", "display")],
  bag: [cover, ["zipper", "Unzip front pocket", "Zip front pocket"], ["rearZipper", "Unzip rear pocket", "Zip rear pocket"]],
  mounts: [snap("upperLeftSnap", "left shoulder"), snap("upperRightSnap", "right shoulder"),
    snap("lowerLeftSnap", "left waist"), snap("lowerRightSnap", "right waist")],
};

export function available(part: PartId, rig: Rig) {
  return rig.unit?.oxygen !== "offboard" || (part !== "oxygen" && part !== "regulator");
}

export function controlsFor({ part, detail }: Selection, rig: Rig, generation: UnitGeneration): Control[] {
  const options = rig.unit ?? defaultUnit;
  switch (part) {
    case "scrubber": return rig.media === "granular" ? [["empty", "Empty granules", "Fill granules"]] : [];
    case "opv": return [screw("opvDial", "dial"), button("opvButton", "valve"),
      ...generation === "gen2" ? [["opvCord", "Pull cord", "Release cord"] as const] : []];
    case "mounts": return [...actions.mounts!, ...options.oxygen === "offboard" ? [] :
      [snap("camLeft", "left cam"), snap("camRight", "right cam")]];
    case "loopHoses": return ["Inhale", "Exhale"].filter(side => !detail || detail.startsWith(side))
      .flatMap(side => [connection(side.toLowerCase() + "Dsv", side.toLowerCase() + " DSV end"),
        connection(side.toLowerCase() + "Lung", side.toLowerCase() + " lung end")]);
    case "gasLines": {
      const oxygen: Control[] = [connection("supplyEnd", "supply"), connection("mavEnd", "MAV"),
        connection("solenoidEnd", "solenoid"), ["shutoff", "Slide O₂ shutoff", "Reset O₂ shutoff"]];
      const diluent: Control[] = [connection("diluentEnd", "diluent"), ["diluentShutoff", "Slide diluent shutoff", "Reset diluent shutoff"]];
      return !detail ? [...oxygen, ...diluent] : detail === "Diluent hose" ? diluent : oxygen;
    }
    default: return actions[part] ?? [];
  }
}
