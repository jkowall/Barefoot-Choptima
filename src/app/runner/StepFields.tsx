import { type ReactNode, useId } from "react";
import type { ChecklistText, FieldDefinition, StepDefinition } from "../../checklists/types";
import { fieldVisible, parseDecimal } from "../../engine";
import type { FieldInput, PressureUnit, RunState } from "../../engine";
import { InlineFlag, NumberField, ReadingGroup, SegmentedChoice, TagIcon, TextField, Toggle } from "../../ui";
import { allFieldsAddedNote, fieldLabel, fieldMark, fieldUnit, unitName } from "../content";
import { RUNNER } from "../words";
import { analyzeGas } from "../../engine/gas";
import { GAS_SCOPE } from "../../engine/gasMessages";
import { GasNotices } from "./GasNotices";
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

/** A hint two or more readings of the step carry word for word, such as the expected range of the cells: shown once, above them. */
function sharedHint(step: StepDefinition, text: ChecklistText, fields: readonly FieldDefinition[]): string | undefined {
  const hints = fields.filter((field) => field.kind === "number").map((field) => text.steps[step.id]?.fields?.[field.id]?.hint);
  return hints.find((hint, index) => hint !== undefined && hints.indexOf(hint) !== index);
}

/** The fields in order, with the readings that follow each other together. */
function runsOf(fields: readonly FieldDefinition[]): readonly (readonly FieldDefinition[])[] {
  const runs: FieldDefinition[][] = [];
  for (const field of fields) {
    const last = runs.at(-1);
    if (field.kind === "number" && last?.[0]?.kind === "number") last.push(field);
    else runs.push([field]);
  }
  return runs;
}

export function StepFields({ step, text, state, inputs, pressureUnit, onChange }: StepFieldsProps) {
  const flags = liveRangeFlags(step, inputs);
  const allAdded = allFieldsAddedNote(step);
  const visible = visibleFields(step, state, inputs);
  const shared = sharedHint(step, text, visible);
  const sharedId = useId();
  const gases = analyzeGas(visible, inputs);
  const byCylinder = gases.length > 0 && gases.flatMap((group) => group.fields).length === visible.length;
  const render = (field: FieldDefinition, grouped: boolean, gasId?: string): ReactNode => {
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
        const unreadable = !gasId && raw.trim() !== "" && !parseDecimal(raw.trim()).ok;
        const flag = flags.find((candidate) => candidate.fieldId === field.id);
        return (
          <NumberField
            {...marked}
            flag={unreadable ? <InlineFlag tone="alert">{RUNNER.invalidNumber}</InlineFlag> : flag ? flagFor(flag, unit) : undefined}
            {...(gasId ? { hintedBy: gasId } : shared !== undefined && fieldText?.hint === shared ? { hintedBy: sharedId } : { hint: fieldText?.hint })}
            grouped={grouped}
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
  };
  return (
    <>
      {allAdded && <p className="bf-fields-note"><TagIcon />{allAdded}</p>}
      {shared && <p className="bf-field__hint bf-fields-hint" id={sharedId}>{shared}</p>}
      {byCylinder && <p className="bf-field__hint">{GAS_SCOPE}</p>}
      {byCylinder ? gases.map((group) => {
        const id = sharedId + "-" + group.cylinder;
        return (
          <div className="bf-gas-fields" key={group.cylinder}>
            <ReadingGroup count={group.fields.length}>
              {group.fields.map((field) => render(field, group.fields.length > 1, id))}
            </ReadingGroup>
            <GasNotices group={group} liveId={id} />
          </div>
        );
      }) : runsOf(visible).map((run) => (
        run[0]?.kind === "number"
          ? <ReadingGroup count={run.length} key={run[0].id}>{run.map((field) => render(field, run.length > 1))}</ReadingGroup>
          : run.map((field) => render(field, false))
      ))}
    </>
  );
}
