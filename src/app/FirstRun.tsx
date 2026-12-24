import { useRef, useState } from "react";
import type { UnitGeneration } from "../checklists/types";
import type { PressureUnit } from "../engine";
import { DIVER_NAME_MAX_LENGTH, UNIT_SERIAL_MAX_LENGTH } from "../storage";
import type { Settings } from "../storage";
import { Button, Callout, CheckIcon, ChevronLeftIcon, ChevronRightIcon, InlineFlag, SegmentedChoice, Stage, TextField, UnofficialNotice } from "../ui";
import { FirstRunAccount } from "./FirstRunAccount";
import { clearHeldFirstRun, holdFirstRun, readHeldFirstRun } from "./firstRunHeld";
import { navigate } from "./hooks";
import { ImportPanel } from "./settings/ImportPanel";
import { unitStill } from "./stills";
import { useUnitModel } from "./unitModel";
import { trimmedOrAbsent, updateSettings, useApp } from "./store";
import { useSyncs, useSyncStatus } from "./sync";
import { unitSerialOf } from "./unit";
import { ERRORS, FIRST_RUN, NOTICE_VERSION, STAGE } from "./words";

type Acknowledgement = NonNullable<Settings["acknowledgement"]>;

/** What setup asks for, as chosen and typed so far. */
export interface Choices {
  readonly generation: UnitGeneration | undefined;
  readonly pressureUnit: PressureUnit | undefined;
  readonly diverName: string;
  readonly unitSerial: string;
}

/**
 * First run: the safety acknowledgement, then setup. Nothing else in the app is reachable until
 * the settings record holds an acknowledgement of the current notice version and a unit
 * generation (`firstRunComplete`). A record without an acknowledgement, from an older build or an
 * import, shows the acknowledgement again and keeps the diver's choices; a record without a
 * generation opens setup. No screen picks a generation for the diver. A sign-in from setup leaves the
 * page, so what was accepted and chosen is held for the way back (`firstRunHeld.ts`).
 */
export function FirstRun() {
  const settings = useApp((state) => state.settings);
  const acknowledged = settings?.acknowledgement?.noticeVersion === NOTICE_VERSION;
  const [held] = useState(readHeldFirstRun);
  const [step, setStep] = useState<"acknowledge" | "setup">(acknowledged || held !== undefined ? "setup" : "acknowledge");
  const [accepted, setAccepted] = useState<Acknowledgement | undefined>(acknowledged ? settings?.acknowledgement : held?.acknowledgement);
  const [failed, setFailed] = useState(false);
  // What setup held when the diver went back to the notice or left to sign in, with the record it was filled in over: a
  // record that arrives since then (an import) replaces it.
  const [kept, setKept] = useState<{ readonly over: string | undefined; readonly choices: Choices } | undefined>(held);

  const accept = async () => {
    const acknowledgement: Acknowledgement = { at: new Date(Date.now()).toISOString(), noticeVersion: NOTICE_VERSION };
    setAccepted(acknowledgement);
    // A stored record that already holds the diver's choices needs only the acceptance.
    if (settings?.generation !== undefined) {
      const error = await updateSettings({ acknowledgement });
      setFailed(error !== undefined);
      if (error === undefined) navigate("today");
      return;
    }
    setStep("setup");
  };

  return step === "acknowledge"
    ? <Acknowledge again={settings !== undefined} failed={failed} onAccept={() => void accept()} />
    // Keyed by the stored record, so a record that arrives while setup is open (an import) shows its choices.
    : (
        <Setup
          accepted={accepted}
          key={settings?.updated ?? "none"}
          kept={kept?.over === settings?.updated ? kept?.choices : undefined}
          onBack={(choices) => { clearHeldFirstRun(); setKept({ over: settings?.updated, choices }); setStep("acknowledge"); }}
          onLeave={(choices) => { if (accepted !== undefined) holdFirstRun({ acknowledgement: accepted, over: settings?.updated, choices }); }}
          settings={settings}
        />
      );
}

function Acknowledge({ onAccept, again, failed }: { readonly onAccept: () => void; readonly again: boolean; readonly failed: boolean }) {
  const model = useUnitModel("gen2");
  return (
    <div className="bf-first">
      <Stage
        illustration={STAGE.illustration}
        lead={<img alt="Barefoot Choptima" className="bf-first-run__logo" height={140} src="/logo.webp" width={140} />}
        model={model}
        picture={unitStill("gen2")}
        size="short"
      />
      <section aria-labelledby="first-run-title" className="bf-lead bf-first-run">
        <h1 id="first-run-title">{FIRST_RUN.title}</h1>
        <p className="bf-first-run__intro">{again ? FIRST_RUN.againIntro : FIRST_RUN.intro}</p>
        <ol className="bf-first-run__points">
          {FIRST_RUN.points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ol>
        <UnofficialNotice />
        {failed && <Callout announce title={ERRORS.notSavedTitle} tone="alert">{ERRORS.notSavedBody}</Callout>}
        <div className="bf-action-row">
          <Button icon={<CheckIcon />} onClick={onAccept} size="large" variant="primary">{FIRST_RUN.accept}</Button>
        </div>
      </section>
    </div>
  );
}

interface SetupProps {
  /** Back to the notice, with what was chosen and typed so far. */
  readonly onBack: (choices: Choices) => void;
  /** The page is about to be left for a sign-in, with what was chosen and typed so far. */
  readonly onLeave: (choices: Choices) => void;
  readonly kept: Choices | undefined;
  readonly settings: Settings | undefined;
  readonly accepted: Acknowledgement | undefined;
}

function Setup({ onBack, onLeave, kept, settings, accepted }: SetupProps) {
  const first = kept ?? settings;
  const syncs = useSyncs();
  // What arrives completes or replaces these choices, so nothing is entered or saved over it meanwhile.
  const arriving = useSyncStatus((state) => state.running);
  const [generation, setGeneration] = useState<UnitGeneration | undefined>(first?.generation);
  // Another Barefoot app can have set these in the account: they fill in what the diver has not touched.
  const shared = useApp((state) => state.sync?.shared);
  const [chosenUnit, setPressureUnit] = useState<PressureUnit | undefined>(first?.pressureUnit);
  const pressureUnit = chosenUnit ?? shared?.pressureUnit;
  const [typedName, setDiverName] = useState<string | undefined>(first?.diverName === "" ? undefined : first?.diverName);
  const diverName = typedName ?? shared?.diverName ?? "";
  const [unitSerial, setUnitSerial] = useState((kept === undefined ? unitSerialOf(settings) : kept.unitSerial) ?? "");
  const [tried, setTried] = useState(false);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const model = useUnitModel(generation, settings?.rig);
  const generationRef = useRef<HTMLDivElement>(null);
  const pressureRef = useRef<HTMLDivElement>(null);

  const save = async () => {
    if (generation === undefined || pressureUnit === undefined) {
      setTried(true);
      // Focus goes to the first group still without a choice, so its message is read out.
      const missing = generation === undefined ? generationRef.current : pressureRef.current;
      missing?.querySelector<HTMLInputElement>('input[type="radio"]')?.focus();
      return;
    }
    setSaving(true);
    const error = await updateSettings({
      generation,
      pressureUnit,
      diverName: trimmedOrAbsent(diverName),
      unitSerial: trimmedOrAbsent(unitSerial),
      ...(accepted === undefined ? {} : { acknowledgement: accepted }),
    });
    setSaving(false);
    setFailed(error !== undefined);
    // Whatever address the diver opened, the app starts on Today once first run is done.
    if (error === undefined) navigate("today");
  };

  return (
    <>
      <Stage
        illustration={STAGE.illustration}
        model={model}
        picture={generation === undefined ? undefined : unitStill(generation, settings?.rig?.unit)}
        size="band"
        title={FIRST_RUN.setupTitle}
      />
      <section aria-label={FIRST_RUN.setupTitle} className="bf-screen bf-first-run">
        <p className="bf-first-run__intro">{syncs ? FIRST_RUN.setupIntroSyncs : FIRST_RUN.setupIntro}</p>
        <FirstRunAccount onLeave={() => onLeave({ generation, pressureUnit, diverName, unitSerial })} />
        <div className="bf-first-run__fields" inert={arriving}>
          <div ref={generationRef}>
            <SegmentedChoice
              hint={FIRST_RUN.generationHint}
              label={FIRST_RUN.generationLabel}
              message={tried && generation === undefined ? <InlineFlag tone="caution">{FIRST_RUN.required}</InlineFlag> : undefined}
              name="generation"
              onChange={setGeneration}
              options={[
                { value: "gen1", label: FIRST_RUN.generationOptions.gen1 },
                { value: "gen2", label: FIRST_RUN.generationOptions.gen2 },
              ]}
              value={generation}
            />
          </div>
          <div ref={pressureRef}>
            <SegmentedChoice
              hint={FIRST_RUN.pressureHint}
              label={FIRST_RUN.pressureLabel}
              message={tried && pressureUnit === undefined ? <InlineFlag tone="caution">{FIRST_RUN.required}</InlineFlag> : undefined}
              name="pressure-unit"
              onChange={setPressureUnit}
              options={[
                { value: "bar", label: "bar" },
                { value: "psi", label: "psi" },
              ]}
              value={pressureUnit}
            />
          </div>
          <TextField hint={FIRST_RUN.personalHint} label={FIRST_RUN.diverNameLabel} maxLength={DIVER_NAME_MAX_LENGTH} name="diver-name" onChange={setDiverName} value={diverName} />
          <TextField hint={FIRST_RUN.serialHint} label={FIRST_RUN.unitSerialLabel} maxLength={UNIT_SERIAL_MAX_LENGTH} name="unit-serial" onChange={setUnitSerial} value={unitSerial} />
        </div>
        {failed && <Callout announce title={ERRORS.notSavedTitle} tone="alert">{ERRORS.notSavedBody}</Callout>}
        <p className="bf-first-run__storage">{syncs ? FIRST_RUN.storageNoteSyncs : FIRST_RUN.storageNote}</p>
        <div className="bf-action-row">
          <Button className="bf-back" icon={<ChevronLeftIcon />} onClick={() => onBack({ generation, pressureUnit, diverName, unitSerial })} size="large" variant="secondary">{FIRST_RUN.back}</Button>
          <Button disabled={saving || arriving} onClick={() => void save()} size="large" variant="primary">{FIRST_RUN.finish}</Button>
        </div>
        <details className="bf-disclosure" inert={arriving}>
          <summary className="bf-disclosure__summary">
            <ChevronRightIcon className="bf-icon bf-disclosure__chevron" />
            <span>{FIRST_RUN.restoreTitle}</span>
          </summary>
          <div className="bf-disclosure__body bf-first-run__restore">
            <p className="bf-panel__note">{FIRST_RUN.restoreBody}</p>
            <ImportPanel onImported={() => navigate("today")} />
          </div>
        </details>
      </section>
    </>
  );
}
