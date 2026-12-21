/**
 * Checklist content contracts.
 *
 * Content has two layers that a run depends on. The structure layer (this file's *Definition
 * types) holds what a step records and enforces: stable ids, the manufacturer's step number,
 * fields, expected ranges, and timer minimums. The text layer (the *Text types) holds the words,
 * in a text pack. A run records the version of both layers it was run against, so history never
 * changes when content does. Step notes (the *Note types) are a third layer that explains and
 * that no run depends on.
 *
 * Pure data. Nothing here imports React, storage, or the engine.
 */

/** O2ptima CM hardware generation. Content is selected by it and never mixed. */
export type UnitGeneration = "gen1" | "gen2";

export type ChecklistKind = "assembly" | "survival" | "preflight" | "postDive";

/** Oxygen sensor positions: 1 and 2 are shared, 3C feeds the controller only, 3H the HUD only. */
export type CellPosition = "1" | "2" | "3C" | "3H";

/** The gas a cell reading was taken in. */
export type ReadingGas = "air" | "oxygen";

/** The manufacturer document a checklist tracks. The app links to it from every list. */
export interface SourceDocument {
  readonly title: string;
  /** Revision as the manufacturer prints it, for example "August 2024". */
  readonly revision: string;
  readonly url: string;
}

/** True when the named choice field, earlier in the same checklist, holds the given option. */
export interface Condition {
  readonly stepId: string;
  readonly fieldId: string;
  readonly equals: string;
}

/** What a number measures. Pressure is entered in the diver's unit (bar or psi); the rest are fixed. */
export type Quantity = "millivolts" | "volts" | "percent" | "pressure" | "minutes";

/**
 * What a field means to the rest of the app. Cell tracking, the consumables ledger, and the Today
 * screen find values by role, never by step id, so content can be renumbered safely.
 */
export type FieldRole =
  | "oxygen-o2-percent"
  | "diluent-o2-percent"
  | "diluent-he-percent"
  | "bailout2-o2-percent"
  | "bailout2-he-percent"
  | "cell-mv"
  | "cell-slow-response"
  | "battery-external-volts"
  | "battery-internal-volts"
  | "scrubber-kind"
  | "scrubber-sorb-type"
  | "scrubber-condition"
  | "scrubber-minutes-used"
  | "oxygen-cylinder-pressure"
  | "leakdown-start-pressure"
  | "leakdown-end-pressure"
  | "oxygen-pressure-remaining"
  | "dive-time-minutes";

/**
 * A range the entered value is compared with. A value outside it raises a flag and is still
 * recorded exactly as typed: ranges never block a step and never alter a value.
 */
export interface ExpectedRange {
  readonly min?: number;
  readonly max?: number;
  /**
   * Who states this range on the governing checklist. The words of a flag follow this field and
   * `appliedFromAssembly` (src/engine/rangeMessages.ts), so it has to be true of the list and
   * reading the field belongs to.
   *
   * "manufacturer": the governing checklist itself prints this range for this reading. Among the
   * four official lists, only Assembly prints ranges (for cells 1, 2, and 3C in air and oxygen,
   * and for the external battery).
   *
   * "app": the governing checklist prints no range for this reading, and this project applies one.
   * When `appliedFromAssembly` is true, the range is printed on the manufacturer's Assembly
   * checklist for that reading and applied to another list (Survival) by this app. When absent,
   * no official list prints a range for this reading (cell 3H).
   */
  readonly origin: "manufacturer" | "app";
  /**
   * True when `origin` is "app" because the governing list (Survival) prints no range, and this
   * app applies the range printed for the same reading on the manufacturer's Assembly checklist.
   */
  readonly appliedFromAssembly?: boolean;
  /**
   * Applicability or measurement condition stated beside the range on the Assembly checklist,
   * for example "for Analytical Industries cells" or "while the solenoid fires at Assembly step 5".
   */
  readonly condition?: string;
}

interface FieldBase {
  /** Unique within its step. Stable: never reused for a different meaning. */
  readonly id: string;
  readonly role?: FieldRole;
  /** A visible required field must hold a value before its step can be completed. */
  readonly required: boolean;
  /** When set, the field is shown, and required, only while the condition holds. */
  readonly visibleWhen?: Condition;
  /**
   * "app": a field this project added, because the official item has no blank for this value.
   * Absent or "manufacturer": the official item has a blank for it. The same meaning as on a
   * step. An added field is marked wherever it is shown, with the words of `ADDED_FIELD_MARK`,
   * or, when every field of its step is added, with `ALL_FIELDS_ADDED_NOTE` for the step.
   */
  readonly origin?: "manufacturer" | "app";
}

/** Which cell position, in which gas, a field belongs to. Required for the two cell roles. */
export interface CellBinding {
  readonly position: CellPosition;
  readonly gas: ReadingGas;
}

export interface NumberField extends FieldBase {
  readonly kind: "number";
  readonly quantity: Quantity;
  /** Not supported for pressure, which has no fixed unit. */
  readonly expected?: ExpectedRange;
  readonly cell?: CellBinding;
}

export interface ChoiceField extends FieldBase {
  readonly kind: "choice";
  /** Option ids. Labels live in the text pack. */
  readonly options: readonly string[];
}

export interface TextField extends FieldBase {
  readonly kind: "text";
  readonly maxLength: number;
}

/** An observation the diver can mark, such as a cell that was slow to respond. */
export interface ToggleField extends FieldBase {
  readonly kind: "toggle";
  readonly cell?: CellBinding;
}

export type FieldDefinition = NumberField | ChoiceField | TextField | ToggleField;

/** A timed step. Ending before the minimum needs an override that is written to the run log. */
export interface TimerDefinition {
  /** The minimum duration the official checklist states, in seconds. */
  readonly minimumSeconds: number;
}

export interface StepDefinition {
  /** Unique within its checklist. Stable across content versions; never reused for another action. */
  readonly id: string;
  /** The step number printed in the official list, or null where the official list is unnumbered. */
  readonly officialNumber: number | null;
  readonly fields: readonly FieldDefinition[];
  readonly timer?: TimerDefinition;
  /**
   * Shown for re-verification when a run resumes after a long gap. This is an app design choice,
   * not a manufacturer rule.
   */
  readonly reverifyOnResume: boolean;
  /**
   * Narrows `reverifyOnResume`: the step is re-verified only while the named later step applies and
   * is still pending. For a state that a later step ends on purpose, such as an oxygen flush that
   * matters only until the oxygen readings are recorded.
   */
  readonly reverifyUntil?: string;
  /**
   * Narrows `reverifyOnResume` the other way: after an idle gap the step is never confirmed. It
   * stays listed until it is reopened and done again, or completed again after the latest resume,
   * because what it recorded (cell readings, a calibration check) shows only what held when it was
   * done (documentation/engine.md, rules 8.4 and 8.5). A step with a timer is always treated so;
   * this flag is for a step without one. Sits only on a marked step.
   */
  readonly reverifyRequiresRedo?: boolean;
  /** When set, the step applies only while the condition holds; otherwise it is not required. */
  readonly appliesWhen?: Condition;
  /**
   * "app": a step this project added, because the official list for this generation has no such
   * item. Absent or "manufacturer": the official list has it. An added step carries no official
   * number, is marked as added wherever it is shown, and exists only by the owner's decision.
   */
  readonly origin?: "manufacturer" | "app";
}

/** A pause point. Sections never reorder or renumber the official steps. */
export interface SectionDefinition {
  readonly id: string;
  /** "manufacturer": a grouping the official list has. "app": a pause point this project added. */
  readonly origin: "manufacturer" | "app";
  readonly steps: readonly StepDefinition[];
}

export interface ChecklistDefinition {
  /** `${kind}.${generation}`, for example "assembly.gen2". */
  readonly id: string;
  readonly kind: ChecklistKind;
  readonly generation: UnitGeneration;
  /** Increases with any change to this checklist's structure or values. */
  readonly structureVersion: number;
  readonly source: SourceDocument;
  readonly sections: readonly SectionDefinition[];
  /**
   * Step ids, in checklist order, of steps that are done as one sequence: each depends on a fresh
   * result of the one before (documentation/engine.md, rule 8.7). Reopening any step of it but the
   * last names every other step of it in one `step.reopened` event: a completed or skipped one
   * returns to pending, and a pending one loses a running timer and what was typed for it. A step
   * of it cannot be completed while an earlier one applies and is pending. Reopening the last step
   * reopens only that step. Assembly: oxygen flush, calibration, cells in oxygen.
   */
  readonly redoSequence?: readonly string[];
  /**
   * True when redoing the `redoSequence` undoes what the list did after it, so a reopening of any
   * step of the sequence but the last also names, in the same one `step.reopened` event
   * (documentation/engine.md, rule 8.7), the steps after the sequence's last step in checklist
   * order: every one that applies and is completed or skipped, which returns to pending, and every
   * one that is pending, which loses a running timer and what was typed for it. A completed or
   * skipped later step that does not apply is left as it is. Reopening the last step of the
   * sequence, or a step outside it, is unaffected. Only valid with a `redoSequence`. Assembly: calibration needs the
   * canister set up with the calibration caps (step 13), which step 17 has fastened to the
   * counterlungs, so calibrating again takes the assembled unit apart.
   */
  readonly redoReopensLaterSteps?: boolean;
}

/** "original": this project's wording. "official": the manufacturer's text, only once authorized. */
export type TextPackId = "original" | "official";

export interface FieldText {
  readonly label: string;
  /** Labels for a choice field's options, keyed by option id. */
  readonly options?: Readonly<Record<string, string>>;
  /** Supporting text, for example the expected range and what it applies to. */
  readonly hint?: string;
}

export interface StepWording {
  /** The action, as one short imperative sentence. */
  readonly action: string;
  /** What to look for, values, and cautions. */
  readonly detail?: string;
}

export interface StepText extends StepWording {
  readonly fields?: Readonly<Record<string, FieldText>>;
  /** Alternative wording; the first variant whose condition holds replaces action and detail. */
  readonly variants?: readonly (StepWording & { readonly when: Condition })[];
  /**
   * What the diver confirms, or does again, when this step is re-verified after an idle gap: the
   * state to check now, in this pack's words. Required for a step marked `reverifyOnResume`.
   */
  readonly reverify?: string;
  /** A short name for the step's timer, for the timer display and notifications. Required for a timed step. */
  readonly timerLabel?: string;
  /**
   * For a step this project added: where it comes from, in one sentence, in this pack's words.
   * Required when the step's `origin` is "app".
   */
  readonly originNote?: string;
}

export interface ChecklistText {
  readonly checklistId: string;
  /** Increases with any change to this checklist's wording in this pack. */
  readonly textVersion: number;
  readonly title: string;
  /** One line on when the list is run. */
  readonly purpose: string;
  readonly sections: Readonly<Record<string, { readonly title: string }>>;
  readonly steps: Readonly<Record<string, StepText>>;
  /** Standing reminders the official list carries outside its steps, in this pack's words. */
  readonly reminders: readonly string[];
}

export interface TextPack {
  readonly id: TextPackId;
  readonly checklists: Readonly<Record<string, ChecklistText>>;
}

/** The content a run was started against. Stored with the run and never changed afterwards. */
export interface ContentRef {
  readonly checklistId: string;
  readonly structureVersion: number;
  readonly textPackId: TextPackId;
  readonly textVersion: number;
}

/**
 * Step notes: why a step matters. A third layer, outside every text pack, because a note is this
 * project's explanation and never the manufacturer's text, whichever pack supplies the step
 * wording. Notes are shown on request, are never needed to complete a step, and are not part of
 * what a run records, so a `ContentRef` does not name them.
 */

/** Where a claim in a note can be checked. */
export interface NoteSource {
  /** The document as it is cited, with its revision where it has one. */
  readonly title: string;
  readonly url: string;
  /** The section, page, or figure that carries the claim. */
  readonly where?: string;
}

export interface StepNote {
  /**
   * What the step protects against and how the mechanism works, in at most three short sentences.
   * Never how to perform the step, and never a value the cited sources do not state.
   */
  readonly why: string;
  /** At least one. A reason with no public source is not written. */
  readonly sources: readonly NoteSource[];
}

export interface ChecklistNotes {
  readonly checklistId: string;
  /** Increases with any change to this checklist's notes. */
  readonly notesVersion: number;
  /** Keyed by step id. A step with no sourced reason has no entry and shows no note. */
  readonly steps: Readonly<Record<string, StepNote>>;
}

/**
 * The words around a note. One set for every checklist and every text pack, because they are this
 * project's statement about its own notes. A screen takes them from here and never writes its own.
 */
export interface StepNoteWords {
  /** The control that opens a note. */
  readonly control: string;
  /** The heading over an open note. */
  readonly heading: string;
  /** Says a note is this app's explanation and not the manufacturer's text, and where the procedure is. */
  readonly provenance: string;
  /** The label over the list of sources. */
  readonly sources: string;
  /** Read out after each source link, which opens in a new tab. */
  readonly newTab: string;
}
