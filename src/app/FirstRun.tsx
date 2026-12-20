import { useState } from "react";
import type { UnitGeneration } from "../checklists/types";
import type { PressureUnit } from "../engine";
import { Button, Callout, CheckIcon, SegmentedChoice, UnofficialNotice } from "../ui";
import { navigate } from "./hooks";
import { saveSettings } from "./store";
import { ERRORS, FIRST_RUN } from "./words";

/**
 * First run: the safety acknowledgement, then setup. Nothing else in the app is reachable until
 * both are done, because the settings record is written only at the end, and the app shows this
 * screen for as long as no settings are stored.
 */
export function FirstRun() {
  const [step, setStep] = useState<"acknowledge" | "setup">("acknowledge");
  return (
    <div className="bf-first-run">
      <header className="bf-first-run__brand">
        <img alt="" className="bf-first-run__logo" height={96} src="/logo.webp" width={96} />
        <p className="bf-first-run__name">Barefoot <span>Choptima</span></p>
      </header>
      {step === "acknowledge" ? <Acknowledge onAccept={() => setStep("setup")} /> : <Setup onBack={() => setStep("acknowledge")} />}
    </div>
  );
}

function Acknowledge({ onAccept }: { readonly onAccept: () => void }) {
  return (
    <section aria-labelledby="first-run-title" className="bf-first-run__panel">
      <p className="bf-eyebrow">{FIRST_RUN.eyebrow}</p>
      <h1 id="first-run-title">{FIRST_RUN.title}</h1>
      <p className="bf-first-run__intro">{FIRST_RUN.intro}</p>
      <ol className="bf-first-run__points">
        {FIRST_RUN.points.map((point) => (
          <li key={point}>{point}</li>
        ))}
      </ol>
      <UnofficialNotice />
      <div className="bf-first-run__actions">
        <Button icon={<CheckIcon />} onClick={onAccept} size="large" variant="primary">{FIRST_RUN.accept}</Button>
      </div>
    </section>
  );
}

function Setup({ onBack }: { readonly onBack: () => void }) {
  const [generation, setGeneration] = useState<UnitGeneration | undefined>(undefined);
  const [pressureUnit, setPressureUnit] = useState<PressureUnit | undefined>(undefined);
  const [tried, setTried] = useState(false);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (generation === undefined || pressureUnit === undefined) {
      setTried(true);
      return;
    }
    setSaving(true);
    const error = await saveSettings({ generation, pressureUnit });
    setSaving(false);
    setFailed(error !== undefined);
    // Whatever address the diver opened, the app starts on Today once first run is done.
    if (error === undefined) navigate("today");
  };

  return (
    <section aria-labelledby="setup-title" className="bf-first-run__panel">
      <p className="bf-eyebrow">{FIRST_RUN.setupEyebrow}</p>
      <h1 id="setup-title">{FIRST_RUN.setupTitle}</h1>
      <p className="bf-first-run__intro">{FIRST_RUN.setupIntro}</p>
      <div className="bf-first-run__fields">
        <SegmentedChoice
          hint={tried && generation === undefined ? FIRST_RUN.required : FIRST_RUN.generationHint}
          label={FIRST_RUN.generationLabel}
          name="generation"
          onChange={setGeneration}
          options={[
            { value: "gen1", label: FIRST_RUN.generationOptions.gen1 },
            { value: "gen2", label: FIRST_RUN.generationOptions.gen2 },
          ]}
          value={generation}
        />
        <SegmentedChoice
          hint={tried && pressureUnit === undefined ? FIRST_RUN.required : FIRST_RUN.pressureHint}
          label={FIRST_RUN.pressureLabel}
          name="pressure-unit"
          onChange={setPressureUnit}
          options={[
            { value: "bar", label: "bar" },
            { value: "psi", label: "psi" },
          ]}
          value={pressureUnit}
        />
      </div>
      {failed && <Callout announce title={ERRORS.storageTitle} tone="alert">{ERRORS.storageBody}</Callout>}
      <p className="bf-first-run__storage">{FIRST_RUN.storageNote}</p>
      <div className="bf-first-run__actions">
        <Button onClick={onBack} variant="secondary">{FIRST_RUN.back}</Button>
        <Button disabled={saving} onClick={() => void save()} size="large" variant="primary">{FIRST_RUN.finish}</Button>
      </div>
    </section>
  );
}
