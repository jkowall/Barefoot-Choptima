# Barefoot Choptima

<img src="assets/logo.png" alt="Barefoot Choptima logo: a barefoot diver in trim with a chest-mount rebreather reading a checklist" width="240">

A digital checklist for the Dive Rite O2ptima CM chest-mount rebreather (nickname "Choptima"), for the web, with iOS and Android planned. Nothing is released or deployed yet, and the web app is not live until the first release. It is the third app in the Barefoot family, alongside [Barefoot Planner](https://github.com/jkowall/Barefoot-Planner) and [Barefoot Blender](https://github.com/jkowall/Barefoot-Blender).

> **Unofficial.** Barefoot Choptima is not affiliated with or endorsed by Dive Rite. The manufacturer's current checklist and manual are authoritative, and this app does not replace training or the manufacturer's documentation. It never tells you a unit is safe to dive.

## Status

**Version 0.1.0 is released, and `main` is live at https://choptima.barefootdive.app.** It is a local web app: it keeps its records in one browser. Accounts are switched off and there is no sync. Browser storage is not a backup; an export creates a file, which is a copy only once you save it somewhere other than the browser. See [ROADMAP.md](ROADMAP.md) for the phases.

Production will be at https://choptima.barefootdive.app once the first release is deployed.

The documentation site, with a user guide and the feature list, is at https://jkowall.github.io/Barefoot-Choptima/ once it is on `main`. Versions follow [Semantic Versioning](https://semver.org/), and each release is a signed tag with notes from the [changelog](CHANGELOG.md).

## What the app does today (phase 1 branch)

- Four lists for Gen 1 and Gen 2 (Assembly, Survival, Preflight, Post Dive), in this project's own wording keyed to the official step numbers, each linking to the official document.
- No bulk complete. A step with a required reading needs the observed value typed, stored exactly as typed, while an optional reading may be left blank. Timed tests have minimums, and finishing early needs a reason that is logged. After an idle gap, a timed step and Survival's flush and calibration step are reopened and done again, never confirmed (for the calibration, that means checking it again and redoing it if needed). In Assembly the pressure tests are repeated only while step 26 is not yet completed or skipped, the prebreathe is not marked, and a timer that is still running is untouched.
- A "why this matters" note on steps, in this app's words with its sources. It explains purpose and leaves the procedure to the manufacturer's manual.
- Cell inventory by serial with expiry warnings and "possible" flags computed from readings the checklist collects, with visible thresholds you can adjust.
- Today, Status (readings, battery voltages, pressures, scrubber use, and activity as charts and tables of what was recorded), History with a printable build sheet, and Settings.
- An illustrative [3D rig explorer](documentation/rig.md) on a screen of its own, opened from Today or Status, an optional step preview in the runner, and short motion illustrations for eleven Assembly steps. Exploring the model does not check equipment or record a step.
- JSON export and import, and a CSV export of recorded values.
- The app records what you entered. It never shows a verdict.
- Timer sound and vibration run only while the app is open and active in this build, and a signal can still be missed, so watch the timer.
- Your own maintenance reminders on Today, a cell order lead time, a calendar file of their dates, cell trends, and a Sunlight theme. Reminders do not notify you: they show when the app is open, and in your calendar if you add the file.

## Planned, not built

- The content version registry and visual regression baselines (phase 2).
- Optional accounts with sync across devices (phase 3).
- iOS and Android apps with native notifications and subscription (phases 4 and 5).
- No notifications, accounts, or sync exists yet. The backend groundwork for sign-in and sync (`worker/`) is switched off, and nothing in the app calls it. The iOS and Android shells build from the repository but are not released.

**Privacy stance**

- No ads, no analytics SDKs in the app, and no cross-app tracking.
- Records leave your device only when you export or print them.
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

Other scripts: `npm run lint`, `npm run test`, `npm run test:watch`, `npm run build`, `npm run preview`, and for the documentation site `npm run docs:dev`, `npm run docs:build`, and `npm run docs:preview`.

Before contributing, read [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md), which sets the safety, content, and process rules for people and AI assistants alike. Report security problems as [SECURITY.md](SECURITY.md) describes. More detail is in [documentation/](documentation/).

## Technology

React 19, strict TypeScript, Vite 8 PWA, Three.js for the rig explorer, Vitest, Playwright, Zustand, IndexedDB, Capacitor 9 for the iOS and Android shells, Cloudflare Workers Static Assets, and VitePress for the documentation site.

## License

Apache-2.0. See [LICENSE](LICENSE).

## Related projects

- [Barefoot Planner](https://github.com/jkowall/Barefoot-Planner): technical-dive planner
- [Barefoot Blender](https://github.com/jkowall/Barefoot-Blender): gas blending utility
