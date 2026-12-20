# Design

Barefoot Choptima is a safety checklist used at the bench, on a boat, and at the water's edge, often with gloves and in sunlight. Design serves legibility, certainty about what is done and what is pending, and honest reporting. Decoration comes last.

## Brand identity

- Name: Barefoot Choptima. Monogram: BC.
- The logo is the same illustrated rope badge as the sibling apps: a barefoot diver in trim wearing a chest-mount rebreather reads a clipboard of check marks in a cave, with a ribbon reading "BAREFOOT CHOPTIMA", a lower line "CCR CHECKLIST", and a shield with the monogram. Its palette is black, red, and gold.
- `assets/logo.png` is the master (the artwork on a plain light background) and `assets/logo-transparent.png` is the cutout. Every other size is derived: run `node scripts/derive-icons.mjs` after changing the master, or pass a new image to replace it. Never edit a derived file by hand.
- Derived files in `public/`: `logo.webp` for display inside the app, `logo-32.png` and `logo-64.png` for the favicon and header, `logo-180.png` for the Apple touch icon, and `logo-192.png`, `logo-512.png`, and `logo-512-maskable.png` for the web manifest. The three manifest icons are kept out of the offline cache.

## Palette principles

- Near-black flat surfaces, white type, hairline rules. No gradients, glows, or shadows.
- Red for brand chrome. Gold as the single accent.
- Status colors carry meaning only. They are never decoration.

## Color meaning (safety rules)

These rules bind whoever builds the screens.

| Color | Meaning |
| --- | --- |
| Red | Brand chrome, and failed or out-of-range states only. Never a primary button. |
| Gold | The active step, timers, and the primary action. |
| Green | Confirmed. |
| Neutral | Pending. |

Never rely on color alone. Every state also has text or a shape, so the checklist reads in sunlight, in a high-contrast theme, and for color-blind users.

## Type

- Headings: Jost is planned (open-licensed, in the Futura tradition), bundled locally.
- Body and readings: IBM Plex Sans and IBM Plex Mono, bundled locally today.
- Measured values (millivolts, pressures, times) use tabular monospace numerals.
- No font is loaded from a third-party host. The CSP allows same-origin fonts only.

## Token architecture

All colors, sizes, spacing, and durations come from `src/styles/tokens.css`. The token names follow Barefoot Dive's architecture and should not change. The color values are provisional until phase 1, which sets the final palette, including how the gold accent and the warning color stay distinct. Add no hard-coded colors outside the tokens file.

## Interaction principles

- One step in focus with large type and glove-size targets.
- Motion clarifies state, never animates through a safety-critical value, and honors `prefers-reduced-motion`.
- Responses show the observed value, not a bare check.
- Readings are shown exactly as entered.
- The app shows completion time and what was recorded, never a "safe to dive" verdict.

## Kept out

- Dive Rite's logo, wordmark, and product photos.
- Any "good", "safe", or "pass" summary state.
- Ads, analytics SDKs, and third-party scripts.
- Decorative imagery and low-information gauges.

## Unofficial notice

Barefoot Choptima is not affiliated with or endorsed by Dive Rite, and the manufacturer's current checklist is authoritative. The notice appears on first run, in Settings, in store listings, and in the README. The placeholder page carries it today.
