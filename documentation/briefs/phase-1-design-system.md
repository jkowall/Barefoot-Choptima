# Brief: design system and interface primitives (phase 1)

**Role:** gui-designer (Opus 5.5, high). **Status:** open.

## Outcome

A finished visual system for a checklist that is read at arm's length, in gloves, on a boat or a bench, and the interface primitives every screen will be built from, reviewable in a component gallery at phone, tablet, and desktop sizes.

## Read first

`AGENTS.md` (the color-meaning rules are safety rules), `design.md`, `src/styles/tokens.css`, `src/checklists/types.ts`, `src/engine/types.ts`, `src/engine/cells/types.ts`, `documentation/engine.md`. For the family resemblance, the sibling Barefoot Dive repository's `src/styles/` and `src/ui/`.

## Owned paths

- `src/styles/**`, `src/index.css`
- `src/ui/**`
- `src/gallery/**`
- The font imports in `src/main.tsx`
- `design.md`
- The `theme-color` value in `index.html` and the two manifest color values in `vite.config.ts`

## Do not touch

`src/checklists/**`, `src/engine/**`, `src/storage/**`, `package.json`, the Content-Security-Policy, and configuration other than the color values named above. `src/App.tsx` stays the placeholder; the only permitted change is showing the gallery when the URL hash is `#/gallery`. The existing unit and smoke tests must still pass.

## Brand

Dive Rite's palette as the reference: near-black surfaces, white type, red, and gold. Flat surfaces, hairline rules, no gradients, no glass, no drop shadows as decoration. Jost for headings, IBM Plex Sans for body, IBM Plex Mono for readings and timers; all bundled locally. No Dive Rite logo, wordmark, or product photos. The app must read as part of the Barefoot family, not as an official Dive Rite product.

## Color rules (binding)

- **Red** is for brand chrome and for failed or out-of-range states. Never a primary button, never decoration.
- **Gold** marks the active step, running timers, and the primary action.
- **Green** means confirmed.
- **Neutral** means pending.
- A caution state (an expiry that is close, a "possible" cell flag, an override, a skipped or stale step) needs its own treatment that cannot be confused with gold, red, or green.
- Color never carries meaning alone. Every state also differs by icon, shape, or label, and must survive grayscale and the common color-vision deficiencies.
- Text contrast at least 4.5:1, large text and interface boundaries at least 3:1, on every surface they sit on.

## Themes

Build the tokens so a theme is one attribute on the root element. Deliver the dark theme now. Reserve, and prove with at least the token set, a high-contrast light theme for direct sunlight; its full screen pass is phase 2.

## Primitives

In `src/ui/`, each a typed React component styled only by classes from `src/styles/`:

- App shell: top bar, bottom navigation on phones, side rail on wide screens, safe-area insets.
- Button (primary, secondary, quiet, destructive outline), icon button. Primary actions in the runner are at least 56 px tall; nothing interactive is under 44 px.
- Number field with a unit suffix and a slot for a range flag; text field; segmented choice; toggle. The number field never reformats what is typed and uses a decimal keypad on phones.
- Step card for the one step in focus (official step number, action, detail, fields, timer, primary action) and a compact step row for the overview, each with the states pending, active, completed, skipped, and stale.
- Timer: time remaining to the minimum, then time past it, with a clear "minimum reached" change that is not color alone.
- Callout and inline flag (information, caution, alert), status badge, empty state.
- Stat tile: a label, one value shown exactly as recorded, a line of context (when, from which list), and an optional sparkline or status badge.
- Line chart and sparkline for the Status dashboard, hand-built in SVG, with the model (scales, ticks, paths) in a separate pure module that has unit tests. Follow the sibling Barefoot Dive repository's `src/ui/ProfileChart.tsx` and `src/ui/profileChartModel.ts`. The chart shows up to four series over time, told apart by marker shape and line pattern as well as color, with direct labels or a legend; an optional reference line and shaded band; a readout for the selected point that works by tap and by keyboard, not only on hover; and a table of the same data as an alternative view. It must read correctly with a single point, with gaps, and with series of different lengths. Series colors must not read as the red, gold, or green states; a point outside its expected range uses the alert treatment.
- Dialog or sheet for a reason entry (override, skip, reopen).
- The unofficial notice.
- An icon set drawn as inline SVG components. No icon font, no external assets.

Layout: one step in focus with large type; reachable with one thumb on a phone; comfortable on a tablet propped on a bench; uses the width on desktop without stretching text lines past a readable measure.

## Constraints

- The Content-Security-Policy forbids inline `<style>` elements and style attributes in markup, and that will not change. Dynamic numeric values (a progress fraction) may be set as CSS custom properties from React. Confirm nothing is blocked by loading the built app.
- The build targets Safari and iOS 15.4: no CSS nesting, no `:has()` dependence, no range-syntax media queries, no container queries without a fallback.
- Respect `prefers-reduced-motion`. Motion is functional only.
- No new dependencies.

## Component gallery

`src/gallery/` renders every primitive in every state with mock data, clearly titled as a gallery with mock data, loaded lazily at `#/gallery`. For the charts, show four cells over a dozen builds with one cell reading low, a chart with one point, and a dashboard row of stat tiles. Capture screenshots at 375 by 812, 768 by 1024, and 1440 by 1024 into the git-ignored `private/screens/` directory for the owner's sign-off.

## Documentation

Update `design.md` to the final decisions: palette with contrast figures, the state treatments, type scale, spacing, themes, and the rules above.

## Acceptance

```bash
npm run check
npm run test:ui
```

No em dashes or en dashes. Report what you changed, what you ran, the screenshot paths, what you could not verify, and every assumption.
