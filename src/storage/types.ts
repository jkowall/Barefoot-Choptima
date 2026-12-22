/**
 * Storage types: the records kept beside the engine's contracts, the typed errors every read and
 * write can return, and the export document. See documentation/storage.md.
 */
import type { ChecklistDefinition, ChecklistKind, ChecklistText, ContentRef, UnitGeneration } from "../checklists/types";
import type { CellEvent, CellRecord, LinearityThresholds } from "../engine/cells/types";
import type { ReminderRecord } from "../engine/reminders/types";
import type { HeldChange, PartialRun, RunHold, SecondVersion, SyncOverview } from "./syncTypes";
import type { FieldInput, FieldStamps, Hlc, Instant, PressureUnit, Progress, RunEvent, RunRecord, RunStatus } from "../engine";

export type * from "./syncTypes";

/** The store a record lives in. */
export type StoreName = "runRecords" | "runEvents" | "cellRecords" | "cellEvents" | "settings" | "drafts" | "device" | "reminders" | "outbox" | "unsent" | "held" | "secondVersions" | "exchanged" | "runMarks" | "sync";

/**
 * A typed storage failure. Nothing is dropped, repaired, or overwritten when one occurs: the app
 * shows it and the data stays as it was.
 */
export type StorageError =
  /** IndexedDB is missing, or opening, reading, or writing failed. */
  | { readonly code: "unavailable"; readonly message: string }
  | { readonly code: "quota"; readonly message: string }
  /** The database was created by a newer version of the app. */
  | { readonly code: "newer-database"; readonly version: number }
  /** A stored record failed validation. Every bad key is listed. */
  | { readonly code: "invalid-record"; readonly store: StoreName; readonly keys: readonly string[] }
  /** A stored record was written by a newer version of the app. */
  | { readonly code: "newer-record"; readonly store: StoreName; readonly keys: readonly string[] }
  /** A record handed to the repository failed validation; nothing was written. */
  | { readonly code: "invalid-input"; readonly store: StoreName; readonly problems: readonly string[] }
  /** An event with this id is already stored with different content (engine.md 3.2). */
  | { readonly code: "conflicting-event"; readonly store: "runEvents" | "cellEvents"; readonly ids: readonly string[] }
  /** The export document is malformed. Nothing was imported. */
  | { readonly code: "invalid-import"; readonly problems: readonly string[] }
  /**
   * The document holds stamps more than 24 hours ahead of this device's clock. Nothing was written.
   * `overridable`: importing again with `allowFutureStamps` would go through; false past the
   * 10-year limit, where nothing does.
   */
  | { readonly code: "future-stamps"; readonly latestMs: number; readonly count: number; readonly overridable: boolean }
  /** The export document was written by a newer version of the app. Nothing was imported. */
  | { readonly code: "newer-import"; readonly version: number }
  /** The device clock could not produce a stamp or id (engine hlc and id errors). */
  | { readonly code: "clock"; readonly message: string };

/** Bounds of the idle-gap threshold, in seconds (engine.md 8.2): 10 minutes to 24 hours. */
export const IDLE_GAP_MIN_SECONDS = 600;
export const IDLE_GAP_MAX_SECONDS = 86_400;
/** The idle-gap threshold that every reader applies when none is stored, storage's own check included: 30 minutes. */
export const DEFAULT_IDLE_GAP_SECONDS = 30 * 60;
/** Bounds of the stale-build threshold, in seconds: 1 hour to 7 days. */
export const STALE_BUILD_MIN_SECONDS = 3_600;
export const STALE_BUILD_MAX_SECONDS = 604_800;
/** The stale-build threshold readers apply when none is stored: 24 hours. */
export const DEFAULT_STALE_BUILD_SECONDS = 86_400;
/** The signals readers apply when none are stored: sound and vibration both on. */
export const DEFAULT_SIGNALS: Readonly<{ sound: boolean; vibration: boolean }> = { sound: true, vibration: true };
/** Longest diver name and unit serial, in characters. */
export const DIVER_NAME_MAX_LENGTH = 80;
export const UNIT_SERIAL_MAX_LENGTH = 40;

/**
 * The diver's settings, one record, last write wins field by field (documentation/sync.md section 4). Every field added
 * after the first release is optional, so an older record still reads. No default is stored:
 * readers apply the exported defaults.
 */
export interface Settings {
  /** Last display configuration only. Never a run record. */
  readonly rig?: import("../rig/config").Rig;
  readonly pressureUnit: PressureUnit;
  /** engine.md 8.2. A whole number from IDLE_GAP_MIN_SECONDS to IDLE_GAP_MAX_SECONDS. Absent until the diver sets one. */
  readonly idleGapThresholdSeconds?: number;
  /** For the printed build sheet. Personal data: stays on this device and in the diver's own exports. Trimmed, at most 80 characters. */
  readonly diverName?: string;
  /** For the printed build sheet. Trimmed, at most 40 characters. */
  readonly unitSerial?: string;
  /** The generation of the unit the serial is of, set with it. Readers take the serial from `unitSerialOf` (app/unit.ts), which leaves out one of another generation than `generation`. */
  readonly unitSerialGeneration?: UnitGeneration;
  /** When a completed build counts as stale. A whole number from STALE_BUILD_MIN_SECONDS to STALE_BUILD_MAX_SECONDS. */
  readonly staleBuildThresholdSeconds?: number;
  /** Timer and reminder signals. */
  /** Each may be absent on its own, which means its default. */
  readonly signals?: { readonly sound?: boolean; readonly vibration?: boolean };
  /** The diver's acceptance of the first-run notice. The app decides which version is current. */
  readonly acknowledgement?: { readonly at: Instant; readonly noticeVersion: number };
  /** The unit generation the diver last chose, if any. */
  readonly generation?: UnitGeneration;
  /** Linearity thresholds the diver adjusted, if any (documentation/cells.md). Each may be absent on its own, which means its default. */
  readonly linearityThresholds?: Partial<LinearityThresholds>;
  /** The screen theme. Absent means dark. `system` follows the device's light or dark setting. */
  readonly theme?: ThemeSetting;
  /**
   * Days before a cell's expiry date to list it on Today for ordering a replacement, a whole number
   * from CELL_ORDER_LEAD_MIN_DAYS to CELL_ORDER_LEAD_MAX_DAYS. Absent means no order reminder.
   */
  readonly cellOrderLeadDays?: number;
  /** The stamp of the latest version in it. */
  readonly updated: Hlc;
  readonly fieldStamps?: FieldStamps;
}

/** A change of settings: the fields to set, and those to remove (undefined). A threshold or signal not named stays as it is. */
export type SettingsChange = { readonly [K in keyof Omit<Settings, "updated" | "fieldStamps" | "unitSerialGeneration">]?: Settings[K] | undefined };

export type ThemeSetting = "dark" | "light-hc" | "system";
export const THEME_SETTINGS: readonly ThemeSetting[] = ["dark", "light-hc", "system"];
/** Longest surface pressure as typed, in characters. */
export const SURFACE_PRESSURE_MAX_LENGTH = 12;

/** What the diver has typed for a step but not completed. Never part of the run log. */
export interface StepDraft {
  readonly runId: string;
  readonly stepId: string;
  readonly values: Readonly<Record<string, FieldInput>>;
  readonly overrideReason?: string;
  /** By field, the cell in service at a reading's position when it was typed; empty when there was none. Absent in an older draft. */
  readonly cells?: Readonly<Record<string, string>>;
  /**
   * The ids of the run's events that spend what is typed for the step (its completions, and the
   * reopenings that name it) and that the tab held when this was typed. Absent in a draft from
   * version 0.1.0, and when there was none.
   */
  readonly seen?: readonly string[];
  /** Last write wins by this stamp. */
  readonly updated: Hlc;
}

/** Everything a run's start is judged by, as stored. */
export interface StoredRecords {
  readonly runEvents: readonly RunEvent[];
  readonly runRecords: readonly RunRecord[];
  readonly cellRecords: readonly CellRecord[];
  readonly cellEvents: readonly CellEvent[];
  readonly settings?: Settings;
  /** Runs that do not count for a reason their events do not show (documentation/sync.md section 7.6). */
  readonly holds: readonly RunHold[];
  /** The changes that came here and could not be applied. */
  readonly held: readonly HeldChange[];
}

/** One run as stored at one moment: its entries, and what says whether they are all of it. */
export interface StoredRun {
  readonly events: readonly RunEvent[];
  readonly record?: RunRecord;
  readonly hold?: RunHold;
}

/** Everything the app shows, as stored at one moment. */
export interface StoredState extends StoredRecords {
  readonly reminders: readonly ReminderRecord[];
  /** As `listReturnsDue` returns them. */
  readonly returnsDue: Readonly<Record<string, Hlc>>;
  readonly sync: SyncOverview;
  readonly deviceId?: string;
}

/** This installation's identity and the last stamp it issued or observed. */
export interface DeviceMeta {
  readonly deviceId: string;
  readonly lastHlc?: Hlc;
  /** The last stamp before this database came from a build without field stamps, which wrote every record whole (sync.md 9.5). */
  readonly wholeUntil?: Hlc;
}

/** One run, summarized for a list. Derived from the log every time it is read, so it cannot drift. */
export interface RunSummary {
  readonly runId: string;
  /** Undefined when the log holds no `run.started` (engine.md 4.2), for example a partial import. */
  readonly started?: {
    readonly content: ContentRef;
    readonly kind: ChecklistKind;
    readonly generation: UnitGeneration;
    readonly sectionIds?: readonly string[];
    readonly startedAt: Instant;
    readonly status: RunStatus;
    readonly endedAt?: Instant;
    /** Undefined when this app does not hold the content version the run started with. */
    readonly progress?: Progress;
    /** engine.md 5.12: a completed run that merges left with open steps. Undefined without content. */
    readonly openSteps?: boolean;
    readonly anomalies: number;
  };
  readonly record?: RunRecord;
  readonly eventCount: number;
}

/** Looks up the content a run started with. Returns undefined for a version this app does not hold. */
export type ContentLookup = (content: ContentRef) => { readonly definition: ChecklistDefinition; readonly text: ChecklistText } | undefined;

export const EXPORT_FORMAT = "barefoot-choptima-export";
/**
 * Version 2 (after 0.1.0) holds the same lists. Its events may say what the state they were
 * recorded against held (engine.md rules 4.13, 5.16, 5.17, and 7.6), and version 0.1.0 would read
 * such a run without those rules, taking a build whose work was undone for a finished one. It
 * refuses version 2 as made by a newer build instead.
 *
 * Version 3 merges its records field by field, and its settings may hold one threshold or signal,
 * or no idle-gap threshold, which a build for version 2 refuses to store. It can also hold linking
 * entries and say which runs are in part (sync.md section 8), which such a build would not know of.
 * Older files are still read.
 */
export const EXPORT_VERSION = 3;

/** One versioned JSON document of everything stored, except this device's identity. */
export interface ExportDocument {
  readonly format: typeof EXPORT_FORMAT;
  readonly version: 1 | 2 | typeof EXPORT_VERSION;
  readonly exportedAt: Instant;
  /** The device that wrote the export, for the record. Importing never adopts it. */
  readonly sourceDeviceId: string;
  readonly runRecords: readonly RunRecord[];
  readonly runEvents: readonly RunEvent[];
  readonly cellRecords: readonly CellRecord[];
  readonly cellEvents: readonly CellEvent[];
  readonly settings?: Settings;
  readonly drafts: readonly StepDraft[];
  /**
   * Maintenance reminders, tombstones included. Added after the first release: a document without
   * the key imports as having none, and an older build ignores it.
   */
  readonly reminders?: readonly ReminderRecord[];
  /** Runs the exporting device did not show as whole for a reason their events do not show (documentation/sync.md section 8.6). */
  readonly partialRuns?: readonly PartialRun[];
  /** Changes the exporting device pulled and could not apply, as it holds them. The importing device may be able to. */
  readonly held?: readonly HeldChange[];
  /** The other versions of events of which the exporting device holds two (documentation/sync.md section 3.2). */
  readonly secondVersions?: readonly SecondVersion[];
}

export interface ImportReport {
  readonly eventsAdded: number;
  readonly eventsAlreadyPresent: number;
  /** Events of a run or cell that is deleted here or in the document: not stored (engine.md 1.3). */
  readonly eventsSkippedDeleted: number;
  /** Drafts of a deleted run: not stored. */
  readonly draftsSkippedDeleted: number;
  /**
   * Drafts typed before a later completion of their step in the merged log: the completion recorded
   * the values, so such a draft is not stored, and one already stored for a run in the file is removed.
   */
  readonly draftsSuperseded: number;
  readonly recordsWritten: number;
  readonly recordsKept: number;
  /** Stamps more than 24 hours ahead of this device's clock, imported because the diver allowed it. */
  readonly futureStampsAccepted: number;
}

export interface ImportOptions {
  /** Import a document whose stamps are more than 24 hours, and at most 10 years, ahead of this device's clock. */
  readonly allowFutureStamps?: boolean;
}

/**
 * What an append did: stored the event, found it already stored, or skipped it because its run or
 * cell is deleted. `stale`: what the event was built from has changed in storage since (another tab
 * or window wrote first, or an import did), so nothing was stored. `return-due`: a return must be
 * recorded on the run first (engine.md 8.2), so nothing but that was stored. `cells-stale`: the cells
 * have changed since, and the event names the ones that were in service, so nothing was stored.
 */
export type AppendOutcome = "added" | "present" | "skipped-deleted" | "stale" | "return-due" | "cells-stale";

/**
 * Which version of a run's log something was read from: its latest stamp and how many events it held.
 * An import can add an event stamped before the latest one, so the count is compared too.
 */
export interface LogRevision {
  readonly lastHlc: Hlc;
  readonly eventCount: number;
}

/** Which version of all cell records and their events something was read from (`cellsRevision`). */
export type CellsRevision = string;

/** Which version of a run's log a command was checked against. */
export interface RunRevision extends LogRevision {
  /** For an event that names the cells in service. */
  readonly cells?: CellsRevision;
}

/** Every cell record and event, read in one transaction. */
export interface StoredCells {
  readonly records: readonly CellRecord[];
  readonly events: readonly CellEvent[];
  /** Every change that is held, whatever it is of. */
  readonly held: readonly HeldChange[];
}
