# Glossary

The app's terms, as the app uses them. For the O2ptima CM's own terms, use the manufacturer's manual.

**Abandon (a run).** End a run without finishing it. It is kept on the device, marked "Abandoned", with every step recorded so far. It cannot be continued. See [Running a list](running-a-list.md#finishing-a-list).

**Acknowledgement.** A record, written into a run with the time, that you started a Build or Quick check with an expired cell in service, or a Preflight with no recent Build or Quick check. It does not block the run. See [Today](today.md).

**Added by this app.** The mark on a step or field that the manufacturer's list for your generation does not have. See [Running a list](running-a-list.md#steps-and-fields-added-by-this-app).

**Anomaly.** An event the run record could not apply, for example a second start event or an event after the run ended. Anomalies are always shown, never dropped. See [History and build sheets](history.md).

**Build.** The full list for putting the unit together, called Assembly in Dive Rite's manual: 30 steps, in five pause-point sections, with three timers.

**Between cells.** The first cell check threshold, default 3%. It compares each measured cell's oxygen-to-air ratio with the others: with three or more measured cells against their median, with two only by the size of their difference, and with one not at all. See [Cells](cells.md#the-cell-check).

**Against the expected ratio.** The second cell check threshold, default 5%. It compares each measured cell's ratio with the ratio the analyzed oxygen should give. A whole-set flag needs at least two measured cells off in the same direction.

**Build sheet.** The printable record of one run: its header, every step, values as typed, timers, flags, and acknowledgements. It states nothing about whether the unit is fit to dive. It is built from the records this device holds. See [History and build sheets](history.md).

**Cell.** An oxygen cell. Registered cells have a serial, dates, a position or spare status, and a history. See [Cells](cells.md).

**Cell check.** The surface linearity check that runs on a run's cell readings when the run is finished or abandoned. Its results are flags or "No flag up to" a nominal figure in bar, worked out from the oxygen fraction used and rounded down (a Quick check assumes 100%). An invalid oxygen cylinder reading leaves the expected ratio and pressure figure unavailable. The figure never shows that a cell works up to that pressure, and the check cannot rule out a current-limited cell.

**Content version.** The version of the checklist wording and values a run was made with. A run records it, so a record is shown as it was run. See [Checklist content](../checklist-content.md).

**Draft.** What you typed into a step but have not completed. Drafts survive a reload.

**Flag.** A mark on a value outside its expected range, or on a cell the check marks as a possible problem. A flag is never a verdict.

**Generation (Gen 1, Gen 2).** First or second generation of the unit. It selects the lists.

**Idle gap.** The time a run may sit without an event before the app holds it. Default 30 minutes, set in [Settings](settings.md#time-limits).

**In service, spare, retired.** A cell's status. In service means installed at a position. A spare is registered but not in a position. Retired cannot be installed again.

**Measured (position).** A cell position whose air and oxygen readings are both above zero and pair, which means both carry the same cell or neither carries one. Only measured positions take part in the cell check.

**Oxygen-control check.** The label of the prebreathe timer. It is not a CO2 test or a scrubber test.

**Override.** Finishing a timed step before its minimum, with a reason written to the run log.

**Pause point.** A stop at the end of a section where the app says what was done and what comes next.

**Position.** Where a cell sits: 1, 2, 3C, or 3H.

**Possible.** The word every cell flag starts with. It qualifies the cause.

**Post Dive.** The list for after a dive. It has two sections run as separate runs: "Right after the dive" and "End of the day".

**Preflight.** The list for once you are geared up and about to enter the water.

**Range.** The expected bounds of a reading. Both bounds belong to the range. A value outside it is flagged and still recorded.

**Recheck.** After an idle gap, a step is confirmed again or reopened. A step with a timer, and the Quick check's oxygen flush and calibration (which means checking the calibration again, and redoing it if needed), are reopened and done again, never confirmed. In a Build the two pressure tests are marked only while step 26 is not yet completed or skipped, the prebreathe is not marked, and a timer that is still running is untouched. A recheck is this app's addition.

**Reopen.** Return a completed or skipped step to pending. Its earlier completion stays in the log. In a Build, reopening step 13 or 14 also returns step 15 and every later completed or skipped step that applies to pending, stops any timer running on a later step, and clears readings typed but not yet recorded for those steps.

**Rig explorer.** The illustrative 3D model on a screen of its own, opened from Today or Status. The same model shows the parts each step of a run is about. It records nothing and cannot verify fit or installation. See [3D rig explorer](../rig.md).

**Run.** One pass through a list, recorded as an append-only log of events. See [Run engine](../engine.md).

**Stale.** Said of a last Build or Quick check older than your age limit. The limit is your own choice.

**Standing note.** The line that says surface readings cannot rule out a current-limited cell.

**Step note.** The "Why" explanation of a step, in this app's words, with its sources. It says why a step matters and never how to do it. See [Step notes](../step-notes.md).

**Quick check.** The short list of critical checks, called Survival in Dive Rite's manual, with six steps.

**Suspect.** A mark you put on a cell, with a reason. It shows on Today until you clear it.

**Text pack.** The wording a version of a list uses. A run records its version and text pack.

**Today.** The home screen. See [Today](today.md).
