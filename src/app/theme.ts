import { useEffect } from "react";
import { applyTheme, cacheThemeChoice, prefersLight, resolveTheme, watchPreference, type ThemeChoice } from "../platform/theme";

/**
 * Keeps the root element's theme in step with the diver's setting, and with the device while the
 * setting is "Match device". The 3D rig explorer and every component read the theme from the
 * tokens, so nothing else changes.
 */
export function useTheme(choice: ThemeChoice | undefined, loaded: boolean): void {
  useEffect(() => {
    // Until the settings are read, the theme the first paint took from the cached copy stays.
    if (!loaded) return undefined;
    const apply = () => applyTheme(resolveTheme(choice, prefersLight()));
    apply();
    cacheThemeChoice(choice);
    return choice === "system" ? watchPreference(apply) : undefined;
  }, [choice, loaded]);
}
