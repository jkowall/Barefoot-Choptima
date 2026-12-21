import type { ChecklistText, FieldDefinition, StepDefinition } from "../../checklists/types";
import { fieldVisible, parseDecimal } from "../../engine";
import type { FieldInput, PressureUnit, RunState } from "../../engine";
import { InlineFlag, NumberField, SegmentedChoice, TagIcon, TextField, Toggle } from "../../ui";
import { allFieldsAddedNote, fieldLabel, fieldMark, fieldUnit, unitName } from "../content";
import { RUNNER } from "../words";
import { flagFor, liveRangeFlags } from "./values";

export interface StepFieldsProps {
  readonly step: StepDefinition;
  readonly text: ChecklistText;
  readonly state: RunState;
  readonly inputs: Readonly<Record<string, FieldInput>>;
  readonly pressureUnit: PressureUnit;
  readonly onChange: (fieldId: string, value: FieldInput) => void;
}

/** The fields of the step in focus that are visible now (engine.md 6.6), each as typed. */
export function visibleFields(step: StepDefinition, state: RunState, inputs: Readonly<Record<string, FieldInput>>): readonly FieldDefinition[] {
  return step.fields.filter((field) => fieldVisible(field, state, { stepId: step.id, values: inputs }));
}

export function StepFields({ step, text, state, inputs, pressureUnit, onChange }: StepFieldsProps) {
  const flags = liveRangeFlags(step, inputs);
  const allAdded = allFieldsAddedNote(step);
  return (
    <>
      {allAdded && <p className="bf-fields-note"><TagIcon />{allAdded}</p>}
      {visibleFields(step, state, inputs).map((field) => {
        const label = fieldLabel(text, step.id, field);
        const fieldText = text.steps[step.id]?.fields?.[field.id];
        const input = inputs[field.id];
        // The mark explains itself on request here, where the diver types the value, and nowhere else.
        const mark = fieldMark(step, field, true);
        const marked = mark === undefined ? {} : { mark };
        switch (field.kind) {
          case "number": {
            // A value typed keeps the unit it was typed in; an empty field takes the unit set now.
            const unit = input?.kind === "number" && input.raw !== "" ? input.unit : fieldUnit(field, pressureUnit);
            const raw = input?.kind === "number" ? input.raw : "";
            const unreadable = raw.trim() !== "" && !parseDecimal(raw.trim()).ok;
            const flag = flags.find((candidate) => candidate.fieldId === field.id);
            return (
              <NumberField
                {...marked}
                flag={unreadable ? <InlineFlag tone="alert">{RUNNER.invalidNumber}</InlineFlag> : flag ? flagFor(flag, unit) : undefined}
                hint={fieldText?.hint}
                key={field.id}
                label={label}
                name={field.id}
                onChange={(value) => onChange(field.id, { kind: "number", raw: value, unit })}
                required={field.required}
                unit={unit}
                unitName={unitName(unit)}
                value={raw}
              />
            );
          }
          case "choice":
            return (
              <SegmentedChoice
                {...marked}
                hint={fieldText?.hint}
                key={field.id}
                label={label}
                name={field.id}
                onChange={(option) => onChange(field.id, { kind: "choice", option })}
                options={field.options.map((option) => ({ value: option, label: fieldText?.options?.[option] ?? option }))}
                value={input?.kind === "choice" ? input.option : undefined}
              />
            );
          case "text":
            return (
              <TextField
                {...marked}
                hint={fieldText?.hint}
                key={field.id}
                label={label}
                maxLength={field.maxLength}
                name={field.id}
                onChange={(value) => onChange(field.id, { kind: "text", text: value })}
                required={field.required}
                value={input?.kind === "text" ? input.text : ""}
              />
            );
          case "toggle":
            return (
              <Toggle
                {...marked}
                checked={input?.kind === "toggle" ? input.on : false}
                description={fieldText?.hint}
                key={field.id}
                label={label}
                onChange={(on) => onChange(field.id, { kind: "toggle", on })}
              />
            );
        }
      })}
    </>
  );
}
