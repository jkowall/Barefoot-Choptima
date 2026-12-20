# Step notes: owner's proofread

This document is for proofreading the step notes: the text written to be shown when a diver chooses "Why" on a step. A step note says why a step matters: what it protects against and how the mechanism works. It is this app's explanation in this project's own words. It is never the manufacturer's text, and it never says how to perform a step. The manufacturer's current checklist and manual are authoritative, and the procedure for every step is in the manual.

**Status.** Nothing here is released. The notes were written on 19 December 2026 and wait for the owner's proofread. A reviewer from a different model family read version 1 against the sources on the same day, and version 2 is the result of that review: section 10 lists every note that changed and why. Version 2 has not been reviewed. Nothing in this document has been independently validated, and no note is a safety claim. The agent that wrote each note is also the one that matched it to its sources, so every row below needs a second reader.

## 1. What to check

For each note, open the source beside it and check these nine rules:

1. **Why, never how.** No sentence gives an instruction, a sequence, or a technique. If a sentence could be followed as a procedure, it should be cut.
2. **No new numbers.** A note may repeat a value its step carries or a listed source states. It adds no threshold, interval, or limit of its own. The only figure in any note today is the 0.19 setpoint.
3. **Sourced claim by claim.** Every claim in a note is carried by a place named in its table. A reason with no source is not written. Two sourced facts are not set side by side so that they suggest a reason no source gives: where a source states a rule and no reason for it, the note says so.
4. **Original words.** No sentence is taken from a manual, and none follows a manual sentence closely.
5. **No reassurance, and no absolute of the note's own.** No note says a thing is safe, good, ensured, guaranteed, or ready. A note says what a step checks and, where a source says so, what the step cannot rule out. Where a source says a thing can happen, the note says can.
6. **No borrowed authority.** No statistic or support experience is attributed to Dive Rite or to anyone else without a public source.
7. **Short.** At most three sentences and 320 characters.
8. **By generation.** Where the hardware differs, the notes differ. Otherwise both generations share one note, and each cites its own manual.
9. **Independent of the step wording.** A note is keyed by step id and never quotes a step.

The prebreathe is an oxygen-control check. Its notes never call it a CO2 or scrubber test, and they say that a prebreathe does not reliably reveal a scrubber fault.

**How this document stays true.** The notes live in `src/checklists/notes/` and are read through `getChecklistNotes(id)` in `src/checklists/index.ts`. The tests in `src/checklists/notes/notes.test.ts` fail when a note, a source address, or a source place in the data is missing from this document, when this document shows a note the data does not hold, when a note breaks the length, wording, or figure rules above, and when a note or a source changes without its pinned hash changing. No test can tell whether a note is true or whether a source carries it. That is what this proofread is for.

**Pages.** A page is the number printed in that page's footer. The sensor maker's paper, which both manuals print as Appendix II, has no page numbers of its own, so a place in it is a paragraph heading. The step wording, the values, and the official step numbers are in [checklist-content.md](checklist-content.md).

## 2. The words around every note

One set of words frames every note, in every checklist and every text pack (`STEP_NOTE_WORDS` in `src/checklists/notes/words.ts`). They need the same proofread as a note.

| Where | Words |
| --- | --- |
| The control that opens a note | Why |
| The heading over an open note | Why this matters |
| Under the heading, with every note | This note is this app's explanation, not the manufacturer's text. It says why the step matters, not how to do it. The procedure is in the manufacturer's manual, which is authoritative. |
| The label over the source list | Sources |
| Read out after each source link | opens in a new tab |

## 3. Sources read

Every document below was opened on 19 December 2026, and each claim was looked for in it on that day. Nothing is cited from memory. Each address answered on that day. Every document was read as text: the figures and photographs in the manuals were not read.

| Document | Address | How it was read | Date read |
| --- | --- | --- | --- |
| Dive Rite, O2ptima CM User Manual, Rev D, August 2022 (first generation) | https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf | Fetched and converted to text. | 19 December 2026 |
| Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026 (second generation) | https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf | Fetched and converted to text. | 19 December 2026 |
| Analytical Industries, Galvanic Oxygen Sensors Applied to Closed Circuit Rebreathers, Rev 12/10 | Printed as Appendix II of both manuals, at the two addresses above | Read in both manuals. The two copies have the same text. | 19 December 2026 |
| Shearwater, Petrel 3 DiveCAN Controller Manual, DOC. 11302-DiveCAN-REV B (2022-06-29), as Dive Rite publishes it | https://diverite.com/wp-content/uploads/2025/01/Petrel-3-Manual.pdf | Fetched and converted to text. | 19 December 2026 |
| Deng C, Pollock NW, Gant N, Hannam JA, Dooley A, Mesley P, Mitchell SJ. The five-minute prebreathe in evaluating carbon dioxide absorption in a closed-circuit rebreather: a randomized single-blind study. Diving and Hyperbaric Medicine. 2015;45(1):16-24 | https://www.dhmjournal.com/images/IndividArticles/45March/Deng_dhm.45.1.16-24.pdf | Fetched and converted to text. | 19 December 2026 |
| Mitchell SJ, Pollock NW. Rebreather Forum Four consensus statements. Diving and Hyperbaric Medicine. 2023;53(2):142-146 | https://www.dhmjournal.com/images/IndividArticles/53June/Mitchell_RF4-Statements.pdf | Fetched and converted to text. | 19 December 2026 |
| Sieber A, L'Abbate A, Bedini R. Oxygen sensor signal validation for the safety of the rebreather diver. Diving and Hyperbaric Medicine. 2009;39(1):38-45 | https://www.dhmjournal.com/images/IndividArticles/39March/Sieber_dhm.39.1.38-45.pdf | Fetched and converted to text. The file's text layer is stored with shifted character codes, which were shifted back before reading. | 19 December 2026 |
| Shearwater, Rebreather Troubleshooting Tip #3: Calibration, 30 July 2025 | https://shearwater.com/blogs/community/rebreather-calibration | Read as a web page. | 19 December 2026 |
| Shearwater, Why do you calibrate a CCR with pure Oxygen?, 15 September 2015 | https://shearwater.com/blogs/community/why-do-you-calibrate-a-ccr-with-pure-oxygen | Read as a web page. | 19 December 2026 |
| Shearwater, Rebreather Troubleshooting Tip #2: Unit Keeps Turning ON, 24 July 2025 | https://shearwater.com/blogs/community/rebreather-troubleshooting-tip-unit-keeps-turning-on | Read as a web page. | 19 December 2026 |
| Popa D, Kutz C, Carlile M, Brett K, Moya EA, Powell F, Witucki P, Sadler R, Sadler C. Hypoxia signatures in closed-circuit rebreather divers. Diving and Hyperbaric Medicine. 2022;52(4):237-244 | https://pmc.ncbi.nlm.nih.gov/articles/PMC9767826/ | Read as a web page: the full text as PubMed Central serves it. It shows no page numbers, so a place in it is a section heading and a paragraph. | 19 December 2026 |

Also read on the same day, and cited by no note: the standalone Dive Rite Assembly checklist of August 2024. It holds the list only and gives no reasons.

The Rebreather Forum Four statements were read for a statement on the prebreathe or on how long a calibration holds. They hold neither.

## 4. Versions, hashes, and counts

| Checklist | Notes version | Hash (first 12) | Steps | With a note | With no note |
| --- | --- | --- | --- | --- | --- |
| `assembly.gen1` | 2 | `77cc604cf22c` | 30 | 27 | 3 |
| `assembly.gen2` | 2 | `ee24818b69a2` | 30 | 27 | 3 |
| `survival.gen1` | 2 | `8efabdaba1f3` | 6 | 6 | 0 |
| `survival.gen2` | 2 | `ee1c10fb9e86` | 6 | 6 | 0 |
| `preflight.gen1` | 2 | `cd03e92fe015` | 6 | 6 | 0 |
| `preflight.gen2` | 2 | `fdf1d665b04e` | 6 | 6 | 0 |
| `postDive.gen1` | 2 | `b086d353309a` | 18 | 15 | 3 |
| `postDive.gen2` | 2 | `200e1ab81c46` | 19 | 15 | 4 |

The hash covers the whole set: the version number, every note, and every source with its place. A change to a note, a source, or a place raises the set's version by one and appends an entry to `src/checklists/notes/manifest.ts`. Every set is at version 2: the wording review of 19 December 2026 changed notes in all four lists (section 10). Nothing has been released, so no released build has shown version 1. Its hashes stay in the manifest as the record of what was reviewed.

## 5. The notes

Each note is shown once where both generations share it. The line that begins with `>` is the note, word for word as the data holds it. The table maps each claim in it to the place that carries the claim. The list under the table is the source list held with the note, for each generation.

### 5.1 Assembly (`assembly.gen1`, `assembly.gen2`)

#### `disinfect-loop`

Both generations: official step 1, section `preparation`.

> Mold and bacteria can grow in a breathing loop after a dive. The manual has the loop parts disinfected to prevent that, and says nothing protects against it better than letting them dry completely.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The loop is sterilized after diving to prevent the growth of mold and bacteria in it. | Manual, "Post Dive Procedures and Cleaning": Gen 1 page 35, Gen 2 pages 33 to 34 |
| Letting the parts dry completely is described as the strongest protection against that growth. | Manual, "Post Dive Procedures and Cleaning": Gen 1 page 35, Gen 2 pages 33 to 34 |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Post Dive Procedures and Cleaning", page 35. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Post Dive Procedures and Cleaning", pages 33 to 34. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `fill-cylinders`

Both generations: official step 2, section `preparation`.

> The oxygen cylinder is the source of the oxygen the unit adds to the loop. The manual expects the unit to break down at some point whatever care is taken, and requires bailout that can bring the diver to the surface from wherever in the dive that happens.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The solenoid in the head injects oxygen, and the oxygen first stage and hoses are its supply. | Manual, "Electronics Head": page 12 in both manuals. Manual, "Regulator, Hoses, & Gauge": page 14 in both manuals |
| The unit is expected to fail eventually, in any part and without warning, however well it is maintained, put together, and tested. A separate bailout system is carried on every dive and has to get the diver out of the dive and up to the surface wherever in the dive the fault comes. | Manual, "General Safety Statements and Warnings": page 3 in both manuals |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "General Safety Statements and Warnings", page 3; "Electronics Head", page 12; "Regulator, Hoses, & Gauge", page 14. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "General Safety Statements and Warnings", page 3; "Electronics Head", page 12; "Regulator, Hoses, & Gauge", page 14. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `analyze-gas`

Both generations: official step 3, section `preparation`.

> Calibration assumes a known oxygen percentage: the controller uses the figure it is given, and the LED HUD assumes pure oxygen. If the cylinder holds something else, the calibration can be wrong and the displays can stop matching the loop. The manual names oxygen toxicity and decompression errors as possible results.

| What the source states, in this project's words | Source and place |
| --- | --- |
| Calibration assumes a certain oxygen percentage. If the cylinder holds a different one, the calibration can be wrong and the loop gas differs from what the HUD and the controller display. Oxygen toxicity or errors in decompression calculations can result. | Manual, "Gas Analyzation": Gen 1 page 18, Gen 2 page 17 |
| When the calibration gas is not 100% oxygen, the calibration gas setting in the controller has to be changed first. | Manual, "Oxygen Sensor Calibration": Gen 1 page 32, Gen 2 page 30 |
| A handset takes the oxygen fraction of the calibration gas from the user. An LED HUD always assumes 100% oxygen. | Shearwater, calibration article: "How calibration is stored (Analog vs. DiveCAN)" |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Gas Analyzation", page 18; "Oxygen Sensor Calibration", page 32. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Gas Analyzation", page 17; "Oxygen Sensor Calibration", page 30. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf
- Both: Shearwater, Rebreather Troubleshooting Tip #3: Calibration, 30 July 2025. "How calibration is stored (Analog vs. DiveCAN)". https://shearwater.com/blogs/community/rebreather-calibration

#### `cells-in-air`

Both generations: official step 4, section `preparation`.

> The millivolt figure is a cell's raw output, before calibration turns it into a PPO2. A cell that is used up or wet on its face puts out less, and a damaged one can put out less or more. A cell can read inside the range in air and still fall short at higher oxygen pressures.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The millivolt screen shows the raw outputs of the cells. The calibration menu is what ties millivolts to PPO2. | Controller manual: Section 4, "Info Screens": "Millivolts", page 19; section 10.2.2, "Calibration", page 53 |
| Signal output falls at the end of a cell's life. Liquid on the sensing surface lowers the output. A shock can lower it. Pinholes or tears in the membrane give higher readings. | Sensor maker's paper (Appendix II of the manual): "Normal Operation", "Shock", "Higher than Expected Oxygen Readings", "Liquid/Moisture" |
| An ageing cell becomes non-linear at higher oxygen pressures (current limiting) and can appear to act normally. | Manual, "Oxygen Sensor Care": Gen 1 pages 35 to 36, Gen 2 page 34 |

Sources held with the note:

- Both: Shearwater, Petrel 3 DiveCAN Controller Manual, DOC. 11302-DiveCAN-REV B (2022-06-29). Section 4, "Info Screens": "Millivolts", page 19; section 10.2.2, "Calibration", page 53. https://diverite.com/wp-content/uploads/2025/01/Petrel-3-Manual.pdf
- Gen 1: Analytical Industries, Galvanic Oxygen Sensors Applied to Closed Circuit Rebreathers, Rev 12/10 (Appendix II of the Dive Rite O2ptima CM User Manual, Rev D, August 2022). Appendix II: "Normal Operation", "Shock", "Higher than Expected Oxygen Readings", "Liquid/Moisture". https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Analytical Industries, Galvanic Oxygen Sensors Applied to Closed Circuit Rebreathers, Rev 12/10 (Appendix II of the Dive Rite O2ptima CM User Manual, 2nd Gen, Rev E, November 2026). Appendix II: "Normal Operation", "Shock", "Higher than Expected Oxygen Readings", "Liquid/Moisture". https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf
- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Oxygen Sensor Care", pages 35 to 36. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Oxygen Sensor Care", page 34. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `battery-voltages`

Both generations: official step 5, section `preparation`.

> The external battery powers the electronics that inject oxygen, and the solenoid itself. The controller measures that battery only while the solenoid fires, so until then its voltage is unknown. The handset runs on its own internal battery.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The 9 volt battery in one canister powers the SOLO board and the oxygen solenoid. The handset has its own internal battery. | Manual, "Electronics/Battery Canisters": page 13 in both manuals |
| The external battery voltage is checked only when the solenoid fires, and is unknown until then. | Manual, "Battery Replacement": Gen 1 page 39, Gen 2 page 37. Controller manual: Section 4, "Info Screens": "External Battery (EXT V)", page 23 |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Electronics/Battery Canisters", page 13; "Battery Replacement", page 39. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Electronics/Battery Canisters", page 13; "Battery Replacement", page 37. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf
- Both: Shearwater, Petrel 3 DiveCAN Controller Manual, DOC. 11302-DiveCAN-REV B (2022-06-29). Section 4, "Info Screens": "External Battery (EXT V)", page 23. https://diverite.com/wp-content/uploads/2025/01/Petrel-3-Manual.pdf

#### `hud-check`

Both generations: official step 6, section `preparation`.

> The HUD shows the PPO2 of cells 1, 2, and 3H as coded LED flashes, one column of LEDs for each cell. It is the only display of cell 3H, which the controller does not read, and that gives the diver an independent check on the controller's voting between its cells.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The HUD shows cells 1, 2, and 3H on three columns of LEDs, one column for each cell, as a flashing code. | Manual, "HUD": page 14 in both manuals |
| Cell 3C is connected only to the controller and cell 3H only to the HUD. The HUD's own cell lets the diver verify the controller's voting independently. | Manual, "Oxygen Sensors": page 13 in both manuals |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Oxygen Sensors", page 13; "HUD", page 14. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Oxygen Sensors", page 13; "HUD", page 14. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `inspect-canister`

Both generations: official step 7, section `scrubber`.

> Damage or contamination on the canister, the head, the lid, or their seals can let water into the breathing loop. The manual says there is no recovering from a major flood under water: the diver has to bail out.

| What the source states, in this project's words | Source and place |
| --- | --- |
| Damage or contamination on the scrubber parts, seals, and O-rings can cause a loss of water integrity and a flooded loop. The manual says so for a cartridge and again for loose absorbent. | Manual, "How to Install a Micropore ExtendAir Cartridge": Gen 1 page 19, Gen 2 page 18. Manual, "How to Pack the Scrubber": Gen 1 page 20, Gen 2 page 19 |
| A major flood is not recoverable in the dive, and the diver has to bail out. | Manual, "DSV Operation": Gen 1 page 32, Gen 2 page 31 |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "How to Install a Micropore ExtendAir Cartridge", page 19; "How to Pack the Scrubber", page 20; "DSV Operation", page 32. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "How to Install a Micropore ExtendAir Cartridge", page 18; "How to Pack the Scrubber", page 19; "DSV Operation", page 31. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `scrubber-record`

Both generations: official step 8, section `scrubber`.

> Scrubber media has a finite capacity for CO2, and not replacing it in time is a known error that can let CO2 into the gas the diver inhales. The manual has dive time noted after each dive to work out scrubber usage, and rules out using granular absorbent a second time.

| What the source states, in this project's words | Source and place |
| --- | --- |
| Absorbent has a finite capacity and must be changed regularly. Not replacing it in time is one of the listed errors, and such errors may let expired CO2 into the inhaled gas. | Prebreathe study: "Introduction", page 16 |
| Total dive time is noted after the dive to determine scrubber usage. | Manual, "Post Dive Procedures and Cleaning": Gen 1 page 34, Gen 2 page 33 |
| Granular absorbent is not to be used a second time. | Manual, "How to Pack the Scrubber": Gen 1 page 20, Gen 2 page 19 |

Sources held with the note:

- Both: Deng C, Pollock NW, Gant N, Hannam JA, Dooley A, Mesley P, Mitchell SJ. The five-minute prebreathe in evaluating carbon dioxide absorption in a closed-circuit rebreather: a randomized single-blind study. Diving and Hyperbaric Medicine. 2015;45(1):16-24. "Introduction", page 16. https://www.dhmjournal.com/images/IndividArticles/45March/Deng_dhm.45.1.16-24.pdf
- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "How to Pack the Scrubber", page 20; "Post Dive Procedures and Cleaning", page 34. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "How to Pack the Scrubber", page 19; "Post Dive Procedures and Cleaning", page 33. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `load-scrubber`

Both generations: official step 9, section `scrubber`.

> If loose absorbent can shift, gas can channel past it and CO2 can break through early. A cartridge taken out and put back the other way round can also let CO2 through early. In a controlled trial, most divers did not notice a partly failed scrubber during a five-minute prebreathe.

| What the source states, in this project's words | Source and place |
| --- | --- |
| If the absorbent can move, channeling and early CO2 breakthrough can follow. | Manual, "How to Pack the Scrubber": Gen 1 page 22, Gen 2 page 21 |
| A cartridge that is removed and later reinstalled has to go back in the same orientation, to prevent premature CO2 breakthrough. | Manual, "How to Install a Micropore ExtendAir Cartridge": Gen 1 page 19, Gen 2 page 18 |
| With a partly failed scrubber, 2 of 20 divers ended the five-minute prebreathe early. The authors conclude that most partly failed conditions will not be detected at the surface. | Prebreathe study: "Abstract", page 16 |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "How to Install a Micropore ExtendAir Cartridge", page 19; "How to Pack the Scrubber", page 22. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "How to Install a Micropore ExtendAir Cartridge", page 18; "How to Pack the Scrubber", page 21. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf
- Both: Deng C, Pollock NW, Gant N, Hannam JA, Dooley A, Mesley P, Mitchell SJ. The five-minute prebreathe in evaluating carbon dioxide absorption in a closed-circuit rebreather: a randomized single-blind study. Diving and Hyperbaric Medicine. 2015;45(1):16-24. "Abstract", page 16. https://www.dhmjournal.com/images/IndividArticles/45March/Deng_dhm.45.1.16-24.pdf

#### `bore-plug`

Both generations: official step 10, section `scrubber`.

> The plug is reversible and does a different job with each kind of media. With a cartridge its tapered end seals the cartridge's center bore, and the manual says the plug is what prevents CO2 channeling. With loose absorbent it keeps the pressure on the plate over the packed bed even.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The nut is reversible: one way for loose absorbent, the other way for a cartridge. | Manual, "Scrubber Canister": page 11 in both manuals. Manual, "How to Pack the Scrubber": Gen 1 page 22, Gen 2 page 21 |
| With a cartridge, the tapered end of the bore plug nut seals against the center bore of the cartridge. | Manual, "How to Install a Micropore ExtendAir Cartridge": Gen 1 page 20, Gen 2 page 19 |
| With the plug in use, CO2 channeling is prevented. This passage is the cartridge maker's description, which the manual reproduces. | Manual, "Micropore ExtendAir Cartridge Overview": page 17 in both manuals |
| With loose absorbent, the nut and spring are there only to keep an even pressure on the top plate. | Manual, "How to Pack the Scrubber": Gen 1 page 22, Gen 2 page 21 |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Scrubber Canister", page 11; "Micropore ExtendAir Cartridge Overview", page 17; "How to Install a Micropore ExtendAir Cartridge", page 20; "How to Pack the Scrubber", page 22. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Scrubber Canister", page 11; "Micropore ExtendAir Cartridge Overview", page 17; "How to Install a Micropore ExtendAir Cartridge", page 19; "How to Pack the Scrubber", page 21. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `install-head`

Both generations: official step 11, section `scrubber`.

> Injected oxygen does not go straight to the cells: the premix tube delivers it on the exhale side of the scrubber, so it is mixed into the loop gas before the cells read it. The tube's O-ring seals it to the canister's center tube. The head's own seals are part of what keeps water out of the loop.

| What the source states, in this project's words | Source and place |
| --- | --- |
| Injected oxygen travels through the premix tube to the exhalation side of the scrubber canister, where it blends with the loop gas, so the mixture is even before it passes the sensors. | Manual, "Electronics Head": page 12 in both manuals |
| The O-ring on the premix tube seals against the tube in the center of the canister. | Manual, "Installing the Electronics Head": Gen 1 page 24, Gen 2 page 23 |
| Damage or contamination on the head, the seals, and the O-rings can cause a loss of water integrity and a flooded loop. | Manual, "How to Install a Micropore ExtendAir Cartridge": Gen 1 page 19, Gen 2 page 18 |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Electronics Head", page 12; "How to Install a Micropore ExtendAir Cartridge", page 19; "Installing the Electronics Head", page 24. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Electronics Head", page 12; "How to Install a Micropore ExtendAir Cartridge", page 18; "Installing the Electronics Head", page 23. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `install-lid`

Both generations: official step 12, section `scrubber`.

> The lid holds a cone-shaped water trap, shaped to keep water from running into the canister in whatever position the diver is in. The cone also helps blend exhaled gas with the added oxygen. The manual counts this water trap among the things that make a caustic cocktail less likely.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The end cap holds a cone-shaped water trap. Its shape keeps excess water out of the canister whatever the diver's position, and helps mix exhaled gas with added oxygen. | Manual, "Scrubber End Cap & Water Trap": page 12 in both manuals |
| Water traps in the counterlungs and the end cap, together with the ExtendAir cartridge, make a caustic cocktail much less likely. | Manual, "Design Philosophy": page 6 in both manuals |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Design Philosophy", page 6; "Scrubber End Cap & Water Trap", page 12. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Design Philosophy", page 6; "Scrubber End Cap & Water Trap", page 12. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `oxygen-flush`

Both generations: official step 13, section `calibration`.

> Calibration takes whatever gas is at the cells to be the calibration gas. Air still mixed in makes that false, and an error made at calibration is carried into every dive.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The controller calibrates millivolts to PPO2 from the calibration gas fraction, after the loop is flooded with the calibration gas. | Controller manual: Section 10.2.2, "Calibration", page 53 |
| Calibrating in air, or without a proper oxygen flush, is a named cause of every sensor failing calibration. | Controller manual: section 10.2.3, "Calibration Problems", page 54 |
| Calibration is an association between millivolt readings and a known PO2. Errors made at calibration carry into every dive. | Shearwater, calibration article: "Overview"; "How calibration is stored (Analog vs. DiveCAN)" |

Sources held with the note:

- Both: Shearwater, Petrel 3 DiveCAN Controller Manual, DOC. 11302-DiveCAN-REV B (2022-06-29). Section 10.2.2, "Calibration", page 53; section 10.2.3, "Calibration Problems", page 54. https://diverite.com/wp-content/uploads/2025/01/Petrel-3-Manual.pdf
- Both: Shearwater, Rebreather Troubleshooting Tip #3: Calibration, 30 July 2025. "Overview"; "How calibration is stored (Analog vs. DiveCAN)". https://shearwater.com/blogs/community/rebreather-calibration

#### `calibrate`

Both generations: official step 14, section `calibration`.

> Calibration takes each cell's millivolt output in a known oxygen pressure as its baseline, and every PPO2 reading afterwards is worked out from that baseline as a straight line. An error made at calibration is carried into every dive. The manual has calibration confirmed before every dive and gives no reason for that.

| What the source states, in this project's words | Source and place |
| --- | --- |
| Calibration links the millivolts each cell puts out to an oxygen pressure that is known, worked out from the calibration gas fraction and the ambient pressure. | Controller manual: Section 10.2.2, "Calibration", page 53. Shearwater, calibration article: "Overview"; "How calibration is stored (Analog vs. DiveCAN)" |
| Pre-dive calibration is a single point. Cell output is linear and proportional to oxygen pressure, with no output at zero oxygen, so one point fixes the line. Calibrating near the working range places less reliance on strict linearity. | Sensor validation paper: "O2 sensors", page 39; "O2 sensor failures", page 40; "Oxygen sensor signal validation", page 41. Sensor maker's paper (Appendix II of the manual): "Principles of the Galvanic Oxygen Sensor". Shearwater, calibrating with oxygen article: The list of reasons for calibrating in oxygen, first item |
| Errors made at calibration carry into every dive. | Shearwater, calibration article: "Overview"; "How calibration is stored (Analog vs. DiveCAN)" |
| Calibration is confirmed before every dive and repeated as needed. The manual gives no reason for that and no interval. | Manual, "Oxygen Sensor Calibration": Gen 1 page 31, Gen 2 page 30 |

Sources held with the note:

- Both: Shearwater, Petrel 3 DiveCAN Controller Manual, DOC. 11302-DiveCAN-REV B (2022-06-29). Section 10.2.2, "Calibration", page 53. https://diverite.com/wp-content/uploads/2025/01/Petrel-3-Manual.pdf
- Both: Shearwater, Rebreather Troubleshooting Tip #3: Calibration, 30 July 2025. "Overview"; "How calibration is stored (Analog vs. DiveCAN)". https://shearwater.com/blogs/community/rebreather-calibration
- Both: Sieber A, L'Abbate A, Bedini R. Oxygen sensor signal validation for the safety of the rebreather diver. Diving and Hyperbaric Medicine. 2009;39(1):38-45. "O2 sensors", page 39; "O2 sensor failures", page 40; "Oxygen sensor signal validation", page 41. https://www.dhmjournal.com/images/IndividArticles/39March/Sieber_dhm.39.1.38-45.pdf
- Both: Shearwater, Why do you calibrate a CCR with pure Oxygen?, 15 September 2015. The list of reasons for calibrating in oxygen, first item. https://shearwater.com/blogs/community/why-do-you-calibrate-a-ccr-with-pure-oxygen
- Gen 1: Analytical Industries, Galvanic Oxygen Sensors Applied to Closed Circuit Rebreathers, Rev 12/10 (Appendix II of the Dive Rite O2ptima CM User Manual, Rev D, August 2022). Appendix II: "Principles of the Galvanic Oxygen Sensor". https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Analytical Industries, Galvanic Oxygen Sensors Applied to Closed Circuit Rebreathers, Rev 12/10 (Appendix II of the Dive Rite O2ptima CM User Manual, 2nd Gen, Rev E, November 2026). Appendix II: "Principles of the Galvanic Oxygen Sensor". https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf
- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Oxygen Sensor Calibration", page 31. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Oxygen Sensor Calibration", page 30. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `cells-in-oxygen`

Both generations: official step 15, section `calibration`.

> A cell's output should rise in proportion to the oxygen pressure, so the oxygen reading set against the air reading shows whether it still does up to here. An ageing cell also responds more slowly. Surface readings cannot rule out a current-limited cell, which falls short at higher pressures.

| What the source states, in this project's words | Source and place |
| --- | --- |
| A cell's output is proportional and linear to the oxygen pressure. | Sensor maker's paper (Appendix II of the manual): "Principles of the Galvanic Oxygen Sensor" |
| Checking linearity between a calibration in oxygen and a reading in air is a prudent check. A linearity test at a higher PPO2 is not easily done at the surface. | Shearwater, calibrating with oxygen article: The paragraph that begins "It is worth expanding upon" |
| The response time of ageing cells increases. Ageing cells become non-linear at higher oxygen pressures (current limiting) and can appear to act normally. | Manual, "Oxygen Sensor Care": Gen 1 pages 35 to 36, Gen 2 page 34 |
| A current-limited cell can read correctly up to some oxygen pressure and not above it, even when a surface calibration in oxygen shows normal values. | Sensor validation paper: "O2 sensor failures", page 40 |

Sources held with the note:

- Gen 1: Analytical Industries, Galvanic Oxygen Sensors Applied to Closed Circuit Rebreathers, Rev 12/10 (Appendix II of the Dive Rite O2ptima CM User Manual, Rev D, August 2022). Appendix II: "Principles of the Galvanic Oxygen Sensor". https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Analytical Industries, Galvanic Oxygen Sensors Applied to Closed Circuit Rebreathers, Rev 12/10 (Appendix II of the Dive Rite O2ptima CM User Manual, 2nd Gen, Rev E, November 2026). Appendix II: "Principles of the Galvanic Oxygen Sensor". https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf
- Both: Shearwater, Why do you calibrate a CCR with pure Oxygen?, 15 September 2015. The paragraph that begins "It is worth expanding upon". https://shearwater.com/blogs/community/why-do-you-calibrate-a-ccr-with-pure-oxygen
- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Oxygen Sensor Care", pages 35 to 36. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Oxygen Sensor Care", page 34. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf
- Both: Sieber A, L'Abbate A, Bedini R. Oxygen sensor signal validation for the safety of the rebreather diver. Diving and Hyperbaric Medicine. 2009;39(1):38-45. "O2 sensor failures", page 40. https://www.dhmjournal.com/images/IndividArticles/39March/Sieber_dhm.39.1.38-45.pdf

#### `water-trap-tubes`

Both generations: official step 16, section `loop`.

> The trap tubes, with the O-ring in each fitting, hold water that gets into the loop inside the counterlungs, where it can be cleared. The manual counts the water traps among the things that make a caustic cocktail less likely.

| What the source states, in this project's words | Source and place |
| --- | --- |
| An O-ring inside each counterlung fitting is there to trap water inside the counterlungs for de-watering. | Manual, "Installing the Water Trap Tubes": page 18 in both manuals |
| The exhalation counterlung has an internal water trap that makes de-watering the loop easy. | Manual, "Counterlungs": page 9 in both manuals |
| Water traps in the counterlungs and the end cap, together with the ExtendAir cartridge, make a caustic cocktail much less likely. | Manual, "Design Philosophy": page 6 in both manuals |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Design Philosophy", page 6; "Counterlungs", page 9; "Installing the Water Trap Tubes", page 18. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Design Philosophy", page 6; "Counterlungs", page 9; "Installing the Water Trap Tubes", page 18. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `mount-canister`

Both generations: official step 17, section `loop`.

> The canister sits in the gas path between the two counterlungs. Exhaled gas meets the injected oxygen at the end cap, passes through the scrubber, and reaches the cells in the head last, already mixed.

| What the source states, in this project's words | Source and place |
| --- | --- |
| Gas flows from the diver to the right counterlung, through the scrubber canister, to the left counterlung, and back to the diver. | Manual, "The Breathing Loop": page 8 in both manuals |
| The cone in the end cap helps mix exhaled gas with added oxygen. | Manual, "Scrubber End Cap & Water Trap": page 12 in both manuals |
| Injected oxygen is delivered on the exhalation side of the scrubber, and the gas is mixed before it passes the sensors, which sit in the head. | Manual, "Electronics Head": page 12 in both manuals |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "The Breathing Loop", page 8; "Scrubber End Cap & Water Trap", page 12; "Electronics Head", page 12. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "The Breathing Loop", page 8; "Scrubber End Cap & Water Trap", page 12; "Electronics Head", page 12. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `inspect-loop-parts`

Both generations: official step 18, section `loop`.

> Two one-way mushroom valves in the DSV keep gas moving in one direction round the loop. The manual warns that a failing one can bring on hypercapnia, then serious injury or death. The O-rings at the hose fittings are what seal the loop there.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The DSV's job is one-way flow round the loop, and two one-way mushroom valves do it. | Manual, "DSV Operation": Gen 1 page 32, Gen 2 page 31 |
| A mushroom valve in poor condition can bring on hypercapnia, and severe injury or death can follow. | Manual, "Installing the DSV": Gen 1 page 28, Gen 2 page 27 |
| Each hose fitting has a double O-ring seal, for loop integrity. | Manual, "Breathing Hoses & Fittings" (Gen 1), "Breathing Hoses and Fittings" (Gen 2): page 9 in both manuals |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Breathing Hoses & Fittings", page 9; "Installing the DSV", page 28; "DSV Operation", page 32. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Breathing Hoses and Fittings", page 9; "Installing the DSV", page 27; "DSV Operation", page 31. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `dsv-stereo-check`

Both generations: official step 19, section `loop`.

> The DSV's two one-way valves set the direction gas travels round the loop, so which way round the DSV sits decides that direction. The manual says a reversed DSV keeps the unit from working as it is meant to.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The DSV's job is one-way flow round the loop, and two one-way mushroom valves do it. | Manual, "DSV Operation": Gen 1 page 32, Gen 2 page 31 |
| Which way round the DSV sits sets the direction of gas flow through the loop, and with the DSV reversed the unit does not work as intended. | Manual, "Installing the DSV": Gen 1 page 29, Gen 2 page 28 |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Installing the DSV", page 29; "DSV Operation", page 32. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Installing the DSV", page 28; "DSV Operation", page 31. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `connect-loop-hoses`

Both generations: official step 20, section `loop`.

> Each hose fitting seals to its counterlung with a double O-ring, which the manual says is there for loop integrity.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The hose fittings at the counterlung ends each use a double O-ring seal, for loop integrity. | Manual, "Breathing Hoses & Fittings" (Gen 1), "Breathing Hoses and Fittings" (Gen 2): page 9 in both manuals |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Breathing Hoses & Fittings", page 9. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Breathing Hoses and Fittings", page 9. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `route-cables`

Both generations: official step 21, section `loop`.

> The cables link the electronics in the two canisters to the controller and the HUD. The controller's manual names an unplugged or damaged cable or connector as a cause of every cell failing calibration.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The electronics canisters connect to the controller and the HUD through wet-pluggable connectors. | Manual, "Electronics/Battery Canisters": page 14 in both manuals |
| The cables are routed so that they are not pinched or kinked. The manual gives no reason, and the note states none. | Manual, "Mounting the Electronics/Battery Canisters": Gen 1 page 27, Gen 2 page 26 |
| An unplugged cable, or a damaged cable or connector, is a named cause of every sensor failing calibration. | Controller manual: Section 10.2.3, "Calibration Problems", page 54 |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Electronics/Battery Canisters", page 14; "Mounting the Electronics/Battery Canisters", page 27. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Electronics/Battery Canisters", page 14; "Mounting the Electronics/Battery Canisters", page 26. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf
- Both: Shearwater, Petrel 3 DiveCAN Controller Manual, DOC. 11302-DiveCAN-REV B (2022-06-29). Section 10.2.3, "Calibration Problems", page 54. https://diverite.com/wp-content/uploads/2025/01/Petrel-3-Manual.pdf

#### `oxygen-supply`

Both generations: official step 22, section `loop`.

> Oxygen reaches the loop two ways: through the solenoid, which the controller fires, and through the manual add valve, which the diver can press if the solenoid or the electronics fail. The manual's stated purpose for the lock clip is to keep the oxygen shutoff from being closed by accident.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The solenoid in the head injects oxygen when the controller decides. | Manual, "Electronics Head": page 12 in both manuals |
| The diver can inject oxygen by hand with the manual add valve, for example after a solenoid failure or a partial electronics failure. | Manual, "Electronic vs Manual Operation": Gen 1 page 33, Gen 2 page 32 |
| The lock clip is there so that the oxygen shutoff is not closed by accident. | Manual, "Regulator, Hoses, & Gauge": page 15 in both manuals |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Electronics Head", page 12; "Regulator, Hoses, & Gauge", page 15; "Electronic vs Manual Operation", page 33. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Electronics Head", page 12; "Regulator, Hoses, & Gauge", page 15; "Electronic vs Manual Operation", page 32. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `negative-test`

Both generations: official step 24, section `tests`.

> A paper on rebreather safety uses a held negative pressure to test the breathing circuit for leaks, and counts water leaking into the circuit among the failures most often found in rebreather deaths. The ADV is a demand valve that opens on negative loop pressure and adds diluent.

| What the source states, in this project's words | Source and place |
| --- | --- |
| In the pre-dive sequence the paper describes for its own unit, a negative pressure that has to hold is the test for leaks in the circuit. | Sensor validation paper: "Software", page 42 |
| Water leakage into the breathing circuit is one of the three system failures most commonly identified in rebreather deaths. | Sensor validation paper: "Rebreather safety", page 39 |
| The ADV is a demand valve that negative loop pressure opens, and it then adds diluent. | Manual, "Automatic Diluent Addition Valve (ADV) / Manual Addition Valve (MAV)": page 10 in both manuals. Manual, "Diluent Injection": Gen 1 page 34, Gen 2 page 33 |

Sources held with the note:

- Both: Sieber A, L'Abbate A, Bedini R. Oxygen sensor signal validation for the safety of the rebreather diver. Diving and Hyperbaric Medicine. 2009;39(1):38-45. "Rebreather safety", page 39; "Software", page 42. https://www.dhmjournal.com/images/IndividArticles/39March/Sieber_dhm.39.1.38-45.pdf
- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Automatic Diluent Addition Valve (ADV) / Manual Addition Valve (MAV)", page 10; "Diluent Injection", page 34. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Automatic Diluent Addition Valve (ADV) / Manual Addition Valve (MAV)", page 10; "Diluent Injection", page 33. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `positive-test`

Both generations: official step 25, section `tests`.

Gen 1 wording, because the hardware differs:

> A paper on rebreather safety lists a held overpressure among its checks before a dive, beside the held negative pressure it uses to test the circuit for leaks. The manual states no purpose for this test. The overpressure valve on the exhale counterlung is adjustable and normally runs open.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The same sequence ends with an overpressure that has to hold. The paper states a purpose, a test for leaks, for the negative pressure step only. | Sensor validation paper: "Software", page 42 |
| The overpressure valve is on the exhalation counterlung, is adjustable, and is normally operated in the open position. Set properly, it limits buoyancy shifts on ascent with no action by the diver. The manual lists the positive pressure test in its checklist and states no purpose for it anywhere in its text. | Manual, "Overpressure/Dump Valve (OPV)": page 11 in both manuals |

Gen 2 wording, because the hardware differs:

> A paper on rebreather safety lists a held overpressure among its checks before a dive, beside the held negative pressure it uses to test the circuit for leaks. The manual states no purpose for this test. The overpressure valve on the exhale counterlung is a pull dump that vents expanding gas on its own.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The same sequence ends with an overpressure that has to hold. The paper states a purpose, a test for leaks, for the negative pressure step only. | Sensor validation paper: "Software", page 42 |
| The overpressure valve is a pull dump on the exhalation counterlung, with a one-way valve and a spring. It vents expanding gas automatically. The manual lists the positive pressure test in its checklist and states no purpose for it anywhere in its text. | Manual, "Overpressure/Dump Valve (OPV)": page 11 in both manuals |

Sources held with the note:

- Both: Sieber A, L'Abbate A, Bedini R. Oxygen sensor signal validation for the safety of the rebreather diver. Diving and Hyperbaric Medicine. 2009;39(1):38-45. "Software", page 42. https://www.dhmjournal.com/images/IndividArticles/39March/Sieber_dhm.39.1.38-45.pdf
- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Overpressure/Dump Valve (OPV)", page 11. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Overpressure/Dump Valve (OPV)", page 11. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `prebreathe`

Both generations: official step 28, section `tests`.

> The prebreathe is an oxygen-control check: as the diver uses oxygen, the controller has to fire the solenoid to hold the PPO2 at the setpoint. A prebreathe does not reliably reveal a scrubber fault. In a controlled trial, most divers did not notice a partly failed scrubber in five minutes of prebreathing.

| What the source states, in this project's words | Source and place |
| --- | --- |
| Oxygen the diver metabolises is replaced in the circuit. The controller decides when to fire the solenoid to maintain the setpoint. | Prebreathe study: "Introduction", page 16. Manual, "Electronic vs Manual Operation": Gen 1 page 33, Gen 2 page 32 |
| A five-minute prebreathe is a poor detector of CO2 scrubber faults. The authors still recommend a prebreathe for other purposes, one being a check of the oxygen addition system. | Prebreathe study: "Abstract", page 16; "Conclusions", pages 23 to 24 |
| With a partly failed scrubber, 2 of 20 divers ended the prebreathe early. | Prebreathe study: "Abstract", page 16 |

Sources held with the note:

- Both: Deng C, Pollock NW, Gant N, Hannam JA, Dooley A, Mesley P, Mitchell SJ. The five-minute prebreathe in evaluating carbon dioxide absorption in a closed-circuit rebreather: a randomized single-blind study. Diving and Hyperbaric Medicine. 2015;45(1):16-24. "Abstract" and "Introduction", page 16; "Conclusions", pages 23 to 24. https://www.dhmjournal.com/images/IndividArticles/45March/Deng_dhm.45.1.16-24.pdf
- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Electronic vs Manual Operation", page 33. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Electronic vs Manual Operation", page 32. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `computer-gases`

Both generations: official step 29, section `tests`.

> A computer works out decompression from the gases it is told about. The controller's manual says its figures take every gas that is switched on to be one the diver has and will breathe, and that no gas switches itself off. The mode sets whether it calculates for the loop or for open-circuit bailout.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The decompression figures treat every gas that is switched on as one the diver has with them and intends to breathe. A gas left on that will not be used makes the figures inaccurate. | Controller manual: Section 9.1, "Decompression information accuracy", page 50 |
| A gas is never turned off by the computer itself. | Controller manual: section 10.2.6, "Radio Station Gases", page 56 |
| Switching between CC and BO selects the mode used for decompression calculations. | Controller manual: section 10.2.8, "Switch to CC/BO", page 58 |

Sources held with the note:

- Both: Shearwater, Petrel 3 DiveCAN Controller Manual, DOC. 11302-DiveCAN-REV B (2022-06-29). Section 9.1, "Decompression information accuracy", page 50; section 10.2.6, "Radio Station Gases", page 56; section 10.2.8, "Switch to CC/BO", page 58. https://diverite.com/wp-content/uploads/2025/01/Petrel-3-Manual.pdf

#### `bailout-regulators`

Both generations: official step 30, section `tests`.

> The manual expects the unit to break down at some point, whatever care went into building and testing it. The bailout is the separate way to breathe when that happens: the manual sends the diver to it after a major flood, and when the PPO2 cannot be read or trusted.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The unit is expected to fail eventually, in any part and without warning, however well it is maintained, put together, and tested. A separate bailout system is carried on every dive and has to get the diver out of the dive and up to the surface wherever in the dive the fault comes. | Manual, "General Safety Statements and Warnings": page 3 in both manuals |
| A major flood is not recoverable in the dive, and the diver has to bail out. | Manual, "DSV Operation": Gen 1 page 32, Gen 2 page 31 |
| A diver who cannot read the PPO2, or is unsure of it, bails out. | Manual, "Breathing on the Loop": Gen 1 page 32, Gen 2 page 31 |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "General Safety Statements and Warnings", page 3; "DSV Operation", page 32; "Breathing on the Loop", page 32. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "General Safety Statements and Warnings", page 3; "DSV Operation", page 31; "Breathing on the Loop", page 31. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

### 5.2 Survival (`survival.gen1`, `survival.gen2`)

#### `scrubber-installed`

Both generations: item 1 by position, section `checks`.

> The media is what removes CO2 from the loop gas. The bore plug guards against gas channeling past the media, and the premix tube O-ring seals the oxygen injection tube to the canister. In a controlled trial, most divers did not notice a partly failed scrubber at the surface.

| What the source states, in this project's words | Source and place |
| --- | --- |
| Expired CO2 is removed in the scrubber canister, and the absorbent has a finite capacity. | Prebreathe study: "Introduction", page 16 |
| With a cartridge the plug seals the center bore and prevents CO2 channeling. With loose absorbent the nut keeps an even pressure on the top plate, and movement of the absorbent leads to channeling. | Manual, "Micropore ExtendAir Cartridge Overview": page 17 in both manuals. Manual, "How to Install a Micropore ExtendAir Cartridge": Gen 1 page 20, Gen 2 page 19. Manual, "How to Pack the Scrubber": Gen 1 page 22, Gen 2 page 21 |
| The O-ring on the premix tube seals against the tube in the center of the canister. | Manual, "Installing the Electronics Head": Gen 1 page 24, Gen 2 page 23 |
| With a partly failed scrubber, 2 of 20 divers ended a five-minute prebreathe at the surface early. | Prebreathe study: "Abstract", page 16 |

Sources held with the note:

- Both: Deng C, Pollock NW, Gant N, Hannam JA, Dooley A, Mesley P, Mitchell SJ. The five-minute prebreathe in evaluating carbon dioxide absorption in a closed-circuit rebreather: a randomized single-blind study. Diving and Hyperbaric Medicine. 2015;45(1):16-24. "Abstract" and "Introduction", page 16. https://www.dhmjournal.com/images/IndividArticles/45March/Deng_dhm.45.1.16-24.pdf
- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Micropore ExtendAir Cartridge Overview", page 17; "How to Install a Micropore ExtendAir Cartridge", page 20; "How to Pack the Scrubber", page 22; "Installing the Electronics Head", page 24. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Micropore ExtendAir Cartridge Overview", page 17; "How to Install a Micropore ExtendAir Cartridge", page 19; "How to Pack the Scrubber", page 21; "Installing the Electronics Head", page 23. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `cylinder-contents`

Both generations: item 2 by position, section `checks`.

> Calibration assumes a known oxygen percentage, so an oxygen cylinder that holds something else can leave the displays out of step with the loop. The manual names oxygen toxicity and decompression errors as possible results.

| What the source states, in this project's words | Source and place |
| --- | --- |
| Calibration assumes a certain oxygen percentage. If the cylinder differs, the calibration can be wrong and the loop gas differs from what is displayed. Oxygen toxicity or errors in decompression calculations can result. | Manual, "Gas Analyzation": Gen 1 page 18, Gen 2 page 17 |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Gas Analyzation", page 18. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Gas Analyzation", page 17. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `valves-and-pressure-checks`

Both generations: item 3 by position, section `checks`.

> Two one-way mushroom valves keep loop gas moving one way, and the manual warns that a failing one can bring on hypercapnia, then serious injury or death. A paper on rebreather safety tests for leaks with a held negative pressure, and counts water leaking in among the failures most often found in rebreather deaths.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The DSV's job is one-way flow round the loop, and two one-way mushroom valves do it. | Manual, "DSV Operation": Gen 1 page 32, Gen 2 page 31 |
| A mushroom valve in poor condition can bring on hypercapnia, and severe injury or death can follow. | Manual, "Installing the DSV": Gen 1 page 28, Gen 2 page 27 |
| In the pre-dive sequence the paper describes for its own unit, a negative pressure that has to hold is the test for leaks in the circuit. | Sensor validation paper: "Software", page 42 |
| Water leakage into the breathing circuit is one of the three system failures most commonly identified in rebreather deaths. | Sensor validation paper: "Rebreather safety", page 39 |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Installing the DSV", page 28; "DSV Operation", page 32. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Installing the DSV", page 27; "DSV Operation", page 31. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf
- Both: Sieber A, L'Abbate A, Bedini R. Oxygen sensor signal validation for the safety of the rebreather diver. Diving and Hyperbaric Medicine. 2009;39(1):38-45. "Rebreather safety", page 39; "Software", page 42. https://www.dhmjournal.com/images/IndividArticles/39March/Sieber_dhm.39.1.38-45.pdf

#### `voltages-and-cells-air`

Both generations: item 4 by position, section `checks`.

> The external battery powers the oxygen injection electronics and the solenoid, and the controller measures it only while the solenoid fires. A cell's millivolt figure is its raw output: a cell that is used up or wet on its face puts out less. A cell can read in range and still fall short at higher oxygen pressures.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The 9 volt battery powers the SOLO board and the oxygen solenoid. | Manual, "Electronics/Battery Canisters": page 13 in both manuals |
| The external battery voltage is checked only when the solenoid fires. | Manual, "Battery Replacement": Gen 1 page 39, Gen 2 page 37. Controller manual: "External Battery (EXT V)", page 23 |
| The millivolt screen shows the raw outputs of the cells. | Controller manual: Section 4, "Info Screens": "Millivolts", page 19 |
| Signal output falls at the end of a cell's life, and liquid on the sensing surface lowers the output. | Sensor maker's paper (Appendix II of the manual): "Normal Operation", "Liquid/Moisture" |
| An ageing cell becomes non-linear at higher oxygen pressures and can appear to act normally. | Manual, "Oxygen Sensor Care": Gen 1 pages 35 to 36, Gen 2 page 34 |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Electronics/Battery Canisters", page 13; "Oxygen Sensor Care", pages 35 to 36; "Battery Replacement", page 39. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Electronics/Battery Canisters", page 13; "Oxygen Sensor Care", page 34; "Battery Replacement", page 37. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf
- Both: Shearwater, Petrel 3 DiveCAN Controller Manual, DOC. 11302-DiveCAN-REV B (2022-06-29). Section 4, "Info Screens": "Millivolts", page 19, and "External Battery (EXT V)", page 23. https://diverite.com/wp-content/uploads/2025/01/Petrel-3-Manual.pdf
- Gen 1: Analytical Industries, Galvanic Oxygen Sensors Applied to Closed Circuit Rebreathers, Rev 12/10 (Appendix II of the Dive Rite O2ptima CM User Manual, Rev D, August 2022). Appendix II: "Normal Operation", "Liquid/Moisture". https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Analytical Industries, Galvanic Oxygen Sensors Applied to Closed Circuit Rebreathers, Rev 12/10 (Appendix II of the Dive Rite O2ptima CM User Manual, 2nd Gen, Rev E, November 2026). Appendix II: "Normal Operation", "Liquid/Moisture". https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `oxygen-flush-and-calibration`

Both generations: item 5 by position, section `checks`.

> Calibration took each cell's output in a known oxygen pressure as its baseline, and every PPO2 reading is worked out from it as a straight line. The manual has calibration confirmed before every dive and gives no reason for that. Surface readings cannot rule out a current-limited cell.

| What the source states, in this project's words | Source and place |
| --- | --- |
| Calibration links the millivolts each cell puts out to an oxygen pressure that is known. | Controller manual: Section 10.2.2, "Calibration", page 53. Shearwater, calibration article: "Overview"; "How calibration is stored (Analog vs. DiveCAN)" |
| Pre-dive calibration is a single point, and cell output is linear and proportional to oxygen pressure, with no output at zero oxygen. | Sensor validation paper: "O2 sensors", page 39; "O2 sensor failures", page 40; "Oxygen sensor signal validation", page 41. Sensor maker's paper (Appendix II of the manual): "Principles of the Galvanic Oxygen Sensor" |
| Calibration is confirmed before every dive and repeated as needed. The manual gives no reason for that. | Manual, "Oxygen Sensor Calibration": Gen 1 page 31, Gen 2 page 30 |
| A current-limited cell can appear normal: it can read correctly up to some oxygen pressure and not above it. | Manual, "Oxygen Sensor Care": Gen 1 pages 35 to 36, Gen 2 page 34. Sensor validation paper: "O2 sensors", page 39; "O2 sensor failures", page 40; "Oxygen sensor signal validation", page 41 |

Sources held with the note:

- Both: Shearwater, Petrel 3 DiveCAN Controller Manual, DOC. 11302-DiveCAN-REV B (2022-06-29). Section 10.2.2, "Calibration", page 53. https://diverite.com/wp-content/uploads/2025/01/Petrel-3-Manual.pdf
- Both: Shearwater, Rebreather Troubleshooting Tip #3: Calibration, 30 July 2025. "Overview"; "How calibration is stored (Analog vs. DiveCAN)". https://shearwater.com/blogs/community/rebreather-calibration
- Both: Sieber A, L'Abbate A, Bedini R. Oxygen sensor signal validation for the safety of the rebreather diver. Diving and Hyperbaric Medicine. 2009;39(1):38-45. "O2 sensors", page 39; "O2 sensor failures", page 40; "Oxygen sensor signal validation", page 41. https://www.dhmjournal.com/images/IndividArticles/39March/Sieber_dhm.39.1.38-45.pdf
- Gen 1: Analytical Industries, Galvanic Oxygen Sensors Applied to Closed Circuit Rebreathers, Rev 12/10 (Appendix II of the Dive Rite O2ptima CM User Manual, Rev D, August 2022). Appendix II: "Principles of the Galvanic Oxygen Sensor". https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Analytical Industries, Galvanic Oxygen Sensors Applied to Closed Circuit Rebreathers, Rev 12/10 (Appendix II of the Dive Rite O2ptima CM User Manual, 2nd Gen, Rev E, November 2026). Appendix II: "Principles of the Galvanic Oxygen Sensor". https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf
- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Oxygen Sensor Calibration", page 31; "Oxygen Sensor Care", pages 35 to 36. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Oxygen Sensor Calibration", page 30; "Oxygen Sensor Care", page 34. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `preflight-next`

Both generations: item 6 by position, section `checks`.

> Preflight belongs to the last moments before entry, with the diver geared up: the manual gives it the job of catching a system that is off or not working. Rebreather Forum 4 called for a short checklist run immediately before entering the water, with the rebreather and the oxygen cylinder being on among its examples.

| What the source states, in this project's words | Source and place |
| --- | --- |
| Preflight is done after gearing up and just before entering the water. The manual says it confirms that all systems are turned on and functioning. | Manual, "Checklists" (Gen 1), "Checklist" (Gen 2): Gen 1 page 43, Gen 2 page 41 |
| The forum backs a short checklist run just before entering the water. Its examples of critical items include the rebreather switched on and the oxygen cylinder on. | Forum 4 statements: "Pre-entry checklists", page 143 |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Checklists", page 43. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Checklist", page 41. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf
- Both: Mitchell SJ, Pollock NW. Rebreather Forum Four consensus statements. Diving and Hyperbaric Medicine. 2023;53(2):142-146. "Pre-entry checklists", page 143. https://www.dhmjournal.com/images/IndividArticles/53June/Mitchell_RF4-Statements.pdf

### 5.3 Preflight (`preflight.gen1`, `preflight.gen2`)

#### `gas-on`

Both generations: item 1 by position, section `entry`.

> With the oxygen supply shut, neither the solenoid nor the manual add valve has oxygen to add. With the diluent shutoff closed, the ADV is disabled and so is the diluent manual add. Rebreather Forum 4 listed both cylinders being on among the critical items for a check made immediately before entry.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The solenoid in the head injects oxygen from the oxygen supply when the controller decides. The diver can also inject oxygen with the manual add valve. | Manual, "Electronics Head": page 12 in both manuals. Manual, "Regulator, Hoses, & Gauge": page 14 in both manuals. Manual, "Electronic vs Manual Operation": Gen 1 page 33, Gen 2 page 32 |
| The inline shutoff on the diluent side disables the ADV, and also the manual add. | Manual, "Automatic Diluent Addition Valve (ADV) / Manual Addition Valve (MAV)": page 10 in both manuals |
| The forum's examples of critical pre-entry items include the oxygen cylinder on and the diluent cylinder on. | Forum 4 statements: "Pre-entry checklists", page 143 |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Automatic Diluent Addition Valve (ADV) / Manual Addition Valve (MAV)", page 10; "Electronics Head", page 12; "Regulator, Hoses, & Gauge", page 14; "Electronic vs Manual Operation", page 33. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Automatic Diluent Addition Valve (ADV) / Manual Addition Valve (MAV)", page 10; "Electronics Head", page 12; "Regulator, Hoses, & Gauge", page 14; "Electronic vs Manual Operation", page 32. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf
- Both: Mitchell SJ, Pollock NW. Rebreather Forum Four consensus statements. Diving and Hyperbaric Medicine. 2023;53(2):142-146. "Pre-entry checklists", page 143. https://www.dhmjournal.com/images/IndividArticles/53June/Mitchell_RF4-Statements.pdf

#### `adv-and-mavs`

Both generations: item 2 by position, section `entry`.

> On descent the loop volume shrinks, and the ADV adds diluent when the counterlungs collapse, so that a full breath is still there. The oxygen manual add valve is how the diver adds oxygen if the solenoid or part of the electronics fails.

| What the source states, in this project's words | Source and place |
| --- | --- |
| If the counterlungs collapse fully on an inhalation, the ADV opens and adds diluent, so that a full breath can be taken. This is useful on descent, when the loop volume decreases. | Manual, "Diluent Injection": Gen 1 page 34, Gen 2 page 33 |
| The diver can inject oxygen by hand with the manual add valve, for example after a solenoid failure or a partial electronics failure. | Manual, "Electronic vs Manual Operation": Gen 1 page 33, Gen 2 page 32 |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Electronic vs Manual Operation", page 33; "Diluent Injection", page 34. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Electronic vs Manual Operation", page 32; "Diluent Injection", page 33. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `handsets-and-hud`

Both generations: item 3 by position, section `entry`.

> The controller and the HUD are how the diver knows the PPO2. They read different third cells, so comparing the two can show up a cell that reads wrong. Rebreather Forum 4 listed the rebreather being switched on among the critical items for a check made immediately before entry.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The PPO2 is monitored on the HUD and the controller, and both are checked often to confirm they agree. | Manual, "Breathing on the Loop": Gen 1 page 32, Gen 2 page 31 |
| Cells 1 and 2 are shared. Cell 3C is read only by the controller and cell 3H only by the HUD. Comparing the two displays shows a cell that is not reading correctly. | Manual, "Oxygen Sensors": page 13 in both manuals |
| The forum's examples of critical pre-entry items include the rebreather switched on. | Forum 4 statements: "Pre-entry checklists", page 143 |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Oxygen Sensors", page 13; "Breathing on the Loop", page 32. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Oxygen Sensors", page 13; "Breathing on the Loop", page 31. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf
- Both: Mitchell SJ, Pollock NW. Rebreather Forum Four consensus statements. Diving and Hyperbaric Medicine. 2023;53(2):142-146. "Pre-entry checklists", page 143. https://www.dhmjournal.com/images/IndividArticles/53June/Mitchell_RF4-Statements.pdf

#### `prebreathe`

Both generations: item 4 by position, section `entry`.

> This is an oxygen-control check: it looks at whether the unit holds the PPO2 at the setpoint while the diver uses oxygen. A prebreathe does not reliably reveal a scrubber fault. The controller's manual restricts the 0.19 setpoint to bench setup and transport, and rules it out for breathing on the loop.

| What the source states, in this project's words | Source and place |
| --- | --- |
| Oxygen the diver metabolises is replaced in the circuit. The controller decides when to fire the solenoid to maintain the setpoint. | Prebreathe study: "Introduction", page 16. Manual, "Electronic vs Manual Operation": Gen 1 page 33, Gen 2 page 32 |
| A five-minute prebreathe is a poor detector of CO2 scrubber faults. The authors still recommend a prebreathe for other purposes, one being a check of the oxygen addition system. | Prebreathe study: "Abstract", page 16; "Conclusions", pages 23 to 24 |
| The 0.19 setpoint is meant for setup and transport alone, and not for breathing on the loop. | Controller manual: Section 10.2.10, "Setpoint -> .19", page 59 |

Sources held with the note:

- Both: Deng C, Pollock NW, Gant N, Hannam JA, Dooley A, Mesley P, Mitchell SJ. The five-minute prebreathe in evaluating carbon dioxide absorption in a closed-circuit rebreather: a randomized single-blind study. Diving and Hyperbaric Medicine. 2015;45(1):16-24. "Abstract" and "Introduction", page 16; "Conclusions", pages 23 to 24. https://www.dhmjournal.com/images/IndividArticles/45March/Deng_dhm.45.1.16-24.pdf
- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Electronic vs Manual Operation", page 33. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Electronic vs Manual Operation", page 32. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf
- Both: Shearwater, Petrel 3 DiveCAN Controller Manual, DOC. 11302-DiveCAN-REV B (2022-06-29). Section 10.2.10, "Setpoint -> .19", page 59. https://diverite.com/wp-content/uploads/2025/01/Petrel-3-Manual.pdf

#### `bcd-and-drysuit`

Both generations: item 5 by position, section `entry`.

> Rebreather Forum 4 listed connected, working inflation for the buoyancy device and the dry suit among the critical items for a short check made immediately before entry.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The forum's examples of critical pre-entry items include wing, buoyancy device, and dry suit inflation connected and working. | Forum 4 statements: "Pre-entry checklists", page 143 |

Sources held with the note:

- Both: Mitchell SJ, Pollock NW. Rebreather Forum Four consensus statements. Diving and Hyperbaric Medicine. 2023;53(2):142-146. "Pre-entry checklists", page 143. https://www.dhmjournal.com/images/IndividArticles/53June/Mitchell_RF4-Statements.pdf

#### `bailout`

Both generations: item 6 by position, section `entry`.

> The manual expects the unit to break down at some point whatever care is taken, and requires separate bailout that can get the diver out of the dive from wherever that happens. It sends the diver to the bailout after a major flood, and when the PPO2 cannot be read or trusted.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The unit is expected to fail eventually, in any part and without warning, however well it is maintained, put together, and tested. A separate bailout system is carried on every dive and has to get the diver out of the dive and up to the surface wherever in the dive the fault comes. | Manual, "General Safety Statements and Warnings": page 3 in both manuals |
| A major flood is not recoverable in the dive, and the diver has to bail out. | Manual, "DSV Operation": Gen 1 page 32, Gen 2 page 31 |
| A diver who cannot read the PPO2, or is unsure of it, bails out. | Manual, "Breathing on the Loop": Gen 1 page 32, Gen 2 page 31 |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "General Safety Statements and Warnings", page 3; "DSV Operation", page 32; "Breathing on the Loop", page 32. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "General Safety Statements and Warnings", page 3; "DSV Operation", page 31; "Breathing on the Loop", page 31. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

### 5.4 Post Dive (`postDive.gen1`, `postDive.gen2`)

#### `close-dsv`

Both generations: item 1 by position, section `after-dive`.

> The manual has the DSV shut when the diver is not breathing on the loop, and the reason it gives is to stop water getting into the loop.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The lever closes the DSV at the surface, to prevent water from entering the loop. | Manual, "Dive/Surface Valve (DSV)": page 10 in both manuals |
| The DSV is closed whenever the diver is not breathing on the loop, to keep water out. | Manual, "DSV Operation": Gen 1 page 32, Gen 2 page 31 |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Dive/Surface Valve (DSV)", page 10; "DSV Operation", page 32. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Dive/Surface Valve (DSV)", page 10; "DSV Operation", page 31. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `setpoint-low`

Gen 1: item 2 by position, section `after-dive`. Gen 2: item 3 by position, section `after-dive`.

> At a dive setpoint the controller keeps firing the solenoid to hold the PPO2, and out of the water that oxygen is simply lost. The controller's manual restricts the 0.19 setpoint to bench setup and transport, and rules it out for breathing on the loop.

| What the source states, in this project's words | Source and place |
| --- | --- |
| In electronic mode the controller fires the solenoid to maintain the setpoint. | Manual, "Electronic vs Manual Operation": Gen 1 page 33, Gen 2 page 32 |
| At 0.19 the unit stops firing the solenoid, so oxygen is not wasted while the unit is out of use. | Manual, "Post Dive Procedures and Cleaning": Gen 1 page 34, Gen 2 page 33 |
| The 0.19 setpoint is meant for setup and transport alone, and not for breathing on the loop. | Controller manual: Section 10.2.10, "Setpoint -> .19", page 59 |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Electronic vs Manual Operation", page 33; "Post Dive Procedures and Cleaning", page 34. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Electronic vs Manual Operation", page 32; "Post Dive Procedures and Cleaning", page 33. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf
- Both: Shearwater, Petrel 3 DiveCAN Controller Manual, DOC. 11302-DiveCAN-REV B (2022-06-29). Section 10.2.10, "Setpoint -> .19", page 59. https://diverite.com/wp-content/uploads/2025/01/Petrel-3-Manual.pdf

#### `battery-voltages`

Gen 1: item 3 by position, section `after-dive`. Gen 2: item 4 by position, section `after-dive`.

> The manual gives one reason for reading the voltages after a dive: it shows whether a battery has to be replaced ahead of the next one. The external battery powers the oxygen injection electronics and the solenoid, and the handset runs on its own internal battery.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The battery voltages are checked after the dive to know whether the batteries need replacing before the next dive. | Manual, "Post Dive Procedures and Cleaning": Gen 1 page 34, Gen 2 page 33 |
| The 9 volt battery powers the SOLO board and the oxygen solenoid. The handset has its own internal battery. | Manual, "Electronics/Battery Canisters": page 13 in both manuals |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Electronics/Battery Canisters", page 13; "Post Dive Procedures and Cleaning", page 34. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Electronics/Battery Canisters", page 13; "Post Dive Procedures and Cleaning", page 33. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `oxygen-and-dive-time`

Gen 1: item 4 by position, section `after-dive`. Gen 2: item 5 by position, section `after-dive`.

> Scrubber media has a finite capacity for CO2, and the manual has these figures noted so that scrubber usage can be worked out. Not replacing the media in time is a known error that can let CO2 into the gas the diver inhales.

| What the source states, in this project's words | Source and place |
| --- | --- |
| Absorbent has a finite capacity. Not replacing it in time is one of the listed errors, and such errors may let expired CO2 into the inhaled gas. | Prebreathe study: "Introduction", page 16 |
| The remaining pressures and the total dive time are noted to determine scrubber usage. | Manual, "Post Dive Procedures and Cleaning": Gen 1 page 34, Gen 2 page 33 |

Sources held with the note:

- Both: Deng C, Pollock NW, Gant N, Hannam JA, Dooley A, Mesley P, Mitchell SJ. The five-minute prebreathe in evaluating carbon dioxide absorption in a closed-circuit rebreather: a randomized single-blind study. Diving and Hyperbaric Medicine. 2015;45(1):16-24. "Introduction", page 16. https://www.dhmjournal.com/images/IndividArticles/45March/Deng_dhm.45.1.16-24.pdf
- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Post Dive Procedures and Cleaning", page 34. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Post Dive Procedures and Cleaning", page 33. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `close-valves`

Gen 1: item 5 by position, section `after-dive`. Gen 2: item 6 by position, section `after-dive`.

> A study of divers on a rebreather produced hypoxia by shutting off oxygen addition to the loop: each subject used up the oxygen already in it. The same paper lists an oxygen valve left unopened among the causes of a hypoxic loop that can kill. The manual gives no reason for its warning about when the valves are shut.

| What the source states, in this project's words | Source and place |
| --- | --- |
| To produce hypoxia, the study shut off the addition of oxygen to the loop of the rebreather its subjects breathed on. Each subject used up the oxygen in the loop until the gas inhaled was hypoxic. | Hypoxia study: "Methods", "Experimental protocol", second paragraph |
| Forgetting to open the oxygen cylinder valve before a dive is listed among the causes of a hypoxic loop, and the paper says such a loop can be fatal. | Hypoxia study: "Discussion", second paragraph |
| The cylinder valves are not shut until the diver is out of the water and has taken the unit off. The manual states this and gives no reason. | Manual, "Post Dive Procedures and Cleaning": Gen 1 page 34, Gen 2 page 33 |

Sources held with the note:

- Both: Popa D, Kutz C, Carlile M, Brett K, Moya EA, Powell F, Witucki P, Sadler R, Sadler C. Hypoxia signatures in closed-circuit rebreather divers. Diving and Hyperbaric Medicine. 2022;52(4):237-244. "Methods", "Experimental protocol", second paragraph; "Discussion", second paragraph. https://pmc.ncbi.nlm.nih.gov/articles/PMC9767826/
- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Post Dive Procedures and Cleaning", page 34. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Post Dive Procedures and Cleaning", page 33. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `power-off`

Gen 1: item 6 by position, section `after-dive`. Gen 2: item 7 by position, section `after-dive`, added by this app.

> Electronics left on drain their batteries. The HUD has wet contacts that switch it on when wet, and a Petrel 3 controller's buttons act as wet contacts too, so either can come back on while it is still wet.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The controller and the HUD are turned off to maintain battery life, and the diver makes sure the wet switch does not bring them back on. | Manual, "Post Dive Procedures and Cleaning": Gen 1 page 34, Gen 2 page 33 |
| The HUD has wet contacts that turn it on automatically. | Manual, "HUD": page 14 in both manuals |
| On the Petrel 3 the buttons serve as the wet contacts. A unit can stay active because it detects a wet contact. | Controller manual: Section 2.1, "Turning On", page 10. Shearwater, turning-on article: The paragraph on firmware behavior and wet contacts |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "HUD", page 14; "Post Dive Procedures and Cleaning", page 34. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "HUD", page 14; "Post Dive Procedures and Cleaning", page 33. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf
- Both: Shearwater, Petrel 3 DiveCAN Controller Manual, DOC. 11302-DiveCAN-REV B (2022-06-29). Section 2.1, "Turning On", page 10. https://diverite.com/wp-content/uploads/2025/01/Petrel-3-Manual.pdf
- Both: Shearwater, Rebreather Troubleshooting Tip #2: Unit Keeps Turning ON, 24 July 2025. The paragraph on firmware behavior and wet contacts. https://shearwater.com/blogs/community/rebreather-troubleshooting-tip-unit-keeps-turning-on

#### `scrubber-out`

Gen 1: item 9 by position, section `end-of-day`. Gen 2: item 10 by position, section `end-of-day`.

> Scrubber media has a finite capacity for CO2, and the manual rules out using granular absorbent a second time. A cartridge put back the other way round can let CO2 break through early.

| What the source states, in this project's words | Source and place |
| --- | --- |
| Absorbent has a finite capacity and must be changed regularly. | Prebreathe study: "Introduction", page 16 |
| Granular absorbent is not to be used a second time. | Manual, "How to Pack the Scrubber": Gen 1 page 20, Gen 2 page 19 |
| A cartridge that is removed and later reinstalled has to go back in the same orientation, to prevent premature CO2 breakthrough. | Manual, "How to Install a Micropore ExtendAir Cartridge": Gen 1 page 19, Gen 2 page 18 |

Sources held with the note:

- Both: Deng C, Pollock NW, Gant N, Hannam JA, Dooley A, Mesley P, Mitchell SJ. The five-minute prebreathe in evaluating carbon dioxide absorption in a closed-circuit rebreather: a randomized single-blind study. Diving and Hyperbaric Medicine. 2015;45(1):16-24. "Introduction", page 16. https://www.dhmjournal.com/images/IndividArticles/45March/Deng_dhm.45.1.16-24.pdf
- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "How to Install a Micropore ExtendAir Cartridge", page 19; "How to Pack the Scrubber", page 20. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "How to Install a Micropore ExtendAir Cartridge", page 18; "How to Pack the Scrubber", page 19. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `disassemble-loop`

Gen 1: item 10 by position, section `end-of-day`. Gen 2: item 11 by position, section `end-of-day`.

> Mold and bacteria can grow in the loop after a dive. The manual has the loop taken apart and disinfected to prevent that, and says nothing protects against it better than letting every part dry completely.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The loop is disassembled and sterilized to prevent the growth of mold and bacteria. Letting the parts dry completely is described as the strongest protection against that growth. | Manual, "Post Dive Procedures and Cleaning": Gen 1 page 35, Gen 2 pages 33 to 34 |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Post Dive Procedures and Cleaning", page 35. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Post Dive Procedures and Cleaning", pages 33 to 34. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `wipe-head`

Gen 1: item 11 by position, section `end-of-day`. Gen 2: item 12 by position, section `end-of-day`.

> The head holds the oxygen cells, and the cell maker says the scrubber's heat keeps producing condensation. Water on a cell's sensing face lowers its output. The manual gives no reason of its own for wiping the head.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The head holds the oxygen sensors. | Manual, "Electronics Head": page 12 in both manuals |
| The head is wiped with a clean towel and left to dry. The manual gives no reason. | Manual, "Post Dive Procedures and Cleaning": Gen 1 page 35, Gen 2 page 33 |
| The heat of the scrubber is a continual source of condensation. Condensation on the sensing surface lowers the signal output. | Sensor maker's paper (Appendix II of the manual): "Liquid/Moisture", "What We Have Learned . . . : Liquid" |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Electronics Head", page 12; "Post Dive Procedures and Cleaning", page 35. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Electronics Head", page 12; "Post Dive Procedures and Cleaning", page 33. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf
- Gen 1: Analytical Industries, Galvanic Oxygen Sensors Applied to Closed Circuit Rebreathers, Rev 12/10 (Appendix II of the Dive Rite O2ptima CM User Manual, Rev D, August 2022). Appendix II: "Liquid/Moisture", "What We Have Learned . . . : Liquid". https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Analytical Industries, Galvanic Oxygen Sensors Applied to Closed Circuit Rebreathers, Rev 12/10 (Appendix II of the Dive Rite O2ptima CM User Manual, 2nd Gen, Rev E, November 2026). Appendix II: "Liquid/Moisture", "What We Have Learned . . . : Liquid". https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `flush-loop-parts`

Gen 1: item 12 by position, section `end-of-day`. Gen 2: item 13 by position, section `end-of-day`.

> The manual keeps the electronics head, which holds the cells, their wiring, and the solenoid, out of the flush, and gives no reason. Elsewhere, about a supply hose taken off under water, it warns that water in the solenoid can damage it or stop it working. The cell maker says water on a cell's face lowers its output.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The head contains the solenoid, the sensors, and the sensor wiring. The head is only wiped, and all the other pieces of the loop are flushed under warm running water. The manual gives no reason for the difference. | Manual, "Electronics Head": page 12 in both manuals. Manual, "Post Dive Procedures and Cleaning": Gen 1 page 35, Gen 2 pages 33 to 34 |
| Water entering the solenoid can cause damage or failure to operate. The manual says this about the oxygen supply hose being disconnected under water, not about cleaning. | Manual, "Regulator, Hoses, & Gauge": page 15 in both manuals |
| Condensation on the sensing surface lowers the signal output. | Sensor maker's paper (Appendix II of the manual): "Liquid/Moisture" |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Electronics Head", page 12; "Regulator, Hoses, & Gauge", page 15; "Post Dive Procedures and Cleaning", page 35. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Electronics Head", page 12; "Regulator, Hoses, & Gauge", page 15; "Post Dive Procedures and Cleaning", pages 33 to 34. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf
- Gen 1: Analytical Industries, Galvanic Oxygen Sensors Applied to Closed Circuit Rebreathers, Rev 12/10 (Appendix II of the Dive Rite O2ptima CM User Manual, Rev D, August 2022). Appendix II: "Liquid/Moisture". https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Analytical Industries, Galvanic Oxygen Sensors Applied to Closed Circuit Rebreathers, Rev 12/10 (Appendix II of the Dive Rite O2ptima CM User Manual, 2nd Gen, Rev E, November 2026). Appendix II: "Liquid/Moisture". https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `soak-loop-parts`

Gen 1: item 13 by position, section `end-of-day`. Gen 2: item 14 by position, section `end-of-day`.

> The soak disinfects the parts of the loop the diver breathes through. The manual warns that too long in the solution can damage the mushroom valves and seals.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The loop parts are submerged in the solution to sterilize them. Over-exposure to it can damage mushroom valves and seals. | Manual, "Post Dive Procedures and Cleaning": Gen 1 page 35, Gen 2 page 34 |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Post Dive Procedures and Cleaning", page 35. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Post Dive Procedures and Cleaning", page 34. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `sanitize-counterlungs`

Gen 1: item 14 by position, section `end-of-day`. Gen 2: item 15 by position, section `end-of-day`.

> The counterlungs are part of the breathing loop, and the exhale counterlung holds a water trap. The manual has the loop disinfected to keep mold and bacteria from growing in it, and says nothing protects against them better than complete drying.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The counterlungs are part of the breathing loop. | Manual, "The Breathing Loop": page 8 in both manuals |
| The exhalation counterlung has an internal water trap. | Manual, "Counterlungs": page 9 in both manuals |
| Sterilizing prevents the growth of mold and bacteria. Letting the parts dry completely is described as the strongest protection against that growth. | Manual, "Post Dive Procedures and Cleaning": Gen 1 page 35, Gen 2 pages 33 to 34 |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "The Breathing Loop", page 8; "Counterlungs", page 9; "Post Dive Procedures and Cleaning", page 35. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "The Breathing Loop", page 8; "Counterlungs", page 9; "Post Dive Procedures and Cleaning", pages 33 to 34. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `hang-to-dry`

Gen 1: item 16 by position, section `end-of-day`. Gen 2: item 17 by position, section `end-of-day`.

> The manual says nothing protects the parts against mold and bacteria better than letting them dry completely.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The hoses and counterlungs are hung to dry. Letting the parts dry completely is described as the strongest protection against the growth of mold and bacteria. | Manual, "Post Dive Procedures and Cleaning": Gen 1 page 35, Gen 2 page 34 |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Post Dive Procedures and Cleaning", page 35. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Post Dive Procedures and Cleaning", page 34. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `dry-before-storage`

Gen 1: item 17 by position, section `end-of-day`. Gen 2: item 18 by position, section `end-of-day`.

> The manual rates thorough drying above every other protection against mold and bacteria, and has the loop taken apart and dried right through before it goes into storage.

| What the source states, in this project's words | Source and place |
| --- | --- |
| Letting the parts dry completely is described as the strongest protection against the growth of mold and bacteria. | Manual, "Post Dive Procedures and Cleaning": Gen 1 page 35, Gen 2 page 34 |
| Before storage the loop is dried completely, in pieces. | Manual, "Storage": Gen 1 pages 40 to 41, Gen 2 page 39 |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Post Dive Procedures and Cleaning", page 35; "Storage", pages 40 to 41. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Post Dive Procedures and Cleaning", page 34; "Storage", page 39. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

#### `long-term-storage`

Gen 1: item 18 by position, section `end-of-day`. Gen 2: item 19 by position, section `end-of-day`.

> Switched off, the electronics still draw a small current, and the manual notes that a fully discharged alkaline battery is prone to leaking. It has the dry parts sealed away to keep insects out of them.

| What the source states, in this project's words | Source and place |
| --- | --- |
| The batteries are drained slightly even with the unit off, and an alkaline battery that is fully discharged tends to leak. | Manual, "Storage": Gen 1 pages 40 to 41, Gen 2 page 39 |
| The pieces are stored sealed to keep bugs out of them. | Manual, "Storage": Gen 1 pages 40 to 41, Gen 2 page 39 |

Sources held with the note:

- Gen 1: Dive Rite, O2ptima CM User Manual, Rev D, August 2022. "Storage", pages 40 to 41. https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf
- Gen 2: Dive Rite, O2ptima CM User Manual, 2nd Gen, Rev E, November 2026. "Storage", page 39. https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf

## 6. Steps with no note, and why

A step has no note when no source that was read gives a reason for it. The list is pinned in the tests, so a note cannot appear or disappear without a failing test.

| Checklist | Step | Why there is no note |
| --- | --- | --- |
| Assembly, both generations | `cover-and-cylinder` (official step 23) | The manuals say how the cover is clipped and how the hoses are routed, and give no reason in words. What the Y block feeds is shown in a figure, and the figures were not read. |
| Assembly, both generations | `oxygen-on` (official step 26) | The only reason near this step is that the gauge reads in bar to simplify gas consumption sums. That does not say why the pressure is recorded at this point. |
| Assembly, both generations | `leak-down` (official step 27) | The leak-down check appears only as a line in the list. Neither manual explains it, and no other source read does. |
| Post Dive, second generation | `cylinder-contents` | What this item is for after a dive is open question Q2 in checklist-content.md. A note would have to guess. |
| Post Dive, both generations | `rinse-unit` | The manuals tie the soak and rinse to a dive in salt water and give no reason. |
| Post Dive, both generations | `remove-electronics` | The item appears only as a line in the list. No source read gives a reason. |
| Post Dive, both generations | `rinse-loop-parts` | The manuals have the parts rinsed after disinfecting and give no reason. Their warning about over-exposure is about time in the solution. Applying it to what is left on a part would be a guess. |

## 7. Claims considered and left out

Each of these was considered for a note and left out, because no source that was read states it, or because writing it would break a rule in section 1.

1. **That an old calibration is the most common cause of unexplained reading errors, with a figure of three months.** This comes from experience, not from a document. No public source that states it was found. The second generation manual has calibration confirmed before every dive and gives no interval, the controller manual gives none, and neither do the Shearwater calibration articles or the Forum 4 statements. See open item 1.
2. How fast a calibration drifts, and how long one holds.
3. Which way a calibration error moves the reading. The cell specification in cells.md works this out. No note states it.
4. What happens when the premix tube O-ring is missing. The manuals say what the O-ring seals and not what follows without it.
5. Why the black machined water trap tube goes on the exhale side.
6. Why excess cable is stowed, and what a pinched or kinked cable leads to. The manuals give the routing and no reason.
7. Why carbon monoxide is checked, and why helium is measured.
8. What the Y block feeds, and so what follows when the oxygen hose is not on it. The routing is described and shown in figures, which were not read.
9. Why the oxygen pressure is recorded at Assembly step 26, what the leak-down check shows, and what pressure drop matters.
10. Why the lines are bled down after the valves are shut.
11. Why the valves are never shut before the diver is out of the water with the unit off. The manuals state the rule and give no reason. The note on that step reports what a study found when oxygen addition to a rebreather's loop was shut off, and says that the manual gives no reason. See open item 3.
12. Why the unit is rinsed in fresh water, why the HUD and the controller are taken off at the end of the day, why a cartridge kept for another dive is sealed airtight, why the parts are rinsed after disinfecting, and why hoses and counterlungs hang upside down.
13. The controller's own millivolt limits for calibration. The controller manual states them, they differ from the ranges in the Assembly list, and a note that repeated them would put a second set of numbers beside the step's. They are discussed in cells.md.
14. The manuals' 12 hours for disinfecting after a dive and their minimum time in the solution. The steps do not carry these values, and the notes do not add them.
15. The prebreathe study's remark that less than five minutes should be enough for checking the oxygen addition system. The official step is five minutes, and a note is not the place to set a study against the manufacturer's value.
16. That a second generation counterlung exhaust valve can be closed, and how. Open question Q4 in checklist-content.md.
17. The sensor maker's statement that liquid on a cell does it no damage and that the output returns once the liquid is gone. It is sourced, and it was left out because it reassures.
18. That an LED HUD always calibrates as if at sea level pressure. The Shearwater calibration article states it. It was left out because it brings in a pressure value and a question about altitude that the steps do not carry.
19. Cell age limits and replacement dates. They belong to the cell inventory and its wording, not to a step note.
20. The sensor maker's statement that pressing on a cell's sensing face to remove liquid is a common cause of damage to it. It is sourced. Version 1 of `wipe-head` carried it, and it was removed because a diver could follow it as a procedure.
21. That a loop which will not hold a pressure lets water in under water. Version 1 of the pressure test notes said so. It is an inference: the manuals name the tests and give no purpose for them. The notes now report what the sensor validation paper says of its own unit's pre-dive checks.
22. That wet absorbent dust can form a caustic solution in the loop. The manuals say so where they describe packing the canister. Version 1 of `install-lid` set it beside the lid's water trap, and no source ties the two together, so it was removed from that note.
23. That a cell whose output has changed since calibration reads wrong by as much. Version 1 of the calibration notes said so. It follows from the straight line, and no source that was read states it.
24. The controller manual's statement that hypoxia is among the main causes of rebreather deaths. The manual says it about breathing at the 0.19 setpoint. Version 1 of `close-valves` set it beside a shut oxygen valve, which the manual does not.

## 8. Open items for the owner

1. **Stale calibration and the three-month figure.** Not in any note (section 7, item 1). It needs a public source, or a ruling on whether a statement from experience may be shown at all, and if so how it is marked. The calibration note as written says only what its sources carry: the baseline, the straight line, and that the manual has calibration confirmed before every dive.
2. **Are the three Shearwater articles acceptable sources?** They are technical articles on the controller maker's own site, not manuals. If they are ruled out: `analyze-gas` loses the clause about the LED HUD, and `oxygen-flush` and `calibrate` lose the sentence that an error made at calibration is carried into every dive. The rest of `calibrate`, `cells-in-oxygen`, and the Survival calibration note stand on the controller manual, the sensor maker's paper, the sensor validation paper, and the unit's manual. `power-off` stands on the controller manual.
3. **`close-valves` rests on a study of hypoxia.** The study shut off oxygen addition to the loop of a rebreather to make its subjects hypoxic, and its discussion lists an oxygen valve left unopened before a dive among the causes of a hypoxic loop. The trials were run in a laboratory at surface pressure, on a different rebreather, and the paper speaks of a valve never opened, not of one shut after a dive. The note says the manual gives no reason for its own warning. Keep, reword, or cut.
4. **`flush-loop-parts` and `wipe-head` say the manual gives no reason.** The manuals keep the head out of the flush and have it wiped, and say why in neither case. Each note reports what its sources say about water in the solenoid and on a cell, and says the manual is silent. Keep, reword, or cut.
5. **The pressure test notes rest on a paper about another unit.** `negative-test`, `positive-test`, and the Survival loop checks report how the sensor validation paper tests its own prototype for leaks before a dive, and that it counts water leakage among the failures most often identified in rebreather deaths. The manuals name the tests and state no purpose for them. Keep, reword, or leave those steps without a note.
6. **Notes that rest on a consensus statement.** `bcd-and-drysuit` rests only on the Forum 4 statement that names the item as critical. `gas-on`, `handsets-and-hud`, and `preflight-next` use it for one sentence each. It says that an item matters and not why. Keep, or leave those steps without a note.
7. **`mount-canister` explains the gas path and names no hazard.** It is mechanism only. Keep or cut.
8. **`positive-test`, second generation.** The note says the pull dump vents expanding gas on its own. It does not say how the valve is closed for the test, because the manual does not (open question Q4).
9. **`power-off` names the Petrel 3.** Both manuals name a DiveCAN Petrel 3 as the controller, and the controller manual says only the Petrel 3 uses its buttons as wet contacts. A unit with a different handset is outside what the note says.
10. **The notes describe the standard configuration:** a Petrel 3 controller and the LED HUD. A unit fitted otherwise is not covered.
11. **One sentence of the second generation manual names the handset a Petrel 2** ("Electronics/Battery Canisters", page 13), where the rest of the manual names the Petrel 3. The notes say "the handset" at that point and name no model.
12. **The Sieber paper's own abstract line prints 2008;38:38-45,** while its page headers print Volume 39 No. 1, March 2009, and its address is in the March 2009 folder. It is cited by its page headers.
13. **Pages should be spot checked against the documents.** Page numbers were worked out from the text of each file, taking the footer that follows a passage as its page. A sample was checked against each manual's table of contents and matched.
14. **The words around every note** (section 2) need the owner's proofread, like a note.
15. **No note on the second generation `cylinder-contents`** until open question Q2 is settled.

## 9. What was not verified

- Whether each note is true. Each claim was matched to a passage by the agent that wrote the note. No second reader has checked it, and no test can.
- Anything shown only in a figure or a photograph. The manuals were read as text.
- That the addresses will keep answering. Each one answered on the day it was read.
- That the documents are still the manufacturers' current ones on the day of release. The manufacturer's current checklist and manual are authoritative, and a new revision can move a page or change a statement.
- The trial cited for the prebreathe used a different rebreather from this one. The notes say "in a controlled trial" and make no claim about this unit's scrubber.
- The hypoxia study and the sensor validation paper each describe a different rebreather from this one. The notes report what those papers say and make no claim about this unit.
- Version 2 of the notes has had no independent review. The review by another model family read version 1.

## 10. What changed in version 2

A reviewer from another model family read version 1 of the notes against their sources on 19 December 2026. The lead ruled on the findings, and every set of notes was revised and raised to version 2. The table lists each note whose words or sources changed. A note not listed here is word for word what version 1 held. Every changed note needs the owner's proofread again.

| List | Note | What changed | Why |
| --- | --- | --- | --- |
| Assembly | `disinfect-loop` | Reworded. | It followed the manual's own clause about drying too closely. |
| Assembly | `fill-cylinders` | Second sentence reworded. | It followed the manual's safety statement too closely. |
| Assembly | `analyze-gas` | "is wrong" and "stop matching" became "can be wrong" and "can stop matching". | The manual says it could lead to a wrong calibration. The note had made it certain. |
| Assembly | `cells-in-air` | Last sentence reworded. | "Says nothing" was an absolute of the note's own. The manual says an ageing cell can seem to act normally. |
| Assembly | `load-scrubber` | "CO2 breaks through early" became "CO2 can break through early". | The manual says it can. |
| Assembly | `install-lid` | Last sentence replaced, and the source place changed. | The sentence about wet absorbent dust sat beside the water trap as if it were the reason for it. The manual's own statement about the water traps is cited now. |
| Assembly | `oxygen-flush` | Last sentence removed, second sentence reworded, one source place dropped. | The removed sentence was an inference. The article says an error made at calibration carries into every dive, and the note now says that and no more. |
| Assembly | `calibrate` | Third sentence replaced, one source place dropped. | It joined an inference to the manual's rule as if the manual gave it as the reason. The manual gives none, and the note says so. |
| Assembly | `inspect-loop-parts` | Second sentence reworded. | It followed the manual's warning too closely. |
| Assembly | `dsv-stereo-check` | Reworded. | It followed the manual too closely and added an inference about gas going the wrong way. |
| Assembly | `connect-loop-hoses` | Second sentence removed, one source place dropped. | Set beside the O-ring seals, the sentence about a major flood suggested a link no source states. |
| Assembly | `oxygen-supply` | "gives the lock clip one job" became "the manual's stated purpose for the lock clip". | "One job" was an absolute of the note's own. |
| Assembly | `negative-test` | Rewritten, with a different source. | The manual states no purpose for the test. Version 1 gave one by inference. The note now reports the sensor validation paper. |
| Assembly | `positive-test`, both generations | Rewritten, with a different source. | The same. The paper states a purpose for the negative step only, so the note says the manual states none for this test. |
| Assembly | `bailout-regulators` | Reworded. | It followed the manual's safety statement too closely. |
| Survival | `cylinder-contents` | First sentence removed, "leaves" became "can leave". | The first sentence had no source, and the manual says could. |
| Survival | `valves-and-pressure-checks` | Rewritten, with a different source. | As for `inspect-loop-parts` and `negative-test`. |
| Survival | `voltages-and-cells-air` | Last sentence reworded. | As for `cells-in-air`. |
| Survival | `oxygen-flush-and-calibration` | Second sentence replaced. | As for `calibrate`. |
| Preflight | `handsets-and-hud` | "shows up" became "can show up". | The manual does not say the comparison always finds a cell that reads wrong. |
| Preflight | `bailout` | Reworded. | It followed the manual's safety statement too closely. |
| Post Dive | `close-dsv` | Rewritten. | "Whenever" and "an open path" were absolutes of the note's own. The note now says what the manual says and no more. |
| Post Dive | `battery-voltages` | First sentence reworded. | It followed the manual too closely. |
| Post Dive | `close-valves` | Rewritten, with a different source. | Version 1 set a shut oxygen valve beside a hypoxia statement that the controller manual makes about the 0.19 setpoint. The note now rests on a study that connects a shut oxygen supply with hypoxia itself. |
| Post Dive | `disassemble-loop` | Reworded, one source place dropped. | It followed the manual too closely. |
| Post Dive | `wipe-head` | Third sentence replaced, one source place dropped. | A diver could follow the sentence about pressing on a cell's face as a procedure. The note now says the manual gives no reason for wiping the head. |
| Post Dive | `flush-loop-parts` | Rewritten. | Version 1 offered a warning from another context and a fact from the cell maker as the reason for keeping the head out of the flush. The note now says what each source says and that the manual gives no reason. |
| Post Dive | `sanitize-counterlungs` | Second sentence reworded. | It followed the manual too closely. |
| Post Dive | `hang-to-dry` | Reworded. | It followed the manual too closely. |
| Post Dive | `dry-before-storage` | Reworded. | It followed the manual too closely. |
| Post Dive | `long-term-storage` | Last sentence reworded. | It stated as a fact what the manual gives as a purpose. |
