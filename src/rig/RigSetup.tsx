import { useMemo, useState, type ReactNode } from "react";
import type { UnitGeneration } from "../checklists/types";
import { useApp } from "../app/store";
import { SETTINGS } from "../app/words";
import { initialRig } from "./config";
import { Choices, Equipment } from "./Equipment";
import type { View } from "./scene";
import { SetupPicker } from "./SetupPicker";
import { setupName } from "./setups";
import { Viewport } from "./Viewport";
import "./viewer.css";

export type RigPart = "unit" | "parts" | "tanks";

const unitLayers: View["layers"] = { unit: true, tanks: false, bcd: false, diver: false };
/** What the model shows beside each group of fields: the unit alone, or the whole rig from behind. */
const previewLayers: Record<RigPart, View["layers"]> = {
  unit: unitLayers,
  parts: unitLayers,
  tanks: { unit: true, tanks: true, bcd: true, diver: false },
};

/**
 * Settings > Unit and rig: the unit itself (`children`: its generation, serial, and pressure unit),
 * then the one place the saved rig is changed, with the model in view as it changes. The saved
 * setups show only with the rig's own fields: switching one never changes the unit itself.
 */
export function RigSetup({ generation, start, children }: { generation: UnitGeneration; start: RigPart; children: ReactNode }) {
  const rig = useApp(state => state.settings?.rig) ?? initialRig;
  const [part, setPart] = useState(start);
  const view = useMemo<View>(() => ({ rig, layers: previewLayers[part], isolated: false, spread: 0, tray: [] }), [rig, part]);
  return (
    <div className="rig-setup">
      <Choices label={SETTINGS.unitTitle} options={SETTINGS.unitParts} value={part} choose={setPart} />
      {part !== "unit" && <SetupPicker rig={rig} />}
      <section className="rig-step rig-setup__model" aria-label="3D preview">
        <Viewport generation={generation} view={view} rear={part === "tanks"} />
      </section>
      <p className="rig-note">{SETTINGS.modelNote}{part !== "unit" && ` ${SETTINGS.rigIntro}`}</p>
      {part === "unit"
        ? <div className="bf-settings__group">{children}</div>
        : <Equipment key={setupName(rig)} rig={rig} unitSetup={part === "parts"} />}
    </div>
  );
}
