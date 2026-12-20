import { useCallback, useEffect, useRef, useState } from "react";
import type { RunHeader } from "../../engine";
import { DIVER_NAME_MAX_LENGTH, UNIT_SERIAL_MAX_LENGTH } from "../../storage";
import { Callout, ChevronRightIcon, TextField } from "../../ui";
import { RUN_BUDDY_MAX_LENGTH, RUN_LOCATION_MAX_LENGTH } from "../limits";
import { writeRunHeader, type LoadedRun } from "../store";
import { ERRORS, RUN_DETAILS } from "../words";

/** How long typing pauses before the header is written. Leaving the group writes at once. */
const WRITE_AFTER_MS = 400;

const EMPTY: RunHeader = { diver: "", unitSerial: "", location: "", buddy: "" };

/**
 * The run's header in the runner, reached from the list of steps: diver, unit serial, location, and
 * buddy, each optional, prefilled from the record written when the run started. While the run is
 * active each change is written to the run's record, exactly as typed. Once the run is completed or
 * abandoned the fields are read only: a finished run's record does not change.
 */
export function RunDetails({ run }: { readonly run: LoadedRun }) {
  const editable = run.state.status === "active";
  const [header, setHeader] = useState<RunHeader>(run.header ?? EMPTY);
  const [failed, setFailed] = useState(false);
  const pending = useRef<RunHeader | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const runId = run.runId;

  const flush = useCallback(() => {
    if (timer.current !== undefined) clearTimeout(timer.current);
    timer.current = undefined;
    const next = pending.current;
    pending.current = undefined;
    if (next === undefined) return;
    void writeRunHeader(runId, next).then((error) => setFailed(error !== undefined));
  }, [runId]);

  // A pending edit is written when the group goes away, so leaving the list of steps loses nothing.
  useEffect(() => () => flush(), [flush]);

  const change = (key: keyof RunHeader) => (value: string) => {
    const next = { ...header, [key]: value };
    setHeader(next);
    pending.current = next;
    if (timer.current !== undefined) clearTimeout(timer.current);
    timer.current = setTimeout(flush, WRITE_AFTER_MS);
  };
  const edit = (key: keyof RunHeader) => (editable ? { onChange: change(key) } : {});

  return (
    <details className="bf-disclosure bf-run-details">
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
      </div>
    </details>
  );
}
