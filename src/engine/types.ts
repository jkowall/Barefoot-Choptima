/**
 * Run contracts: the append-only event log, the mutable run header, and the state folded from them.
 *
 * A run is a set of immutable events. Run state is a pure fold over that set in canonical order, so
 * every device that holds the same events computes the same state, whatever order they arrived in.
 * The rules are specified in documentation/engine.md. Nothing here imports React or storage.
 */
import type { ChecklistKind, ContentRef, UnitGeneration } from "../checklists/types";

/**
 * Hybrid logical clock stamp: `${physicalMs, 13 digits}-${counter, 4 hex digits}-${deviceId}`.
 * Stamps compare as plain strings. See src/engine/hlc.ts.
 */
export type Hlc = string;

/** An instant in ISO 8601 UTC, from the device's wall clock, for example "2026-12-19T14:03:22.118Z". */
export type Instant = string;

export type PressureUnit = "bar" | "psi";
export type NumberUnit = "mV" | "V" | "%" | "min" | PressureUnit;

/** A value as it was observed and entered. Never rounded, converted, or reformatted. */
export type RecordedValue =
  | {
      readonly kind: "number";
      /** Exactly what was typed, trimmed of surrounding spaces. */
      readonly raw: string;
      readonly unit: NumberUnit;
      /** The cell that sat in the field's position when the value was recorded. */
      readonly cellId?: string;
    }
  | { readonly kind: "choice"; readonly option: string }
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "toggle"; readonly on: boolean; readonly cellId?: string };

/** How a timed step ran. Present on the completion of every step that has a timer. */
export interface TimerRecord {
  readonly startedAt: Instant;
  readonly endedAt: Instant;
  readonly minimumSeconds: number;
  /** Present when the step was completed before the minimum had elapsed. */
  readonly override?: { readonly reason: string };
}

/**
 * The cell check thresholds, as fractions (0.03 is 3%). Defined here because a run records the
 * pair in effect when it ended, so its flags never change with a later setting (engine.md 6.8).
 */
export interface LinearityThresholds {
  /** Between-cell check: allowed deviation of a cell's ratio from the median ratio. */
  readonly betweenCells: number;
  /** Absolute check: allowed deviation of a cell's ratio from the expected ratio. */
  readonly absolute: number;
}

/** A return after an idle gap is recorded by `run.resumed`, not by an acknowledgement. */
export type AcknowledgementKind = "expired-cell" | "stale-build";

interface EventBase {
  /** UUIDv7. */
  readonly id: string;
  readonly runId: string;
  readonly hlc: Hlc;
  readonly at: Instant;
  /**
   * Rule 4.13: which entries of the run the device held when it recorded this one, as the ids of
   * those that no other entry it held named (`RunState.heads`). Each of them names the ones before
   * it, so together they say every entry the device had. Empty on a run's start. Absent on every
   * event of version 0.1.0, which says nothing of what its device held.
   */
  readonly after?: readonly string[];
}

export type RunEvent = EventBase &
  (
    | {
        readonly type: "run.started";
        readonly content: ContentRef;
        readonly kind: ChecklistKind;
        readonly generation: UnitGeneration;
        /** When set, the run covers only these sections; steps in other sections do not apply. */
        readonly sectionIds?: readonly string[];
      }
    | {
        readonly type: "step.completed";
        readonly stepId: string;
        /** Every visible field's value at completion, keyed by field id. */
        readonly values: Readonly<Record<string, RecordedValue>>;
        readonly timer?: TimerRecord;
      }
    | {
        readonly type: "step.reopened";
        readonly stepId: string;
        readonly reason?: string;
        /**
         * Other steps this reopening resets, in checklist order, as the content's `redoSequence`
         * and `redoReopensLaterSteps` require (engine.md 8.7): a completed or skipped one returns
         * to pending, and a pending one loses a running timer, and what was typed for it is spent
         * (storage.md). The fold applies the same rule to each, so it stays content-free. Absent
         * when the reopening touches only `stepId`, as in every event from before this field.
         */
        readonly alsoReopened?: readonly string[];
      }
    | { readonly type: "step.skipped"; readonly stepId: string; readonly reason: string }
    | { readonly type: "step.reverified"; readonly stepId: string }
    | { readonly type: "timer.started"; readonly stepId: string }
    | { readonly type: "timer.cancelled"; readonly stepId: string }
    | {
        readonly type: "acknowledgement.recorded";
        readonly kind: AcknowledgementKind;
        /** What was acknowledged, for the record: ids, dates, ages, thresholds. */
        readonly detail: Readonly<Record<string, string | number>>;
      }
    /** `gapSeconds` is absent when no clock measured the gap (rule 8.1). Version 0.1.0 always wrote it. */
    | { readonly type: "run.resumed"; readonly gapSeconds?: number }
    | { readonly type: "note.added"; readonly text: string; readonly stepId?: string }
    /**
     * Names entries of version 0.1.0 in `after` and does nothing else (documentation/sync.md section
     * 8.4). `last` is on the last link of a chain; a chain without it is part of one.
     */
    | { readonly type: "run.linked"; readonly last?: true }
    | { readonly type: "run.completed"; readonly linearityThresholds?: LinearityThresholds }
    | { readonly type: "run.abandoned"; readonly reason?: string; readonly linearityThresholds?: LinearityThresholds }
  );

export type RunEventType = RunEvent["type"];

/**
 * When each field of a mutable record was last set or removed, by the field's name, for the version
 * stamped `at` (documentation/sync.md 4.2). Two versions merge field by field by these.
 */
export interface FieldStamps {
  readonly at: Hlc;
  readonly stamps: Readonly<Record<string, Hlc>>;
  /** The same for the fields that stay on the device. An export carries them, and nothing sent does. */
  readonly deviceOnly?: Readonly<Record<string, Hlc>>;
}

/** The mutable part of a run. Last write wins, field by field; the device id inside a stamp breaks ties. */
export interface RunRecord {
  /** The run id. */
  readonly id: string;
  readonly header: RunHeader;
  readonly updated: Hlc;
  /** Tombstone. A deleted run stays in storage so the deletion can sync. */
  readonly deleted: boolean;
  readonly fieldStamps?: FieldStamps;
}

export interface RunHeader {
  readonly diver: string;
  readonly buddy: string;
  readonly location: string;
  readonly unitSerial: string;
  /**
   * The surface pressure in millibar, exactly as typed, when the diver recorded one. Optional and
   * added after the first release, so an older record reads without it. Cell trends use it to
   * normalize readings (documentation/cells.md section 12); nothing else does.
   */
  readonly surfacePressure?: string;
}

export type RunStatus = "active" | "completed" | "abandoned";
export type StepStatus = "pending" | "completed" | "skipped";

export interface StepState {
  readonly status: StepStatus;
  /** Values from the completion that currently stands. Empty unless completed. */
  readonly values: Readonly<Record<string, RecordedValue>>;
  readonly completedAt?: Instant;
  /** The stamp of the completion that currently stands. */
  readonly completedHlc?: Hlc;
  /** The stamp of the latest completion, reopening, or skip. Drives the stale check (engine.md 5.10). */
  readonly changedHlc?: Hlc;
  readonly timer?: TimerRecord;
  /**
   * Rule 7.6: set with `timer`, and cleared with it, when this log does not show that one clock
   * gave the record's start and its end: the start that stood is not the one the record gives, or
   * another device made it, or entries that could say so are missing. The time between the two is
   * then no measurement.
   */
  readonly timerUnmeasured?: true;
  /** Set while a timer is running and the step is not completed. */
  readonly timerStartedAt?: Instant;
  /**
   * The stamp of the `timer.started` that set `timerStartedAt`, set and cleared with it. The device
   * id inside it names the device whose clock the start was read from (rule 7.5).
   */
  readonly timerStartedHlc?: Hlc;
  readonly skippedReason?: string;
  /** Set when the standing completion was confirmed again after a resume. Cleared when the step changes. */
  readonly reverifiedAt?: Instant;
  readonly reverifiedHlc?: Hlc;
  /** How many times the step has been completed. More than one means it was reopened and corrected. */
  readonly completions: number;
}

/** An event the fold did not apply, and why. Shown to the diver; never silently dropped. */
export interface FoldAnomaly {
  readonly eventId: string;
  readonly reason: "duplicate-start" | "after-run-ended" | "before-run-started" | "conflicting-id";
}

export interface RunNote {
  readonly at: Instant;
  readonly text: string;
  readonly stepId?: string;
}

export interface RunAcknowledgement {
  readonly at: Instant;
  readonly kind: AcknowledgementKind;
  readonly detail: Readonly<Record<string, string | number>>;
}

export interface RunState {
  readonly runId: string;
  readonly content: ContentRef;
  readonly kind: ChecklistKind;
  readonly generation: UnitGeneration;
  /** The sections the run covers. Undefined means every section. */
  readonly sectionIds?: readonly string[];
  readonly startedAt: Instant;
  readonly status: RunStatus;
  /** When the run was completed or abandoned. */
  readonly endedAt?: Instant;
  /** The stamp of the latest `run.resumed`. Steps completed before it may await re-verification. */
  readonly resumedHlc?: Hlc;
  readonly abandonedReason?: string;
  /** The cell check thresholds recorded by the event that ended the run. Absent while it is active. */
  readonly linearityThresholds?: LinearityThresholds;
  /** Keyed by step id. A step with no events has no entry and counts as pending. */
  readonly steps: Readonly<Record<string, StepState>>;
  readonly acknowledgements: readonly RunAcknowledgement[];
  readonly notes: readonly RunNote[];
  /** The latest applied event's instant. */
  readonly lastEventAt: Instant;
  /** The instant of the latest applied event that is no note and no acknowledgement. The idle gap runs from it (rule 8.1). */
  readonly lastWorkAt: Instant;
  /** That event's stamp. The device id inside it names the clock `lastWorkAt` was read from. */
  readonly lastWorkHlc: Hlc;
  /** The highest stamp among the run's events, applied or not. Commands must stamp later (engine.md 5.13). */
  readonly lastHlc: Hlc;
  /** Rule 4.13: the ids of the entries no other entry names, in canonical order, which the next entry names in `after`. */
  readonly heads: readonly string[];
  /** Rule 4.13: the ids entries name that this copy of the run does not hold, sorted. With any, it holds part of the run. */
  readonly missing: readonly string[];
  readonly anomalies: readonly FoldAnomaly[];
}
