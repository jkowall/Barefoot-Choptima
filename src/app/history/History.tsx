import { useState, type ReactNode } from "react";
import { activity, compareInstants, orderedSteps, progress, runLinearity, staleSteps, stepsToReverify, timerRanSeconds } from "../../engine";
import type { StatsRun } from "../../engine";
import { describeLinearityResult } from "../../engine/cells/messages";
import { AddedFieldMark, AlertIcon, Button, Callout, CautionIcon, TagIcon, ChevronLeftIcon, ChevronRightIcon, ConfirmDialog, DeleteIcon, DocumentIcon, EmptyState, ExternalIcon, formatDuration, severityTone, Stage, UnofficialNotice } from "../../ui";
import { acknowledgementText, acknowledgementTitle } from "../acknowledgements";
import { CellCheckReport } from "../cellCheck";
import { ManualName } from "../ManualName";
import { addedMark, addedMarkFor, allFieldsAddedNote, isNewerContent, stepsOf, titleOfRun, usedSorbAlert, type RunContent } from "../content";
import { formatClock, formatDateTime, formatDay, formatSpan, localCalendarDate, secondsBetween } from "../format";
import { useNow } from "../hooks";
import { headerLines } from "../runHeader";
import { analyzeGas } from "../../engine/gas";
import { GasNotices } from "../runner/GasNotices";
import { recordedEntries } from "../runner/values";
import { cellFlagCount } from "../stats";
import { isUnresolved, standingOf } from "../standing";
import { HeldNotice } from "../SyncNotices";
import { useSyncs } from "../sync";
import { unitStill } from "../stills";
import { useUnitModel } from "../unitModel";
import { deleteRun, selectSheet, showUnitReport, thresholds, useApp, type LoadedRun } from "../store";
import { canPrint } from "../../platform/print";
import { ERRORS, GENERATION_SHORT, HISTORY, NAV, REPORT, RUNNER, SHEET, STAGE, SUMMARY, SYNC, TODAY, UNHELD } from "../words";
import { runStatus } from "./status";
import { ClashNotice } from "../ClashNotice";
import { UnitReport } from "../report/UnitReport";

/**
 * History: every run on this device by day, newest first, and a run's build sheet. Which run is open is
 * kept in app state, never in the address. The sheet is a record of what was entered, never a
 * certificate: it carries the line that says so.
 */
export function History() {
  const runs = useApp((state) => state.runs);
  const currentSheetRunId = useApp((state) => state.currentSheetRunId);
  const showingUnitReport = useApp((state) => state.showingUnitReport);
  const open = currentSheetRunId === undefined ? undefined : runs.find((run) => run.runId === currentSheetRunId);
  if (open !== undefined) return <BuildSheet run={open} />;
  if (showingUnitReport === true) return <UnitReport />;
  return <RunList runs={runs} />;
}

interface RunCountsView {
  readonly skipped: number;
  readonly overrides: number;
  readonly flags: number;
}

/** The counts for one run: from the engine's activity counts, and the flags its own cell check raised. */
function countsOf(run: LoadedRun, current: ReturnType<typeof thresholds>): RunCountsView | undefined {
  if (run.content === undefined) return undefined;
  const stats: StatsRun = { definition: run.content.definition, state: run.state };
  const counts = activity([stats]).runs[0];
  if (counts === undefined) return undefined;
  return { skipped: counts.skippedSteps, overrides: counts.timersFinishedEarly, flags: counts.valuesOutOfRange + cellFlagCount(stats, current) };
}

/** Runs grouped by the local day they started on, newest first. */
function byDay(runs: readonly LoadedRun[]): readonly { readonly day: string; readonly runs: readonly LoadedRun[] }[] {
  const days = new Map<string, LoadedRun[]>();
  for (const run of [...runs].sort((a, b) => compareInstants(b.state.startedAt, a.state.startedAt) || (a.runId < b.runId ? 1 : -1))) {
    const ms = Date.parse(run.state.startedAt);
    const day = Number.isNaN(ms) ? run.state.startedAt : localCalendarDate(ms);
    days.set(day, [...(days.get(day) ?? []), run]);
  }
  return [...days].map(([day, dayRuns]) => ({ day, runs: dayRuns }));
}

function RunList({ runs }: { readonly runs: readonly LoadedRun[] }) {
  const settings = useApp((state) => state.settings);
  const now = useNow(60_000);
  const cellCount = useApp((state) => state.cells.length);
  const model = useUnitModel(settings?.generation, settings?.rig);
  const today = localCalendarDate(now);
  const report = <Button icon={<DocumentIcon />} onClick={() => showUnitReport(true)} variant="secondary">{REPORT.open}</Button>;
  if (runs.length === 0) {
    return (
      <>
        <Stage
          {...(cellCount > 0 ? { actions: report } : {})}
          illustration={STAGE.illustration}
          model={model}
          picture={settings?.generation === undefined ? undefined : unitStill(settings.generation, settings.rig?.unit)}
          size="short"
          title={NAV.history}
        />
        <div className="bf-screen"><EmptyState icon={<DocumentIcon />} title={HISTORY.emptyTitle}>{HISTORY.empty}</EmptyState></div>
      </>
    );
  }
  return (
    <>
      <Stage
        actions={report}
        note={HISTORY.note}
        size="band"
        title={NAV.history}
      />
      <div className="bf-screen bf-history">
        {byDay(runs).map(({ day, runs: dayRuns }) => (
          <section aria-labelledby={`history-${day}`} key={day}>
            <h2 className="bf-history__day" id={`history-${day}`}>{day === today ? HISTORY.today : formatDay(dayRuns[0]?.state.startedAt ?? day, now)}</h2>
            <ul className="bf-rows">
              {dayRuns.map((run) => <li key={run.runId}><RunRow run={run} /></li>)}
            </ul>
          </section>
        ))}
        <p className="bf-panel__note">{HISTORY.openNote}</p>
      </div>
    </>
  );
}

/** One run: when it started, what it was, how it ended, and only the counts that are not zero. */
function RunRow({ run }: { readonly run: LoadedRun }) {
  const settings = useApp((state) => state.settings);
  const counts = countsOf(run, thresholds(settings));
  const status = runStatus(run);
  const header = headerLines(run.header);
  const place = run.state.status === "active" && run.content !== undefined && status.tone === "neutral" ? progress(run.content.definition, run.state) : undefined;
  const notes = isUnresolved(run) ? [HISTORY.countsUnresolved] : counts === undefined ? [isNewerContent(run.state.content) ? HISTORY.newerVersion : HISTORY.olderVersion] : [
    ...(place === undefined ? [] : [HISTORY.place(place.completed + place.skipped, place.completed + place.skipped + place.pending)]),
    ...(counts.skipped === 0 ? [] : [HISTORY.skipped(counts.skipped)]),
    ...(counts.overrides === 0 ? [] : [HISTORY.overrides(counts.overrides)]),
  ];
  const tone = status.tone === "caution" || (counts !== undefined && !isUnresolved(run) && counts.skipped + counts.overrides > 0) ? "caution" : run.state.status === "active" ? "active" : "neutral";
  return (
    <button className="bf-row bf-history__run" onClick={() => selectSheet(run.runId)} type="button">
      <span className="bf-history__when"><span className="bf-sr-only">{SHEET.started} </span>{formatClock(run.state.startedAt)}</span>
      <span className="bf-history__body">
        <span className="bf-history__title">{titleOfRun(run)}</span>
        <span className="bf-history__status" data-tone={tone}>
          {tone === "caution" && <CautionIcon />}
          {[status.label, ...notes].join(", ")}
        </span>
        {counts !== undefined && !isUnresolved(run) && counts.flags > 0 && <span className="bf-history__status" data-tone="alert"><AlertIcon />{HISTORY.flags(counts.flags)}</span>}
        {(header.length > 0 || run.state.generation !== settings?.generation) && (
          <span className="bf-history__details">
            {run.state.generation !== settings?.generation && <span>{GENERATION_SHORT[run.state.generation]}</span>}
            {header.map((line) => <span key={line.key}><span className="bf-history__details-label">{line.label}</span> {line.value}</span>)}
          </span>
        )}
      </span>
      <ChevronRightIcon className="bf-icon bf-row__chevron" />
    </button>
  );
}

/** One fact on the sheet. `text` marks free text the diver typed (a name, a place), set as text rather than as a reading. */
function Fact({ label, children, text = false }: { readonly label: string; readonly children: ReactNode; readonly text?: boolean }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd><span className={text ? "bf-facts__value bf-facts__value--text" : "bf-facts__value"}>{children}</span></dd>
    </div>
  );
}

/** A run as a build sheet: header, every step with what was recorded, then notes, acknowledgements, and anomalies. */
function BuildSheet({ run }: { readonly run: LoadedRun }) {
  const [confirming, setConfirming] = useState(false);
  const syncs = useSyncs();
  const [failed, setFailed] = useState(false);
  const { state } = run;
  const ended = state.endedAt;
  const duration = ended === undefined ? undefined : secondsBetween(state.startedAt, Date.parse(ended));

  return (
    <>
      <Stage
        actions={run.content !== undefined && canPrint() ? <Button icon={<DocumentIcon />} onClick={() => window.print()} variant="secondary">{SHEET.print}</Button> : undefined}
        back={<Button icon={<ChevronLeftIcon />} onClick={() => selectSheet(undefined)} variant="secondary">{SHEET.back}</Button>}
        size="band"
        title={SHEET.title}
      />
      <div className="bf-screen bf-sheet">
        {failed && <Callout announce title={ERRORS.notSavedTitle} tone="alert">{ERRORS.notSavedBody}</Callout>}
        <header className="bf-sheet__header">
          <p className="bf-sheet__kicker">{SHEET.title}</p>
          <h2 className="bf-sheet__title">{titleOfRun(run)}</h2>
          <ManualName kind={state.kind} />
          <p className="bf-sheet__record-line">{SHEET.recordLine}</p>
          <UnofficialNotice variant="compact" />
          <dl className="bf-facts bf-facts--rows bf-sheet__facts">
            {headerLines(run.header).map((line) => <Fact key={line.key} label={line.label} text={!line.identifier}>{line.value}</Fact>)}
            <Fact label={SHEET.generation}>{GENERATION_SHORT[state.generation]}</Fact>
            <Fact label={SHEET.status}>{runStatus(run).label}</Fact>
            <Fact label={SHEET.started}>{formatDateTime(state.startedAt)}</Fact>
            {ended !== undefined && <Fact label={SHEET.ended}>{formatDateTime(ended)}</Fact>}
            {duration !== undefined && <Fact label={SHEET.duration}>{formatSpan(duration)}</Fact>}
            {state.status === "abandoned" && state.abandonedReason !== undefined && <Fact label={SHEET.abandonedReason}>{state.abandonedReason}</Fact>}
            <Fact label={SHEET.version}><span className="bf-reading">{state.content.checklistId} {String(state.content.structureVersion)}.{String(state.content.textVersion)}</span></Fact>
            <Fact label={SHEET.textPack}><span className="bf-reading">{state.content.textPackId}</span></Fact>
          </dl>
          {run.content !== undefined && (
            <a className="bf-lists__source" href={run.content.definition.source.url} rel="noopener noreferrer" target="_blank">
              <span>{SHEET.officialDocument}: {run.content.definition.source.title}, {run.content.definition.source.revision}</span>
              <ExternalIcon />
              <span className="bf-sr-only"> ({TODAY.opensNewTab})</span>
            </a>
          )}
          <ClashNotice run={run} />
          <HeldNotice id={run.runId} of="run" />
        </header>

        {run.content === undefined ? (
          // A run that could not be checked has said the same above.
          standingOf(run).kind !== "unchecked" && <Callout title={isNewerContent(state.content) ? UNHELD.newerTitle : UNHELD.olderTitle} tone="info"><p>{isNewerContent(state.content) ? UNHELD.newerBody : UNHELD.olderEndedBody}</p></Callout>
        ) : (
          <SheetBody content={run.content} run={run} />
        )}

        <section aria-label={SHEET.delete} className="bf-cell-page__delete bf-sheet__delete">
          <Button icon={<DeleteIcon />} onClick={() => setConfirming(true)} variant="destructive">{SHEET.delete}</Button>
        </section>
        <ConfirmDialog
          body={<>{SHEET.deleteBody.map((line) => <p key={line}>{line}</p>)}{syncs && <p>{SYNC.deleteEverywhere}</p>}</>}
          confirmIcon={<DeleteIcon />}
          confirmLabel={SHEET.deleteConfirm}
          confirmTone="irreversible"
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            void deleteRun(run.runId).then((error) => setFailed(error !== undefined));
          }}
          open={confirming}
          title={SHEET.deleteTitle}
        />
      </div>
    </>
  );
}

function SheetBody({ run, content }: { readonly run: LoadedRun; readonly content: RunContent }) {
  const settings = useApp((state) => state.settings);
  const { definition, text } = content;
  const { state } = run;
  const applying = new Map(orderedSteps(definition, state).map((view) => [view.stepId, view]));
  const steps = stepsOf(definition).filter(({ step }) => applying.has(step.id));
  // A completed step whose answer it depends on changed later keeps its record but needs redoing.
  const stale = new Set(staleSteps(definition, text, state));
  // As in the runner's overview: a step awaiting a recheck says so first, then a step to redo.
  const recheck = new Set(stepsToReverify(definition, state));
  const hasCells = steps.some(({ step }) => step.fields.some((field) => field.role === "cell-mv"));
  const report = hasCells ? describeLinearityResult(runLinearity(definition, state, thresholds(settings))) : undefined;
  const stepName = (number: number | null, stepId: string) => `${number === null ? "" : `${String(number)}. `}${text.steps[stepId]?.action ?? stepId}`;

  return (
    <>
      <section aria-labelledby="sheet-steps" className="bf-panel bf-sheet__section">
        <h3 className="bf-panel__title" id="sheet-steps">{SHEET.stepsTitle}</h3>
        <ol className="bf-sheet__steps">
          {steps.map(({ step, sectionId }, index) => {
            const stepState = state.steps[step.id];
            const status = stepState?.status ?? "pending";
            const shown = status !== "completed" ? status : recheck.has(step.id) ? "reverify" : stale.has(step.id) ? "stale" : status;
            const timer = stepState?.timer;
            const ran = timerRanSeconds(stepState);
            const entries = stepState?.status === "completed" ? recordedEntries(step, stepState.values, text) : [];
            const sorbAlert = stepState?.status === "completed" ? usedSorbAlert(step, stepState.values) : undefined;
            const added = addedMark(step, text);
            const section = text.sections[sectionId]?.title;
            const previous = steps[index - 1];
            return (
              <li className="bf-sheet__step" data-status={shown} key={step.id}>
                {section !== undefined && previous?.sectionId !== sectionId && <p className="bf-sheet__section-title">{section}</p>}
                <div className="bf-sheet__step-head">
                  <span className="bf-sheet__number bf-reading">{step.officialNumber === null ? <span className="bf-sr-only">{SHEET.unnumbered}</span> : step.officialNumber}</span>
                  <p className="bf-sheet__action">{text.steps[step.id]?.action ?? step.id}</p>
                  <span className="bf-sheet__status">{SHEET.stepStatus[shown]}</span>
                </div>
                <div className="bf-sheet__step-body">
                  {shown === "stale" && <p className="bf-sheet__line">{RUNNER.staleTitle}</p>}
                  {shown === "reverify" && <p className="bf-sheet__line">{SHEET.recheckLine}</p>}
                  {added !== undefined && <p className="bf-sheet__line bf-summary__origin">{added.label}{added.note === undefined ? "" : `. ${added.note}`}</p>}
                  {stepState?.completedAt !== undefined && status === "completed" && <p className="bf-sheet__line"><span className="bf-sheet__label">{SHEET.completedAt}</span> {formatDateTime(stepState.completedAt)}</p>}
                  {entries.length > 0 && allFieldsAddedNote(step) && <p className="bf-sheet__line bf-fields-note"><TagIcon />{allFieldsAddedNote(step)}</p>}
                  {entries.length > 0 && (
                    <dl className="bf-record__values bf-sheet__values">
                      {entries.map((entry) => (
                        <div className="bf-record__row" key={entry.label}>
                          <dt>{entry.label}{entry.mark && <> <AddedFieldMark mark={entry.mark} /></>}</dt>
                          <dd><span className="bf-record__value">{entry.value}</span>{entry.flag}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  {stepState?.status === "completed" && analyzeGas(step.fields, stepState.values).map((group) => (
                    <GasNotices group={group} key={group.cylinder} print />
                  ))}
                  {sorbAlert !== undefined && <Callout title={sorbAlert.text} tone={severityTone(sorbAlert.severity)} />}
                  {timer !== undefined && (
                    <p className="bf-sheet__line">
                      <span className="bf-sheet__label">{SHEET.timerTitle}</span>{" "}
                      {[ran !== undefined ? SHEET.timerRan(formatDuration(ran), formatDuration(timer.minimumSeconds)) : stepState?.timerUnmeasured === true ? SHEET.timerRanUnmeasured(formatDuration(timer.minimumSeconds)) : undefined, SHEET.timerStartedAt(formatDateTime(timer.startedAt))].filter((part) => part !== undefined).join(", ")}
                    </p>
                  )}
                  {timer?.override !== undefined && <p className="bf-sheet__line"><span className="bf-sheet__label">{SHEET.timerOverride}</span> {SHEET.reason}: {timer.override.reason}</p>}
                  {status === "skipped" && stepState?.skippedReason !== undefined && <p className="bf-sheet__line"><span className="bf-sheet__label">{SHEET.reason}</span> {stepState.skippedReason}</p>}
                  {stepState !== undefined && stepState.completions > 1 && status === "completed" && <p className="bf-sheet__line">{SHEET.corrected(stepState.completions)}</p>}
                  {stepState?.reverifiedAt !== undefined && <p className="bf-sheet__line"><span className="bf-sheet__label">{SHEET.reverified}</span> {formatDateTime(stepState.reverifiedAt)}</p>}
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      {report !== undefined && (
        <section aria-labelledby="sheet-cells" className="bf-panel bf-sheet__section">
          <h3 className="bf-panel__title" id="sheet-cells">{SUMMARY.cellCheckTitle}</h3>
          {isUnresolved(run) ? <p>{SUMMARY.cellCheckUnresolved}</p> : <CellCheckReport report={report} />}
        </section>
      )}

      {state.notes.length > 0 && (
        <section aria-labelledby="sheet-notes" className="bf-panel bf-sheet__section">
          <h3 className="bf-panel__title" id="sheet-notes">{SUMMARY.notesTitle}</h3>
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
      {state.acknowledgements.length > 0 && (
        <section aria-labelledby="sheet-acknowledgements" className="bf-panel bf-sheet__section">
          <h3 className="bf-panel__title" id="sheet-acknowledgements">{SUMMARY.acknowledgementsTitle}</h3>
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
      {state.anomalies.length > 0 && (
        <section aria-labelledby="sheet-anomalies" className="bf-panel bf-sheet__section">
          <h3 className="bf-panel__title" id="sheet-anomalies">{SUMMARY.anomaliesTitle}</h3>
          <ul className="bf-summary__list">
            {state.anomalies.map((anomaly) => <li key={anomaly.eventId}><Callout title={SUMMARY.anomalyWords[anomaly.reason]} tone="caution"><p className="bf-reading">{anomaly.eventId}</p></Callout></li>)}
          </ul>
        </section>
      )}
    </>
  );
}
