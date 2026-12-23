import { Capacitor } from "@capacitor/core";
import { registerSW } from "virtual:pwa-register";

/** `reload`: loads the page again once a new version of the app has taken it over. */
export function registerPwa(reload: () => void = () => { window.location.reload(); }): void {
  if (Capacitor.isNativePlatform()) return;
  registerSW({ immediate: true, onNeedReload: reload });
}
