# Tests

## Commands

```sh
npm run lint        # ESLint
npm run test        # Vitest, all suites
npm run test:watch  # Vitest watch mode
npm run test:ui     # Playwright desktop smoke suite
npm run check       # lint, Vitest, and build
npm run check:deploy
```

## Current coverage (phase 0)

| Suite | File | What it checks |
| --- | --- | --- |
| Foundation | `src/foundation.test.ts` | Platform registration is safe in a test environment |
| PWA boundary | `src/platform/pwa.test.ts` | Service-worker registration behavior, including the native skip |
| CSP | `src/contentSecurityPolicy.test.ts` | `public/_headers` policy is strict; `index.html` mirrors it; legal pages use `/legal.css` with no `<style>` elements or `style=` attributes |
| Browser smoke | `tests/ui/smoke.spec.ts` | App name, development status, version, unofficial notice, project and legal links, load under the production CSP without errors, legal page headings |

CI runs the web checks and the browser smoke job on pull requests and on `main`.

## Planned coverage

Each item arrives with its phase.

- **Content integrity (phase 1):** pinned step counts and a hash per generation and text pack; wording changes need a content version bump.
- **Engine (phase 1):** gating, timer minimums and overrides, range flags; property-based tests that any ordering or duplication of events converges to the same run state.
- **Cells (phase 1 and 2):** serial date-code decoding, both expiry clocks including month-end dates, ratio and flag logic on synthetic sets (one low cell, all cells low together, humid air), and drift suppressed below its minimum data.
- **Reminders (phase 2):** fixed-clock tests of the due function across time zones and daylight-saving changes; idempotent scheduler reconcile; calendar file import.
- **Visual regression (phase 2):** phone, tablet, and desktop baselines.
- **Worker (phase 3):** forged ID tokens rejected, sync idempotent, one user cannot read another's records.
- **Native (phase 4):** unsigned Android and iOS simulator builds, notification timing, and paywall behavior.
- **End to end:** a full Assembly in the browser including timers, reload mid-run, and offline completion.

## Known gaps

No visual-regression suite, native build gate, or content test exists yet. Passing tests does not establish that checklist content matches the manufacturer's documents; that is a human proofread and an independent drift review.
