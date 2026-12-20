/**
 * Showing recorded values. A number is the stored string exactly as typed, with its unit after it;
 * nothing is rounded, padded, or converted (engine.md 6.1 and 6.3). Range flags come from the
 * engine's `rangeFlags`; the flag's words name the content's own range and its origin.
 */
import type { ChecklistText, FieldDefinition, StepDefinition } from "../../checklists/types";
import { rangeFlags } from "../../engine";
import type { FieldInput, RangeFlag, RecordedValue } from "../../engine";
import { InlineFlag, type RecordedValue as RecordedEntry } from "../../ui";
import { fieldLabel } from "../content";
import { rangeFlagText, RUNNER } from "../words";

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

export function flagFor(flag: RangeFlag, unit: string, id?: string) {
  return <InlineFlag id={id} tone="alert">{rangeFlagText(flag.direction, flag.range, unit)}</InlineFlag>;
}

/** The recorded values of a completion, in field order, each with its range flag. */
export function recordedEntries(step: StepDefinition, values: Readonly<Record<string, RecordedValue>>, text: ChecklistText): readonly RecordedEntry[] {
  const flags = rangeFlags(step, values);
  return step.fields.flatMap((field) => {
    const value = values[field.id];
    if (value === undefined) return [];
    const flag = flags.find((candidate) => candidate.fieldId === field.id);
    const unit = value.kind === "number" ? value.unit : "";
    return [{ label: fieldLabel(text, step.id, field), value: displayValue(field, value, text, step.id), ...(flag ? { flag: flagFor(flag, unit) } : {}) }];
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

/** The range flags of a completion, each naming its field, for an overview row. */
export function rowFlags(step: StepDefinition, values: Readonly<Record<string, RecordedValue>>, text: ChecklistText) {
  const flags = rangeFlags(step, values);
  if (flags.length === 0) return undefined;
  return (
    <>
      {flags.map((flag) => {
        const field = step.fields.find((candidate) => candidate.id === flag.fieldId);
        const value = values[flag.fieldId];
        return (
          <InlineFlag key={flag.fieldId} tone="alert">
            {`${field ? fieldLabel(text, step.id, field) : flag.fieldId}: ${rangeFlagText(flag.direction, flag.range, value?.kind === "number" ? value.unit : "")}`}
          </InlineFlag>
        );
      })}
    </>
  );
}

/** A short line for an overview row: every recorded value, as typed. */
export function valuesLine(step: StepDefinition, values: Readonly<Record<string, RecordedValue>>, text: ChecklistText): string {
  return step.fields
    .flatMap((field) => {
      const value = values[field.id];
      return value === undefined ? [] : [`${fieldLabel(text, step.id, field)} ${displayValue(field, value, text, step.id)}`];
    })
    .join(" · ");
}
