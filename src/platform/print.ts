import { Capacitor } from "@capacitor/core";

/**
 * Whether printing from the page works here. The native apps' web views do nothing on
 * `window.print()`, so the print action is offered only in a browser.
 */
export function canPrint(): boolean {
  return !Capacitor.isNativePlatform();
}
