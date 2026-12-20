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
      }
    | { readonly type: "step.reopened"; readonly stepId: string; readonly reason?: string }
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
    | { readonly type: "run.resumed"; readonly gapSeconds: number }
    | { readonly type: "note.added"; readonly text: string; readonly stepId?: string }
    | { readonly type: "run.completed" }
    | { readonly type: "run.abandoned"; readonly reason?: string }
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
  /** Set while a timer is running and the step is not completed. */
  readonly timerStartedAt?: Instant;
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
  readonly reason: "duplicate-start" | "after-run-ended" | "before-run-started";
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
  /** Keyed by step id. A step with no events has no entry and counts as pending. */
  readonly steps: Readonly<Record<string, StepState>>;
  readonly acknowledgements: readonly RunAcknowledgement[];
  readonly notes: readonly RunNote[];
  /** The latest applied event's instant. Used for the idle-gap check. */
  readonly lastEventAt: Instant;
  readonly anomalies: readonly FoldAnomaly[];
}
