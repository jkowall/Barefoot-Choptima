import { Capacitor, SystemBars, SystemBarsStyle } from "@capacitor/core";
import type { AppliedTheme } from "./theme";

/**
 * The native apps' system bars: light text and icons over the dark theme, dark ones over Sunlight.
 * The stage under the status bar and the panel over Android's navigation bar both follow the theme.
 * Does nothing in a browser.
 */
export function applySystemBars(theme: AppliedTheme): void {
  if (!Capacitor.isNativePlatform()) return;
  void SystemBars.setStyle({ style: theme === "dark" ? SystemBarsStyle.Dark : SystemBarsStyle.Light });
}
