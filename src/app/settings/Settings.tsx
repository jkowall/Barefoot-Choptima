import { useEffect, useRef, useState, type ReactNode } from "react";
import { DEFAULT_LINEARITY_THRESHOLDS, parseDecimal } from "../../engine";
import type { LinearityThresholds } from "../../engine";
import { formatPercent, THRESHOLD_NOTES } from "../../engine/cells/messages";
import { lastExportAt, noteExport } from "../../platform/lastExport";
import { requestPersistentStorage, type BrowserAnswer } from "../../platform/storageFacts";
import {
  DEFAULT_STALE_BUILD_SECONDS,
  DIVER_NAME_MAX_LENGTH,
  IDLE_GAP_MAX_SECONDS,
  IDLE_GAP_MIN_SECONDS,
  STALE_BUILD_MAX_SECONDS,
  STALE_BUILD_MIN_SECONDS,
  THEME_SETTINGS,
  UNIT_SERIAL_MAX_LENGTH,
} from "../../storage";
import type { Settings } from "../../storage";
import type { UnitGeneration } from "../../checklists/types";
import { Button, Callout, ConfirmDialog, DocumentIcon, InlineFlag, NumberField, SegmentedChoice, TextField, Toggle, UnofficialNotice } from "../../ui";
import { datedFileName, formatDateTime, formatSpan } from "../format";
import { THRESHOLD_MAX, THRESHOLD_MIN } from "../limits";
import { DEFAULT_IDLE_GAP_SECONDS, exportEverything, exportRunsCsv, idleThreshold, requestSettingsSection, signalSettings, staleThreshold, thresholds, trimmedOrAbsent, updateSettings, useApp, type SettingsUpdate } from "../store";
import { useStorageFacts } from "../storageFacts";
import { useSyncs } from "../sync";
import { APPEARANCE, ERRORS, EXPORT, FIRST_RUN, IMPORT, MAINTENANCE, SETTINGS, SIBLINGS, STORAGE, SUBSCRIPTION, SYNC, TAG } from "../words";
import { navigate } from "../hooks";
import { SIBLING_APPS } from "../siblings";
import { TagPanel } from "../tag/TagPanel";

const GENERATION_WORDS: Readonly<Record<UnitGeneration, string>> = { gen1: "first", gen2: "second" };
import { saveText } from "./download";
import { ImportPanel } from "./ImportPanel";
import { AccountGroup } from "./Account";
import { SubscriptionPanel } from "../subscription/Paywall";
import { subscriptionGates } from "../../platform/subscription";

const REPOSITORY_URL = "https://github.com/jkowall/Barefoot-Choptima";
// The documentation site, built from documentation/ and published to GitHub Pages from main.
const DOCS_URL = "https://jkowall.github.io/Barefoot-Choptima/";

const PROJECT_LINKS = [
  { label: "User guide", href: `${DOCS_URL}guide/getting-started` },
  { label: "Release notes", href: `${DOCS_URL}changelog` },
  { label: "GitHub", href: REPOSITORY_URL },
  { label: "Apache 2.0 license", href: `${REPOSITORY_URL}/blob/main/LICENSE` },
  { label: "Report an issue", href: `${REPOSITORY_URL}/issues/new/choose` },
] as const;

const LEGAL_LINKS = [
  { label: "Privacy", href: "/privacy/" },
  { label: "Terms", href: "/terms/" },
  { label: "Support", href: "/support/" },
] as const;

type Outcome = "saved" | "refused" | "not-saved" | undefined;

/** A whole number from `min` to `max`, as typed: digits only. */
export function wholeIn(raw: string, min: number, max: number): number | undefined {
  const text = raw.trim();
  if (!/^\d+$/.test(text)) return undefined;
  const value = Number(text);
  return value >= min && value <= max ? value : undefined;
}

/** A setting shown in a larger unit: whole when it divides, else with at most two decimals. */
function inUnit(seconds: number, unitSeconds: number): string {
  const value = seconds / unitSeconds;
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));
}

/** A fraction shown as a percentage number, "3" or "3.5", with no padding. */
function percentText(fraction: number): string {
  return formatPercent(fraction).replace("%", "");
}

const MIN_PERCENT = percentText(THRESHOLD_MIN);
const MAX_PERCENT = percentText(THRESHOLD_MAX);

/** A percentage from 1 to 10 with at most two decimals, as a fraction; undefined when refused. */
function thresholdFrom(raw: string): number | undefined {
  const text = raw.trim();
  if (!/^\d+([.,]\d{1,2})?$/.test(text)) return undefined;
  const parsed = parseDecimal(text);
  if (!parsed.ok) return undefined;
  const fraction = Number((parsed.value / 100).toFixed(4));
  return fraction >= THRESHOLD_MIN && fraction <= THRESHOLD_MAX ? fraction : undefined;
}

function OutcomeLine({ outcome, refused }: { readonly outcome: Outcome; readonly refused: string }) {
  if (outcome === "refused") return <InlineFlag tone="caution">{refused}</InlineFlag>;
  if (outcome === "not-saved") return <InlineFlag tone="alert">{ERRORS.notSavedBody}</InlineFlag>;
  if (outcome === "saved") return <p className="bf-settings__saved" role="status">{SETTINGS.saved}</p>;
  return null;
}

/**
 * A number setting: the field, its bounds in the hint, and its own Save. A value outside the bounds
 * is refused at the field with the bounds in the message, in the caution treatment: nothing failed.
 */
export function NumberSetting({ label, unit, unitName, hint, initial, name, refused, parse, save }: {
  readonly label: string;
  readonly unit: string;
  readonly unitName: string;
  readonly hint: ReactNode;
  readonly initial: string;
  readonly name: string;
  readonly refused: string;
  readonly parse: (raw: string) => number | undefined;
  readonly save: (value: number) => Promise<unknown>;
}) {
  // What the diver typed, with the stored value it was typed over. When the stored value changes
  // (a save, another tab, an import) the field shows the stored value again.
  const [draft, setDraft] = useState<{ readonly raw: string; readonly base: string } | undefined>(undefined);
  const raw = draft !== undefined && draft.base === initial ? draft.raw : initial;
  const [outcome, setOutcome] = useState<Outcome>(undefined);
  const submit = async () => {
    const value = parse(raw);
    if (value === undefined) {
      setOutcome("refused");
      return;
    }
    const error = await save(value);
    setOutcome(error === undefined ? "saved" : "not-saved");
    if (error === undefined) setDraft(undefined);
  };
  return (
    <div className="bf-setting">
      <NumberField
        flag={outcome === "refused" || outcome === "not-saved" ? <OutcomeLine outcome={outcome} refused={refused} /> : undefined}
        flagTone={outcome === "not-saved" ? "alert" : "caution"}
        hint={hint}
        label={label}
        name={name}
        onChange={(value) => { setDraft({ raw: value, base: initial }); setOutcome(undefined); }}
        unit={unit}
        unitName={unitName}
        value={raw}
      />
      <div className="bf-setting__actions">
        <Button onClick={() => void submit()} variant="secondary">{SETTINGS.save}</Button>
        {outcome === "saved" && <OutcomeLine outcome={outcome} refused={refused} />}
      </div>
    </div>
  );
}

function Group({ id, title, children, headingRef }: { readonly id: string; readonly title: string; readonly children: ReactNode; readonly headingRef?: React.Ref<HTMLHeadingElement> }) {
  return (
    <section aria-labelledby={id} className="bf-panel bf-settings__group">
      <h2 className="bf-panel__title" id={id} ref={headingRef} tabIndex={headingRef ? -1 : undefined}>{title}</h2>
      {children}
    </section>
  );
}

/**
 * Settings: every control states its bounds, and every write puts the stored record with one
 * change in it back through the repository. App state then holds what the repository returned.
 */
export function SettingsScreen() {
  const settings = useApp((state) => state.settings);
  const section = useApp((state) => state.settingsSection);
  const storageRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (section !== "storage") return;
    storageRef.current?.scrollIntoView({ block: "start" });
    storageRef.current?.focus({ preventScroll: true });
    requestSettingsSection(undefined);
  }, [section]);

  if (settings === undefined) return null;
  return (
    <div className="bf-screen bf-settings">
      <UnitGroup settings={settings} />
      <AppearanceGroup settings={settings} />
      <PeopleGroup settings={settings} />
      <TimesGroup settings={settings} />
      <ThresholdsGroup settings={settings} />
      <SignalsGroup settings={settings} />
      <Group id="settings-maintenance" title={MAINTENANCE.title}>
        <p className="bf-panel__note">{SETTINGS.maintenanceIntro}</p>
        <div className="bf-setting__actions">
          <Button onClick={() => navigate("maintenance")} variant="secondary">{SETTINGS.maintenanceOpen}</Button>
        </div>
      </Group>
      <StorageGroup headingRef={storageRef} />
      <Group id="settings-tag" title={TAG.title}>
        <TagPanel />
      </Group>
      <ExportGroup />
      <Group id="settings-import" title={IMPORT.title}>
        <p className="bf-panel__note">{IMPORT.intro}</p>
        <ImportPanel />
      </Group>
      <AccountGroup />
      {subscriptionGates() && (
        <Group id="settings-subscription" title={SUBSCRIPTION.settingsTitle}>
          <SubscriptionPanel />
        </Group>
      )}
      <Group id="settings-siblings" title={SIBLINGS.title}>
        <p className="bf-panel__note">{SIBLINGS.intro}</p>
        <ul className="bf-siblings">
          {SIBLING_APPS.map((app) => (
            <li className="bf-siblings__item" key={app.href}>
              <a aria-label={`${app.name} (${SIBLINGS.newTab})`} href={app.href} rel="noopener noreferrer" target="_blank">{app.name}</a>
              <p className="bf-field__hint">{app.purpose}</p>
            </li>
          ))}
        </ul>
      </Group>
      <Group id="settings-about" title={SETTINGS.aboutTitle}>
        <p className="bf-reading">{SETTINGS.version(__APP_VERSION__)}</p>
        <UnofficialNotice />
        <p className="bf-panel__note">{SETTINGS.license}</p>
        <nav aria-label={SETTINGS.projectLinks} className="bf-link-list">
          {PROJECT_LINKS.map(({ label, href }) => (
            <a aria-label={`${label} (${SETTINGS.newTab})`} href={href} key={href} rel="noopener noreferrer" target="_blank">{label}</a>
          ))}
        </nav>
        <nav aria-label={SETTINGS.legal} className="bf-link-list">
          {LEGAL_LINKS.map(({ label, href }) => <a href={href} key={href}>{label}</a>)}
        </nav>
      </Group>
    </div>
  );
}

function useSave() {
  const [failed, setFailed] = useState(false);
  const save = async (change: SettingsUpdate) => {
    const error = await updateSettings(change);
    setFailed(error !== undefined);
    return error;
  };
  return { failed, save };
}

function NotSaved({ failed }: { readonly failed: boolean }) {
  return failed ? <Callout announce title={ERRORS.notSavedTitle} tone="alert">{ERRORS.notSavedBody}</Callout> : null;
}

function UnitGroup({ settings }: { readonly settings: Settings }) {
  const { failed, save } = useSave();
  // The generation selects the list content, so a change asks first; the control shows the stored
  // generation until the diver confirms.
  const [pending, setPending] = useState<UnitGeneration | undefined>(undefined);
  return (
    <Group id="settings-unit" title={SETTINGS.unitTitle}>
      <SegmentedChoice
        hint={SETTINGS.generationHint}
        label={FIRST_RUN.generationLabel}
        name="settings-generation"
        onChange={(generation) => { if (generation !== settings.generation) setPending(generation); }}
        options={[
          { value: "gen1", label: FIRST_RUN.generationOptions.gen1 },
          { value: "gen2", label: FIRST_RUN.generationOptions.gen2 },
        ]}
        value={settings.generation}
      />
      <SegmentedChoice
        hint={SETTINGS.pressureHint}
        label={FIRST_RUN.pressureLabel}
        name="settings-pressure-unit"
        onChange={(pressureUnit) => void save({ pressureUnit })}
        options={[
          { value: "bar", label: "bar" },
          { value: "psi", label: "psi" },
        ]}
        value={settings.pressureUnit}
      />
      <NotSaved failed={failed} />
      <ConfirmDialog
        body={<p>{pending === undefined ? "" : SETTINGS.generationBody(GENERATION_WORDS[pending])}</p>}
        confirmLabel={pending === undefined ? "" : SETTINGS.generationConfirm(GENERATION_WORDS[pending])}
        onCancel={() => setPending(undefined)}
        onConfirm={() => {
          const generation = pending;
          setPending(undefined);
          if (generation !== undefined) void save({ generation });
        }}
        open={pending !== undefined}
        title={pending === undefined ? "" : SETTINGS.generationTitle(GENERATION_WORDS[pending])}
      />
    </Group>
  );
}

function AppearanceGroup({ settings }: { readonly settings: Settings }) {
  const { failed, save } = useSave();
  return (
    <Group id="settings-appearance" title={APPEARANCE.title}>
      <SegmentedChoice
        hint={APPEARANCE.themeHint}
        label={APPEARANCE.themeLabel}
        name="settings-theme"
        // Dark is the default: choosing it removes the setting, so no default is stored.
        onChange={(theme) => void save({ theme: theme === "dark" ? undefined : theme })}
        options={THEME_SETTINGS.map((value) => ({ value, label: APPEARANCE.themes[value] }))}
        value={settings.theme ?? "dark"}
      />
      <NotSaved failed={failed} />
    </Group>
  );
}

function PeopleGroup({ settings }: { readonly settings: Settings }) {
  // As in NumberSetting: a draft over the stored values, which shows them again once they change.
  const storedName = settings.diverName ?? "";
  const storedSerial = settings.unitSerial ?? "";
  const [draft, setDraft] = useState<{ readonly name: string; readonly serial: string; readonly base: string } | undefined>(undefined);
  const base = `${storedName}\u0000${storedSerial}`;
  const current = draft !== undefined && draft.base === base ? draft : { name: storedName, serial: storedSerial };
  const diverName = current.name;
  const unitSerial = current.serial;
  const setDiverName = (name: string) => setDraft({ name, serial: unitSerial, base });
  const setUnitSerial = (serial: string) => setDraft({ name: diverName, serial, base });
  const [outcome, setOutcome] = useState<Outcome>(undefined);
  const submit = async () => {
    // Storage refuses text with surrounding space: trim, and leave the field out when nothing is left.
    const error = await updateSettings({ diverName: trimmedOrAbsent(diverName), unitSerial: trimmedOrAbsent(unitSerial) });
    setOutcome(error === undefined ? "saved" : "not-saved");
    if (error === undefined) setDraft(undefined);
  };
  return (
    <Group id="settings-people" title={SETTINGS.peopleTitle}>
      <TextField hint={FIRST_RUN.personalHint} label={FIRST_RUN.diverNameLabel} maxLength={DIVER_NAME_MAX_LENGTH} name="settings-diver-name" onChange={(value) => { setDiverName(value); setOutcome(undefined); }} value={diverName} />
      <TextField hint={FIRST_RUN.personalHint} label={FIRST_RUN.unitSerialLabel} maxLength={UNIT_SERIAL_MAX_LENGTH} name="settings-unit-serial" onChange={(value) => { setUnitSerial(value); setOutcome(undefined); }} value={unitSerial} />
      <div className="bf-setting__actions">
        <Button onClick={() => void submit()} variant="secondary">{SETTINGS.save}</Button>
        <OutcomeLine outcome={outcome} refused="" />
      </div>
    </Group>
  );
}

function TimesGroup({ settings }: { readonly settings: Settings }) {
  const idleMin = IDLE_GAP_MIN_SECONDS / 60;
  const idleMax = IDLE_GAP_MAX_SECONDS / 60;
  const staleMin = STALE_BUILD_MIN_SECONDS / 3600;
  const staleMax = STALE_BUILD_MAX_SECONDS / 3600;
  return (
    <Group id="settings-times" title={SETTINGS.timesTitle}>
      <p className="bf-panel__note">{SETTINGS.ownChoice}</p>
      <NumberSetting
        hint={<>{SETTINGS.idleHint(String(idleMin), String(idleMax), String(DEFAULT_IDLE_GAP_SECONDS / 60))} {SETTINGS.current(formatSpan(idleThreshold(settings)))}</>}
        initial={inUnit(idleThreshold(settings), 60)}
        label={SETTINGS.idleLabel}
        name="settings-idle-gap"
        parse={(raw) => wholeIn(raw, idleMin, idleMax)}
        refused={SETTINGS.idleRefused(String(idleMin), String(idleMax))}
        save={(minutes) => updateSettings({ idleGapThresholdSeconds: minutes * 60 })}
        unit="min"
        unitName="minutes"
      />
      <NumberSetting
        hint={<>{SETTINGS.staleHint(String(staleMin), String(staleMax), String(DEFAULT_STALE_BUILD_SECONDS / 3600))} {SETTINGS.current(formatSpan(staleThreshold(settings)))}</>}
        initial={inUnit(staleThreshold(settings), 3600)}
        label={SETTINGS.staleLabel}
        name="settings-stale-build"
        parse={(raw) => wholeIn(raw, staleMin, staleMax)}
        refused={SETTINGS.staleRefused(String(staleMin), String(staleMax))}
        save={(hours) => updateSettings({ staleBuildThresholdSeconds: hours * 3600 })}
        unit="h"
        unitName="hours"
      />
    </Group>
  );
}

function ThresholdsGroup({ settings }: { readonly settings: Settings }) {
  const current = thresholds(settings);
  const { failed, save } = useSave();
  // One threshold is written alone: the other stays as stored, or at its default.
  const saveOne = (key: keyof LinearityThresholds) => (fraction: number) => save({ linearityThresholds: { [key]: fraction } });
  const bounds = SETTINGS.thresholdBounds(`${MIN_PERCENT}%`, `${MAX_PERCENT}%`);
  const refused = SETTINGS.thresholdRefused(MIN_PERCENT, MAX_PERCENT);
  return (
    <Group id="settings-thresholds" title={SETTINGS.thresholdsTitle}>
      <p className="bf-panel__note">{SETTINGS.thresholdsIntro}</p>
      <NumberSetting
        hint={<>{bounds} {THRESHOLD_NOTES.betweenCells.text}</>}
        initial={percentText(current.betweenCells)}
        label={SETTINGS.betweenLabel}
        name="settings-threshold-between"
        parse={thresholdFrom}
        refused={refused}
        save={saveOne("betweenCells")}
        unit="%"
        unitName="percent"
      />
      <NumberSetting
        hint={<>{bounds} {THRESHOLD_NOTES.absolute.text}</>}
        initial={percentText(current.absolute)}
        label={SETTINGS.absoluteLabel}
        name="settings-threshold-absolute"
        parse={thresholdFrom}
        refused={refused}
        save={saveOne("absolute")}
        unit="%"
        unitName="percent"
      />
      {settings.linearityThresholds !== undefined && (
        <div className="bf-setting__actions">
          <Button onClick={() => void save({ linearityThresholds: undefined })} variant="quiet">
            {SETTINGS.useDefaults} ({formatPercent(DEFAULT_LINEARITY_THRESHOLDS.betweenCells)}, {formatPercent(DEFAULT_LINEARITY_THRESHOLDS.absolute)})
          </Button>
        </div>
      )}
      <NotSaved failed={failed} />
    </Group>
  );
}

function SignalsGroup({ settings }: { readonly settings: Settings }) {
  const signals = signalSettings(settings);
  const { failed, save } = useSave();
  return (
    <Group id="settings-signals" title={SETTINGS.signalsTitle}>
      <p className="bf-panel__note">{SETTINGS.signalsIntro}</p>
      <Toggle checked={signals.sound} label={SETTINGS.sound} onChange={(sound) => void save({ signals: { sound } })} />
      <Toggle checked={signals.vibration} description={SETTINGS.vibrationHint} label={SETTINGS.vibration} onChange={(vibration) => void save({ signals: { vibration } })} />
      <NotSaved failed={failed} />
    </Group>
  );
}

function StorageGroup({ headingRef }: { readonly headingRef: React.Ref<HTMLHeadingElement> }) {
  const facts = useStorageFacts();
  const syncs = useSyncs();
  const [answer, setAnswer] = useState<BrowserAnswer | undefined>(undefined);
  const [asking, setAsking] = useState(false);
  const ask = async () => {
    setAsking(true);
    const result = await requestPersistentStorage();
    setAsking(false);
    setAnswer(result);
    if (result !== "unknown") facts.setPersisted(result);
  };
  return (
    <Group headingRef={headingRef} id="settings-storage" title={STORAGE.title}>
      <dl className="bf-facts bf-facts--inline">
        <div><dt>{STORAGE.installedLabel}</dt><dd><span className="bf-settings__fact">{STORAGE.installed[facts.installed]}</span></dd></div>
        <div><dt>{STORAGE.persistedLabel}</dt><dd><span className="bf-settings__fact">{facts.persisted === undefined ? "" : STORAGE.persisted[facts.persisted]}</span></dd></div>
      </dl>
      <div className="bf-settings__statement">
        {(syncs ? [...STORAGE.statement.slice(0, -1), SYNC.copies] : STORAGE.statement).map((line) => <p key={line}>{line}</p>)}
      </div>
      {facts.persisted !== "yes" && (
        <div className="bf-setting__actions">
          <Button disabled={asking} onClick={() => void ask()} variant="secondary">{STORAGE.request}</Button>
        </div>
      )}
      {answer !== undefined && <InlineFlag tone="info"><span className="bf-sr-only">{STORAGE.answerTitle}: </span>{STORAGE.answer[answer]}</InlineFlag>}
    </Group>
  );
}

function ExportGroup() {
  const [last, setLast] = useState<string | undefined>(lastExportAt);
  const syncs = useSyncs();
  const [failed, setFailed] = useState<"read" | "save" | undefined>(undefined);
  const exportJson = async () => {
    const result = await exportEverything();
    setFailed(result.ok ? undefined : "read");
    if (!result.ok) return;
    const outcome = await saveText(result.json, datedFileName("barefoot-choptima", "json", Date.now()), "application/json");
    if (outcome === "failed") setFailed("save");
    // Only a file handed to the browser or the share sheet counts as an export.
    if (outcome !== "handed-off") return;
    noteExport(result.at);
    setLast(result.at);
  };
  const exportCsv = async () => {
    const result = await exportRunsCsv();
    setFailed(result.ok ? undefined : "read");
    if (!result.ok) return;
    const outcome = await saveText(result.csv, datedFileName("barefoot-choptima-runs", "csv", Date.now()), "text/csv");
    if (outcome === "failed") setFailed("save");
  };
  return (
    <Group id="settings-export" title={EXPORT.title}>
      <p className="bf-settings__statement-line">{syncs ? `${SYNC.storageStatement} ${SYNC.copies}` : EXPORT.statement}</p>
      <dl className="bf-facts">
        <div>
          <dt>{EXPORT.lastExport}</dt>
          <dd><span className="bf-settings__fact">{last === undefined ? EXPORT.never : formatDateTime(last)}</span></dd>
          <dd className="bf-field__hint">{EXPORT.lastExportMeaning}</dd>
        </div>
      </dl>
      <div className="bf-export">
        <div className="bf-export__item">
          <Button icon={<DocumentIcon />} onClick={() => void exportJson()} variant="secondary">{EXPORT.json}</Button>
          <p className="bf-field__hint">{EXPORT.jsonHint}</p>
        </div>
        <div className="bf-export__item">
          <Button icon={<DocumentIcon />} onClick={() => void exportCsv()} variant="secondary">{EXPORT.csv}</Button>
          <p className="bf-field__hint">{EXPORT.csvHint}</p>
        </div>
      </div>
      {failed !== undefined && <Callout announce title={EXPORT.failedTitle} tone="alert">{failed === "read" ? EXPORT.failedBody : EXPORT.saveFailedBody}</Callout>}
    </Group>
  );
}
