import { useEffect, useState } from "react";
import "../styles/screens.css";
import "../styles/account.css";
import "../styles/menu.css";
import { AppShell, Callout, UnofficialNotice, type NavigationItem } from "../ui";
import { MenuButtons, Menus, type MenuKind } from "./AppMenu";
import { FirstRun } from "./FirstRun";
import { clearHeldFirstRun } from "./firstRunHeld";
import { navigate, replaceRoute, useRoute } from "./hooks";
import { Cells } from "./cells/Cells";
import { History } from "./history/History";
import { Status } from "./status/Status";
import { SettingsScreen } from "./settings/Settings";
import { runInFocus } from "./runner/pickRun";
import { Runner } from "./runner/Runner";
import { Maintenance } from "./maintenance/Maintenance";
import { RigViewer } from "../rig/RigViewer";
import { BackLink } from "./StageLink";
import { useTheme } from "./theme";
import { firstRunComplete, noteOpenedFromTag, openApp, openStatusRecords, useApp } from "./store";
import { useReturnsDue } from "./returnGap";
import { useTimerSignals } from "./timerSignals";
import { Today } from "./Today";
import { startSync } from "./sync";
import { refreshSubscription } from "./subscription/state";
import { subscriptionGates } from "../platform/subscription";
import { ERRORS, LOADING, NAV } from "./words";

const NAVIGATION: readonly NavigationItem[] = [
  { key: "today", label: NAV.today },
  { key: "run", label: NAV.run },
  { key: "cells", label: NAV.cells },
  { key: "status", label: NAV.status },
  { key: "history", label: NAV.history },
];

let opening: Promise<void> | undefined;

/** On its own, so the screen around it is not drawn again each second. */
function ReturnsDue() {
  useReturnsDue();
  return null;
}

/**
 * The application: first run until it is done, then the shell with its fixed hash routes. The
 * address bar only ever holds a route name; the open run is kept in app state.
 */
export function AppRoot() {
  const { phase, settings, storageError, runs, currentRunId, explorerFrom = "today" } = useApp();
  const route = useRoute();
  useTimerSignals();
  useTheme(settings?.theme, phase === "ready");

  useEffect(() => {
    opening ??= openApp();
    // In the apps, ask the store once at launch, so starting a build does not wait for it.
    if (subscriptionGates()) void refreshSubscription();
  }, []);

  /** The menu that is open, with the screen it was opened on. */
  const [menu, setMenu] = useState<{ readonly kind: MenuKind; readonly route: typeof route } | undefined>(undefined);

  const store = useApp((state) => state.repo)?.sync;
  useEffect(() => (store === undefined ? undefined : startSync(store)), [store]);

  // A Preflight tag's address: note it for Today's prompt and put Today in its place. Only once
  // first run is done, so a scan on a fresh device shows first run and the prompt after it.
  const ready = phase === "ready" && firstRunComplete(settings);
  useEffect(() => {
    if (!ready || route !== "preflight") return;
    noteOpenedFromTag(true);
    replaceRoute("today");
  }, [ready, route]);

  // However first run ended (saved, imported, or brought in by sync), nothing of it is held any longer.
  useEffect(() => { if (ready) clearHeldFirstRun(); }, [ready]);

  if (phase === "loading") return <p className="bf-sr-only" role="status">{LOADING}</p>;
  if (phase === "error") {
    return (
      <main className="bf-shell bf-shell--plain">
        <div className="bf-screen">
          <Callout title={ERRORS.storageTitle} tone="alert">
            <p>{ERRORS.storageBody}</p>
            {storageError && <p className="bf-reading">{storageError.code}</p>}
          </Callout>
          <UnofficialNotice />
        </div>
      </main>
    );
  }
  // First run cannot be bypassed: whatever the address, nothing else shows until the settings record
  // holds an acceptance of the current notice and a unit generation.
  if (settings === undefined || !firstRunComplete(settings)) return <div className="bf-shell" data-focused="" data-stage="side"><main className="bf-shell__main"><FirstRun /></main></div>;

  const active = route === "gallery" || route === "preflight" ? "today" : route;
  // Maintenance is a row of Settings, so Settings stays marked in the navigation while it shows.
  const marked = active === "maintenance" ? "settings" : active === "explorer" ? undefined : active;
  const focused = active === "explorer" || (active === "run" && runInFocus(runs, currentRunId));
  // Going to another screen, also with the browser's Back, closes the menu for good: it does not wait
  // for the diver to come back to the screen it was opened on.
  if (menu !== undefined && (menu.route !== route || focused)) setMenu(undefined);
  return (
    <>
    {/* Before the shell: a panel that closes gives the focus back first, and the screen it led to then takes it. */}
    <Menus onClose={() => setMenu(undefined)} open={menu?.kind} settings={settings} />
    <AppShell
      {...(marked === undefined ? {} : { active: marked })}
      focused={focused}
      footer={<UnofficialNotice variant="compact" />}
      navigation={NAVIGATION}
      onNavigate={(key, event) => {
        event.preventDefault();
        if (key === "status") openStatusRecords(undefined);
        navigate(key);
      }}
      stage={active === "today" || active === "run" ? "side" : active === "explorer" ? "none" : "top"}
      tools={<MenuButtons active={marked === "settings"} onOpen={(kind) => setMenu({ kind, route })} settings={settings} />}
    >
      <ReturnsDue />
      {active === "today" && <Today />}
      {active === "run" && <Runner />}
      {active === "cells" && <Cells />}
      {active === "status" && <Status />}
      {active === "history" && <History />}
      {active === "settings" && <SettingsScreen />}
      {active === "maintenance" && <Maintenance />}
      {active === "explorer" && settings?.generation !== undefined && <RigViewer back={<BackLink to={explorerFrom} />} generation={settings.generation} key={settings.generation} />}
    </AppShell>
    </>
  );
}
