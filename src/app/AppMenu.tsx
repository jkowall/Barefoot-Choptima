/**
 * The two buttons at the end of the navigation and what they open: the diver's own menu, under their
 * initials, and the other Barefoot apps. Each opens as a dialog: a panel under the button, or on a
 * phone a sheet from the bottom. Under 900 px the apps are part of the diver's menu.
 *
 * Nothing here makes a request. What the menu says of sync is what this device knows by itself, and
 * the name is the one in Settings: an account has none (documentation/backend.md).
 */
import { Capacitor } from "@capacitor/core";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { rigLabel, initialRig } from "../rig/config";
import type { Settings } from "../storage";
import { AppsIcon, Callout, CautionIcon, ChevronRightIcon, CloseIcon, DocumentIcon, ExternalIcon, GuideIcon, IconButton, ModelIcon, PersonIcon, SegmentedChoice, SettingsIcon, SyncIcon } from "../ui";
import { formatTimeOrDay } from "./format";
import { clockNow, navigate } from "./hooks";
import { initialsOf } from "./initials";
import { BAREFOOT_APPS, GUIDE_URL } from "./siblings";
import { unitStill } from "./stills";
import { openSettingsSection, updateSettings, useApp, type SettingsSection } from "./store";
import { hasSyncIssues } from "./SyncNotices";
import { useShownSyncStatus } from "./sync";
import { APPEARANCE, ERRORS, FIRST_RUN, MENU, NAV, SETTINGS, SIBLINGS, STAGE, SYNC } from "./words";

export type MenuKind = "diver" | "apps";

const THEMES = ["dark", "light-hc", "system"] as const;

/** What this device knows of its own sync, in a line, and whether it waits for the diver. */
interface SyncState {
  readonly syncs: boolean;
  readonly line: string;
  readonly attention: boolean;
}

function useSyncState(): SyncState {
  const sync = useApp((state) => state.sync);
  const { running, outcome } = useShownSyncStatus();
  const issues = hasSyncIssues(sync);
  const state = sync?.state;
  if (state === undefined) return { syncs: false, line: issues ? MENU.issues : MENU.notSyncing, attention: issues };
  if (outcome === "stamp-reused") return { syncs: true, line: SYNC.todayStoppedTitle, attention: true };
  if (outcome === "full") return { syncs: true, line: SYNC.todayFullTitle, attention: true };
  if (outcome === "signed-out" || outcome === "other-account") return { syncs: true, line: SYNC.todayPausedTitle, attention: true };
  if (issues) return { syncs: true, line: MENU.issues, attention: true };
  if (running) return { syncs: true, line: MENU.syncing, attention: false };
  if (state.syncedAt === undefined || state.step === "pull") return { syncs: true, line: SYNC.neverFinished, attention: false };
  return { syncs: true, line: MENU.synced(formatTimeOrDay(state.syncedAt, clockNow())), attention: false };
}

/**
 * The diver's initials on their own bag's color, or a figure while Settings holds no name. A red bag
 * leaves the disc dark: a red button would read as a failure (AGENTS.md, Color meaning).
 */
function Avatar({ settings, large = false }: { readonly settings: Settings; readonly large?: boolean }) {
  const initials = initialsOf(settings.diverName);
  return (
    <span aria-hidden="true" className="bf-avatar" data-bag={settings.rig?.unit?.bagColor ?? "black"} data-large={large ? "" : undefined}>
      {initials === "" ? <PersonIcon /> : initials}
    </span>
  );
}

/** The buttons themselves. `active`: Settings, which the menu leads to, is the screen that shows. */
export function MenuButtons({ settings, active, onOpen }: { readonly settings: Settings; readonly active: boolean; readonly onOpen: (kind: MenuKind) => void }) {
  const { attention } = useSyncState();
  return (
    <div className="bf-tools">
      <button aria-haspopup="dialog" aria-label={SIBLINGS.family} className="bf-tools__button bf-tools__apps" onClick={() => onOpen("apps")} title={SIBLINGS.family} type="button"><AppsIcon /></button>
      <button aria-haspopup="dialog" aria-label={MENU.open(settings.diverName, attention)} className="bf-tools__button" data-active={active ? "" : undefined} onClick={() => onOpen("diver")} type="button">
        <Avatar settings={settings} />
        {attention && <span aria-hidden="true" className="bf-tools__mark"><CautionIcon /></span>}
      </button>
    </div>
  );
}

/** A dialog that closes on Escape, on its close button, and on a press outside it. */
function Panel({ kind, open, onClose, label, children }: { readonly kind: MenuKind; readonly open: boolean; readonly onClose: () => void; readonly label: string; readonly children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog === null) return;
    if (open && !dialog.open) dialog.showModal();
    // Closing gives the focus back to the button that opened it.
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      aria-label={label}
      className="bf-menu"
      data-kind={kind}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      // The panel fills the dialog, so a press on the dialog itself is one on the ground around it.
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
      ref={ref}
    >
      {open && <div className="bf-menu__panel">{children}</div>}
    </dialog>
  );
}

function Item({ icon, title, value, attention = false, onChoose }: { readonly icon: ReactNode; readonly title: string; readonly value?: string; readonly attention?: boolean; readonly onChoose: () => void }) {
  return (
    <li>
      <button className="bf-menu__item" onClick={onChoose} type="button">
        {icon}
        <span className="bf-menu__words">
          <span className="bf-menu__title">{title}</span>
          {value !== undefined && <span className="bf-menu__value" data-attention={attention ? "" : undefined}>{attention && <CautionIcon />}{value}</span>}
        </span>
        <ChevronRightIcon className="bf-icon bf-menu__chevron" />
      </button>
    </li>
  );
}

/** The family's apps by their badges. The others are plain links in a new tab. */
function Apps() {
  return (
    <ul className="bf-apps">
      {BAREFOOT_APPS.map((app) => (
        <li key={app.name}>
          {app.href === undefined ? (
            <span aria-current="true" className="bf-apps__app">
              <img alt="" height="64" src={app.badge} width="64" />
              <span>{app.short}</span>
              <span className="bf-apps__note">{SIBLINGS.thisApp}</span>
            </span>
          ) : (
            <a aria-label={`${app.name} (${SIBLINGS.newTab})`} className="bf-apps__app" href={app.href} rel="noopener noreferrer" target="_blank">
              <img alt="" height="64" src={app.badge} width="64" />
              <span>{app.short}</span>
              <span className="bf-apps__note">{app.does}</span>
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

function DiverMenu({ settings, onClose }: { readonly settings: Settings; readonly onClose: () => void }) {
  const sync = useSyncState();
  const [failed, setFailed] = useState(false);
  const appsId = useId();
  const go = (section: SettingsSection | undefined) => {
    onClose();
    openSettingsSection(section);
    navigate("settings");
  };
  const { generation } = settings;
  const rig = settings.rig ?? initialRig;
  return (
    <>
      <header className="bf-menu__head">
        {generation !== undefined && <img alt="" className="bf-menu__unit" src={unitStill(generation, settings.rig?.unit).src} />}
        <div className="bf-menu__who">
          <Avatar large settings={settings} />
          {settings.diverName === undefined
            ? <button className="bf-menu__name bf-menu__name--add" onClick={() => go("global")} type="button">{MENU.addName}</button>
            : <p className="bf-menu__name">{settings.diverName}</p>}
          {generation !== undefined && (
            <p className="bf-menu__rig">
              {[FIRST_RUN.generationOptions[generation], ...(rig.name === undefined ? rigLabel(rig).split(" \u00b7 ") : [rig.name])].map((line) => <span key={line}>{line}</span>)}
            </p>
          )}
        </div>
        <IconButton icon={<CloseIcon />} label={MENU.close} onClick={onClose} variant="quiet" />
        <p className="bf-menu__illustration">{STAGE.illustration}</p>
      </header>
      <ul className="bf-menu__list">
        {!Capacitor.isNativePlatform() && (
          <Item attention={sync.attention} icon={<SyncIcon />} onChoose={() => go("account")} title={sync.syncs ? MENU.account : MENU.signIn} value={sync.line} />
        )}
        <Item icon={<ModelIcon />} onChoose={() => go("unit")} title={SETTINGS.unitTitle} />
        <Item icon={<DocumentIcon />} onChoose={() => go("records")} title={SETTINGS.recordsTitle} />
        <Item icon={<SettingsIcon />} onChoose={() => go(undefined)} title={NAV.settings} />
        <li>
          <a aria-label={`${MENU.guide} (${SIBLINGS.newTab})`} className="bf-menu__item" href={GUIDE_URL} rel="noopener noreferrer" target="_blank">
            <GuideIcon />
            <span className="bf-menu__words"><span className="bf-menu__title">{MENU.guide}</span></span>
            <ExternalIcon className="bf-icon bf-menu__chevron" />
          </a>
        </li>
      </ul>
      <div className="bf-menu__theme">
        <SegmentedChoice
          joined
          label={APPEARANCE.themeLabel}
          name="menu-theme"
          // Dark is the default: choosing it removes the setting, as in Settings.
          onChange={(theme) => void updateSettings({ theme: theme === "dark" ? undefined : theme }).then((error) => setFailed(error !== undefined))}
          options={THEMES.map((value) => ({ value, label: APPEARANCE.themes[value] }))}
          value={settings.theme ?? "dark"}
        />
        {failed && <Callout announce title={ERRORS.notSavedTitle} tone="alert">{ERRORS.notSavedBody}</Callout>}
      </div>
      <section aria-labelledby={appsId} className="bf-menu__apps">
        <h2 className="bf-menu__heading" id={appsId}>{SIBLINGS.family}</h2>
        <Apps />
      </section>
    </>
  );
}

/** Both panels. They stand outside the stage, whose tokens are made for its own ground. */
export function Menus({ settings, open, onClose }: { readonly settings: Settings; readonly open: MenuKind | undefined; readonly onClose: () => void }) {
  return (
    <>
      <Panel kind="diver" label={MENU.title} onClose={onClose} open={open === "diver"}><DiverMenu onClose={onClose} settings={settings} /></Panel>
      <Panel kind="apps" label={SIBLINGS.family} onClose={onClose} open={open === "apps"}>
        <header className="bf-menu__bar">
          <h2 className="bf-menu__heading">{SIBLINGS.family}</h2>
          <IconButton icon={<CloseIcon />} label={MENU.close} onClick={onClose} variant="quiet" />
        </header>
        <Apps />
        <p className="bf-menu__note">{SIBLINGS.switcherNote}</p>
      </Panel>
    </>
  );
}
