/**
 * The alert wording manifest: the version of the alert wording, and the history of its versions,
 * each pinned by hash.
 *
 * The alert wording is every string, with its severity, that these produce:
 * - the cell messages, src/engine/cells/messages.ts (expiry, date code, linearity flags and
 *   results, the standing notes, the threshold notes, the ratio band caption);
 * - the gas analysis messages, src/engine/gasMessages.ts;
 * - the range flag words, src/engine/rangeMessages.ts;
 * - the Status dashboard notes and captions, src/engine/stats/messages.ts;
 * - the in-water cell comparison from a dive log, src/engine/cells/divergenceMessages.ts;
 * - cell trends, src/engine/cells/driftMessages.ts;
 * - maintenance reminders and cell order reminders, src/engine/reminders/messages.ts;
 * - the marks on added steps and fields in src/checklists/text/sharedText.ts (`ADDED_STEP_MARK`,
 *   `ADDED_FIELD_MARK`, `ADDED_FIELD_NOTE`, `ALL_FIELDS_ADDED_NOTE`);
 * - the alert for used granular absorbent in the same file (`USED_SORB_ALERT`), which sits beside
 *   those marks.
 *
 * The hash is SHA-256 over the canonical JSON form (src/checklists/canonical.ts, the helper the
 * content manifest uses) of the corpus built in src/engine/alertWording.test.ts: every exported
 * constant, and the output of every exported function over a fixed set of inputs that reaches
 * every branch, each output listed with the input that produced it. A template is pinned through
 * what it produces, so an edit to a template changes the hash as surely as an edit to a fixed
 * string.
 *
 * Rules, the same as the content manifest's (AGENTS.md, "Authority and wording": any change to
 * alert wording requires a content version bump in the same change):
 *
 * - The manifest is append-only. Any change to a word, a template, a severity, or the order of
 *   causes changes the hash. The change raises `ALERT_WORDING_VERSION` by one and appends an entry
 *   here in the same change. An entry is never edited or removed.
 * - A change to the enumeration of inputs in the test also changes the hash, and is handled the
 *   same way: raise the version and append.
 * - The test fails until the newest entry matches the wording the code produces, hash for hash.
 * - Any change needs the owner's proofread before release.
 *
 * A run does not record this version. A past run's flags are worked out again from its recorded
 * values and thresholds and are shown in the current words (documentation/cells.md, section 7).
 * Recording the version on a run would change the event model, which is the owner's decision.
 *
 * Version 1 is the wording as of 20 December 2026, after the
 * independent wording review of 19 December 2026 was applied. Version 2 adds the check a cell's
 * page shows for a reading the run could not measure (`POSITION_NOT_CHECKED`). Version 3 is the
 * second wording pass on 20 December 2026. Version 4 adds to the corpus what that pass introduced
 * and the pin did not yet cover: `USED_SORB_ALERT`, the expiry basis with a label date (the fourth
 * argument of `describeExpiry`), and the range wording with a condition and with
 * `appliedFromAssembly`. Version 5 adds one cell's line on its own page (`describeCellCheck`), so a
 * clean cell never shows another cell's flag. Version 6 updates cell, range, Status, and
 * used-sorb alert wording (assumed-oxygen clean lines, nominal sea-level bar phrasing, ratio-band
 * and ratio-comparison wording, humidity and handset-screen qualifications, short range provenance
 * and conditions, steady-line wording, and selection-state used-sorb wording). Version 7 rounds
 * percentages down and deviations up from their written digits, with no epsilon, so a value
 * never displays across a boundary the comparisons see (12.345% now reads 12.34%); the
 * lower-oxygen note's gap below 100% is worked out exactly (`formatPercentBelowFull`); and
 * `describeCellCheck` gives each flag on a cell's position in full, as the run's report does.
 * Version 8 adds the in-water cell comparison's wording (src/engine/cells/divergenceMessages.ts),
 * unchanged words elsewhere; the owner proofread and approved it on 21 December 2026. Version 9
 * adds phase 2's wording, unchanged words elsewhere: cell trends and the surface pressure field
 * (src/engine/cells/driftMessages.ts) and maintenance reminders, cell order reminders, and the
 * calendar file's event text (src/engine/reminders/messages.ts); the owner proofread and approved
 * it on 21 December 2026. Version 10 follows review of version 9: a cell trend says when a
 * normalized reading assumed 100% oxygen, the span of a trend that is not ready is no longer rounded
 * up to the minimum, and the calendar's cell expiry event names the clocks that set the date.
 * Version 11: a trend whose builds have no usable surface pressure says "usable", since a typed
 * value out of range is not used either. Version 12: the in-water cell comparison's threshold is a
 * percentage of the middle reading, and a flag gives its largest difference as that percentage with
 * the bar beside it. The owner approved version
 * 12's flag for one cell apart on 21 December 2026. Versions 10 and 11 are not yet proofread.
 * Version 13 follows review of version 12: a flag whose largest percentage and largest bar fell at
 * different times states each on its own, and a middle reading of 0 is said to be 0 at least once.
 * Version 14 says "in another sample" there, since two samples can share a time. The approved flag
 * is unchanged; the owner approved the sentences new in versions 13 and 14 on 21 December 2026.
 * Version 15 follows the owner's decision of 22 December 2026 to call Assembly "Build" and Survival
 * "Quick check" in the app: the notes use those names, say "run" where "build" meant either list, and
 * keep "Assembly" for the manufacturer's own list. No value, severity, or cause changed.
 * Version 16 adds gas analysis messages and distinguishes missing from invalid oxygen in cell checks.
 */

export interface AlertWordingEntry {
  readonly version: number;
  /** SHA-256, lowercase hexadecimal, 64 characters. */
  readonly hash: string;
}

/** The version of the alert wording the code produces. Equal to the newest manifest entry's. */
export const ALERT_WORDING_VERSION = 16;

export const ALERT_WORDING_MANIFEST: readonly AlertWordingEntry[] = [
  { version: 1, hash: "f70b8f045ba0bb7cac365d1e1d6571221d0718a5f37d574f94cf9d32db7142e0" },
  { version: 2, hash: "1d9daa17d67611899793d96d6ad272a10f85657cf065322edc809abecd0eac9a" },
  { version: 3, hash: "59abdf00b5a8bc803a5e0a6660dd15b61c996e6e160457ed06240e12397b027d" },
  { version: 4, hash: "b69d506d6aede1c9ce7ada394c6f2e67d739149741f22d1876031744939bbac8" },
  { version: 5, hash: "f42217efb805936002e84652efbbec7aa10963675accd7415b1715a8206fd242" },
  { version: 6, hash: "09a3ed4722f3a2914853e151ae18b8b46081133ac8e35e4085559ac52871aace" },
  { version: 7, hash: "9d0e5a6367ac0006fd83bf0531cd0fb735a7d9be052869e2cb8d76ee34ca4903" },
  { version: 8, hash: "bc645110d3f5299e717d75466ab8f8bb77cfebcec7dbcf43ab96f011af147e94" },
  { version: 9, hash: "fa1d629c88ddb858b1d9b8a57f963d5de7ec3452f5efbf852ac47d1ac6b78112" },
  { version: 10, hash: "5ccdcc4271f7e74d32006a12fd5b9d64edd5c6d326dbe0d32ea5a6c2f39e031e" },
  { version: 11, hash: "e0b282d0c184dc5fadbde755e6815fa4c356258237da4a42f4e57dd1aa0dba61" },
  { version: 12, hash: "0e5d7bdc6dd0ffc0fbc856762280872517ad685c9339b2e5297aae1d8d736095" },
  { version: 13, hash: "df447fdcec9d9449b2a3f7cfdee097c7c7f34fd202cb1111c2e2cb26fd7128df" },
  { version: 14, hash: "1b7733c8f283e3cbbb8148cc33ef809cad388a8d98264d1e5e8608012c9529c9" },
  { version: 15, hash: "1dd341e464e7d757188acc24f9ff2e3b57815b8173bb3768472370b77de7d597" },
  { version: 16, hash: "81c0bc56fd66a6f6f7458e59cc6c71b99f467226c4dfe2944a0c7e8aee6718db" },
];
