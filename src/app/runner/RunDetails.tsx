import { useCallback, useEffect, useRef, useState } from "react";
import { usableSurfacePressure } from "../../engine";
import type { RunHeader } from "../../engine";
import { SURFACE_PRESSURE_NOTE, SURFACE_PRESSURE_UNUSABLE } from "../../engine/cells/driftMessages";
import { DIVER_NAME_MAX_LENGTH, SURFACE_PRESSURE_MAX_LENGTH, UNIT_SERIAL_MAX_LENGTH } from "../../storage";
import { Callout, ChevronRightIcon, InlineFlag, NumberField, severityTone, TextField } from "../../ui";
import { RUN_BUDDY_MAX_LENGTH, RUN_LOCATION_MAX_LENGTH } from "../limits";
import { writeRunHeader, type LoadedRun } from "../store";
import { ERRORS, RUN_DETAILS } from "../words";

/** How long typing pauses before the header is written. Leaving a field, or the group, writes at once. */
const WRITE_AFTER_MS = 400;

const EMPTY: RunHeader = { diver: "", unitSerial: "", location: "", buddy: "" };

/**
 * The run's header in the runner, reached from the list of steps: diver, unit serial, location,
 * buddy, and surface pressure, each optional, prefilled from the record written when the run started. While the run is
 * active each change is written to the run's record, exactly as typed. Once the run is completed or
 * abandoned the fields are read only: a finished run's record does not change.
 */
export function RunDetails({ run, readOnly = false, onRefused }: {
  readonly run: LoadedRun;
  /** For a run that cannot go on: its details are shown and take no typing. */
  readonly readOnly?: boolean;
  /** When the run ended, or its records came not to fit together, before what was typed here was written. */
  readonly onRefused?: (why: "ended" | "unresolved") => void;
}) {
  const editable = run.state.status === "active" && !readOnly;
  // Only the fields typed here are held and written; the others show the run's latest record, so a
  // change made in another tab is shown here and never written back over.
  const [edits, setEdits] = useState<Partial<RunHeader>>({});
  const [failed, setFailed] = useState(false);
  const pending = useRef<Partial<RunHeader>>({});
  // Fields whose latest write failed. They stay pending and the warning stays until they are saved.
  const unsaved = useRef(new Set<keyof RunHeader>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const runId = run.runId;
  const refused = useRef(onRefused);
  useEffect(() => { refused.current = onRefused; });
  const header: RunHeader = { ...(run.header ?? EMPTY), ...edits };
  const pressure = header.surfacePressure ?? "";

  const flush = useCallback(() => {
    if (timer.current !== undefined) clearTimeout(timer.current);
    timer.current = undefined;
    const next = pending.current;
    pending.current = {};
    if (Object.keys(next).length === 0) return;
    const keys = Object.keys(next) as (keyof RunHeader)[];
    void writeRunHeader(runId, next).then((error) => {
      if (error === "ended" || error === "unresolved") {
        setEdits({});
        refused.current?.(error);
        return;
      }
      if (error !== undefined) {
        // Kept for the next write (a later change or closing the group), where newer typing wins.
        pending.current = { ...next, ...pending.current };
        for (const key of keys) unsaved.current.add(key);
        setFailed(true);
        return;
      }
      for (const key of keys) unsaved.current.delete(key);
      setFailed(unsaved.current.size > 0);
      // Once written, a field shows the record again, unless it was typed in since.
      setEdits((current) => {
        const kept = { ...current };
        for (const key of keys) if (kept[key] === next[key]) delete kept[key];
        return kept;
      });
    });
  }, [runId]);

  // A pending edit is written when the group goes away, so leaving the list of steps loses nothing.
  useEffect(() => () => flush(), [flush]);

  const change = (key: keyof RunHeader) => (value: string) => {
    setEdits((current) => ({ ...current, [key]: value }));
    pending.current = { ...pending.current, [key]: value };
    if (timer.current !== undefined) clearTimeout(timer.current);
    timer.current = setTimeout(flush, WRITE_AFTER_MS);
  };
  const edit = (key: keyof RunHeader) => (editable ? { onChange: change(key) } : {});

  return (
    <details className="bf-disclosure bf-run-details" onBlur={flush}>
      <summary className="bf-disclosure__summary">
        <ChevronRightIcon className="bf-icon bf-disclosure__chevron" />
        <span>{RUN_DETAILS.title}</span>
      </summary>
      <div className="bf-disclosure__body bf-run-details__fields">
        {failed && <Callout announce title={ERRORS.notSavedTitle} tone="alert">{ERRORS.notSavedBody}</Callout>}
        <TextField label={RUN_DETAILS.diver} maxLength={DIVER_NAME_MAX_LENGTH} name="run-diver" value={header.diver} {...edit("diver")} />
        <TextField label={RUN_DETAILS.unitSerial} maxLength={UNIT_SERIAL_MAX_LENGTH} name="run-unit-serial" value={header.unitSerial} {...edit("unitSerial")} />
        <TextField hint={RUN_DETAILS.optionalHint} label={RUN_DETAILS.location} maxLength={RUN_LOCATION_MAX_LENGTH} name="run-location" value={header.location} {...edit("location")} />
        <TextField hint={RUN_DETAILS.optionalHint} label={RUN_DETAILS.buddy} maxLength={RUN_BUDDY_MAX_LENGTH} name="run-buddy" value={header.buddy} {...edit("buddy")} />
        <NumberField
          flag={pressure !== "" && usableSurfacePressure(pressure) === undefined ? <InlineFlag tone={severityTone(SURFACE_PRESSURE_UNUSABLE.severity)}>{SURFACE_PRESSURE_UNUSABLE.text}</InlineFlag> : undefined}
          flagTone="caution"
          hint={SURFACE_PRESSURE_NOTE.text}
          label={RUN_DETAILS.surfacePressure}
          maxLength={SURFACE_PRESSURE_MAX_LENGTH}
          name="run-surface-pressure"
          unit="mbar"
          unitName="millibar"
          value={pressure}
          {...edit("surfacePressure")}
        />
      </div>
    </details>
  );
}
