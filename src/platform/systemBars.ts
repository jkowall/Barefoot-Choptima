import { Capacitor, SystemBars, SystemBarsStyle, SystemBarType } from "@capacitor/core";
import type { AppliedTheme } from "./theme";

/**
 * The native apps' system bars, set for what is under each. The stage, pale in both themes, tops
 * every screen, so the status bar takes dark text. The panel is at the foot, so Android's navigation
 * bar follows the theme; iOS has a style for the status bar alone. Does nothing in a browser.
 */
export function applySystemBars(theme: AppliedTheme): void {
  if (!Capacitor.isNativePlatform()) return;
  void SystemBars.setStyle({ style: SystemBarsStyle.Light, bar: SystemBarType.StatusBar });
  if (Capacitor.getPlatform() !== "android") return;
  void SystemBars.setStyle({ style: theme === "dark" ? SystemBarsStyle.Dark : SystemBarsStyle.Light, bar: SystemBarType.NavigationBar });
}
