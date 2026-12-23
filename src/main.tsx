import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { reloadAddress } from "./auth";
import { registerPwa } from "./platform/pwa";
import { applyTheme, cachedThemeChoice, prefersLight, resolveTheme } from "./platform/theme";
import "barefoot-design/fonts.css";
import "./index.css";

// The last theme this browser showed, before the database opens, so the first paint does not flash.
applyTheme(resolveTheme(cachedThemeChoice(), prefersLight()));

createRoot(document.getElementById("root")!).render(
  <StrictMode><App /></StrictMode>
);

registerPwa(() => {
  const address = reloadAddress(window.location);
  if (address === undefined) window.location.reload();
  else window.location.replace(address);
});
