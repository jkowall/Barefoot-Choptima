/**
 * Storage types: the records kept beside the engine's contracts, the typed errors every read and
 * write can return, and the export document. See documentation/storage.md.
 */
import type { ChecklistDefinition, ChecklistKind, ChecklistText, ContentRef, UnitGeneration } from "../checklists/types";
import type { CellEvent, CellRecord, LinearityThresholds } from "../engine/cells/types";
import type { FieldInput, Hlc, Instant, PressureUnit, Progress, RunEvent, RunRecord, RunStatus } from "../engine";

/** The store a record lives in. */
export type StoreName = "runRecords" | "runEvents" | "cellRecords" | "cellEvents" | "settings" | "drafts" | "device";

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
  /** The export document was written by a newer version of the app. Nothing was imported. */
  | { readonly code: "newer-import"; readonly version: number }
  /** The device clock could not produce a stamp or id (engine hlc and id errors). */
  | { readonly code: "clock"; readonly message: string };

/** The diver's settings. No defaults are stored: the app supplies them until settings are written. */
export interface Settings {
  readonly pressureUnit: PressureUnit;
  /** engine.md 8.2. */
  readonly idleGapThresholdSeconds: number;
  /** The unit generation the diver last chose, if any. */
  readonly generation?: UnitGeneration;
  /** Linearity thresholds the diver adjusted, if any (documentation/cells.md). */
  readonly linearityThresholds?: LinearityThresholds;
  /** Last write wins by this stamp. */
  readonly updated: Hlc;
}

/** What the diver has typed for a step but not completed. Never part of the run log. */
export interface StepDraft {
  readonly runId: string;
  readonly stepId: string;
  readonly values: Readonly<Record<string, FieldInput>>;
  readonly overrideReason?: string;
  /** Last write wins by this stamp. */
  readonly updated: Hlc;
}

/** This installation's identity and the last stamp it issued or observed. */
export interface DeviceMeta {
  readonly deviceId: string;
  readonly lastHlc?: Hlc;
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
export const EXPORT_VERSION = 1;

/** One versioned JSON document of everything stored, except this device's identity. */
export interface ExportDocument {
  readonly format: typeof EXPORT_FORMAT;
  readonly version: typeof EXPORT_VERSION;
  readonly exportedAt: Instant;
  /** The device that wrote the export, for the record. Importing never adopts it. */
  readonly sourceDeviceId: string;
  readonly runRecords: readonly RunRecord[];
  readonly runEvents: readonly RunEvent[];
  readonly cellRecords: readonly CellRecord[];
  readonly cellEvents: readonly CellEvent[];
  readonly settings?: Settings;
  readonly drafts: readonly StepDraft[];
}

export interface ImportReport {
  readonly eventsAdded: number;
  readonly eventsAlreadyPresent: number;
  /** Events of a run or cell that is deleted here or in the document: not stored (engine.md 1.3). */
  readonly eventsSkippedDeleted: number;
  /** Drafts of a deleted run: not stored. */
  readonly draftsSkippedDeleted: number;
  readonly recordsWritten: number;
  readonly recordsKept: number;
}

/** What an append did: stored the event, found it already stored, or skipped it because its run or cell is deleted. */
export type AppendOutcome = "added" | "present" | "skipped-deleted";
