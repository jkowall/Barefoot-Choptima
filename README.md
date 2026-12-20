# Barefoot Choptima

<img src="assets/logo.png" alt="Barefoot Choptima logo: a barefoot diver in trim with a chest-mount rebreather reading a checklist" width="240">

A digital checklist for the Dive Rite O2ptima CM chest-mount rebreather (nickname "Choptima"), for the web today, with iOS and Android planned. It is the third app in the Barefoot family, alongside [Barefoot Dive](https://github.com/jkowall/Barefoot-Dive) and [Barefoot Blender](https://github.com/jkowall/Barefoot-Blender).

> **Unofficial.** Barefoot Choptima is not affiliated with or endorsed by Dive Rite. The manufacturer's current checklist and manual are authoritative, and this app does not replace training or the manufacturer's documentation. It never tells you a unit is safe to dive.

## Status

**Phase 1 is built on a branch and unreleased (version 0.1.0).** `main` serves a placeholder page. The branch holds a local web app: it keeps its records in one browser, with no account, no server, and no sync. Browser storage is not a backup; export is the only copy outside the browser. See [ROADMAP.md](ROADMAP.md) for the phases.

Production will be at https://choptima.barefootdive.app once the first release is deployed.

## What the app does today (phase 1 branch)

- Four lists for Gen 1 and Gen 2 (Assembly, Survival, Preflight, Post Dive), in this project's own wording keyed to the official step numbers, each linking to the official document.
- No bulk complete. A step with a reading needs the observed value typed, stored exactly as typed. Timed tests have minimums, and finishing early needs a reason that is logged. After an idle gap, a pressure test done before the oxygen went on is run again, never confirmed.
- A "why this matters" note on steps, in this app's words with its sources. It explains purpose and leaves the procedure to the manufacturer's manual.
- Cell inventory by serial with expiry warnings and "possible" flags computed from readings the checklist collects, with visible thresholds you can adjust.
- Today, Status (readings, battery voltages, pressures, scrubber use, and activity as charts and tables of what was recorded), History with a printable build sheet, and Settings.
- An illustrative [3D rig explorer](documentation/rig.md) on Status, with a shortcut on Today and an optional step preview in the runner. Exploring a model does not check equipment or record a step.
- JSON export and import, and a CSV export of recorded values.
- The app records what you entered. It never shows a verdict.

## Planned, not built

- Cell trend estimates, maintenance reminders, and themes (phase 2).
- Optional accounts with sync across devices (phase 3).
- iOS and Android apps with native notifications and subscription (phases 4 and 5).
- No reminder logic, backend, accounts, sync, or native shell exists yet.

**Privacy stance**

- No ads, no analytics SDKs in the app, and no cross-app tracking.
- Nothing leaves your device.
- The website may use cookieless Cloudflare Web Analytics page counts.

## Development quickstart

Requires Node 24 (see `.node-version`) and npm.

```bash
npm install
npm run dev          # Vite development server
npm run check        # lint, unit tests, and production build
npm run test:ui      # Playwright desktop browser tests
npm run check:deploy # Wrangler dry run of the deployment package
```

Other scripts: `npm run lint`, `npm run test`, `npm run test:watch`, `npm run build`, `npm run preview`.

Before contributing, read [AGENTS.md](AGENTS.md). It sets the safety, content, and process rules for people and AI assistants alike. More detail is in [documentation/](documentation/).

## Technology

React 19, strict TypeScript, Vite 8 PWA, Vitest, Playwright, Zustand, IndexedDB, Capacitor 9 (native shells arrive in a later phase), and Cloudflare Workers Static Assets.

## License

Apache-2.0. See [LICENSE](LICENSE).

## Related projects

- [Barefoot Dive](https://github.com/jkowall/Barefoot-Dive): technical-dive planner
- [Barefoot Blender](https://github.com/jkowall/Barefoot-Blender): gas blending utility
