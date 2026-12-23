# Barefoot Choptima

<img src="assets/logo.png" alt="Barefoot Choptima logo: a barefoot diver in trim with a chest-mount rebreather reading a checklist" width="240">

A digital checklist for the Dive Rite O2ptima CM chest-mount rebreather (nickname "Choptima"), for the web, with iOS and Android apps in progress. The web app is live at https://choptima.barefootdive.app. It is the third app in the Barefoot family, alongside [Barefoot Planner](https://github.com/jkowall/Barefoot-Planner) and [Barefoot Blender](https://github.com/jkowall/Barefoot-Blender).

> **Unofficial.** Barefoot Choptima is not affiliated with or endorsed by Dive Rite. The manufacturer's current checklist and manual are authoritative, and this app does not replace training or the manufacturer's documentation. It never tells you a unit is safe to dive.

## Status

**The web app is live at https://choptima.barefootdive.app.** The current release is 0.2.0, of 22 December 2026. Every merge to `main` goes live, so the site also has anything the [changelog](CHANGELOG.md) lists as unreleased. The iOS and Android apps build from this repository and are in neither store.

The app keeps its records in the browser. An account is optional: signed in with Google or Apple, a diver can sync their own devices. Browser storage is not a backup; an export creates a file, which is a copy only once you save it somewhere other than the browser. See [ROADMAP.md](ROADMAP.md) for the phases.

The documentation site, with a user guide and the feature list, is at https://jkowall.github.io/Barefoot-Choptima/. Versions follow [Semantic Versioning](https://semver.org/), and each release is a signed tag with notes from the [changelog](CHANGELOG.md).

## What the app does today

- Four lists for Gen 1 and Gen 2 (Build, Quick check, Preflight, Post Dive; the first two are Assembly and Survival in Dive Rite's manual), in this project's own wording keyed to the official step numbers, each linking to the official document.
- No bulk complete. A step with a required reading needs the observed value typed, stored exactly as typed, while an optional reading may be left blank. Timed tests have minimums, and finishing early needs a reason that is logged. After an idle gap, a timed step and the Quick check's flush and calibration step are reopened and done again, never confirmed (for the calibration, that means checking it again and redoing it if needed). In a Build the pressure tests are repeated only while step 26 is not yet completed or skipped, the prebreathe is not marked, and a timer that is still running is untouched.
- A "why this matters" note on steps, in this app's words with its sources. It explains purpose and leaves the procedure to the manufacturer's manual.
- Cell inventory by serial with expiry warnings and "possible" flags computed from readings the checklist collects, with visible thresholds you can adjust.
- Checks on the gas analyses typed in Build step 3: cautions for calibration, low oxygen, and oxygen enrichment, and impossible percentages keep the step from being recorded.
- Today, Status (readings, battery voltages, pressures, scrubber use, and activity as charts and tables of what was recorded), History with a printable build sheet and a unit history report, and Settings.
- A comparison of the cells in a dive log: a CSV file from the controller's software, read on the device and not saved.
- An optional account, with Google or Apple, that syncs your own devices. A device syncs only after you start it there. When two devices each went on with one run apart, the run reads "Records clash" and counts as no finished list.
- An illustrative [3D rig explorer](documentation/rig.md) on a screen of its own, opened from Today or Status, the same model live at every step of a run, and short motion illustrations for 19 of the steps. Exploring the model does not check equipment or record a step. Settings keeps up to ten rig setups.
- JSON export and import, and a CSV export of recorded values.
- A printable QR tag that opens the app with a prompt to start or continue Preflight.
- A menu under your initials, with links to the other Barefoot apps. No record goes from one app to another.
- The app records what you entered. It never shows a verdict.
- Timer sound and vibration run only while the app is open and active in this version, and a signal can still be missed, so watch the timer.
- Your own maintenance reminders on Today, a cell order lead time, a calendar file of their dates, cell trends, and Dark, Sunlight, and Match device themes. Reminders do not notify you: they show when the app is open, and in your calendar if you add the file.

## Planned, not built

- Visual regression baselines (phase 2).
- Sign-in, sync, and notifications in the iOS and Android apps (phase 4). The app shells and their subscription are built and not released.
- The App Store and Google Play release (phase 5).

There are no notifications today.

**Privacy stance**

- No ads, no analytics SDKs in the app, and no cross-app tracking.
- Records leave your device only when you export or print them, or once you sign in, which starts syncing the device. Then the project's server holds copies, until you delete them or the account.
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

React 19, strict TypeScript, Vite 8 PWA, Three.js for the 3D model, Vitest, Playwright, Zustand, IndexedDB, Capacitor 9 for the iOS and Android shells, Cloudflare Workers Static Assets with a Worker and D1 for accounts and sync, and VitePress for the documentation site.

## License

Apache-2.0. See [LICENSE](LICENSE).

## Related projects

- [Barefoot Planner](https://github.com/jkowall/Barefoot-Planner): technical-dive planner
- [Barefoot Blender](https://github.com/jkowall/Barefoot-Blender): gas blending utility
