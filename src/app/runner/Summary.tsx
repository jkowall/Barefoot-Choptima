import { useState } from "react";
import { addNote, DEFAULT_LINEARITY_THRESHOLDS, orderedSteps, rangeFlags, runLinearity, runOutcome, staleSteps, stepsToReverify, timerRanSeconds } from "../../engine";
import type { LinearityThresholds } from "../../engine";
import { describeLinearityResult, formatPercent, SLOW_RESPONSE_NOTE } from "../../engine/cells/messages";
import { AddedFieldMark, Button, Callout, TagIcon, ChevronRightIcon, ExternalIcon, formatDuration, NoteIcon, ReasonDialog, severityTone, Stage, StatusBadge } from "../../ui";
import { headerLines } from "../runHeader";
import { ManualName } from "../ManualName";
import { addedMark, addedMarkFor, allFieldsAddedNote, currentContent, fieldLabel, fieldMark, runTitle, stepsOf, usedSorbAlert, type RunContent } from "../content";
import { formatDateTime, formatSpan, secondsBetween } from "../format";
import { navigate, useNow } from "../hooks";
import { issueOn, thresholds, useApp, type LoadedRun } from "../store";
import { CellCheckReport } from "../cellCheck";
import { NOTE_MAX_LENGTH } from "../limits";
import { nextList } from "../startBasis";
import { standingOf } from "../standing";
import { ClashNotice } from "../ClashNotice";
import { HeldNotice } from "../SyncNotices";
import { acknowledgementText, acknowledgementTitle } from "../acknowledgements";
import { outcomeMessage, OutcomeCallout, type ScreenMessage } from "../outcome";
import { NAV, RUNNER, STAGE, SUGGESTION_REASONS, SUMMARY, TODAY } from "../words";
import { unitStill } from "../stills";
import { useUnitModel } from "../unitModel";
import { analyzeGas } from "../../engine/gas";
import { GasNotices } from "./GasNotices";
import { Overview } from "./Overview";
import { displayValue, flagFor } from "./values";

function ThresholdLine({ label, value, fallback }: { readonly label: string; readonly value: number; readonly fallback: number }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        <span className="bf-reading">{formatPercent(value)}</span>
        <span className="bf-summary__mark">{value === fallback ? SUMMARY.thresholdDefault : SUMMARY.thresholdDiffers(formatPercent(fallback))}</span>
      </dd>
    </div>
  );
}

/**
 * A finished list: when it finished and what was recorded, skipped, overridden, and flagged. No
 * verdict and no green summary: completion means every step was done or skipped, and the record
 * says which.
 */
export function Summary({ run, content, message }: {
  readonly run: LoadedRun;
  readonly content: RunContent;
  /** The runner's message about the action that ended the run, or was refused as it ended. */
  readonly message?: ScreenMessage | undefined;
}) {
  const { settings, runs, busy } = useApp();
  const now = useNow();
  const [noting, setNoting] = useState(false);
  const [error, setError] = useState<ScreenMessage | undefined>(undefined);
  const { definition, text } = content;
  const state = run.state;
  const model = useUnitModel(state.generation, settings?.rig);
  const outcome = runOutcome(definition, text, state);
  const title = runTitle(text, state.sectionIds);
  const views = orderedSteps(definition, state);
  const applying = new Set(views.map((view) => view.stepId));
  const steps = stepsOf(definition).filter(({ step }) => applying.has(step.id));
  const completed = views.filter((view) => view.status === "completed").length;
  const skipped = views.filter((view) => view.status === "skipped");
  const overridden = steps.filter(({ step }) => state.steps[step.id]?.timer?.override !== undefined);
  // Rule 7.6: a timer this log cannot time, with no early finish to list it under.
  const unmeasured = steps.filter(({ step }) => state.steps[step.id]?.timerUnmeasured === true && state.steps[step.id]?.timer?.override === undefined);
  const withValues = steps.filter(({ step }) => state.steps[step.id]?.status === "completed" && Object.keys(state.steps[step.id]?.values ?? {}).length > 0);
  const flags = withValues.flatMap(({ step }) => {
    const values = state.steps[step.id]?.values ?? {};
    return rangeFlags(step, values).map((flag) => ({ step, flag, value: values[flag.fieldId] }));
  });
  const gases = withValues.flatMap(({ step }) => analyzeGas(step.fields, state.steps[step.id]?.values ?? {}))
    .filter((group) => group.errors.length > 0 || group.caution);
  const slow = withValues.flatMap(({ step }) =>
    step.fields.filter((field) => field.role === "cell-slow-response" && state.steps[step.id]?.values[field.id]?.kind === "toggle" && (state.steps[step.id]?.values[field.id] as { on: boolean }).on).map((field) => ({ step, field })),
  );
  // The content's alert for used granular absorbent, on each completed step that recorded it.
  const sorb = withValues.flatMap(({ step }) => {
    const alert = usedSorbAlert(step, state.steps[step.id]?.values ?? {});
    return alert === undefined ? [] : [{ step, alert }];
  });
  const hasCellFields = stepsOf(definition).some(({ step }) => step.fields.some((field) => field.role === "cell-mv"));
  const current: LinearityThresholds = thresholds(settings);
  const report = hasCellFields ? describeLinearityResult(runLinearity(definition, state, current)) : undefined;
  const recorded = state.linearityThresholds;
  const ended = state.endedAt;
  const duration = ended === undefined ? undefined : secondsBetween(state.startedAt, Date.parse(ended));
  // Rule 5.17: a run whose records do not fit or could not be checked, this one included, counts as no
  // finished list, and its readings are not judged as one set.
  const standing = standingOf(run);
  // The next list for the unit in Settings, as Today suggests it.
  const suggestion = nextList({ runs, ...(settings === undefined ? {} : { settings }) }, now);
  const generation = settings?.generation ?? state.generation;
  const suggestedText = currentContent(suggestion.primary.kind, generation).text;
  const stepName = (number: number | null, stepId: string) => `${number === null ? "" : `${String(number)}. `}${text.steps[stepId]?.action ?? stepId}`;

  const heading =
    standing.kind === "conflict" ? SUMMARY.clashTitle(title)
    : standing.kind === "unchecked" ? SUMMARY.uncheckedTitle(title)
    : standing.kind === "incomplete" && outcome.kind !== "completed-with-open-steps" ? SUMMARY.incompleteTitle(title)
    : state.status === "abandoned" ? SUMMARY.abandonedTitle(title)
    : outcome.kind === "completed-with-open-steps" ? SUMMARY.openStepsTitle(title)
    : SUMMARY.finishedTitle(title);

  const officialLink = (
    <a className="bf-lists__source" href={definition.source.url} rel="noopener noreferrer" target="_blank">
      <span>{SUMMARY.officialDocument}: {definition.source.title}, {definition.source.revision}</span>
      <ExternalIcon />
      <span className="bf-sr-only"> ({TODAY.opensNewTab})</span>
    </a>
  );

  return (
    <>
      <Stage
        heading={heading}
        illustration={STAGE.illustration}
        model={model}
        picture={unitStill(state.generation, settings?.rig?.unit)}
        size="short"
        title={NAV.run}
        titleHidden
      />
      <div className="bf-screen bf-summary">
        <OutcomeCallout message={message} />
        <OutcomeCallout message={error} />
        <header className="bf-summary__header">
          <dl className="bf-facts">
            {ended && <div><dt>{state.status === "abandoned" ? SUMMARY.abandonedAt : SUMMARY.finishedAt}</dt><dd><span className="bf-facts__value">{formatDateTime(ended)}</span></dd></div>}
            <div><dt>{SUMMARY.startedAt}</dt><dd><span className="bf-facts__value">{formatDateTime(state.startedAt)}</span></dd></div>
            {duration !== undefined && <div><dt>{SUMMARY.duration}</dt><dd><span className="bf-facts__value">{formatSpan(duration)}</span></dd></div>}
            {headerLines(run.header).map((line) => <div key={line.key}><dt>{line.label}</dt><dd><span className={line.identifier ? "bf-facts__value" : "bf-facts__value bf-facts__value--text"}>{line.value}</span></dd></div>)}
          </dl>
          {officialLink}
          <ClashNotice run={run} />
          <HeldNotice id={run.runId} of="run" />
          {outcome.kind === "completed-with-open-steps" && <Callout title={SUMMARY.openSteps} tone="caution" />}
        </header>

        {standing.kind === "clear" && <dl className="bf-counts">
          <div><dt>{SUMMARY.completed}</dt><dd>{completed}</dd></div>
          <div><dt>{SUMMARY.skipped}</dt><dd>{skipped.length}</dd></div>
          <div><dt>{SUMMARY.overridden}</dt><dd>{overridden.length}</dd></div>
          <div><dt>{SUMMARY.flagged}</dt><dd>{flags.length}</dd></div>
        </dl>}

        <section aria-labelledby="summary-flags" className="bf-panel">
          <h3 className="bf-panel__title" id="summary-flags">{SUMMARY.flagsTitle}</h3>
          {standing.kind !== "clear" && <p>{SUMMARY.flagsUnresolved}</p>}
          {flags.length === 0 && slow.length === 0 && sorb.length === 0 && gases.length === 0 ? standing.kind === "clear" && <p className="bf-panel__empty">{SUMMARY.noFlags}</p> : (
            <ul className="bf-summary__list">
              {gases.map((group) => (
                <li key={group.cylinder}><GasNotices group={group} /></li>
              ))}
              {sorb.map(({ step, alert }) => (
                <li key={`${step.id}-sorb`}>
                  <p className="bf-summary__item-title">{stepName(step.officialNumber, step.id)}</p>
                  <Callout title={alert.text} tone={severityTone(alert.severity)} />
                </li>
              ))}
              {flags.map(({ step, flag, value }) => {
                const field = step.fields.find((candidate) => candidate.id === flag.fieldId);
                return (
                  <li key={`${step.id}-${flag.fieldId}`}>
                    <p className="bf-summary__item-title">{stepName(step.officialNumber, step.id)}</p>
                    <p>{field ? fieldLabel(text, step.id, field) : flag.fieldId}: <span className="bf-reading">{value ? displayValue(field, value, text, step.id) : flag.raw}</span></p>
                    {value?.kind === "number" && flagFor(flag, value.unit)}
                  </li>
                );
              })}
              {slow.map(({ step, field }) => (
                <li key={`${step.id}-${field.id}`}>
                  <p className="bf-summary__item-title">{stepName(step.officialNumber, step.id)}</p>
                  <p>{fieldLabel(text, step.id, field)}: {RUNNER.marked}</p>
                  <Callout title={SLOW_RESPONSE_NOTE.text} tone={severityTone(SLOW_RESPONSE_NOTE.severity)} />
                </li>
              ))}
            </ul>
          )}
        </section>

        {report && (
          <section aria-labelledby="summary-cells" className="bf-panel">
            <h3 className="bf-panel__title" id="summary-cells">{SUMMARY.cellCheckTitle}</h3>
            {standing.kind === "clear" ? <CellCheckReport report={report} /> : <p>{SUMMARY.cellCheckUnresolved}</p>}
            {standing.kind === "clear" && recorded && (
              <>
                <h4 className="bf-summary__subhead">{SUMMARY.thresholdsTitle}</h4>
                <dl className="bf-facts bf-facts--inline">
                  <ThresholdLine fallback={DEFAULT_LINEARITY_THRESHOLDS.betweenCells} label={SUMMARY.thresholdBetween} value={recorded.betweenCells} />
                  <ThresholdLine fallback={DEFAULT_LINEARITY_THRESHOLDS.absolute} label={SUMMARY.thresholdAbsolute} value={recorded.absolute} />
                </dl>
              </>
            )}
          </section>
        )}

        {(skipped.length > 0 || overridden.length > 0) && (
          <section aria-labelledby="summary-skipped" className="bf-panel">
            {skipped.length > 0 && (
              <>
                <h3 className="bf-panel__title" id="summary-skipped">{SUMMARY.skippedTitle}</h3>
                <ul className="bf-summary__list">
                  {skipped.map((view) => {
                    const added = stepsOf(definition).find(({ step }) => step.id === view.stepId);
                    const mark = added ? addedMark(added.step, text) : undefined;
                    return (
                      <li key={view.stepId}>
                        <p className="bf-summary__item-title">{stepName(view.officialNumber, view.stepId)}</p>
                        {mark && <p className="bf-summary__origin">{mark.label}. {mark.note}</p>}
                        <p className="bf-summary__reason"><span>{SUMMARY.reason}</span>{state.steps[view.stepId]?.skippedReason}</p>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
            {overridden.length > 0 && (
              <>
                <h3 className="bf-panel__title" id={skipped.length > 0 ? undefined : "summary-skipped"}>{SUMMARY.overridesTitle}</h3>
                <ul className="bf-summary__list">
                  {overridden.map(({ step }) => {
                    const stepState = state.steps[step.id];
                    const timer = stepState?.timer;
                    const ran = timerRanSeconds(stepState);
                    return (
                      <li key={step.id}>
                        <p className="bf-summary__item-title">{stepName(step.officialNumber, step.id)}</p>
                        {timer && ran !== undefined && <p className="bf-reading bf-summary__ran">{SUMMARY.ranOf(formatDuration(ran), formatDuration(timer.minimumSeconds))}</p>}
                        {timer && stepState.timerUnmeasured === true && <p className="bf-summary__ran">{SUMMARY.ranUnmeasured(formatDuration(timer.minimumSeconds))}</p>}
                        <p className="bf-summary__reason"><span>{SUMMARY.reason}</span>{timer?.override?.reason}</p>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </section>
        )}

        {unmeasured.length > 0 && (
          <section aria-labelledby="summary-unmeasured" className="bf-panel">
            <h3 className="bf-panel__title" id="summary-unmeasured">{SUMMARY.unmeasuredTitle}</h3>
            <ul className="bf-summary__list">
              {unmeasured.map(({ step }) => (
                <li key={step.id}>
                  <p className="bf-summary__item-title">{stepName(step.officialNumber, step.id)}</p>
                  <p className="bf-summary__ran">{SUMMARY.ranUnmeasured(formatDuration(state.steps[step.id]?.timer?.minimumSeconds ?? 0))}</p>
                </li>
              ))}
            </ul>
          </section>
        )}

        {state.acknowledgements.length > 0 && (
          <section aria-labelledby="summary-acknowledgements" className="bf-panel">
            <h3 className="bf-panel__title" id="summary-acknowledgements">{SUMMARY.acknowledgementsTitle}</h3>
            <ul className="bf-summary__list">
              {state.acknowledgements.map((item) => (
                <li key={`${item.at}-${item.kind}`}>
                  <p className="bf-summary__item-title">{acknowledgementTitle(item)}, {formatDateTime(item.at)}</p>
                  <p>{acknowledgementText(item)}</p>
                </li>
              ))}
            </ul>
          </section>
        )}
        {state.notes.length > 0 && (
          <section aria-labelledby="summary-notes" className="bf-panel">
            <h3 className="bf-panel__title" id="summary-notes">{SUMMARY.notesTitle}</h3>
            <ul className="bf-summary__list">
              {state.notes.map((note) => {
                const mark = note.stepId === undefined ? undefined : addedMarkFor(content, note.stepId);
                return (
                  <li key={`${note.at}-${note.text}`}>
                    <p className="bf-summary__item-title">{formatDateTime(note.at)}{note.stepId ? `, ${stepName(stepsOf(definition).find(({ step }) => step.id === note.stepId)?.step.officialNumber ?? null, note.stepId)}` : ""}</p>
                    {mark && <p className="bf-summary__origin">{mark.label}. {mark.note}</p>}
                    <p>{note.text}</p>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {state.anomalies.length > 0 && (
          <section aria-labelledby="summary-anomalies" className="bf-panel">
            <h3 className="bf-panel__title" id="summary-anomalies">{SUMMARY.anomaliesTitle}</h3>
            <ul className="bf-summary__list">
              {state.anomalies.map((anomaly) => <li key={anomaly.eventId}><Callout title={SUMMARY.anomalyWords[anomaly.reason]} tone="caution"><p className="bf-reading">{anomaly.eventId}</p></Callout></li>)}
            </ul>
          </section>
        )}

        <section aria-labelledby="summary-next" className="bf-panel bf-summary__next">
          <h3 className="bf-panel__title" id="summary-next">{SUMMARY.next}</h3>
          <p className="bf-suggestion__list">{runTitle(suggestedText, suggestion.primary.sectionId === undefined ? undefined : [suggestion.primary.sectionId])}</p>
          <ManualName kind={suggestion.primary.kind} />
          <p className="bf-suggestion__reason">{SUGGESTION_REASONS[suggestion.reason]}</p>
          <div className="bf-suggestion__actions">
            <Button onClick={() => navigate("today")} size="large" variant="primary">{SUMMARY.backToday}</Button>
            <Button disabled={busy} icon={<NoteIcon />} onClick={() => setNoting(true)} variant="quiet">{RUNNER.addNote}</Button>
          </div>
        </section>

        <section aria-labelledby="summary-record" className="bf-panel">
          <h3 className="bf-panel__title" id="summary-record">{SUMMARY.recordTitle}</h3>
          <h4 className="bf-summary__subhead">{SUMMARY.valuesTitle}</h4>
          {withValues.length === 0 ? <p className="bf-panel__empty">{SUMMARY.noValues}</p> : (
            <div className="bf-record">
              {withValues.map(({ step }) => {
                const values = state.steps[step.id]?.values ?? {};
                const outside = new Set(rangeFlags(step, values).map((flag) => flag.fieldId));
                return (
                  <section aria-label={stepName(step.officialNumber, step.id)} className="bf-record__step" key={step.id}>
                    <p className="bf-record__title">{stepName(step.officialNumber, step.id)}</p>
                    {allFieldsAddedNote(step) && <p className="bf-fields-note"><TagIcon />{allFieldsAddedNote(step)}</p>}
                    <dl className="bf-record__values">
                      {step.fields.flatMap((field) => {
                        const value = values[field.id];
                        if (value === undefined) return [];
                        const mark = fieldMark(step, field);
                        return [
                          <div className="bf-record__row" key={field.id}>
                            <dt>{fieldLabel(text, step.id, field)}{mark && <> <AddedFieldMark mark={mark} /></>}</dt>
                            <dd>
                              <span className="bf-record__value">{displayValue(field, value, text, step.id)}</span>
                              {outside.has(field.id) && <StatusBadge tone="alert">{SUMMARY.outOfRange}</StatusBadge>}
                            </dd>
                          </div>,
                        ];
                      })}
                    </dl>
                  </section>
                );
              })}
            </div>
          )}
          <details className="bf-disclosure">
            <summary className="bf-disclosure__summary">
              <ChevronRightIcon className="bf-icon bf-disclosure__chevron" />
              <span>{SUMMARY.stepsDisclosure(views.length)}</span>
            </summary>
            <div className="bf-disclosure__body">
              <Overview content={content} recheck={stepsToReverify(definition, state)} stale={staleSteps(definition, text, state)} state={state} />
            </div>
          </details>
        </section>

        <ReasonDialog
          confirmLabel={RUNNER.noteConfirm}
          description={RUNNER.noteDescription}
          label={RUNNER.noteLabel}
          maxLength={NOTE_MAX_LENGTH}
          onCancel={() => setNoting(false)}
          onConfirm={(value) => {
            setNoting(false);
            // A note says nothing of the run's steps, so it goes on the run as it is now.
            void issueOn(useApp.getState().runs.find((candidate) => candidate.runId === run.runId) ?? run, (context, current) => addNote(definition, current, { text: value }, context)).then((result) => {
              setError(outcomeMessage(result));
            });
          }}
          open={noting}
          required={false}
          title={RUNNER.noteTitle}
        />
      </div>
    </>
  );
}
