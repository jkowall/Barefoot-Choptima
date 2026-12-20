import type { MouseEvent, ReactNode } from "react";
import { CellIcon, HistoryIcon, RunIcon, SettingsIcon, StatusIcon, TodayIcon } from "./icons";

export type RouteKey = "today" | "run" | "cells" | "status" | "history" | "settings";

export interface NavigationItem {
  readonly key: RouteKey;
  readonly label: string;
  /** A short count or mark beside the label, for example the number of cells due. */
  readonly badge?: string;
}

export const DEFAULT_NAVIGATION: readonly NavigationItem[] = [
  { key: "today", label: "Today" },
  { key: "run", label: "Run" },
  { key: "cells", label: "Cells" },
  { key: "status", label: "Status" },
  { key: "history", label: "History" },
];

const ROUTE_ICONS: Record<RouteKey, () => ReactNode> = {
  today: () => <TodayIcon />,
  run: () => <RunIcon />,
  cells: () => <CellIcon />,
  status: () => <StatusIcon />,
  history: () => <HistoryIcon />,
  settings: () => <SettingsIcon />,
};

export interface AppShellProps {
  /** The current screen's title, shown in the top bar. */
  readonly title: string;
  readonly active?: RouteKey;
  readonly navigation?: readonly NavigationItem[];
  /** Called on a navigation click. Routes are fixed hash names such as #/today. */
  readonly onNavigate?: (route: RouteKey, event: MouseEvent<HTMLAnchorElement>) => void;
  /** Extra controls at the end of the top bar. */
  readonly actions?: ReactNode;
  readonly children: ReactNode;
  readonly footer?: ReactNode;
}

/**
 * The application frame. Phones get a top bar and a bottom navigation bar inside the safe-area
 * insets; from 720 px a side rail replaces the bottom bar, compact (icon over label) on a tablet
 * and labeled beside the icon from 1200 px. Navigation uses fixed hash routes only.
 */
/**
 * The skip link moves focus to the main region without following its "#bf-main" address: the
 * address bar holds only a route name, and an unknown one opens Today.
 */
function skipToMain(event: MouseEvent<HTMLAnchorElement>): void {
  event.preventDefault();
  document.getElementById("bf-main")?.focus();
}

export function AppShell({ title, active, navigation = DEFAULT_NAVIGATION, onNavigate, actions, children, footer }: AppShellProps) {
  const link = (item: NavigationItem, place: "rail" | "bottom") => (
    <a
      aria-current={item.key === active ? "page" : undefined}
      className="bf-nav__item"
      data-active={item.key === active ? "" : undefined}
      href={`#/${item.key}`}
      key={`${place}-${item.key}`}
      onClick={onNavigate ? (event) => onNavigate(item.key, event) : undefined}
    >
      {ROUTE_ICONS[item.key]()}
      <span className="bf-nav__label">{item.label}</span>
      {item.badge && <span className="bf-nav__badge">{item.badge}</span>}
    </a>
  );
  const settings: NavigationItem = { key: "settings", label: "Settings" };
  return (
    <div className="bf-shell">
      <a className="bf-skip-link" href="#bf-main" onClick={skipToMain}>Skip to content</a>
      <aside className="bf-rail">
        <div className="bf-brand">
          <img alt="" className="bf-brand__mark" height={64} src="/logo-64.png" width={64} />
          <span className="bf-brand__name">Barefoot <span>Choptima</span></span>
        </div>
        <nav aria-label="Primary" className="bf-nav bf-nav--rail">{navigation.map((item) => link(item, "rail"))}</nav>
        <nav aria-label="Settings" className="bf-nav bf-nav--rail bf-rail__footer">{link(settings, "rail")}</nav>
      </aside>
      <div className="bf-shell__workspace">
        <header className="bf-topbar">
          <span className="bf-topbar__brand">
            <img alt="" className="bf-brand__mark" height={64} src="/logo-64.png" width={64} />
            <span className="bf-sr-only">Barefoot Choptima</span>
          </span>
          <h1 className="bf-topbar__title">{title}</h1>
          <div className="bf-topbar__actions">
            {actions}
            <a aria-label="Settings" className="bf-icon-button bf-icon-button--quiet bf-topbar__settings" href="#/settings" onClick={onNavigate ? (event) => onNavigate("settings", event) : undefined}>
              <SettingsIcon />
            </a>
          </div>
        </header>
        <main className="bf-shell__main" id="bf-main" tabIndex={-1}>{children}</main>
        {footer && <footer className="bf-shell__footer">{footer}</footer>}
      </div>
      <nav aria-label="Primary" className="bf-nav bf-nav--bottom">{navigation.map((item) => link(item, "bottom"))}</nav>
    </div>
  );
}
