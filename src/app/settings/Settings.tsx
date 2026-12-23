import { useEffect, useRef, useState, type ReactNode } from "react";
import { DEFAULT_LINEARITY_THRESHOLDS, parseDecimal } from "../../engine";
import type { LinearityThresholds } from "../../engine";
import { formatPercent, THRESHOLD_NOTES } from "../../engine/cells/messages";
import { lastExportAt, noteExport } from "../../platform/lastExport";
import { requestPersistentStorage, type BrowserAnswer } from "../../platform/storageFacts";
import {
  DEFAULT_IDLE_GAP_SECONDS,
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
import { Button, Callout, ChevronRightIcon, ConfirmDialog, DocumentIcon, InlineFlag, NumberField, SegmentedChoice, Stage, TextField, Toggle, UnofficialNotice } from "../../ui";
import { canPrint } from "../../platform/print";
import { subscriptionGates } from "../../platform/subscription";
import { ACCOUNT } from "../../auth";
import { initialRig, rigLabel } from "../../rig/config";
import { RigSetup } from "../../rig/RigSetup";
import { datedFileName, formatDateTime, formatSpan } from "../format";
import { navigate } from "../hooks";
import { THRESHOLD_MAX, THRESHOLD_MIN } from "../limits";
import { SIBLING_APPS } from "../siblings";
import { BackLink } from "../StageLink";
import { exportEverything, exportRunsCsv, idleThreshold, keepThemeApart, openSettingsSection, signalSettings, staleThreshold, thresholds, trimmedOrAbsent, updateSettings, useApp, type SettingsSection, type SettingsUpdate } from "../store";
import { useStorageFacts } from "../storageFacts";
import { useSyncs } from "../sync";
import { SubscriptionPanel } from "../subscription/Paywall";
import { TagPanel } from "../tag/TagPanel";
import { unitSerialOf } from "../unit";
import { APPEARANCE, ERRORS, EXPORT, FIRST_RUN, GENERATION_SHORT, IMPORT, MAINTENANCE, NAV, SETTINGS, SIBLINGS, STORAGE, SUBSCRIPTION, SYNC, TAG } from "../words";
import { AccountPanel, accountValue, showHeading, useAccount, type Account } from "./Account";
import { saveText } from "./download";
import { ImportPanel } from "./ImportPanel";
import { useWide } from "../wide";
import { RigOverview } from "./RigOverview";

const GENERATION_WORDS: Readonly<Record<UnitGeneration, string>> = { gen1: "first", gen2: "second" };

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

/** The title of the open screen, on its stage. It names the panel beside it. */
const HEADING_ID = "settings-heading";

/** A screen's one group, named by the screen's title. */
function Panel({ children }: { readonly children: ReactNode }) {
  return <section aria-labelledby={HEADING_ID} className="bf-settings__group">{children}</section>;
}

/** One of several groups on a screen, under its own heading. */
function Group({ id, title, children }: { readonly id: string; readonly title: string; readonly children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="bf-settings__group">
      <h2 className="bf-panel__title" id={id}>{title}</h2>
      {children}
    </section>
  );
}

const SECTION_TITLES: Readonly<Record<SettingsSection, string>> = {
  unit: SETTINGS.unitTitle,
  rig: SETTINGS.unitTitle,
  global: APPEARANCE.title,
  times: SETTINGS.timesTitle,
  thresholds: SETTINGS.thresholdsTitle,
  signals: SETTINGS.signalsTitle,
  account: ACCOUNT.title,
  subscription: SUBSCRIPTION.settingsTitle,
  tag: TAG.title,
  records: SETTINGS.recordsTitle,
  about: SETTINGS.aboutTitle,
};

/**
 * Settings: a list of rows with what each is set to now. A row opens as a screen of its own. Every
 * control states its bounds, and every write puts the stored record with one change in it back
 * through the repository. App state then holds what the repository returned.
 */
export function SettingsScreen() {
  const settings = useApp((state) => state.settings);
  const section = useApp((state) => state.settingsSection);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const account = useAccount(headingRef);
  const wide = useWide();
  const { dismiss } = account;
  // The row that was open, so the focus goes back to it with the list.
  const opened = useRef<SettingsSection | undefined>(undefined);

  useEffect(() => {
    if (section !== undefined) {
      opened.current = section;
      showHeading(headingRef.current);
      return;
    }
    if (opened.current === undefined) return;
    document.getElementById(rowId(opened.current === "rig" ? "unit" : opened.current))?.focus();
    if (opened.current === "account") dismiss();
    opened.current = undefined;
  }, [section, dismiss]);

  if (settings?.generation === undefined) return null;
  if (section === undefined) {
    return (
      <>
        <Stage back={<BackLink to="today" />} size="band" title={NAV.settings} />
        <div className="bf-screen bf-settings bf-settings--list">
          <SettingsList account={account} settings={settings} />
          {wide && <RigOverview settings={settings} />}
        </div>
      </>
    );
  }
  const signedIn = section === "account" && account.view.kind === "signed-in";
  return (
    <>
      <Stage
        back={<BackLink to="settings" />}
        note={signedIn ? ACCOUNT.signedIn : undefined}
        size="band"
        title={SECTION_TITLES[section]}
        titleId={HEADING_ID}
        titleRef={headingRef}
      />
      <div className="bf-screen bf-settings">
        {(section === "unit" || section === "rig") && (
          <Panel>
            <RigSetup generation={settings.generation} start={section === "unit" ? "unit" : "parts"}><UnitFields settings={settings} /></RigSetup>
          </Panel>
        )}
        {section === "global" && <GlobalPanel settings={settings} />}
        {section === "times" && <TimesPanel settings={settings} />}
        {section === "thresholds" && <ThresholdsPanel settings={settings} />}
        {section === "signals" && <SignalsPanel settings={settings} />}
        {section === "account" && <Panel><AccountPanel account={account} /></Panel>}
        {section === "subscription" && <Panel><SubscriptionPanel /></Panel>}
        {section === "tag" && <Panel><TagPanel /></Panel>}
        {section === "records" && (
          <>
            <KeepingGroup />
            <ExportGroup />
            <Group id="settings-import" title={IMPORT.title}>
              <p>{IMPORT.intro}</p>
              <ImportPanel />
            </Group>
          </>
        )}
        {section === "about" && <AboutPanel />}
      </div>
    </>
  );
}

function rowId(row: SettingsSection | "maintenance"): string {
  return `settings-row-${row}`;
}

/** Every row with its current value. The values are the stored ones, in the words their screens use. */
function SettingsList({ settings, account }: { readonly settings: Settings; readonly account: Account }) {
  const reminders = useApp((state) => state.reminders.length);
  const limits = thresholds(settings);
  const signals = signalSettings(settings);
  const on = [...(signals.sound ? [SETTINGS.sound] : []), ...(signals.vibration ? [SETTINGS.vibration] : [])];
  const row = (section: SettingsSection, value: string) => (
    <li key={section}><Row id={rowId(section)} onOpen={() => openSettingsSection(section)} title={SECTION_TITLES[section]} value={value} /></li>
  );
  return (
    <ul className="bf-rows bf-settings__list">
      {row("unit", settings.generation === undefined ? "" : SETTINGS.values.unit(GENERATION_SHORT[settings.generation], settings.rig?.name ?? rigLabel(settings.rig ?? initialRig)))}
      {row("global", [...(settings.diverName === undefined ? [] : [settings.diverName]), APPEARANCE.themes[settings.theme ?? "dark"], settings.pressureUnit].join(", "))}
      {row("times", `${formatSpan(idleThreshold(settings))}, ${formatSpan(staleThreshold(settings))}`)}
      {row("thresholds", `${formatPercent(limits.betweenCells)}, ${formatPercent(limits.absolute)}`)}
      {row("signals", on.length === 0 ? SETTINGS.values.off : on.join(", "))}
      {row("account", accountValue(account))}
      {subscriptionGates() && row("subscription", "")}
      <li key="maintenance"><Row id={rowId("maintenance")} onOpen={() => navigate("maintenance")} title={MAINTENANCE.title} value={SETTINGS.values.reminders(reminders)} /></li>
      {row("tag", canPrint() ? SETTINGS.values.print : "")}
      {row("records", SETTINGS.values.records)}
      {row("about", SETTINGS.version(__APP_VERSION__))}
    </ul>
  );
}

function Row({ id, title, value, onOpen }: { readonly id: string; readonly title: string; readonly value: string; readonly onOpen: () => void }) {
  return (
    <button className="bf-row" id={id} onClick={onOpen} type="button">
      <span className="bf-row__title">{title}</span>
      <span className="bf-row__value">{value}</span>
      <ChevronRightIcon className="bf-icon bf-row__chevron" />
    </button>
  );
}

function AboutPanel() {
  return (
    <>
      <Panel>
        <p>{SETTINGS.version(__APP_VERSION__)}</p>
        <UnofficialNotice />
        <p>{SETTINGS.license}</p>
        <nav aria-label={SETTINGS.projectLinks} className="bf-link-list">
          {PROJECT_LINKS.map(({ label, href }) => (
            <a aria-label={`${label} (${SETTINGS.newTab})`} href={href} key={href} rel="noopener noreferrer" target="_blank">{label}</a>
          ))}
        </nav>
        <nav aria-label={SETTINGS.legal} className="bf-link-list">
          {LEGAL_LINKS.map(({ label, href }) => <a href={href} key={href}>{label}</a>)}
        </nav>
      </Panel>
      <Group id="settings-siblings" title={SIBLINGS.title}>
        <p>{SIBLINGS.intro}</p>
        <ul className="bf-siblings">
          {SIBLING_APPS.map((app) => (
            <li className="bf-siblings__item" key={app.href}>
              <a aria-label={`${app.name} (${SIBLINGS.newTab})`} href={app.href} rel="noopener noreferrer" target="_blank">{app.name}</a>
              <p className="bf-field__hint">{app.purpose}</p>
            </li>
          ))}
        </ul>
      </Group>
    </>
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

/** The unit itself: what decides the lists, and which builds count as its own. */
function UnitFields({ settings }: { readonly settings: Settings }) {
  const { failed, save } = useSave();
  const serial = unitSerialOf(settings) ?? "";
  // The generation selects the list content, so a change asks first; the control shows the stored
  // generation until the diver confirms. The question is about the unit as it was then: a serial goes
  // along to another generation, or is of that one and comes into use with it, and one that came in
  // meanwhile was never seen with it. A serial stored with no generation is of the one in use.
  const unitOf = (of: Settings | undefined) => JSON.stringify([of?.generation, of?.unitSerial, of?.unitSerial === undefined ? undefined : of.unitSerialGeneration ?? of.generation]);
  const unit = unitOf(settings);
  const [asked, setAsked] = useState<{ readonly generation: UnitGeneration; readonly unit: string } | undefined>(undefined);
  const pending = asked?.generation;
  const [changed, setChanged] = useState(false);
  return (
    <>
      <SegmentedChoice
        hint={SETTINGS.generationHint}
        label={FIRST_RUN.generationLabel}
        name="settings-generation"
        onChange={(generation) => { setChanged(false); if (generation !== settings.generation) setAsked({ generation, unit }); }}
        options={[
          { value: "gen1", label: FIRST_RUN.generationOptions.gen1 },
          { value: "gen2", label: FIRST_RUN.generationOptions.gen2 },
        ]}
        value={settings.generation}
      />
      {changed && <div role="alert"><InlineFlag tone="caution">{SETTINGS.unitChanged}</InlineFlag></div>}
      <TextSetting field="unitSerial" generation={settings.generation} hint={FIRST_RUN.serialHint} label={FIRST_RUN.unitSerialLabel} maxLength={UNIT_SERIAL_MAX_LENGTH} name="settings-unit-serial" stored={serial} />
      {settings.unitSerial !== undefined && serial === "" && settings.unitSerialGeneration !== undefined && settings.generation !== undefined && (
        <p className="bf-field__hint">{SETTINGS.serialOfOther(settings.unitSerial, GENERATION_SHORT[settings.unitSerialGeneration], GENERATION_SHORT[settings.generation])}</p>
      )}
      <NotSaved failed={failed} />
      <ConfirmDialog
        body={<p>{pending === undefined ? "" : SETTINGS.generationBody(GENERATION_WORDS[pending])}</p>}
        confirmLabel={pending === undefined ? "" : SETTINGS.generationConfirm(GENERATION_WORDS[pending])}
        onCancel={() => setAsked(undefined)}
        onConfirm={() => {
          setAsked(undefined);
          if (asked === undefined) return;
          let other = false;
          void save((stored) => {
            other = unitOf(stored) !== asked.unit;
            return other ? {} : { generation: asked.generation };
          }).then((error) => setChanged(error === undefined && other));
        }}
        open={pending !== undefined}
        title={pending === undefined ? "" : SETTINGS.generationTitle(GENERATION_WORDS[pending])}
      />
    </>
  );
}

/** What the three Barefoot apps share: the diver's name, the theme, and the pressure unit. */
function GlobalPanel({ settings }: { readonly settings: Settings }) {
  const { failed, save } = useSave();
  const shared = useApp((state) => state.sync?.shared);
  const [apartFailed, setApartFailed] = useState(false);
  // A device that synced before the apps shared a name was told that it stays there, so it asks first.
  const nameApart = shared !== undefined && shared.diverName === undefined && settings.diverName !== undefined;
  return (
    <Panel>
      <p>{shared === undefined ? APPEARANCE.notShared : APPEARANCE.shared}</p>
      <TextSetting again={nameApart} field="diverName" hint={nameApart ? APPEARANCE.nameNotShared : FIRST_RUN.personalHint} label={FIRST_RUN.diverNameLabel} maxLength={DIVER_NAME_MAX_LENGTH} name="settings-diver-name" stored={settings.diverName ?? ""} />
      <SegmentedChoice
        hint={APPEARANCE.themeHint}
        label={APPEARANCE.themeLabel}
        name="settings-theme"
        // Dark is the default: choosing it removes the setting, so no default is stored.
        onChange={(theme) => void save({ theme: theme === "dark" ? undefined : theme })}
        options={THEME_SETTINGS.map((value) => ({ value, label: APPEARANCE.themes[value] }))}
        value={settings.theme ?? "dark"}
      />
      {shared !== undefined && (
        <Toggle checked={shared.themeApart} description={APPEARANCE.apartHint} label={APPEARANCE.apart} onChange={(apart) => void keepThemeApart(apart).then((error) => setApartFailed(error !== undefined))} />
      )}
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
      <NotSaved failed={failed || apartFailed} />
    </Panel>
  );
}

/** The diver's name or the unit's serial: one field with its own Save, trimmed, and removed when nothing is left. */
function TextSetting({ again = false, field, stored, generation, label, hint, maxLength, name }: {
  /** Saving it as it is does something too: it shares the name. */
  readonly again?: boolean;
  readonly field: "diverName" | "unitSerial";
  readonly stored: string;
  /** For the serial: the generation of the unit it is typed for. It is not the serial of a unit of another. */
  readonly generation?: UnitGeneration | undefined;
  readonly label: string;
  readonly hint: ReactNode;
  readonly maxLength: number;
  readonly name: string;
}) {
  // As in NumberSetting: a draft over the stored value, which shows it again once it changes.
  const [draft, setDraft] = useState<{ readonly raw: string; readonly base: string } | undefined>(undefined);
  const base = `${stored}\u0000${generation ?? ""}`;
  const raw = draft !== undefined && draft.base === base ? draft.raw : stored;
  const [outcome, setOutcome] = useState<Outcome>(undefined);
  const submit = async () => {
    let otherUnit = false;
    // Only what was typed over: the value can have changed in another tab, or on another device, and
    // a serial that is put back makes the builds of another unit count.
    const error = await updateSettings((record) => {
      if (raw.trim() === stored && !again) return {};
      // Another generation can have been stored that this screen has not heard of yet.
      otherUnit = field === "unitSerial" && record?.generation !== generation;
      return otherUnit ? {} : { [field]: trimmedOrAbsent(raw) };
    });
    setOutcome(error !== undefined ? "not-saved" : otherUnit ? "refused" : "saved");
    if (error === undefined) setDraft(undefined);
  };
  return (
    <div className="bf-setting">
      <TextField hint={hint} label={label} maxLength={maxLength} name={name} onChange={(value) => { setDraft({ raw: value, base }); setOutcome(undefined); }} value={raw} />
      <div className="bf-setting__actions">
        <Button onClick={() => void submit()} variant="secondary">{SETTINGS.save}</Button>
        <OutcomeLine outcome={outcome} refused={SETTINGS.serialUnitChanged} />
      </div>
    </div>
  );
}

function TimesPanel({ settings }: { readonly settings: Settings }) {
  const idleMin = IDLE_GAP_MIN_SECONDS / 60;
  const idleMax = IDLE_GAP_MAX_SECONDS / 60;
  const staleMin = STALE_BUILD_MIN_SECONDS / 3600;
  const staleMax = STALE_BUILD_MAX_SECONDS / 3600;
  return (
    <Panel>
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
    </Panel>
  );
}

function ThresholdsPanel({ settings }: { readonly settings: Settings }) {
  const current = thresholds(settings);
  const { failed, save } = useSave();
  // One threshold is written alone: the other stays as stored, or at its default.
  const saveOne = (key: keyof LinearityThresholds) => (fraction: number) => save({ linearityThresholds: { [key]: fraction } });
  const bounds = SETTINGS.thresholdBounds(`${MIN_PERCENT}%`, `${MAX_PERCENT}%`);
  const refused = SETTINGS.thresholdRefused(MIN_PERCENT, MAX_PERCENT);
  return (
    <Panel>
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
      {(settings.linearityThresholds?.betweenCells ?? settings.linearityThresholds?.absolute) !== undefined && (
        <div className="bf-setting__actions">
          <Button onClick={() => void save({ linearityThresholds: { betweenCells: undefined, absolute: undefined } })} variant="quiet">
            {SETTINGS.useDefaults} ({formatPercent(DEFAULT_LINEARITY_THRESHOLDS.betweenCells)}, {formatPercent(DEFAULT_LINEARITY_THRESHOLDS.absolute)})
          </Button>
        </div>
      )}
      <NotSaved failed={failed} />
    </Panel>
  );
}

function SignalsPanel({ settings }: { readonly settings: Settings }) {
  const signals = signalSettings(settings);
  const { failed, save } = useSave();
  return (
    <Panel>
      <p className="bf-panel__note">{SETTINGS.signalsIntro}</p>
      <Toggle checked={signals.sound} label={SETTINGS.sound} onChange={(sound) => void save({ signals: { sound } })} />
      <Toggle checked={signals.vibration} description={SETTINGS.vibrationHint} label={SETTINGS.vibration} onChange={(vibration) => void save({ signals: { vibration } })} />
      <NotSaved failed={failed} />
    </Panel>
  );
}

/** Whether the browser keeps the records, and the button that asks it to. Not on a device that syncs, which asks as it starts. */
function KeepingGroup() {
  const facts = useStorageFacts();
  const syncs = useSyncs();
  const [answer, setAnswer] = useState<BrowserAnswer | undefined>(undefined);
  const [asking, setAsking] = useState(false);
  if (syncs || facts.persisted === undefined) return null;
  const ask = async () => {
    setAsking(true);
    const result = await requestPersistentStorage();
    setAsking(false);
    setAnswer(result);
    if (result !== "unknown") facts.setPersisted(result);
  };
  const kept = facts.persisted === "yes";
  return (
    <Group id="settings-keeping" title={STORAGE.title}>
      <div className="bf-settings__statement" role="status">
        <p>{kept ? STORAGE.kept : `${STORAGE.risk} ${facts.installed === "yes" ? STORAGE.help : STORAGE.helpInstall}`}</p>
        {!kept && answer !== undefined && <InlineFlag tone="info">{answer === "unknown" ? STORAGE.noAnswer : STORAGE.refused}</InlineFlag>}
      </div>
      {!kept && (
        <div className="bf-setting__actions">
          <Button disabled={asking} onClick={() => void ask()} variant="secondary">{STORAGE.request}</Button>
        </div>
      )}
    </Group>
  );
}

function ExportGroup() {
  const syncs = useSyncs();
  const [last, setLast] = useState<string | undefined>(lastExportAt);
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
