import { useId, useState, type ReactNode } from "react";
import type { UnitGeneration } from "../checklists/types";
import { compareInstants, nextStep, progress, staleSteps, stepsToReverify } from "../engine";
import { navigate } from "../app/hooks";
import { exploreFrom, openStatusRecords, selectCell, selectRun, updateSettings, useApp, type LoadedRun } from "../app/store";
import { runTitle } from "../app/content";
import { GENERATION_SHORT } from "../app/words";
import { Button, ChevronRightIcon, ModelIcon } from "../ui";
import { bcdNames, defaultUnit, initialRig, mediaNames, rigLabel, unitChoices, type Media } from "./config";
import { available, controlsFor } from "./controls";
import { Choices, Equipment } from "./Equipment";
import type { DiverPose } from "./framing";
import { cueFor, inTray } from "./guide";
import { recordedMedia } from "./media";
import { canDetach, coversTanks, isRemoved, keyOf, partIds, parts, partsForStep, recordLinks, stepPart, togglePart, trayOwner, type PartId, type Selection } from "./parts";
import type { Details, Face, Layers, View } from "./scene";
import { Viewport } from "./Viewport";
import "./viewer.css";

const stages = {
  unit: { unit: true, tanks: false, bcd: false, diver: false },
  rig: { unit: true, tanks: true, bcd: true, diver: false },
  diver: { unit: true, tanks: true, bcd: true, diver: true },
};
const layerNames = { unit: "Rebreather", tanks: "Tanks", bcd: "BCD", diver: "Diver" };
const layerKeys = Object.keys(layerNames) as (keyof Layers)[];
type Stage = keyof typeof stages;
const modeNames = { parts: "Parts", gear: "Equipment", follow: "Checklist" };
const gearNames = { cylinders: "Tanks & BCD", rebreather: "Unit setup" };
const assemblies = {
  cells: "Oxygen cells", power: "Batteries", scrubber: "Scrubber", lid: "Lid",
  dsv: "Mouthpiece", loopHoses: "Hoses", counterlungs: "Counterlungs", head: "Head",
} satisfies Partial<Record<PartId, string>>;
const unitView: View = { rig: initialRig, layers: stages.unit, isolated: false, spread: 0, tray: [] };

/** Said wherever the model is shown (AGENTS.md: the explorer is an illustration of the unit). */
const ILLUSTRATION_NOTE = "Illustration only. The model cannot verify installation.";

export function RigShortcut({ generation }: { generation: UnitGeneration }) {
  const rig = useApp(state => state.settings?.rig) ?? initialRig;
  const noteId = useId();
  return (
    <button type="button" className="rig-shortcut" onClick={() => { exploreFrom("today"); navigate("explorer"); }} aria-describedby={noteId}>
      <ModelIcon />
      <span className="rig-shortcut-copy">
        <strong>Explore in 3D</strong>
        <span className="rig-note">{GENERATION_SHORT[generation]}, {rigLabel(rig)}, {bcdNames[rig.bcd]}</span>
        <span className="rig-note" id={noteId}>{ILLUSTRATION_NOTE}</span>
      </span>
      <ChevronRightIcon />
    </button>
  );
}

function partLabel(item: Selection) {
  return item.detail ?? parts[item.part];
}

/** Everything a checklist step covers, named as the explorer names its parts and layers. */
function coveredNames(step: string) {
  return [...partsForStep(step).map(part => parts[part]), ...coversTanks(step) ? [layerNames.tanks] : []];
}

/** What a step preview highlights: the part in focus, the other covered parts, and the tanks. */
function highlightedNames(view: View) {
  return [...view.selected ? [partLabel(view.selected)] : [], ...(view.alsoParts ?? []).map(part => parts[part]),
    ...view.tanksLit ? [layerNames.tanks] : []];
}

const fixed: Partial<Record<PartId, string>> = {
  counterlungs: "Both counterlungs stay in the bag. Select a water trap tube to remove it.",
  bag: "The front zipper runs below the cutter. The cable zipper and the opening of the scrubber cover are on the rear.",
  mounts: "The four bolt snaps stay on the unit. Each clips to a harness D-ring.",
  electronics: "The cover conceals the paired SOLO and OBOE canisters. Both stay tethered to the head.",
  solenoid: "The solenoid stays on the electronics head.",
  opv: "The OPV sits below the oxygen MAV on the diver’s right. It stays attached.",
  oxygenMav: "The oxygen MAV sits above the OPV on the diver’s right. It stays attached.",
  diluent: "The diluent ADV/MAV stays on the diver’s left side.",
};

function currentStep(run: LoadedRun) {
  if (!run.content) return;
  const { definition, text } = run.content;
  return stepsToReverify(definition, run.state)[0] ?? nextStep(definition, run.state)?.stepId ?? staleSteps(definition, text, run.state)[0];
}

function checklistView(base: View, run?: LoadedRun, step?: string): View & { blocked: boolean } {
  const mapped = step && stepPart(step);
  const part = mapped && available(mapped, base.rig) ? mapped : undefined;
  const selected = part ? { part, detail: step === "bore-plug" ? "Bore plug nut" : undefined } : undefined;
  const alsoParts = step ? partsForStep(step).filter(other => other !== part && available(other, base.rig)) : [];
  const tanksLit = !!step && coversTanks(step);
  const assembly = run?.content?.definition.kind === "assembly";
  const media = assembly ? recordedMedia(run.state) : undefined;
  const cue = assembly && step && selected && base.layers.unit
    ? cueFor(step, media ?? base.rig.media ?? "cartridge", available("oxygen", base.rig), run.state.generation) : undefined;
  const blocked = !!cue && inTray(cue, base.tray);
  return { ...base, selected, alsoParts, tanksLit, step, media, blocked, cue: blocked ? undefined : cue };
}

function Follow({ run, step }: { run?: LoadedRun; step?: string }) {
  if (!run?.content) return <p className="rig-note">No active checklist for this generation. Start a list on Today to follow it here.</p>;
  const { definition, text } = run.content;
  const counts = progress(definition, run.state);
  const number = definition.sections.flatMap(s => s.steps).find(s => s.id === step)?.officialNumber;
  const review = step && (stepsToReverify(definition, run.state).includes(step) || staleSteps(definition, text, run.state).includes(step));
  const names = step ? coveredNames(step) : [];
  return (
    <div className="rig-stack">
      <div>
        <p className="bf-eyebrow">{runTitle(text, run.state.sectionIds)}</p>
        <p className="rig-count">{counts.completed} recorded · {counts.skipped} skipped · {counts.pending} pending</p>
      </div>
      <p>{number != null && <strong>Step {number} · </strong>}{names.length ? names.join(", ") : step ? "No specific part for this step" : "No pending step"}</p>
      {review && <p className="rig-warning">Review in the checklist</p>}
      <p className="rig-note">The preview follows the checklist. It cannot confirm installation.</p>
      <Button onClick={() => { selectRun(run.runId); navigate("run"); }}>Return to checklist</Button>
    </div>
  );
}

/** Kept beside the active step, so focusing a step never requires leaving the runner. */
export function StepModel({ run, step }: { run: LoadedRun; step: string }) {
  const rig = useApp(state => state.settings?.rig) ?? initialRig;
  const generation = run.state.generation;
  const mapped = stepPart(step);
  // The preview has no layer controls, so a step that covers the tanks shows them.
  const layers = coversTanks(step) ? { ...unitView.layers, tanks: true } : unitView.layers;
  const view = checklistView({ ...unitView, rig, layers }, run, step);
  const id = view.selected?.part;
  return (
    <section className="rig-step">
      <div className="rig-row"><span className="bf-eyebrow">{GENERATION_SHORT[generation]} · Step preview</span>
        <span>{view.cue && step === "cover-and-cylinder" ? "Rear cover & oxygen cylinder" : highlightedNames(view).join(", ") || "Whole unit"}</span></div>
      <Viewport generation={generation} view={view} />
      {mapped && !id && <p className="rig-note">Offboard oxygen selected. The onboard bottle and regulator are hidden.</p>}
      <p className="rig-note">
        {id === "scrubber" && <>{mediaNames[view.media ?? rig.media ?? "cartridge"]} preview from {view.media ? "this checklist" : "equipment settings"}. </>}
        {ILLUSTRATION_NOTE}
      </p>
    </section>
  );
}

/** The rig explorer: a screen of its own, with `back` as the way out. */
export function RigViewer({ generation, back }: { generation: UnitGeneration; back: ReactNode }) {
  const { settings, runs, currentRunId, cells } = useApp();
  const rig = settings?.rig ?? initialRig;
  const active = runs.filter(run => run.content && run.state.generation === generation && run.state.status === "active")
    .sort((a, b) => compareInstants(b.state.lastEventAt, a.state.lastEventAt));
  const [followId, setFollowId] = useState<string>();
  const run = active.find(r => r.runId === (followId ?? currentRunId)) ?? active[0];
  const step = run && currentStep(run);
  const associated = step && stepPart(step);
  const [mode, setMode] = useState<keyof typeof modeNames>("parts");
  const [gear, setGear] = useState<keyof typeof gearNames>("cylinders");
  const [actions, setActions] = useState<string[]>([]);
  const [layers, setLayers] = useState<Layers>(stages.unit);
  const [diverPose, setDiverPose] = useState<DiverPose>("auto");
  const [selected, setSelected] = useState<Selection>();
  const [face, setFace] = useState<Face>();
  const [details, setDetails] = useState<Details>({});
  const [tray, setTray] = useState<readonly Selection[]>([]);
  const [isolated, setIsolated] = useState(false);
  const [spread, setSpread] = useState(0);
  const [wholeSpread, setWholeSpread] = useState(0);
  const [mediaSave, setMediaSave] = useState<"idle" | "writing" | "error">("idle");
  const following = mode === "follow";
  const id = selected?.part;
  const detailList = id ? details[id] : undefined;
  const canExplode = !isolated || !!(id && detailList?.some(detail => canDetach({ part: id, detail })));
  const visibleLayers = isolated ? stages.unit : layers;
  const bcdOnly = visibleLayers.bcd && !visibleLayers.diver && !visibleLayers.unit && !visibleLayers.tanks;
  const owner = selected && trayOwner(selected, tray);
  const parentOut = id && isRemoved({ part: id }, tray);
  const controls = selected && !owner ? controlsFor(selected, rig, generation)
    .filter(([action]) => !(action === "cover" && isolated && id === "electronics")) : [];
  const unit = rig.unit ?? defaultUnit;
  const records = id && recordLinks[id];
  const cell = id === "cells" && selected?.detail
    ? cells.find(entry => entry.state.status === "in-service" && "Cell " + entry.state.position === selected.detail)
    : undefined;
  const stage = (Object.keys(stages) as Stage[]).find(k => layerKeys.every(layer => layers[layer] === stages[k][layer]));
  const preview = following ? checklistView({ ...unitView, rig, layers, tray, diverPose }, run, step) : undefined;
  const view: View = preview ?? { rig, layers, tray, diverPose, selected: mode === "parts" ? selected : undefined, isolated, actions, spread: canExplode ? spread / 100 : 0 };
  const focus = view.selected;
  function toggleAction(action: string) {
    if (action === "rearZipper" && (layers.diver || layers.bcd || layers.tanks)) isolate();
    if (action === "cover") {
      setIsolated(false);
      setSpread(0);
      setLayers(stages.unit);
    }
    setActions(current => current.includes(action) ? current.filter(key => key !== action) : [...current, action]);
  }
  function movePart(item: Selection) {
    if (item.detail === "Safety clip") setActions(current => current.filter(key => key !== "shutoff"));
    setTray(togglePart(tray, item));
  }
  function gearView(next: keyof typeof gearNames) {
    setGear(next);
    if (next === "rebreather") setLayers(stages.unit);
    else setLayers(current => ({ ...current, tanks: true, bcd: true }));
  }
  async function changeMedia(media: Media) {
    if (mediaSave === "writing" || media === (rig.media ?? "cartridge")) return;
    setMediaSave("writing");
    try {
      const failed = await updateSettings({ rig: { ...rig, media } });
      setMediaSave(failed ? "error" : "idle");
      if (!failed) {
        setSelected(item => item?.part === "scrubber" ? { part: "scrubber" } : item);
        setTray(items => items.filter(item => item.part !== "scrubber" || !item.detail));
        setActions(current => current.filter(key => key !== "empty"));
      }
    } catch { setMediaSave("error"); }
  }
  // A group taken out on its own is often shown apart. The whole comes back as it was left.
  function isolate() {
    if (!isolated) setWholeSpread(spread);
    setIsolated(true);
  }
  function showWhole() {
    if (isolated) setSpread(wholeSpread);
    setIsolated(false);
  }
  function changeStage(next: Stage) {
    showWhole();
    setLayers(stages[next]);
  }
  function pick(item: Selection) {
    setMode("parts");
    setSelected(item);
    if (!layers.unit) setLayers({ ...layers, unit: true });
  }
  function changeMode(next: keyof typeof modeNames) {
    setMode(next);
    setIsolated(false);
    if (next === "gear") { setSpread(0); gearView(gear); }
    if (next === "follow") {
      setSpread(0);
      if (step === "cover-and-cylinder" && layers.unit) setLayers(stages.unit);
    }
    if (next === "parts") setLayers(current => ({ ...current, unit: true }));
  }
  function toggleLayer(k: keyof Layers) {
    showWhole();
    setLayers({ ...visibleLayers, [k]: !visibleLayers[k] });
  }

  return (
    <section className="rig" aria-label="3D equipment">
      <div className="rig-top">
        <div className="rig-title">
          {back}
          <h1>Rig explorer</h1>
          <p className="bf-eyebrow">{GENERATION_SHORT[generation]}</p>
        </div>
        <Choices label="View stage" options={{ unit: "Unit", rig: "Rig", diver: "Diver" }} value={isolated ? undefined : stage} choose={changeStage} />
        {visibleLayers.diver && (
          <div className="rig-pose">
            <span className="bf-eyebrow">Pose</span>
            <Choices label="Diver pose" options={{ auto: "Auto", upright: "Upright", prone: "Prone" }} value={diverPose} choose={setDiverPose} />
          </div>
        )}
      </div>
      <div className="rig-main">
        <div className="rig-visual">
          <div className="rig-studio">
            <Viewport generation={generation} view={view} rear={mode === "gear" && gear === "cylinders" && visibleLayers.tanks} onFace={setFace} onPick={pick} onDetails={setDetails} />
            <div className="rig-caption">
              <span>{isolated ? "Isolated" : spread > 0 ? "Exploded" : bcdOnly ? "BCD only" : face ?? "3D view"}</span>
              <span>{highlightedNames(view).join(", ") || "Drag to rotate"}</span>
            </div>
          </div>
          <div className="rig-layers" role="group" aria-label="Visible layers">
            {layerKeys.map(k => (
              <button type="button" key={k} aria-pressed={visibleLayers[k]}
                disabled={visibleLayers[k] && layerKeys.filter(key => visibleLayers[key]).length === 1}
                onClick={() => toggleLayer(k)}>
                <svg viewBox="0 0 22 18" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                  <path d="M1 9Q11 -4 21 9Q11 22 1 9Z"/><circle cx="11" cy="9" r="3"/>
                  {!visibleLayers[k] && <path d="M3 1L19 17"/>}
                </svg>{layerNames[k]}
              </button>
            ))}
          </div>
        </div>
        <div className="rig-panel">
          <Choices label="Explorer panel" options={modeNames} value={mode} choose={changeMode} />
          {mode === "gear" && <Choices label="Equipment category" options={gearNames} value={gear} choose={gearView} />}
          <div hidden={mode !== "gear"}>
            <Equipment rig={rig} unitSetup={gear === "rebreather"} bcdOnly={bcdOnly}
              toggleBcdView={() => setLayers(bcdOnly ? stages.rig : { ...stages.rig, unit: false, tanks: false })}
              onUnitChange={next => {
                // A color or tank change should never empty the diver's tray.
                const present = (item: Selection) => {
                  if (!available(item.part, { ...rig, unit: next })) return false;
                  if (item.detail === "Skid plate") return next.skidPlate;
                  if (item.detail === "Scooter ring") return next.scooterRing;
                  if (item.part === "controller" && item.detail) return next.controller === "nerd2";
                  if (item.part === "power" && item.detail?.startsWith("Controller")) return next.controller === "petrel3";
                  return true;
                };
                setSelected(item => item && present(item) ? item : undefined);
                setTray(items => items.filter(present));
              }} />
          </div>
          {mode === "follow" && (
            <>
              {active.length > 1 && <label className="rig-field">Active list
                <select value={run?.runId} onChange={e => setFollowId(e.target.value)}>
                  {active.map(r => <option key={r.runId} value={r.runId}>{runTitle(r.content!.text, r.state.sectionIds)} · {new Date(r.state.startedAt).toLocaleString()}</option>)}
                </select>
              </label>}
              <Follow run={run} step={step} />
              {view.media && focus?.part === "scrubber" && <p className="rig-note">{mediaNames[view.media]} preview from this checklist.</p>}
              {preview?.blocked && <p className="rig-note">Assembly motion is off while a related part is in the tray.</p>}
              {associated && !focus && <p className="rig-note">Offboard oxygen selected. The onboard bottle and regulator are hidden.</p>}
              {preview?.tanksLit && !layers.tanks && <p className="rig-note">Tanks hidden</p>}
              {focus && (!layers.unit || isRemoved(focus, tray)) && <p className="rig-note">{!layers.unit ? "Rebreather hidden" : "Part in tray"}</p>}
              {focus && <Button onClick={() => { pick(focus); isolate(); }}>Inspect part</Button>}
            </>
          )}
          {mode === "parts" && (
            <>
              <div hidden={!canExplode}>
                <div className="rig-row">
                  <label className="bf-eyebrow" htmlFor="rig-spread">Exploded view</label>
                  <button className="rig-action" type="button" onClick={() => {
                    setLayers(l => ({ ...l, unit: true })); setSpread(spread ? 0 : 100);
                  }}>{spread ? "Assemble" : "Explode"}</button>
                </div>
                <input type="range" min="0" max="100" step="1" id="rig-spread" value={spread} aria-valuetext={spread + "%"}
                  onChange={e => { setLayers(l => ({ ...l, unit: true })); setSpread(Number(e.target.value)); }} />
              </div>
              <label className="rig-field">Component · {partIds.length} groups
                <select value={id ?? ""} onChange={e => {
                  if (e.target.value) pick({ part: e.target.value as PartId });
                  else { setSelected(undefined); setIsolated(false); }
                }}>
                  <option value="">Whole unit</option>
                  {partIds.map((part, i) => <option key={part} value={part} disabled={!available(part, rig)}>{i + 1}. {parts[part]}{!available(part, rig) ? " (offboard)" : isRemoved({ part }, tray) ? " (in tray)" : ""}</option>)}
                </select>
              </label>
              {selected && id ? (
                <>
                  {id === "scrubber" && (
                    <div>
                      <p className="bf-eyebrow">Scrubber preview</p>
                      <Choices label="Scrubber preview" value={rig.media ?? "cartridge"} options={mediaNames}
                        choose={media => void changeMedia(media)} />
                      {mediaSave === "error" && <p role="alert">Could not save this change. Try again.</p>}
                    </div>
                  )}
                  {detailList?.length && !parentOut ? (
                    <label className="rig-field">Individual part
                      <select value={selected.detail ?? ""} onChange={e => {
                        pick({ part: id, detail: e.target.value || undefined });
                        if (e.target.value) { isolate(); setSpread(e.target.value === "Granular absorbent" ? 0 : 100); }
                      }}>
                        <option value="">Entire group</option>
                        {detailList.map(detail => <option key={detail} value={detail}>{detail}{isRemoved({ part: id, detail }, tray) ? " (in tray)" : ""}</option>)}
                      </select>
                    </label>
                  ) : null}
                  {!selected.detail && fixed[id] && <p className="rig-note">{fixed[id]}</p>}
                  {!selected.detail && !fixed[id] && !canDetach(selected) &&
                    <p className="rig-note">Choose an individual part to remove it.</p>}
                  <div className="rig-buttons">
                    <Button onClick={() => { if (isolated) showWhole(); else isolate(); if (!layers.unit) setLayers(stages.unit); }}>{isolated ? "Show all" : "Isolate"}</Button>
                    {owner ? <Button variant="primary" onClick={() => movePart(owner)}>
                      {keyOf(owner) === keyOf(selected) ? "Attach" : "Attach " + partLabel(owner)}
                    </Button> : canDetach(selected) && <Button onClick={() => movePart(selected)}>Detach</Button>}
                  </div>
                  {controls.length > 0 && <div className="rig-actions" role="group" aria-label="Model controls">
                    {controls.map(([key, action, undo]) => <button type="button" className={key === "cover" ? "rig-action rig-cover" : "rig-action"} key={key}
                      aria-pressed={actions.includes(key)}
                      disabled={key === "shutoff" && !isRemoved({ part: "gasLines", detail: "Safety clip" }, tray)}
                      onClick={() => toggleAction(key)}>{actions.includes(key) ? undo : action}</button>)}
                    {controls.some(([key]) => key === "shutoff") && !isRemoved({ part: "gasLines", detail: "Safety clip" }, tray) &&
                      <p className="rig-note">The safety clip holds the O₂ shutoff in place.</p>}
                  </div>}
                  {cell && <button type="button" className="rig-link" onClick={() => {
                    selectCell(cell.record.id);
                    navigate("cells");
                  }}>Cell history · {cell.record.serial} <ChevronRightIcon /></button>}
                  {records && <button type="button" className="rig-link" onClick={() => {
                    openStatusRecords(records);
                    navigate("status");
                  }}>View {records === "cells" ? "cell" : records} records <ChevronRightIcon /></button>}
                </>
              ) : (
                <>
                  <p className="rig-note">Select a part on the model or in the list to inspect, detach or reattach it.</p>
                  <div className="rig-quick">
                    <p className="bf-eyebrow">Inspect an assembly</p>
                    {(Object.keys(assemblies) as (keyof typeof assemblies)[]).map(part => (
                      <button type="button" className="rig-action" key={part} onClick={() => {
                        pick({ part }); isolate(); setSpread(100);
                      }}>{assemblies[part]} <ChevronRightIcon /></button>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
      {tray.length > 0 && (
        <div className="rig-tray">
          <div className="rig-row"><p className="bf-eyebrow">Parts tray · {tray.length}</p>
            <button className="rig-action" type="button" onClick={() => { setTray([]); setActions([]); }}>Restore all</button></div>
          <div className="rig-buttons">{tray.map(item => {
            const blocked = trayOwner(item, tray) !== item;
            return <button className="rig-action" type="button" key={keyOf(item)} disabled={blocked}
              onClick={() => movePart(item)}>{!blocked && "Attach · "}{item.detail && parts[item.part] + " · "}{partLabel(item)}</button>;
          })}</div>
        </div>
      )}
      <div className="rig-bottom">
        <span>{rigLabel(rig)} · {bcdNames[rig.bcd]}</span>
        <span>{unitChoices.bagColor[unit.bagColor]} · {unitChoices.oxygen[unit.oxygen]} O₂ · {unitChoices.controller[unit.controller]} + {unitChoices.display[unit.display]}</span>
        <span>Illustrative only. No fit or installation verification.</span>
      </div>
    </section>
  );
}
