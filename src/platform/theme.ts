/**
 * The screen theme on the root element (design.md, Themes): no attribute is dark, and
 * `data-theme="light-hc"` is the high-contrast light theme. The diver's choice is a setting in
 * IndexedDB; a copy of it in this browser's localStorage lets the first paint use it before the
 * database opens. The copy is not a record: it is not exported or synced.
 */
export type ThemeChoice = "dark" | "light-hc" | "system";
export type AppliedTheme = "dark" | "light-hc";

const KEY = "barefoot-choptima.theme";
const LIGHT_QUERY = "(prefers-color-scheme: light)";
/** The browser bar colors: the background token of each theme (src/styles/tokens.css). */
export const THEME_COLORS: Readonly<Record<AppliedTheme, string>> = { dark: "#0c0b09", "light-hc": "#f7f3ea" };

function store(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

/** The theme a choice shows: `system` follows the device, light or dark. */
export function resolveTheme(choice: ThemeChoice | undefined, prefersLight: boolean): AppliedTheme {
  if (choice === "light-hc") return "light-hc";
  if (choice === "system") return prefersLight ? "light-hc" : "dark";
  return "dark";
}

export function prefersLight(): boolean {
  return globalThis.matchMedia?.(LIGHT_QUERY).matches ?? false;
}

/** Calls `onChange` when the device switches between light and dark. Returns the unsubscribe. */
export function watchPreference(onChange: () => void): () => void {
  const query = globalThis.matchMedia?.(LIGHT_QUERY);
  if (query === undefined) return () => undefined;
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function applyTheme(theme: AppliedTheme, root: HTMLElement = document.documentElement): void {
  if (theme === "dark") delete root.dataset.theme;
  else root.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLORS[theme]);
}

export function cachedThemeChoice(): ThemeChoice | undefined {
  try {
    const value = store()?.getItem(KEY);
    return value === "dark" || value === "light-hc" || value === "system" ? value : undefined;
  } catch {
    return undefined;
  }
}

export function cacheThemeChoice(choice: ThemeChoice | undefined): void {
  try {
    if (choice === undefined) store()?.removeItem(KEY);
    else store()?.setItem(KEY, choice);
  } catch {
    // A browser that refuses localStorage: the first paint is dark until settings load.
  }
}
