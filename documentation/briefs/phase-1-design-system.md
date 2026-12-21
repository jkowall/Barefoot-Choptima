# Brief: design system and interface primitives (phase 1)

**Role:** gui-designer (Opus 5.5, high). **Status:** open.

## Outcome

A finished visual system for a checklist that is read at arm's length, in gloves, on a boat or a bench, and the interface primitives every screen will be built from, reviewable in a component gallery at phone, tablet, and desktop sizes.

## Read first

`AGENTS.md` (the color-meaning rules are safety rules), `design.md`, `src/styles/tokens.css`, `src/checklists/types.ts`, `src/engine/types.ts`, `src/engine/cells/types.ts`, `documentation/engine.md`. For the family resemblance, the sibling Barefoot Planner repository's `src/styles/` and `src/ui/`.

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

- **Red** is for brand chrome and for failed or out-of-range states: a value outside its range, an expired cell, a cell flag. Never on a button, never decoration.
- **Gold** marks the active step, timers, and the primary action. A timer stays gold when its minimum is reached.
- **Green** means the diver confirmed it. Nothing turns green on its own.
- **Neutral** means pending, and information.
- **Violet** means caution: an expiry that is close, an override, a skipped or stale step, a step awaiting re-verification, a check that could not run. Pending the owner's sign-off.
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
- Line chart and sparkline for the Status dashboard, hand-built in SVG, with the model (scales, ticks, paths) in a separate pure module that has unit tests. Follow the sibling Barefoot Planner repository's `src/ui/ProfileChart.tsx` and `src/ui/profileChartModel.ts`. The chart shows up to four series over time, told apart by marker shape and line pattern as well as color, with direct labels or a legend; an optional reference line and shaded band; a readout for the selected point that works by tap and by keyboard, not only on hover; and a table of the same data as an alternative view. It must read correctly with a single point, with gaps, and with series of different lengths. Series colors must not read as the red, gold, or green states; a point outside its expected range uses the alert treatment.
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

## Part 2: follow-up after the lead's review

The first delivery is committed and the owner has the screenshots. The lead read the primitives and viewed the gallery at all three sizes: the system is sound, and the state vocabulary (shape, word, and edge for every state) is kept. The changes below come from that review. Items 1, 2, and 4 tighten what this brief first asked for; the color rules above are updated to match, and so is `AGENTS.md`.

1. **Green means the diver confirmed it.** The timer's reached phase turns the card green and shows a check, on its own, when the minimum time has passed. On a pressure test that reads as a passed test, and nobody has confirmed anything yet. Keep the timer gold through the reached phase. Signal the minimum with the words, the plus sign before the count, the caption, a heavier border, and an end mark that is not a check. Green and the check appear only after the diver completes the step.
2. **No red on a button.** The destructive variant loses its red: an outlined button with the delete icon, and the confirmation that follows carries the weight. Remove `.bf-eyebrow--danger` if nothing uses it. Red stays on failed and out-of-range states and on the brand rule.
3. **A step awaiting re-verification.** After an idle gap the engine holds the run until each marked completed step is confirmed again or reopened (`documentation/engine.md` section 8). Add that state to the step card and the step row: the caution treatment with its own glyph and word, the step's re-verification text from the text pack (`StepText.reverify`), what was recorded, and two actions, confirm (primary) and reopen to redo. Add a panel for a run resumed after a gap that says how long it sat and how many steps await. Show both in the gallery.
4. **A cell flag is an alert.** The wording module gives every cell message a severity (`MessageSeverity` in `src/engine/cells/messages.ts`: `alert`, `caution`, `note`). Export one mapping from severity to message tone from `src/ui`, so no screen picks a color for a cell message, and have no path from a severity to the confirmed tone. A linearity flag, a slow or suspect cell, and an expired cell are alerts. Correct the gallery mocks, the comment at the top of `tokens.css`, and `design.md`.
5. **The Settings icon reads as a sun.** Draw a gear or sliders. Beside a theme switch a sun means brightness.
6. **The gallery is a review surface.** Today it ships in the production bundle and the offline cache. Build it only in development, or when `VITE_GALLERY=1` is set at build time, and make `design.md` say the same. `src/App.tsx` may change for this item only. Capture screenshots from such a build.
7. **A confirmation dialog with no reason field,** sharing the reason dialog's frame: a title, a body, a confirm action that names what it records, and cancel. Screens use it to delete a run, abandon a run, and record an acknowledgement.
8. **Standing alerts and screen readers.** `Callout` gives every alert `role="alert"`, which interrupts a screen reader each time one mounts. A standing alert on a screen that has just loaded is a note with the spoken word "Alert". Keep `role="alert"` for an alert that appears in response to an action, behind a prop.
9. **`design.md` accuracy.** The series colors are told apart from each other and from the red out-of-range ring; say that. Drop the claim that they avoid every state hue: series 1 and the caution violet sit about 3 OKLab units (x100) apart under simulated protanopia. No state hue is drawn as a chart mark except the red ring.
10. **Small things.** The empty chart draws two dashed frames, one inside the other; draw one. On a phone the chart's table scrolls sideways with nothing to show it does; keep the first column in place and show that more columns follow.
11. **Step notes ("Why this matters").** New, asked for by the owner. A step may carry a note (`StepNote` in `src/checklists/types.ts`: a `why` text and its sources). Add a "Why" control to the step card and to the step row: an information glyph and the word, a real button with `aria-expanded` and `aria-controls`, at the same minimum target size as the other controls, and placed away from the action that completes the step, so a gloved thumb cannot hit one for the other. It opens a panel in place, under the step's detail: a heading, the note, a line saying the note is this app's explanation and not the manufacturer's text, and the sources as links that show their titles. Every word comes in through props; `src/ui` holds no note wording. Neutral information treatment only: no state color, and no glyph that reads as a warning or a check. Opening it changes nothing about the step. No hover behavior and no floating popover: a tooltip does not exist on a touch screen and is cut off on a phone. A step with no note shows no control. Source links open in a new tab with `rel="noopener noreferrer"`. In the gallery: closed, open, a long note with three sources, and a step with no note.
12. **A step this app added.** A step whose definition has `origin: "app"` shows a neutral badge with its own glyph and the words it is given, and under the action the step's `originNote` text. The same mark appears in the step row. It says where a step comes from: neutral, never the caution color.

Re-capture the screenshots for the shell, buttons, steps, step rows, timer, messages, and charts at the three sizes.

```bash
npm run check
npm run test:ui
```

`npm run check` may fail in files another agent is editing (`src/engine/**`, `src/storage/**`, `src/checklists/**`). Then run `npx tsc --noEmit`, `npx vitest run src/ui src/gallery src/contentSecurityPolicy.test.ts`, `npx eslint src/ui src/gallery src/App.tsx`, and `npx vite build`, and report any failure outside the owned paths without fixing it.
