import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { registerPwa } from "./platform/pwa";
import { applyTheme, cachedThemeChoice, prefersLight, resolveTheme } from "./platform/theme";
import "@fontsource/jost/latin-500.css";
import "@fontsource/jost/latin-600.css";
import "@fontsource/ibm-plex-sans/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-500.css";
import "@fontsource/ibm-plex-sans/latin-600.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "@fontsource/ibm-plex-mono/latin-600.css";
import "./index.css";

// The last theme this browser showed, before the database opens, so the first paint does not flash.
applyTheme(resolveTheme(cachedThemeChoice(), prefersLight()));

createRoot(document.getElementById("root")!).render(
  <StrictMode><App /></StrictMode>
);

registerPwa();
