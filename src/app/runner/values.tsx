/**
 * Showing recorded values. A number is the stored string exactly as typed, with its unit after it;
 * nothing is rounded, padded, or converted (engine.md 6.1 and 6.3). Range flags come from the
 * engine's `rangeFlags`, and their words and severity from src/engine/rangeMessages.ts: the full
 * line beside a field or a recorded value, the short line in a row of the list of steps.
 */
import type { ChecklistText, FieldDefinition, StepDefinition } from "../../checklists/types";
import { analyzeGas } from "../../engine/gas";
import { describeGas } from "../../engine/gasMessages";
import { rangeFlags } from "../../engine";
import type { FieldInput, NumberUnit, RangeFlag, RecordedValue } from "../../engine";
import { describeRangeFlag } from "../../engine/rangeMessages";
import type { ReactNode } from "react";
import { AddedFieldMark, InlineFlag, severityTone, type RecordedValue as RecordedEntry } from "../../ui";
import { allFieldsAddedNote, fieldLabel, fieldMark } from "../content";
import { RUNNER } from "../words";

export function displayValue(field: FieldDefinition | undefined, value: RecordedValue, text: ChecklistText, stepId: string): string {
  switch (value.kind) {
    case "number":
      // A no-break space keeps a reading and its unit on one line. Display only: the stored raw
      // string is shown unchanged.
      return `${value.raw}\u00a0${value.unit}`;
    case "choice":
      return (field ? text.steps[stepId]?.fields?.[field.id]?.options?.[value.option] : undefined) ?? value.option;
    case "text":
      return value.text;
    case "toggle":
      return value.on ? RUNNER.marked : RUNNER.notMarked;
  }
}

/** The full flag line for a value outside its range, in the treatment its severity names. */
export function flagFor(flag: RangeFlag, unit: NumberUnit, id?: string) {
  const message = describeRangeFlag(flag, unit);
  return <InlineFlag id={id} tone={severityTone(message.severity)}>{message.full}</InlineFlag>;
}

/** The recorded values of a completion, in field order, each with its range flag. */
export function recordedEntries(step: StepDefinition, values: Readonly<Record<string, RecordedValue>>, text: ChecklistText): readonly RecordedEntry[] {
  const flags = rangeFlags(step, values);
  return step.fields.flatMap((field) => {
    const value = values[field.id];
    if (value === undefined) return [];
    const flag = value.kind === "number" ? flags.find((candidate) => candidate.fieldId === field.id) : undefined;
    const mark = fieldMark(step, field);
    return [{
      label: fieldLabel(text, step.id, field),
      value: displayValue(field, value, text, step.id),
      ...(mark === undefined ? {} : { mark }),
      ...(flag !== undefined && value.kind === "number" ? { flag: flagFor(flag, value.unit) } : {}),
    }];
  });
}

/** Range flags for what is typed now, before it is recorded. Only readable numbers are compared. */
export function liveRangeFlags(step: StepDefinition, inputs: Readonly<Record<string, FieldInput>>): readonly RangeFlag[] {
  const numbers: Record<string, RecordedValue> = {};
  for (const [fieldId, input] of Object.entries(inputs)) {
    if (input.kind === "number" && input.raw.trim() !== "") numbers[fieldId] = { kind: "number", raw: input.raw.trim(), unit: input.unit };
  }
  return rangeFlags(step, numbers);
}

/** The range flags of a completion, each after its field's label and a colon, for a row in the list of steps. */
export function rowFlags(step: StepDefinition, values: Readonly<Record<string, RecordedValue>>, text: ChecklistText) {
  const flags = rangeFlags(step, values);
  const messages = analyzeGas(step.fields, values).flatMap((group) => describeGas(group).messages);
  if (flags.length === 0 && messages.length === 0) return undefined;
  return (
    <>
      {messages.map((message) => (
        <InlineFlag key={message.title + message.risk} tone={severityTone(message.severity)}>{message.title}. {message.risk}</InlineFlag>
      ))}
      {flags.map((flag) => {
        const field = step.fields.find((candidate) => candidate.id === flag.fieldId);
        const value = values[flag.fieldId];
        if (value?.kind !== "number") return null;
        const message = describeRangeFlag(flag, value.unit);
        return (
          <InlineFlag key={flag.fieldId} tone={severityTone(message.severity)}>
            {`${field ? fieldLabel(text, step.id, field) : flag.fieldId}: ${message.short}`}
          </InlineFlag>
        );
      })}
    </>
  );
}

/**
 * A short line for an overview row: every recorded value, as typed, an added field marked beside
 * its label, and for a step whose fields are all added the content's one sentence after them.
 * Undefined when nothing was recorded.
 */
export function valuesLine(step: StepDefinition, values: Readonly<Record<string, RecordedValue>>, text: ChecklistText): ReactNode {
  const parts = step.fields.flatMap((field) => {
    const value = values[field.id];
    if (value === undefined) return [];
    const mark = fieldMark(step, field);
    return [(
      <span className="bf-values-line__item" key={field.id}>
        {fieldLabel(text, step.id, field)}
        {mark && <> <AddedFieldMark mark={mark} /></>}
        {" "}{displayValue(field, value, text, step.id)}
      </span>
    )];
  });
  if (parts.length === 0) return undefined;
  const note = allFieldsAddedNote(step);
  return (
    <>
      {parts.flatMap((part, index) => (index === 0 ? [part] : [<span aria-hidden="true" key={`sep-${String(index)}`}> · </span>, part]))}
      {note && <span className="bf-values-line__note"> {note}</span>}
    </>
  );
}
