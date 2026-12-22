import { CellIcon, HistoryIcon, RunIcon, SettingsIcon, StatusIcon, TodayIcon } from "barefoot-design";
import type { MouseEvent, ReactNode } from "react";
import { StageTools } from "./Stage";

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
  /**
   * Where the stage's picture stands from 900 px. "side": in a column on the right, where it says
   * something about the panel beside it. "top": the title row alone, over the panel. "none": the
   * screen has no stage and fills the window.
   */
  readonly stage?: "side" | "top" | "none";
  /** Buttons at the end of the navigation row, such as the menu. Under 900 px they stand at the end of the stage's title row. */
  readonly tools?: ReactNode;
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
 * bottom, inside the safe-area insets. From 900 px the navigation is a row of words along the top and
 * every screen starts at the same left edge, with the picture, where there is one, on the right.
 * Navigation uses fixed hash routes only.
 */
export function AppShell({ active, navigation = DEFAULT_NAVIGATION, onNavigate, focused = false, stage = "side", tools, children, footer }: AppShellProps) {
  const link = (item: NavigationItem, place: "top" | "bottom") => (
    <a
      aria-current={item.key === active ? "page" : undefined}
      className="bf-nav__item"
      data-active={item.key === active ? "" : undefined}
      href={`#/${item.key}`}
      key={`${place}-${item.key}`}
      onClick={onNavigate ? (event) => onNavigate(item.key, event) : undefined}
    >
      {place === "bottom" && ROUTE_ICONS[item.key]()}
      <span className="bf-nav__label">{item.label}</span>
    </a>
  );
  return (
    <div className="bf-shell" data-focused={focused ? "" : undefined} data-stage={stage}>
      <a className="bf-skip-link" href="#bf-main" onClick={skipToMain}>Skip to content</a>
      {!focused && (
        <div className="bf-topnav">
          <nav aria-label="Primary" className="bf-nav bf-nav--top">{navigation.map((item) => link(item, "top"))}</nav>
          {tools}
        </div>
      )}
      <main className="bf-shell__main" id="bf-main" tabIndex={-1}><StageTools.Provider value={focused ? undefined : tools}>{children}</StageTools.Provider></main>
      {footer && <footer className="bf-shell__footer">{footer}</footer>}
      {!focused && <nav aria-label="Primary" className="bf-nav bf-nav--bottom">{navigation.map((item) => link(item, "bottom"))}</nav>}
    </div>
  );
}
