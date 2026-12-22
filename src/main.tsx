import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { registerPwa } from "./platform/pwa";
import { applyTheme, cachedThemeChoice, prefersLight, resolveTheme } from "./platform/theme";
import "barefoot-design/fonts.css";
import "./index.css";

// The last theme this browser showed, before the database opens, so the first paint does not flash.
applyTheme(resolveTheme(cachedThemeChoice(), prefersLight()));

createRoot(document.getElementById("root")!).render(
  <StrictMode><App /></StrictMode>
);

registerPwa();
