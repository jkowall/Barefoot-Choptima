import { useState } from "react";
import { addNote, DEFAULT_LINEARITY_THRESHOLDS, orderedSteps, rangeFlags, runLinearity, runOutcome } from "../../engine";
import type { LinearityThresholds } from "../../engine";
import { describeLinearityResult, formatPercent, SLOW_RESPONSE_NOTE } from "../../engine/cells/messages";
import { Button, Callout, ExternalIcon, NoteIcon, ReasonDialog, severityTone } from "../../ui";
import { addedMark, currentContent, fieldLabel, runTitle, stepsOf, type RunContent } from "../content";
import { formatDateTime, formatSpan, secondsBetween } from "../format";
import { navigate, useNow } from "../hooks";
import { DEFAULT_STALE_BUILD_SECONDS, issue, thresholds, useApp, type LoadedRun } from "../store";
import { suggestNext } from "../suggest";
import { commandErrorText, ERRORS, RUNNER, SUGGESTION_REASONS, SUMMARY, TODAY } from "../words";
import { Overview } from "./Overview";
import { displayValue, flagFor, recordedEntries } from "./values";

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
export function Summary({ run, content }: { readonly run: LoadedRun; readonly content: RunContent }) {
  const { settings, runs, busy } = useApp();
  const now = useNow();
  const [noting, setNoting] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const { definition, text } = content;
  const state = run.state;
  const outcome = runOutcome(definition, text, state);
  const title = runTitle(text, state.sectionIds);
  const views = orderedSteps(definition, state);
  const applying = new Set(views.map((view) => view.stepId));
  const steps = stepsOf(definition).filter(({ step }) => applying.has(step.id));
  const completed = views.filter((view) => view.status === "completed").length;
  const skipped = views.filter((view) => view.status === "skipped");
  const overridden = steps.filter(({ step }) => state.steps[step.id]?.timer?.override !== undefined);
  const withValues = steps.filter(({ step }) => state.steps[step.id]?.status === "completed" && Object.keys(state.steps[step.id]?.values ?? {}).length > 0);
  const flags = withValues.flatMap(({ step }) => {
    const values = state.steps[step.id]?.values ?? {};
    return rangeFlags(step, values).map((flag) => ({ step, flag, value: values[flag.fieldId] }));
  });
  const slow = withValues.flatMap(({ step }) =>
    step.fields.filter((field) => field.role === "cell-slow-response" && state.steps[step.id]?.values[field.id]?.kind === "toggle" && (state.steps[step.id]?.values[field.id] as { on: boolean }).on).map((field) => ({ step, field })),
  );
  const hasCellFields = stepsOf(definition).some(({ step }) => step.fields.some((field) => field.role === "cell-mv"));
  const current: LinearityThresholds = thresholds(settings);
  const report = hasCellFields ? describeLinearityResult(runLinearity(definition, state, current)) : undefined;
  const recorded = state.linearityThresholds;
  const ended = state.endedAt;
  const duration = ended === undefined ? undefined : secondsBetween(state.startedAt, Date.parse(ended));
  const suggestion = suggestNext(runs.map((candidate) => candidate.state), now, DEFAULT_STALE_BUILD_SECONDS);
  const generation = settings?.generation ?? state.generation;
  const suggestedText = currentContent(suggestion.primary.kind, generation).text;
  const stepName = (number: number | null, stepId: string) => `${number === null ? "" : `${String(number)}. `}${text.steps[stepId]?.action ?? stepId}`;

  const heading = state.status === "abandoned" ? SUMMARY.abandonedTitle(title) : outcome.kind === "completed-with-open-steps" ? SUMMARY.openStepsTitle(title) : SUMMARY.finishedTitle(title);

  return (
    <div className="bf-screen bf-summary">
      {error && <Callout announce title={ERRORS.commandTitle} tone="alert">{error}</Callout>}
      <header className="bf-summary__header">
        <h2>{heading}</h2>
        <dl className="bf-facts">
          {ended && <div><dt>{state.status === "abandoned" ? SUMMARY.abandonedAt : SUMMARY.finishedAt}</dt><dd><span className="bf-facts__value">{formatDateTime(ended)}</span></dd></div>}
          <div><dt>{SUMMARY.startedAt}</dt><dd><span className="bf-facts__value">{formatDateTime(state.startedAt)}</span></dd></div>
          {duration !== undefined && <div><dt>{SUMMARY.duration}</dt><dd><span className="bf-facts__value">{formatSpan(duration)}</span></dd></div>}
        </dl>
        {outcome.kind === "completed-with-open-steps" && <Callout title={SUMMARY.openSteps} tone="caution" />}
      </header>

      <dl className="bf-counts">
        <div><dt>{SUMMARY.completed}</dt><dd>{completed}</dd></div>
        <div><dt>{SUMMARY.skipped}</dt><dd>{skipped.length}</dd></div>
        <div><dt>{SUMMARY.overridden}</dt><dd>{overridden.length}</dd></div>
        <div><dt>{SUMMARY.flagged}</dt><dd>{flags.length}</dd></div>
      </dl>

      <section aria-labelledby="summary-flags" className="bf-panel">
        <h3 className="bf-panel__title" id="summary-flags">{SUMMARY.flagsTitle}</h3>
        {flags.length === 0 && slow.length === 0 ? <p className="bf-panel__empty">{SUMMARY.noFlags}</p> : (
          <ul className="bf-summary__list">
            {flags.map(({ step, flag, value }) => {
              const field = step.fields.find((candidate) => candidate.id === flag.fieldId);
              return (
                <li key={`${step.id}-${flag.fieldId}`}>
                  <p className="bf-summary__item-title">{stepName(step.officialNumber, step.id)}</p>
                  <p>{field ? fieldLabel(text, step.id, field) : flag.fieldId}: <span className="bf-reading">{value ? displayValue(field, value, text, step.id) : flag.raw}</span></p>
                  {flagFor(flag, value?.kind === "number" ? value.unit : "")}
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
          <Callout title={report.headline} tone={severityTone(report.severity)}>
            {report.summary.map((line) => <p key={line}>{line}</p>)}
          </Callout>
          {report.flags.map((flag) => (
            <Callout key={flag.headline + flag.detail} title={flag.headline} tone={severityTone(flag.severity)}>
              <p>{flag.detail}</p>
              <p className="bf-summary__causes-label">{SUMMARY.causes}</p>
              <ol className="bf-summary__causes">{flag.causes.map((cause) => <li key={cause}>{cause}</li>)}</ol>
              <p>{flag.action}</p>
            </Callout>
          ))}
          {report.notes.map((note) => <Callout key={note.text} title={note.text} tone={severityTone(note.severity)} />)}
          {recorded && (
            <>
              <h4 className="bf-summary__subhead">{SUMMARY.thresholdsTitle}</h4>
              <dl className="bf-facts">
                <ThresholdLine fallback={DEFAULT_LINEARITY_THRESHOLDS.betweenCells} label={SUMMARY.thresholdBetween} value={recorded.betweenCells} />
                <ThresholdLine fallback={DEFAULT_LINEARITY_THRESHOLDS.absolute} label={SUMMARY.thresholdAbsolute} value={recorded.absolute} />
              </dl>
            </>
          )}
        </section>
      )}

      <section aria-labelledby="summary-values" className="bf-panel">
        <h3 className="bf-panel__title" id="summary-values">{SUMMARY.valuesTitle}</h3>
        {withValues.length === 0 ? <p className="bf-panel__empty">{SUMMARY.noValues}</p> : (
          <ul className="bf-summary__list">
            {withValues.map(({ step }) => (
              <li key={step.id}>
                <p className="bf-summary__item-title">{stepName(step.officialNumber, step.id)}</p>
                <dl className="bf-recorded">
                  {recordedEntries(step, state.steps[step.id]?.values ?? {}, text).map((entry) => (
                    <div className="bf-recorded__item" key={entry.label}>
                      <dt>{entry.label}</dt>
                      <dd><span className="bf-recorded__value">{entry.value}</span>{entry.flag}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
        )}
      </section>

      {(skipped.length > 0 || overridden.length > 0) && (
        <section aria-labelledby="summary-skipped" className="bf-panel">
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
          {overridden.length > 0 && (
            <>
              <h4 className="bf-summary__subhead">{SUMMARY.overridesTitle}</h4>
              <ul className="bf-summary__list">
                {overridden.map(({ step }) => {
                  const timer = state.steps[step.id]?.timer;
                  return (
                    <li key={step.id}>
                      <p className="bf-summary__item-title">{stepName(step.officialNumber, step.id)}</p>
                      <p className="bf-summary__reason"><span>{SUMMARY.reason}</span>{timer?.override?.reason}</p>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>
      )}

      {(state.acknowledgements.length > 0 || state.notes.length > 0 || state.anomalies.length > 0) && (
        <section aria-labelledby="summary-record" className="bf-panel">
          {state.acknowledgements.length > 0 && (
            <>
              <h3 className="bf-panel__title" id="summary-record">{SUMMARY.acknowledgementsTitle}</h3>
              <ul className="bf-summary__list">
                {state.acknowledgements.map((item) => (
                  <li key={`${item.at}-${item.kind}`}>
                    <p className="bf-summary__item-title">{SUMMARY.acknowledgementKinds[item.kind]}, {formatDateTime(item.at)}</p>
                    <p className="bf-reading bf-summary__detail">{Object.entries(item.detail).map(([key, value]) => `${key}: ${String(value)}`).join(" · ")}</p>
                  </li>
                ))}
              </ul>
            </>
          )}
          {state.notes.length > 0 && (
            <>
              <h3 className="bf-panel__title">{SUMMARY.notesTitle}</h3>
              <ul className="bf-summary__list">
                {state.notes.map((note) => (
                  <li key={`${note.at}-${note.text}`}>
                    <p className="bf-summary__item-title">{formatDateTime(note.at)}{note.stepId ? `, ${stepName(stepsOf(definition).find(({ step }) => step.id === note.stepId)?.step.officialNumber ?? null, note.stepId)}` : ""}</p>
                    <p>{note.text}</p>
                  </li>
                ))}
              </ul>
            </>
          )}
          {state.anomalies.length > 0 && (
            <>
              <h3 className="bf-panel__title">{SUMMARY.anomaliesTitle}</h3>
              <ul className="bf-summary__list">
                {state.anomalies.map((anomaly) => <li key={anomaly.eventId}><Callout title={SUMMARY.anomalyWords[anomaly.reason]} tone="caution"><p className="bf-reading">{anomaly.eventId}</p></Callout></li>)}
              </ul>
            </>
          )}
        </section>
      )}

      <section aria-labelledby="summary-steps" className="bf-panel">
        <h3 className="bf-panel__title" id="summary-steps">{RUNNER.stepsLabel}</h3>
        <Overview content={content} stale={[]} state={state} />
      </section>

      <section aria-labelledby="summary-next" className="bf-panel">
        <h3 className="bf-panel__title" id="summary-next">{SUMMARY.next}</h3>
        <p className="bf-suggestion__list">{runTitle(suggestedText, suggestion.primary.sectionId === undefined ? undefined : [suggestion.primary.sectionId])}</p>
        <p className="bf-suggestion__reason">{SUGGESTION_REASONS[suggestion.reason]}</p>
        <a className="bf-lists__source" href={definition.source.url} rel="noopener noreferrer" target="_blank">
          <span>{SUMMARY.officialDocument}: {definition.source.title}, {definition.source.revision}</span>
          <ExternalIcon />
          <span className="bf-sr-only"> ({TODAY.opensNewTab})</span>
        </a>
        <div className="bf-suggestion__actions">
          <Button onClick={() => navigate("today")} size="large" variant="primary">{SUMMARY.backToday}</Button>
          <Button disabled={busy} icon={<NoteIcon />} onClick={() => setNoting(true)} variant="quiet">{RUNNER.addNote}</Button>
        </div>
      </section>

      <ReasonDialog
        confirmLabel={RUNNER.noteConfirm}
        description={RUNNER.noteDescription}
        label={RUNNER.noteLabel}
        onCancel={() => setNoting(false)}
        onConfirm={(value) => {
          setNoting(false);
          void issue((context) => addNote(definition, useApp.getState().runs.find((candidate) => candidate.runId === run.runId)?.state ?? state, { text: value }, context)).then((result) => {
            setError(result.ok ? undefined : "error" in result ? commandErrorText(result.error) : ERRORS.storageBody);
          });
        }}
        open={noting}
        required={false}
        title={RUNNER.noteTitle}
      />
    </div>
  );
}
