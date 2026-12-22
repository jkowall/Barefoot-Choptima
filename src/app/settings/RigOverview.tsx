import { useMemo, useSyncExternalStore } from "react";
import { bcdNames, defaultUnit, initialRig, mediaNames, rigLabel, stageProfile, unitChoices } from "../../rig/config";
import type { View } from "../../rig/scene";
import { setupName } from "../../rig/setups";
import { Viewport } from "../../rig/Viewport";
import type { Settings } from "../../storage";
import { Button } from "../../ui";
import { openSettingsSection } from "../store";
import { unitSerialOf } from "../unit";
import { FIRST_RUN, SETTINGS } from "../words";
import "../../rig/viewer.css";

/** The width from which a screen has room beside its list, as in the style sheets. */
const WIDE = "(min-width: 900px)";

function watchWide(changed: () => void): () => void {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
}

/** Whether there is room beside the list. The model is not loaded where it would not show. */
export function useWide(): boolean {
  return useSyncExternalStore(watchWide, () => window.matchMedia(WIDE).matches);
}

/** The list is mostly passed through on the way to a row, so the model waits for someone who stays. */
const SETTLE_MS = 600;

/** Beside the list of Settings on a wide screen: the diver's rig, and what it is made of. */
export function RigOverview({ settings }: { readonly settings: Settings }) {
  const rig = settings.rig ?? initialRig;
  const view = useMemo<View>(() => ({ rig, layers: { unit: true, tanks: true, bcd: true, diver: false }, isolated: false, spread: 0, tray: [] }), [rig]);
  if (settings.generation === undefined) return null;
  const words = SETTINGS.overview;
  const unit = rig.unit ?? defaultUnit;
  const stages = (rig.stages ?? []).map(({ size, label }) => [stageProfile(size).name, label].filter((text) => text !== "").join(" "));
  const extras = [...(unit.skidPlate ? [words.skidPlate] : []), ...(unit.scooterRing ? [words.scooterRing] : [])];
  const facts: readonly (readonly [string, string])[] = [
    [words.generation, FIRST_RUN.generationOptions[settings.generation]],
    [FIRST_RUN.unitSerialLabel, unitSerialOf(settings) ?? SETTINGS.values.notEntered],
    [words.tanks, rigLabel(rig)],
    [words.bcd, bcdNames[rig.bcd]],
    [words.stages, stages.length === 0 ? words.none : stages.join(", ")],
    [words.oxygen, unitChoices.oxygen[unit.oxygen]],
    [words.scrubber, mediaNames[rig.media ?? "cartridge"]],
    [words.controller, unitChoices.controller[unit.controller]],
    [words.display, unitChoices.display[unit.display]],
    ...(extras.length === 0 ? [] : [[words.extras, extras.join(", ")] as const]),
  ];
  return (
    <section aria-labelledby="settings-rig" className="bf-rig-overview">
      <div className="bf-rig-overview__head">
        <h2 className="bf-panel__title" id="settings-rig">{setupName(rig)}</h2>
        <Button onClick={() => openSettingsSection("rig")} variant="secondary">{words.change}</Button>
      </div>
      <div className="rig-step"><Viewport delay={SETTLE_MS} generation={settings.generation} rear view={view} /></div>
      <p className="bf-panel__note">{SETTINGS.modelNote}</p>
      <dl className="bf-rig-overview__facts">
        {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
    </section>
  );
}
