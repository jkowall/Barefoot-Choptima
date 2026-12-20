# Barefoot Choptima

<img src="assets/logo.png" alt="Barefoot Choptima logo: a barefoot diver in trim with a chest-mount rebreather reading a checklist" width="240">

A digital checklist for the Dive Rite O2ptima CM chest-mount rebreather (nickname "Choptima"), planned for web, iOS, and Android. It is the third app in the Barefoot family, alongside [Barefoot Dive](https://github.com/jkowall/Barefoot-Dive) and [Barefoot Blender](https://github.com/jkowall/Barefoot-Blender).

> **Unofficial.** Barefoot Choptima is not affiliated with or endorsed by Dive Rite. The manufacturer's current checklist and manual are authoritative, and this app does not replace training or the manufacturer's documentation. It never tells you a unit is safe to dive.

## Status

**In development (version 0.1.0, unreleased).** The repository currently holds a client-only React and TypeScript PWA that shows a placeholder page, plus build, test, CI, and deployment scaffolding. There is no checklist content yet. Everything under "Planned features" is planned, not shipped. See [ROADMAP.md](ROADMAP.md) for the phases.

Production will be at https://choptima.barefootdive.app once the first release is deployed.

## Planned features

**One dive-day flow, four lists**

- Assembly, grouped into short pause points without changing the manufacturer's order or numbering, recording the values the list asks for.
- Survival, for later dives the same day.
- Preflight, built to finish quickly at the water.
- Post Dive, immediate items first, then end-of-day items.
- Gen 1 and Gen 2 units through a unit-generation setting.
- Step wording is original to this project, keyed to the official step numbers with identical values, and every list links to the official document.
- A "why this matters" note on each step, in this project's words and with its sources. It explains the purpose of a step and leaves the procedure to the manufacturer's manual.

**Built to resist box-ticking**

- No bulk complete. Steps with readings need the observed value typed in.
- Timed tests with minimums that survive a locked screen.
- Entered values are stored exactly as typed.

**Cells and maintenance**

- Cell inventory by serial number, with its own history across positions.
- Expiry warnings and "possible" linearity flags computed from readings the checklist already collects, with visible thresholds you can adjust.
- A Status dashboard: each cell's millivolt readings over time, battery voltages, pressures, scrubber use, and activity, as charts and tables of what was recorded.
- Annual service and custom reminders by months, dives, or loop hours.

**Sync and export**

- Optional accounts with sync across devices. The app works fully with no account.
- JSON and CSV export and a printable build sheet.

**Privacy stance**

- No ads, no analytics SDKs in the apps, and no cross-app tracking.
- With no account, nothing leaves your device.
- The website may use cookieless Cloudflare Web Analytics page counts.

## Development quickstart

Requires Node 24 (see `.node-version`) and npm.

```bash
npm install
npm run dev          # Vite development server
npm run check        # lint, unit tests, and production build
npm run test:ui      # Playwright desktop smoke tests
npm run check:deploy # Wrangler dry run of the deployment package
```

Other scripts: `npm run lint`, `npm run test`, `npm run test:watch`, `npm run build`, `npm run preview`.

Before contributing, read [AGENTS.md](AGENTS.md). It sets the safety, content, and process rules for people and AI assistants alike. More detail is in [documentation/](documentation/).

## Technology

React 19, strict TypeScript, Vite 8 PWA, Vitest, Playwright, Capacitor 9 (native shells arrive in a later phase), and Cloudflare Workers Static Assets.

## License

Apache-2.0. See [LICENSE](LICENSE).

## Related projects

- [Barefoot Dive](https://github.com/jkowall/Barefoot-Dive): technical-dive planner
- [Barefoot Blender](https://github.com/jkowall/Barefoot-Blender): gas blending utility
