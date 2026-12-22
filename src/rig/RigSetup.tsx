import { useMemo, useState } from "react";
import type { UnitGeneration } from "../checklists/types";
import { useApp } from "../app/store";
import { STAGE } from "../app/words";
import { Button, ModelIcon } from "../ui";
import { initialRig } from "./config";
import { Choices, Equipment } from "./Equipment";
import type { View } from "./scene";
import { SetupPicker } from "./SetupPicker";
import { setupName } from "./setups";
import { Viewport } from "./Viewport";
import "./viewer.css";

const partNames = { unit: "Unit setup", tanks: "Tanks & BCD" };
type Part = keyof typeof partNames;

/** What the preview shows beside each group of fields: the unit alone, or the whole rig from behind. */
const previewLayers: Record<Part, View["layers"]> = {
  unit: { unit: true, tanks: false, bcd: false, diver: false },
  tanks: { unit: true, tanks: true, bcd: true, diver: false },
};

/** Settings > Rig setup: the one place the saved rig is changed, with the model on request. */
export function RigSetup({ generation }: { generation: UnitGeneration }) {
  const rig = useApp(state => state.settings?.rig) ?? initialRig;
  const [part, setPart] = useState<Part>("unit");
  const [shown, setShown] = useState(false);
  const view = useMemo<View>(() => ({ rig, layers: previewLayers[part], isolated: false, spread: 0, tray: [] }), [rig, part]);
  return (
    <div className="rig-setup">
      <SetupPicker rig={rig} />
      <Choices label="Rig setup" options={partNames} value={part} choose={setPart} />
      <div><Button icon={<ModelIcon />} onClick={() => setShown(!shown)} variant="secondary">{shown ? STAGE.hide3d : STAGE.show3d}</Button></div>
      {shown && (
        <section className="rig-step" aria-label="3D preview">
          <Viewport generation={generation} view={view} rear={part === "tanks"} />
          <p className="rig-note">Illustration only. The model cannot verify installation.</p>
        </section>
      )}
      <Equipment key={setupName(rig)} rig={rig} unitSetup={part === "unit"} />
    </div>
  );
}
