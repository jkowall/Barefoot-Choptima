# Brief: checklist content and the cell specification (phase 1)

**Role:** safety-designer (Fable 5.2, xhigh). **Status:** open.

## Outcome

The four checklists exist as data for Gen 1 and Gen 2 units, in original wording, with tests that pin them. The cell math and its alert wording are specified precisely enough to implement and test.

## Read first

`AGENTS.md` (the safety and content rules bind everything here), `documentation/engine.md`, `src/checklists/types.ts`, `src/engine/types.ts`, `src/engine/cells/types.ts`.

## Owned paths

- `src/checklists/**` except `src/checklists/types.ts`
- `src/engine/cells/messages.ts` and `src/engine/cells/messages.test.ts`
- `documentation/checklist-content.md`
- `documentation/cells.md`

## Do not touch

Everything else, including `src/checklists/types.ts`, `src/engine/types.ts`, `src/engine/cells/types.ts`, `documentation/engine.md`, `package.json`, and configuration. If a contract is wrong or cannot express the content, stop and report the exact change needed instead of editing it or working around it.

## Content rules

1. **Never reproduce the manufacturer's sentences.** Every step is written fresh: one short imperative `action`, with what to look for, values, and cautions in `detail`. Do not paraphrase clause by clause; say what the diver does in plain words. Technical nouns and part names are facts and are used as needed.
2. **Identical values.** Every number, unit, minimum, and range the official list states appears with the same value. Add none, drop none, round none.
3. **Same order, same numbering.** Assembly keeps the official step numbers 1 to 30 in order. Sections are pause points of fewer than 10 steps and never reorder steps. Lists the manufacturer does not number use `officialNumber: null`.
4. **One meaning per step.** Do not merge two official steps or split one. Where an official step holds several actions, keep them in one step.
5. **No verdicts, no reassurance.** The prebreathe step is an oxygen-control check and is never described as a CO2 or scrubber test.
6. Text the app adds beyond the official list (a field the official list has no blank for, a hint) is allowed only where this brief names it, and is listed as an app addition in `documentation/checklist-content.md`.
7. Record which manufacturer document and revision each checklist tracks in its `source`.

## Structure decisions already made

- Date, location, and buddy are the run header, not steps.
- Cell millivolt fields: positions 1, 2, and 3C are required, because the controller shows those three and the official list records three readings. Position 3H is optional, for divers whose HUD-side monitor shows millivolts. Every cell field carries a `cell` binding and the `cell-mv` role.
- One optional `toggle` per position at the oxygen reading step, role `cell-slow-response`.
- External battery voltage carries the manufacturer's minimum as an expected range. Internal battery voltage has no range, because the official list says the minimum depends on the battery type.
- Scrubber: kind (EAC or sorb), sorb type (text, shown for sorb), condition (new or used), minutes used (shown for used). Step wording that differs between EAC and sorb uses `variants`.
- Fields that apply only to some configurations (a second bailout gas) are optional. Fields the official list gives a blank for and that apply to every diver are required.
- Leak-down start and end pressures are optional app additions on the leak-down step.
- Timed steps carry the official minimums.
- Post Dive: oxygen pressure remaining and total dive time are required fields; battery voltages are optional fields.
- Survival records the voltages and the cell readings its items call for, with the same bindings and ranges as Assembly.
- Preflight has no typed fields. It must stay fast enough to run at the water on every entry.
- `reverifyOnResume` marks the steps whose state can change while a run sits idle (gas on or off, loop sealed, calibration, pressure tests). Give the reason for each choice in `documentation/checklist-content.md`.

## Deliverables

1. **Structure:** one `ChecklistDefinition` per list and generation under `src/checklists/`. Share structure between generations only where the official lists are the same, and say so in the documentation.
2. **Text:** the `original` text pack.
3. **Registry:** `src/checklists/index.ts` exporting lookups by kind and generation and by id, the text lookup, and a function that returns the `ContentRef` for a checklist and pack.
4. **Manifest:** `src/checklists/manifest.ts` with, per checklist, an append-only history of `{ version, hash }` for structure and for each text pack. The hash is SHA-256 over a canonical JSON form (sorted keys).
5. **Tests** in `src/checklists/`: step counts per list and generation; Assembly numbers 1 to 30 in order; unique step and field ids; every step, field, option, and section has text and no text is orphaned; conditions point at an earlier choice field and a real option; cell roles have bindings; no expected range on a pressure field; timer minimums; the current hash equals the last manifest entry and versions strictly increase. Changing content without a version bump must fail.
6. **`documentation/checklist-content.md`:** for the owner's proofread. Per list and generation: official number or position, step id, this project's wording, fields, values, timers. Do not include the manufacturer's text; the owner compares against the official document. Then: differences between Gen 1 and Gen 2, differences between the manufacturer's own documents, app additions, the `reverifyOnResume` reasons, and open questions for the owner.
7. **`documentation/cells.md`:** the cell specification. Expiry clocks and date arithmetic, the serial date code, the linearity math, thresholds and their sources, edge cases, what the checks cannot show, and numeric test vectors an implementer can copy into tests. Check the lead's math in the prompt and say where you disagree.
8. **`src/engine/cells/messages.ts`:** pure functions that turn `CellExpiry`, `ExpiryLevel`, `LinearityFlag`, and `LinearityResult` into the words shown to the diver, with tests. Every flag says "possible", names likely causes in order, shows its threshold, and repeats that a suspect cell is replaced before diving. A result with no flags reads "No flag up to 1.0 bar" and is never called good, passed, or OK.

## Acceptance

```bash
npm run check
```

No em dashes or en dashes in any file. Report what you changed, what you ran, what you could not verify, and every assumption.
