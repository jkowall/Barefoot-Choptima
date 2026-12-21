import { useEffect, useRef, useState } from "react";
import { updateSettings } from "../app/store";
import { bcdNames, changeLayout, defaultUnit, layout, matchTo, MAX_STAGES, profile, setCylinder, STAGE_LABEL_MAX, stageProfile, unitChoices,
  type Layout, type Rig, type Side, type Stage, type UnitOptions } from "./config";

/** A small segmented group that still works with keyboard or touch. */
export function Choices<T extends string>({ label, options, value, choose }: {
  label: string; options: Record<T, string>; value?: T; choose: (next: T) => void;
}) {
  return (
    <div className="rig-pills" role="group" aria-label={label}>
      {(Object.keys(options) as T[]).map(key => (
        <button type="button" key={key} aria-pressed={key === value} onClick={() => choose(key)}>{options[key]}</button>
      ))}
    </div>
  );
}

const fields = {
  bagColor: "Bag color", oxygen: "Oxygen cylinder", fitting: "Diluent fitting",
  controller: "Controller · right", display: "Secondary display · left",
};
const accessories = { skidPlate: "Skid plate", scooterRing: "Scooter ring" };
export function Equipment({ rig: saved, unitSetup, onUnitChange, bcdOnly, toggleBcdView }: {
  rig: Rig; unitSetup: boolean; onUnitChange: (next: UnitOptions) => void;
  bcdOnly: boolean; toggleBcdView: () => void;
}) {
  // The setup being written, shown at once: a change made while another is being written builds on
  // it and waits its turn, so no click is dropped (a stage label saved as its field is left, then
  // the button that was clicked) and neither change undoes the other.
  const [writingRig, setWritingRig] = useState<Rig>();
  const rig = writingRig ?? saved;
  // Per-layout drafts live only for this visit. Settings holds the active rig alone.
  const drafts = useRef<Partial<Record<Layout, Rig>>>({});
  const doubles = useRef<Layout>(rig.manifold ? "manifold" : "independent");
  const [editing, setEditing] = useState<Side>("left");
  const [confirm, setConfirm] = useState(false);
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState(false);
  const side = rig.matched ? "left" : editing;
  const active = rig[side];
  const unit = rig.unit ?? defaultUnit;
  // One write at a time; only the newest waiting setup is written next, since it holds every change before it.
  const busy = useRef(false);
  const waiting = useRef<Rig>(undefined);
  const savedUnit = useRef(saved.unit);
  useEffect(() => { if (!busy.current) savedUnit.current = saved.unit; }, [saved.unit]);
  const write = async (next: Rig): Promise<boolean> => {
    try {
      const failure = await updateSettings({ rig: next });
      setError(!!failure);
      if (!failure) {
        setConfirm(false);
        if (next.unit && next.unit !== savedUnit.current) onUnitChange(next.unit);
        savedUnit.current = next.unit;
      }
      return !failure;
    } catch {
      setError(true);
      return false;
    }
  };
  const save = async (next: Rig) => {
    setWritingRig(next);
    if (busy.current) { waiting.current = next; return; }
    busy.current = true;
    setWriting(true);
    try {
      let item: Rig | undefined = next;
      while (item !== undefined) {
        const ok = await write(item);
        item = waiting.current;
        waiting.current = undefined;
        // After a failed write, the change waiting on it is dropped with it: the error asks to try again.
        if (!ok) break;
      }
    } finally {
      busy.current = false;
      setWriting(false);
      setWritingRig(undefined);
    }
  };
  const switchTo = (target: Layout) => {
    if (layout(rig) === target) return;
    if (rig.mount === "doubles") doubles.current = layout(rig);
    drafts.current[layout(rig)] = rig;
    setEditing("left");
    void save({ ...(drafts.current[target] ?? changeLayout(rig, target)), media: rig.media, unit: rig.unit, regulators: rig.regulators, stages: rig.stages });
  };
  const match = (from: Side) => { void save(matchTo(rig, from)); };
  const short = (s: Side) => profile(rig[s]).name;
  const chooseUnit = (next: Partial<UnitOptions>) => void save({ ...rig, unit: { ...unit, ...next } });
  return (
    <fieldset className="rig-editor" aria-label="Equipment setup" aria-busy={writing}>
      {unitSetup ? <>
        {(Object.keys(fields) as (keyof typeof fields)[]).map(field => (
          <label className="rig-field" key={field}>{fields[field]}
            <select value={unit[field]} onChange={event => chooseUnit({ [field]: event.target.value })}>
              {Object.entries(unitChoices[field]).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select>
          </label>
        ))}
        <div className="rig-accessories">
          {(Object.keys(accessories) as (keyof typeof accessories)[]).map(field =>
            <label key={field}><input type="checkbox" checked={unit[field]}
              onChange={() => chooseUnit({ [field]: !unit[field] })} />{accessories[field]}</label>)}
        </div>
      </> : <>
      <div>
        <p className="bf-eyebrow">Tank mount</p>
        <Choices label="Tank mount" value={rig.mount}
          options={{ single: "Single", doubles: "Doubles", sidemount: "Sidemount" }}
          choose={mount => { if (mount !== rig.mount) switchTo(mount === "doubles" ? doubles.current : mount); }} />
      </div>
      {rig.mount === "doubles" && (
        <Choices label="Connection" value={rig.manifold ? "manifold" : "independent"}
          options={{ manifold: "Manifold", independent: "No manifold" }} choose={switchTo} />
      )}
      {rig.mount !== "single" && !rig.manifold && (
        <div className="rig-row">
          <span>{rig.matched ? "Matched cylinders" : "Edit each side"}</span>
          <button type="button" className="rig-action" onClick={() => {
            if (rig.matched) { setEditing("left"); void save({ ...rig, matched: false }); }
            else if (short("left") === short("right")) match("left");
            else setConfirm(true);
          }}>{rig.matched ? "Unlink" : "Relink"}</button>
        </div>
      )}
      {confirm && !rig.matched ? (
        <div className="rig-stack" role="group" aria-label="Match cylinders">
          <p>Which cylinder should both sides match?</p>
          <button type="button" className="rig-action" onClick={() => match("left")}>Use left · {short("left")}</button>
          <button type="button" className="rig-action" onClick={() => match("right")}>Use right · {short("right")}</button>
          <button type="button" className="rig-action" onClick={() => setConfirm(false)}>Cancel</button>
        </div>
      ) : (
        <>
          {!rig.matched && <Choices label="Diver’s side" value={side} choose={setEditing}
            options={{ left: "Left · " + short("left"), right: "Right · " + short("right") }} />}
          <div>
            <p className="bf-eyebrow">Material</p>
            <Choices label="Cylinder material" value={active.material} options={{ steel: "Steel", aluminum: "Aluminum" }}
              choose={material => void save(setCylinder(rig, side, { ...active, material }))} />
          </div>
          <div>
            <p className="bf-eyebrow">Size · cu ft per cylinder</p>
            <Choices label="Cylinder size" value={String(active.size) as "50" | "80" | "100"}
              options={{ "50": "50", "80": "80", "100": "100" }}
              choose={size => void save(setCylinder(rig, side, { ...active, size: Number(size) as 50 | 80 | 100 }))} />
          </div>
          <label className="rig-field">BCD
            <select value={rig.bcd} onChange={event => void save({ ...rig, bcd: event.target.value as Rig["bcd"] })}>
              {Object.entries(bcdNames).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select>
          </label>
          {rig.bcd === "halcyon" && <p className="rig-note">Blue carbon-fiber backplate with a black Halcyon wing.</p>}
          <div className="rig-accessories">
            <label><input type="checkbox" checked={rig.regulators !== false}
              onChange={() => void save({ ...rig, regulators: rig.regulators === false })} />Regulators</label>
          </div>
          <StageList stages={rig.stages ?? []} save={next => void save({ ...rig, stages: next.length === 0 ? undefined : next })} />
          <button type="button" className="rig-action" onClick={toggleBcdView}>
            {bcdOnly ? "Show full rig" : "View BCD only"}
          </button>
        </>
      )}
      </>}
      <p className="rig-note" role="status">{error ? "Could not save this change. Try again." : "Only the last setup is kept on this device."}</p>
    </fieldset>
  );
}

/**
 * Slung bailout and stage cylinders on the diver's left. The label is the diver's own text for the
 * band, saved when the field is left; the app never reads a gas from it.
 */
function StageList({ stages, save }: { stages: readonly Stage[]; save: (next: readonly Stage[]) => void }) {
  // Labels typed but not yet saved, by stage. Every action here carries them, so clicking a button
  // straight from a label field keeps what was typed. Saved stages replace them.
  const typed = useRef<Map<number, string>>(new Map());
  useEffect(() => { typed.current = new Map(); }, [stages]);
  const current = () => stages.map((stage, i) => {
    const label = typed.current.get(i);
    return label === undefined ? stage : { ...stage, label: label.trim().slice(0, STAGE_LABEL_MAX) };
  });
  const change = (index: number, stage: Partial<Stage>) => save(current().map((item, i) => (i === index ? { ...item, ...stage } : item)));
  return (
    <div className="rig-stages">
      <p className="bf-eyebrow">Bailout and stage cylinders · diver’s left</p>
      {stages.length === 0 && <p className="rig-note">None. Add up to {MAX_STAGES}.</p>}
      <ol className="rig-stage-list">
        {stages.map((stage, index) => (
          <li className="rig-stage" key={index}>
            <Choices label={`Stage ${String(index + 1)} size`} value={String(stage.size) as "40" | "80"}
              options={{ "40": stageProfile(40).name, "80": stageProfile(80).name }}
              choose={size => change(index, { size: Number(size) as Stage["size"] })} />
            <label className="rig-field">Stage {index + 1} label
              <input type="text" defaultValue={stage.label} maxLength={STAGE_LABEL_MAX} placeholder="EAN50"
                key={stage.label}
                onChange={event => { typed.current.set(index, event.target.value); }}
                onBlur={event => {
                  const label = event.target.value.trim().slice(0, STAGE_LABEL_MAX);
                  if (label !== stage.label) change(index, { label });
                }}
                onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} />
            </label>
            <button type="button" className="rig-action" onClick={() => save(current().filter((_, i) => i !== index))}>Remove stage {index + 1}</button>
          </li>
        ))}
      </ol>
      {stages.length < MAX_STAGES && (
        <button type="button" className="rig-action" onClick={() => save([...current(), { size: 40, label: "" }])}>Add a stage</button>
      )}
      <p className="rig-note">The label is your own text, shown on the cylinder’s band. The app reads nothing from it.</p>
    </div>
  );
}

