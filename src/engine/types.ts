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
        /**
         * Rule 7.6: the stamp of the `timer.started` whose start `timer` records, set with it. It
         * names the start exactly, and the device whose clock gave it, where the instant alone can
         * match starts on two devices. Absent on events of version 0.1.0.
         */
        readonly timerStartedHlc?: Hlc;
        /**
         * Rule 5.17: what the step's conditions read when it was completed (rule 5.10): for each step
         * its wording, fields, or place in the list depends on, the stamp of its latest change
         * (`changedHlc`) in the state the command checked, by step id, one never changed left out.
         * A merged copy can then tell a completion made under another answer. Present only on a
         * step with such a dependency. Absent on events of version 0.1.0.
         */
        readonly dependedOn?: Readonly<Record<string, Hlc>>;
        /**
         * Rules 4.13 and 5.16: on a step a reset can reach (the content's `redoSequence`, and the
         * steps after it when `redoReopensLaterSteps` is set), the ids of the resets of this step
         * that the state held when the command was checked against it (`StepState.resetIds`),
         * sorted, and empty for none. The fold applies the event only while this set is exactly
         * the set of resets of the step it has applied before the event, so an entry made on a
         * device that had not seen a reset is not applied after it, and one whose device held a
         * reset this copy does not hold yet waits for it. Absent on any other step, and on every
         * event of version 0.1.0: one without it applies while every reset of its step applied
         * before it was made on its own device, which held them all.
         */
        readonly knownResets?: readonly string[];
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
    /** `knownResets`: rule 4.13, as on `step.completed`. */
    | { readonly type: "step.skipped"; readonly stepId: string; readonly reason: string; readonly knownResets?: readonly string[] }
    | {
        readonly type: "step.reverified";
        readonly stepId: string;
        /** `knownResets`: rule 4.13, as on `step.completed`. */
        readonly knownResets?: readonly string[];
        /**
         * Rule 5.17: the stamp of the completion this confirms, the step's `completedHlc` in the
         * state the command checked. A confirmation is of the values its device showed; on a merged
         * copy whose latest completion of the step is another one, it confirmed something else.
         * Absent on events of version 0.1.0.
         */
        readonly confirmedHlc?: Hlc;
      }
    /** `knownResets`: rule 4.13, as on `step.completed`. */
    | { readonly type: "timer.started"; readonly stepId: string; readonly knownResets?: readonly string[] }
    | { readonly type: "timer.cancelled"; readonly stepId: string }
    | {
        readonly type: "acknowledgement.recorded";
        readonly kind: AcknowledgementKind;
        /** What was acknowledged, for the record: ids, dates, ages, thresholds. */
        readonly detail: Readonly<Record<string, string | number>>;
      }
    | {
        readonly type: "run.resumed";
        readonly gapSeconds: number;
        /**
         * Rules 8.3 and 5.17: the steps this return left awaiting re-verification in the state the
         * command checked (`stepsToReverify`), an empty list included, so a merged copy can tell
         * when work this device had not received takes a recheck off the list. Absent on events of
         * version 0.1.0.
         */
        readonly awaitingRecheck?: readonly string[];
      }
    | { readonly type: "note.added"; readonly text: string; readonly stepId?: string }
    | {
        readonly type: "run.completed";
        readonly linearityThresholds?: LinearityThresholds;
        /**
         * Rules 5.8 and 5.17: what this end closed. For every step that applied, the stamp of the
         * completion or skip that stood in the state the command checked (`changedHlc`), by step id,
         * so a merged copy can tell an end made without having seen a step done again from one that
         * had. Absent on events of version 0.1.0.
         */
        readonly closedSteps?: Readonly<Record<string, Hlc>>;
      }
    | { readonly type: "run.abandoned"; readonly reason?: string; readonly linearityThresholds?: LinearityThresholds }
  );

export type RunEventType = RunEvent["type"];

/** The mutable part of a run. Last write wins by `updated`; the device id inside the stamp breaks ties. */
export interface RunRecord {
  /** The run id. */
  readonly id: string;
  readonly header: RunHeader;
  readonly updated: Hlc;
  /** Tombstone. A deleted run stays in storage so the deletion can sync. */
  readonly deleted: boolean;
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
   * gave the record's start and its end: it does not hold the `timer.started` the completion names,
   * or another device made that start. The time between the two is then no measurement.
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
  /**
   * Rule 4.13: the ids of the resets that have named this step, as their own step or in
   * `alsoReopened`, sorted. A reset is a `step.reopened` that carries `alsoReopened` (rule 8.7).
   * Only applied events count, and the list never shrinks. Absent while it is empty.
   */
  readonly resetIds?: readonly string[];
}

/**
 * An event the fold did not apply, and why. Shown to the diver; never silently dropped. Rule 4.13
 * gives three reasons: `reset-not-seen`, its device had not seen a reset of its step that this copy
 * applied before it; `reset-missing`, its device held a reset of its step that this copy has not
 * applied before it (not received yet, or held back); `reset-unknown`, it does not say which resets
 * its device held, as no event of version 0.1.0 does, and another device's reset has named its step.
 */
export interface FoldAnomaly {
  readonly eventId: string;
  readonly reason: "duplicate-start" | "after-run-ended" | "before-run-started" | "conflicting-id" | "reset-not-seen" | "reset-missing" | "reset-unknown";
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
  /** The latest applied event's instant. Used for the idle-gap check. */
  readonly lastEventAt: Instant;
  /** The highest stamp among the run's events, applied or not. Commands must stamp later (engine.md 5.13). */
  readonly lastHlc: Hlc;
  readonly anomalies: readonly FoldAnomaly[];
}
