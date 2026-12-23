/**
 * Content lookups the screens share: the definition and text a run started with, the step notes,
 * and the unit a number field records in. Every word comes from src/checklists.
 */
import {
  ADDED_FIELD_MARK,
  ADDED_FIELD_NOTE,
  ADDED_STEP_MARK,
  ALL_FIELDS_ADDED_NOTE,
  allFieldsAdded,
  isAddedField,
  STEP_NOTE_WORDS,
  getChecklist,
  getChecklistById,
  getChecklistNotes,
  getContentVersion,
  getTextPack,
  USED_SORB_ALERT,
} from "../checklists";
import type {
  ChecklistDefinition,
  ChecklistKind,
  ChecklistText,
  ContentRef,
  FieldDefinition,
  FieldRole,
  NumberField,
  StepDefinition,
  TextPack,
  UnitGeneration,
} from "../checklists/types";
import type { FieldInput, NumberUnit, PressureUnit, RecordedValue, RunState } from "../engine";
import type { ContentLookup } from "../storage";
import type { AddedStepView, FieldMarkView, StepNoteView } from "../ui";
import type { MessageSeverity } from "../engine/cells/messages";
import { LIST_NAMES } from "./words";

/** The text pack new runs use. "official" exists only once the owner authorizes it. */
export const TEXT_PACK_ID = "original" as const;

export function textPack(): TextPack {
  const pack = getTextPack(TEXT_PACK_ID);
  if (pack === undefined) throw new Error("The original text pack is missing");
  return pack;
}

export interface RunContent {
  readonly definition: ChecklistDefinition;
  readonly text: ChecklistText;
}

/** The content a run started with, or undefined when this app does not hold that version. */
export const contentFor: ContentLookup = (ref: ContentRef) => getContentVersion(ref);

/** True when a list this app does not hold is newer than its own: the app is behind, not the run. */
export function isNewerContent(ref: ContentRef): boolean {
  const current = getChecklistById(ref.checklistId);
  const text = getTextPack(ref.textPackId)?.checklists[ref.checklistId];
  return current === undefined || text === undefined || ref.structureVersion > current.structureVersion || ref.textVersion > text.textVersion;
}

/** The checklist and its text for a list the diver may start now. */
export function currentContent(kind: ChecklistKind, generation: UnitGeneration): RunContent {
  const definition = getChecklist(kind, generation);
  const text = textPack().checklists[definition.id];
  if (text === undefined) throw new Error(`No text for ${definition.id}`);
  return { definition, text };
}

/** Every step with its section, in official order. */
export function stepsOf(definition: ChecklistDefinition): readonly { readonly step: StepDefinition; readonly sectionId: string }[] {
  return definition.sections.flatMap((section) => section.steps.map((step) => ({ step, sectionId: section.id })));
}

export function findStep(definition: ChecklistDefinition, stepId: string): { readonly step: StepDefinition; readonly sectionId: string } | undefined {
  return stepsOf(definition).find((entry) => entry.step.id === stepId);
}

const FIXED_UNITS: Readonly<Record<Exclude<NumberField["quantity"], "pressure">, NumberUnit>> = {
  millivolts: "mV",
  volts: "V",
  percent: "%",
  minutes: "min",
};

const UNIT_NAMES: Readonly<Record<NumberUnit, string>> = {
  mV: "millivolts",
  V: "volts",
  "%": "percent",
  min: "minutes",
  bar: "bar",
  psi: "pounds per square inch",
};

/** The unit a number field records in. Pressure follows the diver's setting. */
export function fieldUnit(field: NumberField, pressureUnit: PressureUnit): NumberUnit {
  return field.quantity === "pressure" ? pressureUnit : FIXED_UNITS[field.quantity];
}

/**
 * The pressure unit of a run: the one its first recorded pressure is in, or, before there is one, of a
 * pressure typed in the step. So a run stays in one unit when the setting changes meanwhile, which
 * another device or another Barefoot app can do. A run with no pressure yet takes the setting.
 */
export function runPressureUnit(state: RunState, inputs: Readonly<Record<string, FieldInput>>, setting: PressureUnit): PressureUnit {
  const unitIn = (values: Readonly<Record<string, FieldInput | RecordedValue>>): PressureUnit | undefined => {
    for (const value of Object.values(values)) if (value.kind === "number" && value.raw.trim() !== "" && (value.unit === "bar" || value.unit === "psi")) return value.unit;
    return undefined;
  };
  const steps = Object.values(state.steps).filter((step) => step.completedAt !== undefined).sort((a, b) => ((a.completedAt ?? "") < (b.completedAt ?? "") ? -1 : 1));
  for (const step of steps) {
    const unit = unitIn(step.values);
    if (unit !== undefined) return unit;
  }
  return unitIn(inputs) ?? setting;
}

export function unitName(unit: NumberUnit): string {
  return UNIT_NAMES[unit];
}

/** The note view for a step, or undefined when the step has no note (no control is then shown). */
export function stepNote(checklistId: string, stepId: string): StepNoteView | undefined {
  const note = getChecklistNotes(checklistId)?.steps[stepId];
  if (note === undefined) return undefined;
  return {
    label: STEP_NOTE_WORDS.control,
    heading: STEP_NOTE_WORDS.heading,
    text: note.why,
    provenance: STEP_NOTE_WORDS.provenance,
    sourcesLabel: STEP_NOTE_WORDS.sources,
    newTabLabel: STEP_NOTE_WORDS.newTab,
    sources: note.sources.map((source) => ({ title: source.title, url: source.url, ...(source.where === undefined ? {} : { where: source.where }) })),
  };
}

/** The mark for a step this app added, with its origin note; undefined for a manufacturer step. */
export function addedMark(step: StepDefinition, text: ChecklistText): AddedStepView | undefined {
  if (step.origin !== "app") return undefined;
  const note = text.steps[step.id]?.originNote;
  return note === undefined ? { label: ADDED_STEP_MARK } : { label: ADDED_STEP_MARK, note };
}

/** The mark for the step with this id when this app added it; undefined for a manufacturer step or an id the content lacks. */
export function addedMarkFor(content: RunContent, stepId: string): AddedStepView | undefined {
  const located = findStep(content.definition, stepId);
  return located === undefined ? undefined : addedMark(located.step, content.text);
}

/**
 * The mark for a field this app added, in the content's words. Undefined for a manufacturer's
 * field, and for every field of a step whose fields are all added: that step shows
 * `allFieldsAddedNote` once instead. `explained` adds the content's note, shown on request; it is
 * used in one place only, the field as the diver types into it.
 */
export function fieldMark(step: StepDefinition, field: FieldDefinition, explained = false): FieldMarkView | undefined {
  if (!isAddedField(field) || allFieldsAdded(step)) return undefined;
  return explained ? { label: ADDED_FIELD_MARK, note: ADDED_FIELD_NOTE } : { label: ADDED_FIELD_MARK };
}

/** The content's one sentence for a step in which every field is added; undefined otherwise. */
export function allFieldsAddedNote(step: StepDefinition): string | undefined {
  return allFieldsAdded(step) ? ALL_FIELDS_ADDED_NOTE : undefined;
}

export function fieldLabel(text: ChecklistText, stepId: string, field: FieldDefinition): string {
  return text.steps[stepId]?.fields?.[field.id]?.label ?? field.id;
}

/** What the app calls this list, whichever version of it the run was made with. */
export function listTitle(text: ChecklistText): string {
  const kind = getChecklistById(text.checklistId)?.kind;
  return kind === undefined ? text.title : LIST_NAMES[kind];
}

/** The list's title, with the section title when the run covers one section (Post Dive). */
export function runTitle(text: ChecklistText, sectionIds: readonly string[] | undefined): string {
  const title = listTitle(text);
  if (sectionIds === undefined || sectionIds.length !== 1) return title;
  const section = text.sections[sectionIds[0] ?? ""];
  return section === undefined ? title : `${title}: ${section.title}`;
}

/** A run's title in its own list's words, or in today's when this app does not hold that list. */
export function titleOfRun(run: { readonly content?: RunContent; readonly state: Pick<RunState, "kind" | "generation" | "sectionIds"> }): string {
  return runTitle((run.content ?? currentContent(run.state.kind, run.state.generation)).text, run.state.sectionIds);
}

/** The option chosen in the step's field with this role, typed or recorded; undefined for none. */
function chosenOption(step: StepDefinition, values: Readonly<Record<string, RecordedValue | FieldInput | undefined>>, role: FieldRole): string | undefined {
  const field = step.fields.find((candidate) => candidate.role === role);
  const value = field === undefined ? undefined : values[field.id];
  return value?.kind === "choice" ? value.option : undefined;
}

/**
 * The content's alert for used granular absorbent, when the step's values record sorb and used
 * together (Assembly step 8, owner ruling of 20 December 2026); undefined otherwise. The words and
 * the severity are the content's (`USED_SORB_ALERT`). The alert records nothing and blocks nothing.
 * Pass only the fields a diver can see while typing, so a hidden field never raises it.
 */
export function usedSorbAlert(step: StepDefinition, values: Readonly<Record<string, RecordedValue | FieldInput | undefined>>): { readonly severity: MessageSeverity; readonly text: string } | undefined {
  return chosenOption(step, values, "scrubber-kind") === "sorb" && chosenOption(step, values, "scrubber-condition") === "used" ? USED_SORB_ALERT : undefined;
}
