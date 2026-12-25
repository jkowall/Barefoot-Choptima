# Design

Barefoot Choptima is a safety checklist used at the bench, on a boat, and at the water's edge, often with gloves and in sunlight. Design serves legibility, certainty about what is done and what is pending, and honest reporting. Decoration comes last.

The colors, type, spacing, buttons, fields, dialogs, icons and message styles are those the three Barefoot apps share: the [`barefoot-design`](https://github.com/jkowall/barefoot-design) package, pinned to an exact version. What only this app has is in `src/styles/` (styles) and `src/ui/` (React primitives), and `src/ui/index.ts` exports both. A shared piece is changed in that package, and reaches this app when its version is raised here. Every primitive in every state, with mock data, is shown in the component gallery at `#/gallery`. The gallery is a review surface, not a screen of the app: it exists in the development server and in a build made with `VITE_GALLERY=1`, and is left out of every other build, so it is neither in the production bundle nor in the offline cache.

## The idea: the rig up front

Every screen has two parts.

- **The stage** carries the screen's title and a picture of the unit: the live 3D model, or a still of it where the browser cannot draw 3D. In the dark theme it is a dark bench with one soft light behind the equipment; in Sunlight it is a pale, flat ground. On Today it is the whole unit in the diver's own bag color. In a run it is the part the step concerns, or the whole unit when the step concerns no single part. The steps done on the canister show it off the unit, and the steps about what is in it show it in its parts. On Cells it is the cell at each position. The other screens show it only where it adds something: the parts laid out on Status on a phone, and nothing on History, Settings, and Maintenance.
- **The panel** under it is where the diver reads, types, and confirms. It is near-black in the dark theme and white in Sunlight.

The pictures are rendered from the 3D explorer's own model by `node scripts/render-rig-stills.mjs` into `src/rig/stills/`, and `src/app/stills.ts` chooses one through the explorer's step-to-part map, so a still and the 3D view never point at different parts. The two parts drawn inside a see-through outline of the unit (the counterlungs and the electronics) have a second picture for Sunlight, because the outline takes the theme's neutral. Every stage with a picture says "Illustration only". A still shows equipment and never a state: no color, light, or mark on it says anything about the diver's unit. The still holds the model's place while it loads, and stays where the browser has no WebGL 2 or would draw it too slowly. In a run on a phone the model stands alone in the picture's place, with play and enlarge beside its caption, so the step and its button stay in reach; enlarged, it shows its position slider and camera buttons, as it always does from 600 px. A finger that moves up or down over the small model scrolls the page. On the other screens the model is the whole unit, with no buttons under 900 px, and the wheel scrolls the page. The small pictures on Cells and in the menu stay stills.

The diver's menu is one button at the end of the navigation, on every screen but a run and the rig explorer: their initials, from the name in Settings, on a disc in their own bag's color. It opens over a small picture of their unit and leads to sign-in and sync, Unit and rig, export, Settings, and the user guide, with the theme switch in reach for a bright day. Beside it on a wide screen, nine dots open the other Barefoot apps by their badges; under 900 px they are the last part of the menu. On a phone the menu is a sheet from the bottom, and from 600 px a panel under its button. A run shows neither.

A screen shows one thing at a time. A run hides the navigation and offers Today and All steps instead, with Back beside each step's main action. Status shows one chart, with the others listed beneath it by their latest values. Settings is a list of rows, each opening its own screen; on a wide screen the diver's rig stands beside the list.

## Brand identity

- Name: Barefoot Choptima. Monogram: BC.
- The logo is the same illustrated rope badge as the sibling apps: a barefoot diver in trim wearing a chest-mount rebreather reads a clipboard of check marks in a cave, with a ribbon reading "BAREFOOT CHOPTIMA", a lower line "CCR CHECKLIST", and a shield with the monogram. Its palette is black, a deep red ribbon, engraved gold, and cream lettering.
- `assets/logo.png` is the master (the artwork on a plain light background) and `assets/logo-transparent.png` is the cutout. Every other size is derived: run `node scripts/derive-icons.mjs` after changing the master, or pass a new image to replace it. Never edit a derived file by hand.
- Derived files in `public/`: `logo.webp` for display inside the app, `logo-32.png` and `logo-64.png` for the favicon and header, `logo-180.png` for the Apple touch icon, and `logo-192.png`, `logo-512.png`, and `logo-512-maskable.png` for the web manifest. The three manifest icons are kept out of the offline cache.
- Derived native files: the iOS app icon (1024 px, no alpha channel) and launch images in `ios/App/App/Assets.xcassets/`, and the Android adaptive icon foreground with legacy square and round icons in `android/app/src/main/res/mipmap-*/`.
- The badges in the app switcher (`src/app/badges/`, 160 px WebP cutouts) are made from this app's `public/logo.webp` and from the masters in the Barefoot Blender and Barefoot Planner repositories. Replace one when its app changes its logo.
- Derived files in `documentation/public/`: `logo.png` (a 384 px cutout) for the documentation site's header and home page, and `favicon.png` (a 64 px cutout) for its favicon.
- The app background is `#131615`. It appears in these places, which must match: `--bf-bg` in `barefoot-design`, `APP_BACKGROUND` in `scripts/derive-icons.mjs`, the manifest's `background_color` in `vite.config.ts`, `backgroundColor` in `capacitor.config.ts`, `ic_launcher_background` in `android/app/src/main/res/values/ic_launcher_background.xml`, and the launch screen background in `ios/App/App/Base.lproj/LaunchScreen.storyboard`.
- The stage tops every screen, so the browser bar takes its color, `#1b2221` in the dark theme and `#cfd8d7` in Sunlight: `--bf-stage` in `barefoot-design`, `BAR_COLORS` in `src/platform/theme.ts`, and `public/theme-boot.js`. The `theme-color` meta tag in `index.html` and the manifest's `theme_color` in `vite.config.ts` hold the dark one.

## Palette principles

- Dark throughout by default (owner's decision, 21 December 2026). The unit is mostly black, so the stage is a dark gray-green with a soft light behind the equipment, over a near-black panel with a little of the same green. Cream type comes from the logo's lettering, gold from its engraving. Hairline rules, few boxes. That light is the only gradient, and it stands only behind a picture or the model: there are no other glows and no shadows.
- No large area of cream or white in the dark theme. The chosen one of several (a segment, a view switch, a part's name on the stage) is a raised dark fill with a cream edge and heavier type, `--bf-chosen`. In Sunlight it is a solid dark fill.
- The ribbon red (`--bf-brand-red`, `#9e2a1f`) belongs to the logo and to brand chrome, such as the rule across the top of the documentation site. The app's screens do not use it, and it never marks a state.
- No button is red. Deleting or removing uses a neutral outlined button with the delete icon, and the confirmation dialog that follows carries the weight.
- Status colors carry meaning only. They are never decoration.
- The disc behind the diver's initials takes the bag color they chose (`--bf-rig-*`). It is their equipment, never a state, and those colors are used on no other control. A red bag leaves the disc dark, because a red button would read as a failure. When syncing waits for the diver, the disc carries the caution triangle, and the menu says why in words. There is no mark for a sync that works.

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
| Active | Filled disc with a target; the tall segment of the progress strip | Now | Solid gold, plus a 4 px inset bar on the row and a tinted row |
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

Every figure below is enforced by `src/ui/contrast.test.ts`, which reads the tokens of `barefoot-design` and `src/styles/tokens.css` from disk. Floors: text 4.5:1, control boundaries and chart marks 3:1, on the background and on surfaces 1 to 3.

### Dark theme (the default)

| Token | Value | On bg | On surface 1 | On surface 3 |
| --- | --- | --- | --- | --- |
| text | `#f5f2ea` | 16.28 | 15.05 | 11.69 |
| text-muted | `#bdbdb4` | 9.63 | 8.90 | 6.91 |
| text-faint | `#a8a89f` | 7.60 | 7.03 | 5.46 |
| accent (gold) | `#e9b949` | 9.97 | 9.22 | 7.16 |
| safe (green) | `#4cc79a` | 8.62 | 7.97 | 6.19 |
| caution (violet) | `#b89cff` | 8.01 | 7.41 | 5.75 |
| danger (red) | `#f58073` | 7.13 | 6.59 | 5.12 |
| line-strong | `#8a8f8b` | 5.53 | 5.12 | 3.97 |

Ink on its fill: gold 10.23, green 8.76, violet 8.20, red 7.27. State text on its own tint: gold 8.43, green 7.25, violet 7.26, red 6.69.

Surfaces: bg `#131615`, surface 1 `#1a1e1d`, surface 2 `#222726`, surface 3 `#2c3230`, field `#0b0d0c`, line `#383d3b`.

### Sunlight theme (`light-hc`)

| Token | Value | On bg | On surface 1 | On surface 3 |
| --- | --- | --- | --- | --- |
| text | `#12100b` | 19.01 | 17.51 | 14.62 |
| text-muted | `#46453d` | 9.64 | 8.88 | 7.41 |
| text-faint | `#535249` | 7.86 | 7.24 | 6.05 |
| accent-text | `#6e4c00` | 7.79 | 7.17 | 5.99 |
| safe | `#0b6a4a` | 6.61 | 6.09 | 5.09 |
| caution | `#5f37b8` | 7.71 | 7.10 | 5.93 |
| danger | `#b0261c` | 6.69 | 6.16 | 5.14 |
| line-strong | `#5f6661` | 5.90 | 5.44 | 4.54 |

Surfaces: bg and field `#ffffff`, surface 1 `#f4f6f5`, surface 2 `#eaeeec`, surface 3 `#dde3e1`, line `#b4bcb8`.

The gold fill is the same in both themes. On white it is too light to be a boundary, so gold text, the active step's marks, and the primary button's border use `--bf-accent-edge` (`#6e4c00`). Ink on gold is 10.23.

### The stage

Inside `.bf-stage`, and around the interactive model, some role tokens take values made for the stage's ground.

In the dark theme the ground runs from `--bf-stage` at its edge to `--bf-stage-light` behind the picture. Plain text keeps 4.5:1 even at the brightest point. Words in a state's color sit on a surface or at the edge, and in the light only a state's mark (3:1) may stand.

| Token | Value | At the edge (`#1b2221`) | In the light (`#4a5a57`) | On its controls (`#232b2a`) |
| --- | --- | --- | --- | --- |
| text | `#f5f2ea` | 14.47 | 6.49 | 12.94 |
| text-muted | `#d2d3cb` | 10.73 | 4.81 | 9.60 |
| accent-text | `#e9b949` | 8.86 | 3.98 | 7.93 |
| safe | `#5fd0a6` | 8.52 | 3.83 | 7.62 |
| caution | `#c4acff` | 8.24 | 3.70 | 7.37 |
| danger | `#ff978b` | 7.75 | 3.48 | 6.93 |
| line-strong | `#a9b1ad` | 7.38 | 3.31 | 6.60 |

In Sunlight the ground is one flat color.

| Token | Value | On the stage (`#cfd8d7`) | On its controls (`#f7f9f8`) |
| --- | --- | --- | --- |
| text | `#131615` | 12.54 | 17.22 |
| text-muted | `#3b4341` | 7.00 | 9.62 |
| accent-text | `#5e4100` | 6.48 | 8.90 |
| safe | `#0a5a3f` | 5.68 | 7.80 |
| caution | `#5227b0` | 6.35 | 8.73 |
| danger | `#a01d14` | 5.39 | 7.41 |
| line-strong | `#5d6765` | 4.02 | 5.53 |

## Themes

A theme is one attribute on the root element: no attribute or `data-theme="dark"` for dark, `data-theme="light-hc"` for Sunlight. The diver picks Dark (the default), Sunlight, or Match device in Settings, Global settings; Match device follows `prefers-color-scheme` and uses Sunlight for light (`src/platform/theme.ts`). The browser bar color (`theme-color`) is the stage's in each theme. In the native apps the system bars follow the theme too (`src/platform/systemBars.ts`). Every screen, each of the Settings screens included, is checked in both themes with axe (WCAG 2.2 AA) in `tests/ui/accessibility.spec.ts`. When the palette changes, `applyTheme` finishes color transitions before the next paint so labels stay readable against the new background. Timer progress and ordinary interactions keep their usual timing. The dialog backdrop is set by value per theme in the tokens of `barefoot-design`, because WebKit before 17.4 does not pass custom properties into `::backdrop`.

## Type

- Display and headings: Jost 500 and 600, bundled locally. Step actions are set in Jost at `--bf-text-step` (26 px on phones, 32 px from 600 px, 40 px from 720 px, 48 px from 1200 px).
- Everything read or typed: IBM Plex Sans 400, 500, and 600, readings and timers included, with tabular numerals so digits line up. There is no second text face and no label in capitals. Lines are held near 65 characters (`--bf-measure`, 40 rem).
- Timer digits are `--bf-text-timer` (88 px, 104 px from 600 px).
- Scale (rem): 0.75, 0.875, 1, 1.125, 1.375, 1.75, 2.25, 3.25. Nothing is under 12 px.
- No font is loaded from a third-party host. The CSP allows same-origin fonts only.

## Space, size, and layout

- Spacing is a 4 px scale, `--bf-space-1` to `--bf-space-16`.
- Radii: 4 px and 8 px, and a pill for badges.
- Controls are 48 px tall (44 px with a fine pointer at 900 px and up). The primary action is 60 px. Nothing interactive is under 44 px.
- Under 900 px the stage tops the screen and a five-item navigation bar sits at the bottom, both clear of the safe areas. The menu button stands at the end of each screen's title row. The stage is tall on Today and shorter in a run, so the step and its fields stay in reach. Enlarging the model in a run gives it the whole screen, until the diver shrinks it again.
- From 900 px the navigation is a row of words across the top, and every screen starts at the same left edge: its title row, then its panel. Nothing moves sideways between screens or on opening a run.
- From 900 px the picture is a fixed column on the right (42% of the width, 22rem to 44rem) on Today, in a run, and in setup, where it shows the unit or the part in hand. The other screens have no picture column, because it would only repeat what they say: their panel takes the width, up to 80rem. Within that panel, the list of Settings and its Unit and rig screen show the 3D model on the right, because there it is what is being set.
- In a run, Today and All steps stand in the row the navigation has elsewhere and stay there while the step scrolls. A run also lists the next two steps when the window is tall enough.
- The rig explorer is a screen of its own that fills the window: the model, its controls, and the way back. It has no navigation and no stage.
- The active navigation item has a bar and heavier type, not only a color. A run shows no navigation.
- The step's primary action spans the panel, within thumb reach on a phone, with Back at the start of its row. Under 900 px that row stays in view at the bottom of the screen while a long step scrolls beneath it. From 1400 px Skip, Add a note, and Why share the row. The finish panel and setup have Back in the same place.
- Keyboard scrolling stops clear of the navigation (`scroll-padding` in the base styles of `barefoot-design`).

## Charts and stat tiles

Built for the Status dashboard: cell readings, battery, and other recorded values over time. Hand-built SVG, no chart library. The geometry lives in `src/ui/lineChartModel.ts`, a pure tested module (`lineChartModel.test.ts`); `LineChart.tsx` only draws it.

- Up to four series. Each series slot has a color, a marker shape, and a line pattern: circle and solid, square and long dash, triangle and dotted, diamond and dash-dot. A legend is shown for two or more series; names are also set at the line ends when the chart is at least 480 px wide and no two labels would sit within 18 px.
- Series colors (`#5aa2ec`, `#f3a6d3`, `#e9e2d2`, `#a463b5` dark) are told apart from each other and from the red out-of-range ring. Validated against surface 1: worst CVD separation between series 8.5, worst normal-vision separation 15.2, every mark at least 3:1. They are not separated from every state hue: series 1 and the caution violet sit about 3 OKLab units (x100) apart under simulated protanopia. That is acceptable only because no state hue other than the red ring is ever drawn as a chart mark. Two deliberate deviations from the validator's defaults: series 2 and 3 are lighter than its lightness band, and series 3 is near-neutral, because four hue families are reserved by states and brighter marks hold up in sunlight. Identity also rests on shape and pattern.
- A point outside its expected range gets a red ring around its marker and an "Out of range" flag in the readout and table. Red appears nowhere else on a chart, and no other state color is drawn there.
- Text on a chart always uses text tokens, never a series color.
- One y-axis only. Ticks use 1, 2, 2.5, or 5 steps and show only the decimals the step needs. Time ticks align to calendar hours, days, or months; a label that would touch its neighbor is left off.
- Optional reference line (1.5 px, dashed, named in the row above the plot and in the legend) and shaded band.
- The plot is a focusable `role="slider"`: tap or drag to select a recorded time; arrows, Page Up and Down, Home, and End step through times. A readout above the plot shows every series' value at that time, exactly as recorded, with "No reading" for a gap. Two readings a series holds at one time are both shown, in the readout and in the table.
- Status shows one chart at a time. The others are listed beneath it with their latest values as typed, and a mark when one of them is flagged.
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
- Imagery that decorates or stands for a state, and low-information gauges. A picture of the unit is there to show which part a step or a screen is about.
- Inline style attributes and `<style>` elements; React sets only CSS custom properties through the style prop.

## Unofficial notice

Barefoot Choptima is not affiliated with or endorsed by Dive Rite, and the manufacturer's current checklist is authoritative. The notice appears on first run, in Settings, in store listings, and in the README. In code, `UnofficialNotice` (`src/ui/feedback.tsx`) renders it on first run, in the app shell, in Settings, on the build sheet, and in the gallery.
