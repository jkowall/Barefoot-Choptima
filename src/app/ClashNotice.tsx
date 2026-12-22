import type { ReactNode } from "react";
import type { RunConflict, RunEvent } from "../engine";
import { formatPercent } from "../engine/cells/messages";
import { Callout } from "../ui";
import { acknowledgementText } from "./acknowledgements";
import { findStep } from "./content";
import { formatDateTime } from "./format";
import { recordedEntries } from "./runner/values";
import { standingOf } from "./standing";
import { HoldNotice } from "./SyncNotices";
import type { LoadedRun } from "./store";
import { CONFLICT, conflictText } from "./words";

type ClashRun = Pick<LoadedRun, "events" | "content" | "hold">;

function Row({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** The step in the list's words, or its id when this build does not hold the list. */
function stepName(run: ClashRun, stepId: string): string {
  const step = run.content === undefined ? undefined : findStep(run.content.definition, stepId)?.step;
  const action = run.content?.text.steps[stepId]?.action ?? stepId;
  return step === undefined || step.officialNumber === null ? action : `${String(step.officialNumber)}. ${action}`;
}

/** Each recorded value as typed, with its range flag. Without the list, the field's id stands for its label. */
function valueRows(run: ClashRun, event: Extract<RunEvent, { readonly type: "step.completed" }>): ReactNode {
  const step = run.content === undefined ? undefined : findStep(run.content.definition, event.stepId)?.step;
  if (run.content !== undefined && step !== undefined) {
    return recordedEntries(step, event.values, run.content.text).map((entry, index) => (
      <Row key={`${String(index)}-${entry.label}`} label={entry.label}><span className="bf-reading">{entry.value}</span>{entry.flag}</Row>
    ));
  }
  return Object.entries(event.values).map(([fieldId, value]) => (
    <Row key={fieldId} label={fieldId}>
      <span className="bf-reading">{value.kind === "number" ? `${value.raw}\u00a0${value.unit}` : value.kind === "choice" ? value.option : value.kind === "text" ? value.text : String(value.on)}</span>
    </Row>
  ));
}

function detailRows(run: ClashRun, event: RunEvent): ReactNode {
  switch (event.type) {
    case "step.completed":
      return (
        <>
          {valueRows(run, event)}
          {event.timer !== undefined && <Row label={CONFLICT.timer}>{CONFLICT.timerSpan(formatDateTime(event.timer.startedAt), formatDateTime(event.timer.endedAt))}</Row>}
          {event.timer?.override !== undefined && <Row label={CONFLICT.overrideReason}>{event.timer.override.reason}</Row>}
        </>
      );
    case "step.skipped":
      return <Row label={CONFLICT.reason}>{event.reason}</Row>;
    case "note.added":
      return <Row label={CONFLICT.note}>{event.text}</Row>;
    case "acknowledgement.recorded":
      return <Row label={CONFLICT.entries[event.type]}>{acknowledgementText(event)}</Row>;
    case "run.completed":
    case "run.abandoned":
      return (
        <>
          {event.type === "run.abandoned" && event.reason !== undefined && <Row label={CONFLICT.reason}>{event.reason}</Row>}
          {event.linearityThresholds !== undefined && (
            <Row label={CONFLICT.thresholds}>{CONFLICT.thresholdPair(formatPercent(event.linearityThresholds.betweenCells), formatPercent(event.linearityThresholds.absolute))}</Row>
          )}
        </>
      );
    default:
      return null;
  }
}

/** One entry as its device recorded it: what it was, whether the run holds it, its step, its time, and its values. */
function Entry({ run, event, mark }: { readonly run: ClashRun; readonly event: RunEvent; readonly mark: string }) {
  const stepId = "stepId" in event ? event.stepId : undefined;
  return (
    <dl className="bf-clash__entry">
      <Row label={CONFLICT.entry}>{CONFLICT.entries[event.type]}. <strong>{mark}</strong></Row>
      {stepId !== undefined && <Row label={CONFLICT.step}>{stepName(run, stepId)}</Row>}
      <Row label={CONFLICT.recordedAt}>{formatDateTime(event.at)}</Row>
      {detailRows(run, event)}
    </dl>
  );
}

/** The ids of the entries the fold did not apply. Each has its own line in the list. */
function setAside(run: ClashRun): ReadonlySet<string> {
  const standing = standingOf(run);
  return new Set(standing.kind === "clear" ? [] : standing.conflicts.filter((conflict) => conflict.kind === "anomaly" && conflict.reason !== "conflicting-id").map((conflict) => conflict.eventId));
}

/**
 * The entries a clash concerns: the event it names, then the one it is set against when that says
 * what the clash is. For a step completed on two devices that is the completion the named one
 * replaced, whose values nothing else on the screen shows; for a second end of the run, the end
 * that stands, whose thresholds or kind the second one does not share.
 */
function entriesOf(run: ClashRun, conflict: RunConflict): readonly { readonly event: RunEvent; readonly mark: string }[] {
  const event = run.events.find((candidate) => candidate.id === conflict.eventId);
  if (event === undefined) return [];
  if (conflict.kind === "anomaly" && conflict.reason === "conflicting-id") return [{ event, mark: CONFLICT.kept }];
  const aside = setAside(run);
  const before = run.events.filter((candidate) => candidate.hlc < event.hlc && !aside.has(candidate.id)).sort((a, b) => (a.hlc < b.hlc ? 1 : -1));
  if (conflict.kind === "anomaly") {
    const standing = isEnd(event) ? before.find(isEnd) : undefined;
    return [{ event, mark: CONFLICT.notApplied }, ...(standing === undefined ? [] : [{ event: standing, mark: CONFLICT.applied }])];
  }
  const replaced = event.type === "step.completed" && conflict.kind === "unseen"
    ? before.find((candidate) => candidate.type === "step.completed" && candidate.stepId === event.stepId && conflict.unseenIds.includes(candidate.id))
    : undefined;
  return [{ event, mark: aside.has(event.id) ? CONFLICT.notApplied : CONFLICT.applied }, ...(replaced === undefined ? [] : [{ event: replaced, mark: CONFLICT.replaced }])];
}

function isEnd(event: RunEvent): boolean {
  return event.type === "run.completed" || event.type === "run.abandoned";
}

/**
 * Rule 5.17: the caution for a run whose merged records clash, whose merged records could not be
 * checked, or whose records are incomplete, each in its own words. Violet, never red or green: it
 * says the records do not fit together, or that this build cannot tell, and what to do, then names
 * each clash with the entry it concerns: its step, its time, and its values, marked as applied or
 * not, because an entry the run does not hold is shown nowhere else. A run that this device may hold
 * only part of says that first (sync.md section 7.6). Nothing for a run whose records fit.
 */
export function ClashNotice({ run, inRunner = false }: { readonly run: ClashRun; readonly inRunner?: boolean }) {
  // What its own entries say, apart from what sync says of it.
  const standing = standingOf({ events: run.events, ...(run.content === undefined ? {} : { content: run.content }) });
  if (standing.kind === "clear") return <HoldNotice run={run} />;
  const [title, body] = standing.kind === "incomplete" ? [CONFLICT.incompleteTitle, inRunner ? CONFLICT.runnerIncomplete : CONFLICT.incomplete]
    : standing.kind === "unchecked" ? [CONFLICT.uncheckedTitle, CONFLICT.unchecked]
    : [CONFLICT.title, inRunner ? CONFLICT.runnerBody : CONFLICT.body];
  return (
    <>
    <HoldNotice run={run} />
    <Callout title={title} tone="caution">
      <p>{body}</p>
      {standing.conflicts.length === 0 && standing.kind !== "unchecked" && <p>{CONFLICT.openSteps}</p>}
      {standing.conflicts.length > 0 && (
        <>
          <p>{CONFLICT.listTitle}:</p>
          <ul className="bf-clash">
            {standing.conflicts.map((conflict) => (
              // One event can be listed for two reasons: an id two events share, and one of them set aside.
              <li key={`${conflict.eventId}-${conflict.kind}-${conflict.kind === "anomaly" ? conflict.reason : ""}`}>
                {/* The entry shown below says which one it is. Only one that is not here has nothing but its id. */}
                <p>{conflictText(conflict)}{entriesOf(run, conflict).length === 0 && <> <span className="bf-reading">{conflict.eventId}</span></>}</p>
                {"stepIds" in conflict && (
                  <dl className="bf-clash__entry"><Row label={CONFLICT.steps}>{conflict.stepIds.map((stepId) => <span key={stepId}>{stepName(run, stepId)}</span>)}</Row></dl>
                )}
                {entriesOf(run, conflict).map((entry) => <Entry event={entry.event} key={`${entry.event.id}-${entry.mark}`} mark={entry.mark} run={run} />)}
              </li>
            ))}
          </ul>
        </>
      )}
    </Callout>
    </>
  );
}
