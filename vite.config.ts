import { defineConfig } from "vitest/config";
import type { Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import packageJson from "./package.json" with { type: "json" };

// The oldest runtimes the build targets, carried over from Barefoot Planner: Safari and iOS 15.4, with
// Chrome, Edge, and Firefox at Vite 8's baseline. Vite's default (iOS 16.4) lets Lightning CSS write
// breakpoints in range syntax, which WebKit ignores before 16.4. When the native shells are added,
// this list, the Xcode deployment target, and Android's minSdkVersion must stay in step.
const RUNTIME_FLOOR = ["safari15.4", "ios15.4", "chrome111", "edge111", "firefox114"];

// The dev server injects inline scripts (React Refresh preamble) and <style> tags for HMR, which the
// production CSP in index.html blocks. Relax it for `vite` dev only; builds keep it strict.
const relaxCspForDevServer = (): Plugin => ({
  name: "relax-csp-for-dev-server",
  apply: "serve",
  transformIndexHtml: (html) =>
    html
      .replace("script-src 'self' ", "script-src 'self' 'unsafe-inline' ")
      .replace("style-src 'self';", "style-src 'self' 'unsafe-inline';")
      .replace("connect-src 'self' ", "connect-src 'self' ws: wss: "),
});

// A build made with VITE_DEBUG_SUBSCRIPTION_BYPASS=true carries this file. The Android release build
// and the Xcode Release configuration refuse web assets that hold it, so a bypass build made for
// local testing cannot be packaged for a store (documentation/native.md).
export const BYPASS_MARKER = "debug-subscription-bypass.txt";
const markSubscriptionBypass = (): Plugin => {
  let bypass = false;
  return {
    name: "mark-subscription-bypass",
    apply: "build",
    configResolved: (config) => {
      bypass = config.env.VITE_DEBUG_SUBSCRIPTION_BYPASS === "true";
    },
    generateBundle() {
      if (bypass) this.emitFile({ type: "asset", fileName: BYPASS_MARKER, source: "This web build skips the subscription. Never package it for a store.\n" });
    },
  };
};

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(packageJson.version) },
  build: { target: RUNTIME_FLOOR, cssTarget: RUNTIME_FLOOR },
  test: {
    // .claude/ holds local agent worktrees, each with its own sources and node_modules.
    exclude: ["tests/ui/**", "node_modules/**", "dist/**", ".claude/**"],
    // Building a whole unit's geometry takes seconds, and a busy build machine is several times
    // slower than a laptop. At the default of 5 seconds that alone can stop a deployment.
    testTimeout: 30_000,
  },
  plugins: [
    relaxCspForDevServer(),
    markSubscriptionBypass(),
    react(),
    VitePWA({
      injectRegister: null,
      registerType: "autoUpdate",
      workbox: {
        globPatterns: ["**/*.{js,css,html,ico,png,webp,svg,woff,woff2}"],
        // The install icons are fetched by the browser when the app is installed. Keeping them out
        // of the offline cache saves about 840 KB on first load.
        globIgnores: ["**/node_modules/**/*", "logo-192.png", "logo-512.png", "logo-512-maskable.png"],
        // The legal pages are static documents, not app routes. Without this, the service worker
        // answers a navigation to /privacy (no trailing slash) with the app shell. The same goes for
        // /api/: a sign-in redirect must reach the Worker, never the cached app shell.
        navigateFallbackDenylist: [/^\/(privacy|terms|support|api)(\/|$)/],
      },
      includeManifestIcons: false,
      manifest: {
        name: "Barefoot Choptima",
        short_name: "Choptima",
        description: "Offline-first checklists for the O2ptima CM rebreather. Unofficial.",
        // The dark theme's stage, which tops every screen, and the panel under it (barefoot-design).
        theme_color: "#1b2221",
        background_color: "#131615",
        display: "standalone",
        // Derived from assets/logo.png by scripts/derive-icons.mjs.
        icons: [
          { src: "logo-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "logo-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "logo-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
    }),
  ],
});
