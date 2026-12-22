import { useState } from "react";
import { suggestManufactureMonth } from "../../engine";
import type { CellRecord } from "../../engine";
import { parseCalendarDate, parseYearMonth } from "../../engine/cells/dates";
import { describeDateCodeSuggestion } from "../../engine/cells/messages";
import { Button, Callout, InlineFlag, severityTone, Stage, TextField } from "../../ui";
import { localCalendarDate } from "../format";
import { useNow } from "../hooks";
import { CELL_SERIAL_MAX_LENGTH, CELL_TYPE_MAX_LENGTH, NOTE_MAX_LENGTH } from "../limits";
import { cellStill } from "../stills";
import { saveCellRecord, useApp } from "../store";
import { cellOutcomeMessage, OutcomeCallout, type ScreenMessage } from "../outcome";
import { CELL_FORM, STAGE } from "../words";
import type { CellFields } from "../../storage";

/** Checks of what is typed. Every date is checked by the engine's own parsers, so 2026-02-30 is refused. */
export function cellFormProblems(input: { serial: string; month: string; label: string; unpackaged: string }) {
  const month = input.month.trim();
  const label = input.label.trim();
  const unpackaged = input.unpackaged.trim();
  return {
    serial: input.serial.trim() === "",
    month: month !== "" && parseYearMonth(month) === undefined,
    label: label !== "" && parseYearMonth(label) === undefined && parseCalendarDate(label) === undefined,
    unpackaged: unpackaged !== "" && parseCalendarDate(unpackaged) === undefined,
  };
}

/** The record fields from what is typed: trimmed, and a date left empty is left out. */
export function cellFields(input: { serial: string; sensorType: string; month: string; label: string; unpackaged: string; notes: string }): CellFields {
  const month = input.month.trim();
  const label = input.label.trim();
  const unpackaged = input.unpackaged.trim();
  return {
    serial: input.serial.trim(),
    sensorType: input.sensorType.trim(),
    notes: input.notes.trim(),
    ...(month === "" ? {} : { manufactureMonth: month }),
    // Stored as the label prints it: a month stays a month, a full date stays a full date.
    ...(label === "" ? {} : { doNotUseAfter: label }),
    ...(unpackaged === "" ? {} : { unpackagedOn: unpackaged }),
  };
}

/**
 * Add a cell, or edit one's details. The serial is required; every date is optional and checked as
 * typed. When the serial carries a date code and no month is entered, the suggested month is shown
 * for the diver to confirm against the label; it is never filled in on its own.
 */
export function CellForm({ record, onDone }: { readonly record?: CellRecord; readonly onDone: (cellId?: string) => void }) {
  const [serial, setSerial] = useState(record?.serial ?? "");
  const [sensorType, setSensorType] = useState(record?.sensorType ?? "");
  const [month, setMonth] = useState(record?.manufactureMonth ?? "");
  const [label, setLabel] = useState(record?.doNotUseAfter ?? "");
  const [unpackaged, setUnpackaged] = useState(record?.unpackagedOn ?? "");
  const [notes, setNotes] = useState(record?.notes ?? "");
  // The version the form opened with: a change made since, in another tab or by an import, is kept.
  const [base] = useState(record);
  const [tried, setTried] = useState(false);
  const [message, setMessage] = useState<ScreenMessage | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const generation = useApp((state) => state.settings?.generation);
  const title = record === undefined ? CELL_FORM.addTitle : CELL_FORM.editTitle;

  const now = useNow(60_000);
  const problems = cellFormProblems({ serial, month, label, unpackaged });
  const suggestion = month.trim() === "" ? suggestManufactureMonth(serial.trim(), localCalendarDate(now)) : undefined;
  const suggestionNote = suggestion === undefined ? undefined : describeDateCodeSuggestion(suggestion);

  const save = async () => {
    setTried(true);
    if (problems.serial || problems.month || problems.label || problems.unpackaged) return;
    setSaving(true);
    const outcome = await saveCellRecord(cellFields({ serial, sensorType, month, label, unpackaged, notes }), base);
    setSaving(false);
    setMessage(cellOutcomeMessage(outcome));
    if (outcome.ok) onDone(outcome.cellId);
  };

  return (
    <>
      <Stage note={CELL_FORM.intro} picture={generation === undefined ? undefined : cellStill(generation)} illustration={STAGE.illustration} size="band" title={title} />
      <div className="bf-screen">
        <form
          aria-label={title}
          className="bf-cell-form__fields"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <TextField error={tried && problems.serial ? <InlineFlag tone="caution">{CELL_FORM.serialRequired}</InlineFlag> : undefined} errorTone="caution" hint={CELL_FORM.serialHint} label={CELL_FORM.serialLabel} maxLength={CELL_SERIAL_MAX_LENGTH} name="cell-serial" onChange={setSerial} required value={serial} />
          <TextField hint={CELL_FORM.typeHint} label={CELL_FORM.typeLabel} maxLength={CELL_TYPE_MAX_LENGTH} name="cell-type" onChange={setSensorType} value={sensorType} />
          <div className="bf-cell-form__month">
            <TextField error={tried && problems.month ? <InlineFlag tone="caution">{CELL_FORM.monthInvalid}</InlineFlag> : undefined} errorTone="caution" hint={CELL_FORM.monthHint} label={CELL_FORM.monthLabel} maxLength={7} name="cell-month" onChange={setMonth} placeholder="YYYY-MM" value={month} />
            {suggestion !== undefined && suggestionNote !== undefined && (
              <Callout
                actions={<Button onClick={() => setMonth(suggestion)} type="button" variant="secondary">{CELL_FORM.suggestionButton(suggestion)}</Button>}
                title={suggestionNote.text}
                tone={severityTone(suggestionNote.severity)}
              />
            )}
          </div>
          <TextField error={tried && problems.label ? <InlineFlag tone="caution">{CELL_FORM.labelInvalid}</InlineFlag> : undefined} errorTone="caution" hint={CELL_FORM.labelHint} label={CELL_FORM.labelLabel} maxLength={10} name="cell-label-date" onChange={setLabel} placeholder="YYYY-MM or YYYY-MM-DD" value={label} />
          <TextField error={tried && problems.unpackaged ? <InlineFlag tone="caution">{CELL_FORM.dateInvalid}</InlineFlag> : undefined} errorTone="caution" hint={CELL_FORM.unpackagedHint} label={CELL_FORM.unpackagedLabel} maxLength={10} name="cell-unpackaged" onChange={setUnpackaged} placeholder="YYYY-MM-DD" value={unpackaged} />
          <TextField label={CELL_FORM.notesLabel} maxLength={NOTE_MAX_LENGTH} multiline name="cell-notes" onChange={setNotes} value={notes} />
          <OutcomeCallout message={message} />
          <div className="bf-cell-form__actions">
            <Button onClick={() => onDone(record?.id)} type="button" variant="secondary">{CELL_FORM.cancel}</Button>
            <Button disabled={saving} type="submit" variant="primary">{CELL_FORM.save}</Button>
          </div>
        </form>
      </div>
    </>
  );
}
