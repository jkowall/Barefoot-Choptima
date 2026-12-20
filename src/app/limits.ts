/**
 * Limits of the screens. Storage puts no length on a cell's serial, type, or notes, or on a reason
 * or a note in a run; these are the screens' own, chosen by the lead, and the sync validation in
 * phase 3 adopts them. Every free-text field in the app takes its `maxLength` from here. The
 * settings bounds and defaults that storage enforces come from src/storage and are not repeated.
 */

/** Characters in a cell's serial. */
export const CELL_SERIAL_MAX_LENGTH = 40;
/** Characters in a cell's sensor type. */
export const CELL_TYPE_MAX_LENGTH = 60;
/** Characters in a run's location, and in its buddy's name. The diver name and unit serial take storage's limits. */
export const RUN_LOCATION_MAX_LENGTH = 80;
export const RUN_BUDDY_MAX_LENGTH = 80;
/** Characters in a reason: a skip, an override, a reopen, a suspect mark, a retirement. */
export const REASON_MAX_LENGTH = 500;
/** Characters in a note: a run note, or a cell's notes. */
export const NOTE_MAX_LENGTH = 2_000;

/**
 * The cell check thresholds the Settings screen accepts, as fractions: 1% to 10%. The range is the
 * one documentation/cells.md (section 4) recommends; storage accepts any fraction above 0 and at
 * most 1, and the owner decides the final limits. A threshold set very high would switch the check
 * off without saying so, which is why the screen holds it to this range.
 */
export const THRESHOLD_MIN = 0.01;
export const THRESHOLD_MAX = 0.1;

/** The largest file the import reads: 50 MB. Years of records are a few megabytes. */
export const IMPORT_MAX_BYTES = 50 * 1024 * 1024;
