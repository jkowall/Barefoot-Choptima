import type { MouseEvent, ReactNode } from "react";
import { CellIcon, HistoryIcon, RunIcon, SettingsIcon, StatusIcon, TodayIcon } from "./icons";

export type RouteKey = "today" | "run" | "cells" | "status" | "history" | "settings";

export interface NavigationItem {
  readonly key: RouteKey;
  readonly label: string;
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
  readonly active?: RouteKey;
  readonly navigation?: readonly NavigationItem[];
  /** Called on a navigation click. Routes are fixed hash names such as #/today. */
  readonly onNavigate?: (route: RouteKey, event: MouseEvent<HTMLAnchorElement>) => void;
  /** Hides the navigation while a list is run: the stage carries the way out. */
  readonly focused?: boolean;
  /** How wide the stage's column is from 900 px. */
  readonly stage?: "wide" | "narrow";
  /** The screen: a Stage, which holds the title, then its panel. */
  readonly children: ReactNode;
  readonly footer?: ReactNode;
}

/**
 * The skip link moves focus to the main region without following its "#bf-main" address: the
 * address bar holds only a route name, and an unknown one opens Today.
 */
function skipToMain(event: MouseEvent<HTMLAnchorElement>): void {
  event.preventDefault();
  document.getElementById("bf-main")?.focus();
}

/**
 * The application frame. Under 900 px the stage tops the screen and a navigation bar sits at the
 * bottom, inside the safe-area insets. From 900 px the stage is a column on the left, and the
 * navigation a row of words over the panel. Navigation uses fixed hash routes only.
 */
export function AppShell({ active, navigation = DEFAULT_NAVIGATION, onNavigate, focused = false, stage = "wide", children, footer }: AppShellProps) {
  const link = (item: NavigationItem, place: "top" | "bottom") => (
    <a
      aria-current={item.key === active ? "page" : undefined}
      className="bf-nav__item"
      data-active={item.key === active ? "" : undefined}
      href={`#/${item.key}`}
      key={`${place}-${item.key}`}
      onClick={onNavigate ? (event) => onNavigate(item.key, event) : undefined}
    >
      {(place === "bottom" || item.key === "settings") && ROUTE_ICONS[item.key]()}
      <span className="bf-nav__label">{item.label}</span>
    </a>
  );
  return (
    <div className="bf-shell" data-focused={focused ? "" : undefined} data-stage={stage}>
      <a className="bf-skip-link" href="#bf-main" onClick={skipToMain}>Skip to content</a>
      {!focused && (
        <div className="bf-topnav">
          <nav aria-label="Primary" className="bf-nav bf-nav--top">{navigation.map((item) => link(item, "top"))}</nav>
          <nav aria-label="Settings" className="bf-nav bf-nav--top">{link({ key: "settings", label: "Settings" }, "top")}</nav>
        </div>
      )}
      <main className="bf-shell__main" id="bf-main" tabIndex={-1}>{children}</main>
      {footer && <footer className="bf-shell__footer">{footer}</footer>}
      {!focused && <nav aria-label="Primary" className="bf-nav bf-nav--bottom">{navigation.map((item) => link(item, "bottom"))}</nav>}
    </div>
  );
}
