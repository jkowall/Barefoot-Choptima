# Design

Barefoot Choptima is a safety checklist used at the bench, on a boat, and at the water's edge, often with gloves and in sunlight. Design serves legibility, certainty about what is done and what is pending, and honest reporting. Decoration comes last.

The design system lives in `src/styles/` (tokens and component styles) and `src/ui/` (React primitives). Every primitive in every state, with mock data, is shown in the component gallery at `#/gallery`. The gallery is a review surface, not a screen of the app: it exists in the development server and in a build made with `VITE_GALLERY=1`, and is left out of every other build, so it is neither in the production bundle nor in the offline cache.

## Brand identity

- Name: Barefoot Choptima. Monogram: BC.
- The logo is the same illustrated rope badge as the sibling apps: a barefoot diver in trim wearing a chest-mount rebreather reads a clipboard of check marks in a cave, with a ribbon reading "BAREFOOT CHOPTIMA", a lower line "CCR CHECKLIST", and a shield with the monogram. Its palette is black, a deep red ribbon, engraved gold, and cream lettering.
- `assets/logo.png` is the master (the artwork on a plain light background) and `assets/logo-transparent.png` is the cutout. Every other size is derived: run `node scripts/derive-icons.mjs` after changing the master, or pass a new image to replace it. Never edit a derived file by hand.
- Derived files in `public/`: `logo.webp` for display inside the app, `logo-32.png` and `logo-64.png` for the favicon and header, `logo-180.png` for the Apple touch icon, and `logo-192.png`, `logo-512.png`, and `logo-512-maskable.png` for the web manifest. The three manifest icons are kept out of the offline cache.
- Derived native files: the iOS app icon (1024 px, no alpha channel) and launch images in `ios/App/App/Assets.xcassets/`, and the Android adaptive icon foreground with legacy square and round icons in `android/app/src/main/res/mipmap-*/`.
- Derived files in `documentation/public/`: `logo.png` (a 384 px cutout) for the documentation site's header and home page, and `favicon.png` (a 64 px cutout) for its favicon.
- The app background is `#0c0b09`. It appears in these places, which must match: `--bf-bg` in `src/styles/tokens.css`, `APP_BACKGROUND` in `scripts/derive-icons.mjs`, the `theme-color` meta tag in `index.html`, the manifest's `theme_color` and `background_color` in `vite.config.ts`, `backgroundColor` in `capacitor.config.ts`, `ic_launcher_background` in `android/app/src/main/res/values/ic_launcher_background.xml`, and the launch screen background in `ios/App/App/Base.lproj/LaunchScreen.storyboard`.

## Palette principles

- Warm near-black flat surfaces taken from the logo's black field, cream type from its lettering, gold from its engraving. Hairline rules. No gradients, glows, or shadows.
- The ribbon red (`--bf-brand-red`, `#9e2a1f`) is brand chrome only: the 3 px rule along the top of the app bar. It never marks a state.
- No button is red. Deleting or removing uses a neutral outlined button with the delete icon, and the confirmation dialog that follows carries the weight.
- Status colors carry meaning only. They are never decoration.

## Color meaning (safety rules)

These rules bind whoever builds the screens.

| Color | Token | Meaning |
| --- | --- | --- |
| Red | `--bf-danger` | Failed or out-of-range states only: a value outside its range, an expired cell, a cell flag. Never on any button, a delete action included. |
| Gold | `--bf-accent` | The active step, timers, and the primary action. A timer stays gold once its minimum is reached. |
| Green | `--bf-safe` | The diver confirmed it. Nothing turns green on its own; no cell result or summary is green. |
| Violet | `--bf-caution` | Caution: a close expiry, an override, a skipped or stale step, a step awaiting re-verification, a check that could not run. |
| Neutral | `--bf-line-strong`, `--bf-text-muted` | Pending, and information (step notes, the added-step mark). |

Every cell message carries a severity from `src/engine/cells/messages.ts` (`alert`, `caution`, `note`). `severityTone()` in `src/ui/feedback.tsx` is the only mapping from severity to tone: alert to alert, caution to caution, note to information. Its return type has no confirmed member, so no cell message can be green. Every linearity flag, slow or suspect cell, and expired cell is an alert.

Caution is violet, not amber, because amber would sit too close to gold, which already means "active". Simulated for protanopia, deuteranopia, and tritanopia, violet stays at least 12 OKLab units (x100) from gold, red, and green. The closest state pairs under simulation (gold and red, gold and green, red and green, all near 8 to 10) are always also told apart by icon and word.

`--bf-warning` is an alias of `--bf-caution`, kept so the token names match Barefoot Planner.

### Never color alone

Every state reads in grayscale. The gallery was checked with a grayscale filter at all three sizes.

| State | Shape | Word | Rule or edge |
| --- | --- | --- | --- |
| Pending | Empty ring | Pending | Solid neutral |
| Active | Filled disc with a target | Now | Solid gold, plus a 4 px inset bar on the row and a tinted row |
| Completed | Filled disc with a check | Done, with the time | Solid green |
| Skipped | Dashed ring with the skip glyph | Skipped | Dashed violet, plus the recorded reason |
| Stale | Filled disc with the redo glyph | Redo | Dashed violet, plus a note naming what changed |
| Awaiting re-verification | Double ring with an hourglass | Recheck | Dotted violet, plus the step's re-verification text and what was recorded |
| Added by this app | Tag glyph in a neutral badge | The words it is given, for example "Added by this app" | None; the origin note sits under the action |
| Caution message | Triangle | Caution (screen readers) | Dashed edge |
| Alert message | Octagon with "!" | Alert (screen readers) | Solid, thicker left edge; badge is a solid fill |
| Out-of-range point | Ring around the marker | Out of range (readout, table) | Red ring |
| Unavailable control | None | Unchanged | Dashed outline, faint text |
| Minimum reached (timer) | A flag in the badge and in the track's end mark, never a check | Minimum reached, "Past the minimum" | Still gold: a plus sign before the count and a 3 px border. Green and the check appear only once the diver completes the step |

## Contrast

Every figure below is enforced by `src/ui/contrast.test.ts`, which reads `tokens.css` from disk. Floors: text 4.5:1, control boundaries and chart marks 3:1, on the background and on surfaces 1 to 3.

### Dark theme (delivered)

| Token | Value | On bg | On surface 1 | On surface 3 |
| --- | --- | --- | --- | --- |
| text | `#f4eee2` | 17.03 | 16.18 | 13.71 |
| text-muted | `#c2b8a6` | 10.02 | 9.53 | 8.07 |
| text-faint | `#a39985` | 6.98 | 6.64 | 5.62 |
| accent (gold) | `#e2b04a` | 9.88 | 9.39 | 7.96 |
| safe (green) | `#4cc79a` | 9.32 | 8.85 | 7.50 |
| caution (violet) | `#b89cff` | 8.65 | 8.22 | 6.97 |
| danger (red) | `#f26b5e` | 6.60 | 6.27 | 5.31 |
| line-strong | `#7d7566` | 4.32 | 4.10 | 3.48 |

Ink on its fill: gold 9.19, green 8.76, violet 8.20, red 6.23. State text on its own tint: gold 7.87, green 7.25, violet 7.26, red 5.73.

Surfaces: bg `#0c0b09`, surface 1 `#14120f`, surface 2 `#1c1a16`, surface 3 `#25221d`, line `#36322b`.

### Sunlight theme (`light-hc`, chosen in Settings since phase 2)

| Token | Value | On bg | On surface 1 | On surface 3 |
| --- | --- | --- | --- | --- |
| text | `#12100b` | 17.17 | 19.01 | 14.08 |
| text-muted | `#3b352b` | 10.96 | 12.14 | 8.99 |
| text-faint | `#574f42` | 7.29 | 8.07 | 5.98 |
| accent-text | `#6e4c00` | 7.03 | 7.79 | 5.77 |
| safe | `#0b6a4a` | 5.97 | 6.61 | 4.90 |
| caution | `#5f37b8` | 6.96 | 7.71 | 5.71 |
| danger | `#b0261c` | 6.04 | 6.69 | 4.95 |
| line-strong | `#6b6253` | 5.42 | 6.00 | 4.45 |

In the light theme the gold fill (`#e0a530`) is too light to be a boundary on cream, so gold text and the primary button's border use `--bf-accent-edge` (`#6e4c00`). Ink on gold is 8.37.

## Themes

A theme is one attribute on the root element: no attribute or `data-theme="dark"` for dark, `data-theme="light-hc"` for Sunlight. The diver picks Dark (the default), Sunlight, or Match device in Settings, Appearance; Match device follows `prefers-color-scheme` and uses Sunlight for light (`src/platform/theme.ts`). The browser bar color (`theme-color`) follows the theme's background. Every screen was checked in both themes with axe (WCAG 2.2 AA) in `tests/ui/accessibility.spec.ts`. When the palette changes, `applyTheme` finishes color transitions before the next paint so labels stay readable against the new background. Timer progress and ordinary interactions keep their usual timing. The dialog backdrop is set by value per theme in `tokens.css`, because WebKit before 17.4 does not pass custom properties into `::backdrop`.

## Type

- Display and headings: Jost 500 and 600, bundled locally. Step actions are set in Jost at `--bf-text-step` (26 px on phones, 32 px from 600 px, 36 px from 720 px).
- Body: IBM Plex Sans 400, 500, and 600. Detail text in the step card is 18 px; elsewhere 16 px. Lines are held near 65 characters (`--bf-measure`, 40 rem).
- Readings, timers, labels in caps: IBM Plex Mono 400, 500, and 600 with tabular numerals. Timer digits are `--bf-text-timer` (52 px, 60 px from 600 px).
- Scale (rem): 0.75, 0.875, 1, 1.125, 1.375, 1.75, 2.25, 3.
- No font is loaded from a third-party host. The CSP allows same-origin fonts only.

## Space, size, and layout

- Spacing is a 4 px scale, `--bf-space-1` to `--bf-space-16`.
- Radii: 4 px and 8 px, and a pill for badges.
- Controls are 48 px tall (44 px with a fine pointer at 900 px and up). The runner's primary action is 56 px. Nothing interactive is under 44 px.
- Phones: a top bar and a five-item bottom bar, both clear of the safe areas. 720 px and up: a compact side rail with icon over label. 1200 px and up: a labeled rail with the wordmark. The active item has a bar, a filled icon well, and heavier type, not only a color.
- The step card keeps the primary action full width at the bottom on phones, within thumb reach, and right-aligned from 600 px.

## Charts and stat tiles

Built for the Status dashboard: cell readings, battery, and other recorded values over time. Hand-built SVG, no chart library. The geometry lives in `src/ui/lineChartModel.ts`, a pure tested module (`lineChartModel.test.ts`); `LineChart.tsx` only draws it.

- Up to four series. Each series slot has a color, a marker shape, and a line pattern: circle and solid, square and long dash, triangle and dotted, diamond and dash-dot. A legend is shown for two or more series; names are also set at the line ends when the chart is at least 480 px wide and no two labels would sit within 18 px.
- Series colors (`#5aa2ec`, `#f3a6d3`, `#e9e2d2`, `#a463b5` dark) are told apart from each other and from the red out-of-range ring. Validated against surface 1: worst CVD separation between series 8.5, worst normal-vision separation 15.2, every mark at least 3:1. They are not separated from every state hue: series 1 and the caution violet sit about 3 OKLab units (x100) apart under simulated protanopia. That is acceptable only because no state hue other than the red ring is ever drawn as a chart mark. Two deliberate deviations from the validator's defaults: series 2 and 3 are lighter than its lightness band, and series 3 is near-neutral, because four hue families are reserved by states and brighter marks hold up in sunlight. Identity also rests on shape and pattern.
- A point outside its expected range gets a red ring around its marker and an "Out of range" flag in the readout and table. Red appears nowhere else on a chart, and no other state color is drawn there.
- Text on a chart always uses text tokens, never a series color.
- One y-axis only. Ticks use 1, 2, 2.5, or 5 steps and show only the decimals the step needs. Time ticks align to calendar hours, days, or months; a label that would touch its neighbor is left off.
- Optional reference line (1.5 px, dashed, named in the row above the plot and in the legend) and shaded band.
- The plot is a focusable `role="slider"`: tap or drag to select a recorded time; arrows, Page Up and Down, Home, and End step through times. A readout above the plot shows every series' value at that time, exactly as recorded, with "No reading" for a gap. Two readings a series holds at one time are both shown, in the readout and in the table.
- Every chart has a table view of the same data, newest first. On a narrow screen the time column stays in place while the values scroll sideways, and a "More columns" line shows while more remain to the right.
- Edge cases handled: a single point (centered in a six-day window so its date shows), gaps (the line breaks; isolated points still draw), series of different lengths (lined up by time), and no data (an empty state in a single dashed frame).
- Sparkline: the muted ink, the latest point marked, out-of-range points ringed in red, and a text label for screen readers.
- Stat tile: a label with an icon, one value exactly as recorded, a context line (when and from which list), and an optional sparkline or status badge.

## Step notes and added steps

- A step note ("Why this matters") opens from a "Why" control on the step card and the step row, a real button with `aria-expanded` and `aria-controls`, at least 44 px in each direction. On the card it is an information glyph and the word, under the detail, far from the action that completes the step. On a row it is the glyph alone, at the end of the row and outside the row's target, named by the same word; the opened note appears beneath the row.
- In an overview row the action line holds the glyph, the number, the action, and the state. Recorded values, range flags, skip reasons, and an added step's origin note sit beneath it across the row's full width, inside the row's target.
- The panel opens in place, in the flow: a heading, the note, a line saying it is this app's explanation and not the manufacturer's text, and the sources as links that show their titles and open in a new tab with `rel="noopener noreferrer"`. No hover behavior and no floating popover, which a touch screen cannot show and a phone cuts off.
- The note uses the neutral information treatment: no state color, no warning or check glyph. Opening it changes nothing about the step. A step with no note shows no control.
- Every word, the control's label included, comes in through props. `src/ui` holds no note wording.
- A step this app added (`origin: "app"`) shows a neutral badge with a tag glyph and the words it is given, in the card and the row, and the step's `originNote` under the action on the card and beneath the action line on the row. It says where a step comes from; it is never the caution color.

## Dialogs and resumed runs

- `ReasonDialog` (skip, override, reopen) and `ConfirmDialog` (delete a run, abandon a run, record an acknowledgement) share one frame: a sheet on phones, centered from 600 px, built on the native dialog element so focus stays inside and Escape cancels. The reason dialog opens in its field; the confirmation opens on Cancel. Each confirm action names what it records. No dialog button is red.
- Gold is the action that moves a run forward. Deleting a record and abandoning a run do neither and cannot be taken back, so each starts from a neutral button, and its confirmation (`confirmTone="irreversible"`) has no gold button: the confirm action is the neutral outline, with the delete icon for a deletion, and the dialog opens with the focus on Cancel. A gold button there would be tapped by habit. A confirmation that moves a run forward, such as recording an acknowledgement to start, keeps the gold confirm button.
- `ResumePanel` appears when a run comes back after an idle gap: how long it sat and how many steps await a recheck, in the caution treatment with the recheck state's hourglass.
- `Callout` is a note by default, and a screen reader hears its tone word ("Alert") when it reaches it. Only an alert shown in response to the diver's action sets `announce`, which makes it `role="alert"` and interrupts once.

## Interaction principles

- One step in focus with large type and glove-size targets.
- Motion clarifies state, never animates through a safety-critical value, and honors `prefers-reduced-motion` (`src/styles/motion.css` removes every transition).
- Responses show the observed value, not a bare check.
- Readings are shown exactly as entered. The number field is a text input with a decimal keypad, so the browser never reformats what is typed.
- Skips and early timer finishes take a reason of at least three characters, saved exactly as written.
- The app shows completion time and what was recorded, never a "safe to dive" verdict.

## Browser floor

Safari and iOS 15.4: no CSS nesting, no dependence on `:has()`, no range-syntax media queries, no container queries.

## Kept out

- Dive Rite's logo, wordmark, and product photos.
- Any "good", "safe", or "pass" summary state.
- Ads, analytics SDKs, and third-party scripts.
- Decorative imagery and low-information gauges.
- Inline style attributes and `<style>` elements; React sets only CSS custom properties through the style prop.

## Unofficial notice

Barefoot Choptima is not affiliated with or endorsed by Dive Rite, and the manufacturer's current checklist is authoritative. The notice appears on first run, in Settings, in store listings, and in the README. In code, `UnofficialNotice` (`src/ui/feedback.tsx`) renders it on first run, in the app shell, in Settings, on the build sheet, and in the gallery.
