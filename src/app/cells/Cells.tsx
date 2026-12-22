import { useState } from "react";
import type { CellPosition } from "../../checklists/types";
import { CELL_POSITIONS, cellExpiry, cellSeries, expiryLevel, runLinearity } from "../../engine";
import type { CellPoint, CellState, LinearityThresholds } from "../../engine";
import { describeCellCheck, describeExpiry, describeLinearityResult, POSITION_NOT_CHECKED, SURFACE_CHECK_NOTE, SUSPECT_CELL_NOTE, type CellCheckLine, type Notice } from "../../engine/cells/messages";
import { Button, Callout, CellIcon, ChevronLeftIcon, ChevronRightIcon, ConfirmDialog, DeleteIcon, PlusIcon, ReasonDialog, StatusBadge, severityTone } from "../../ui";
import { clearSuspectEvent, displacedBy, installEvent, installPrompt, markSuspectEvent, offeredActions, removeEvent, restoredByDeleting, retireEvent, type InstallPrompt } from "../cellActions";
import { CellCheckReport, CellFlagBody } from "../cellCheck";
import { runTitle } from "../content";
import { formatDateTime, localCalendarDate } from "../format";
import { useNow } from "../hooks";
import { REASON_MAX_LENGTH } from "../limits";
import { deleteCell, recordCellEvent, selectCell, thresholds, useApp, type CellEntry, type LoadedRun } from "../store";
import { cellOutcomeMessage, OutcomeCallout, type ScreenMessage } from "../outcome";
import { CellNotices, HeldNotice } from "../SyncNotices";
import { useSyncs } from "../sync";
import { CELLS, REPORT, SYNC } from "../words";
import { newerUnresolvedReading } from "../omitted";
import { statsRuns } from "../stats";
import { CellCharts } from "../status/charts";
import { CellForm } from "./CellForm";
import { CellTrend } from "./Trend";
import { cellHistoryLine } from "./historyLine";

type Editing = { readonly kind: "add" } | { readonly kind: "edit"; readonly cellId: string } | undefined;

/**
 * Cells: the four positions, the spares, and the retired cells; a cell's page; and the form that
 * adds a cell or edits its details. Which cell is open is kept in app state, never in the address.
 */
export function Cells() {
  const cells = useApp((state) => state.cells);
  const currentCellId = useApp((state) => state.currentCellId);
  const [editing, setEditing] = useState<Editing>(undefined);

  if (editing !== undefined) {
    const record = editing.kind === "edit" ? cells.find((entry) => entry.record.id === editing.cellId)?.record : undefined;
    return (
      <div className="bf-screen">
        <CellForm
          onDone={(cellId) => {
            setEditing(undefined);
            if (cellId !== undefined) selectCell(cellId);
          }}
          record={record}
        />
      </div>
    );
  }

  const open = currentCellId === undefined ? undefined : cells.find((entry) => entry.record.id === currentCellId);
  if (open !== undefined) return <CellPage entry={open} onEdit={() => setEditing({ kind: "edit", cellId: open.record.id })} />;
  return <CellList cells={cells} onAdd={() => setEditing({ kind: "add" })} />;
}

function bySerial(a: CellEntry, b: CellEntry): number {
  return a.record.serial < b.record.serial ? -1 : a.record.serial > b.record.serial ? 1 : 0;
}

function CellList({ cells, onAdd }: { readonly cells: readonly CellEntry[]; readonly onAdd: () => void }) {
  const today = localCalendarDate(useNow(60_000));
  const spares = cells.filter((entry) => entry.state.status === "spare").sort(bySerial);
  const retired = cells.filter((entry) => entry.state.status === "retired").sort(bySerial);
  return (
    <div className="bf-screen">
      <CellNotices />
      <div className="bf-cells__intro">
        <p className="bf-panel__note">{CELLS.intro}</p>
        <Button icon={<PlusIcon />} onClick={onAdd} variant="primary">{CELLS.add}</Button>
      </div>
      <section aria-labelledby="cells-in-service" className="bf-panel">
        <h2 className="bf-panel__title" id="cells-in-service">{CELLS.inServiceTitle}</h2>
        <ul className="bf-cell-grid">
          {CELL_POSITIONS.map((position) => {
            const entry = cells.find((candidate) => candidate.state.status === "in-service" && candidate.state.position === position);
            return (
              <li key={position}>
                <p className="bf-cell-grid__position">{CELLS.position(position)}</p>
                {entry === undefined ? <p className="bf-cell-card bf-cell-card--empty">{CELLS.emptyPosition}</p> : <CellCard entry={entry} today={today} />}
              </li>
            );
          })}
        </ul>
      </section>
      <section aria-labelledby="cells-spares" className="bf-panel">
        <h2 className="bf-panel__title" id="cells-spares">{CELLS.sparesTitle}</h2>
        {spares.length === 0 ? <p className="bf-panel__empty">{CELLS.noSpares}</p> : (
          <ul className="bf-cell-list">{spares.map((entry) => <li key={entry.record.id}><CellCard entry={entry} today={today} /></li>)}</ul>
        )}
      </section>
      <section aria-labelledby="cells-retired" className="bf-panel">
        <h2 className="bf-panel__title" id="cells-retired">{CELLS.retiredTitle}</h2>
        {retired.length === 0 ? <p className="bf-panel__empty">{CELLS.noRetired}</p> : (
          <ul className="bf-cell-list">{retired.map((entry) => <li key={entry.record.id}><CellCard entry={entry} today={today} /></li>)}</ul>
        )}
      </section>
    </div>
  );
}

function statusText(state: CellState): string {
  if (state.status === "in-service") return CELLS.statusInService(state.position ?? "");
  return state.status === "retired" ? CELLS.statusRetired : CELLS.statusSpare;
}

/** One cell in a list: serial, type, status, the expiry headline in its own severity, and a suspect mark. */
function CellCard({ entry, today }: { readonly entry: CellEntry; readonly today: string }) {
  const { record, state } = entry;
  const expiry = cellExpiry(record);
  const message = describeExpiry(expiry, expiryLevel(expiry, today), state.status, record.doNotUseAfter);
  return (
    // The content names the button, so its status, expiry, and suspect mark are announced with the serial.
    <button className="bf-cell-card" onClick={() => selectCell(record.id)} type="button">
      <span className="bf-cell-card__head">
        <CellIcon />
        <span className="bf-reading bf-cell-card__serial"><span className="bf-sr-only">{CELLS.serial} </span>{record.serial}</span>
      </span>
      <span className="bf-cell-card__type">{record.sensorType === "" ? CELLS.noType : record.sensorType}</span>
      <span className="bf-cell-card__badges">
        {state.status !== "in-service" && <StatusBadge tone="neutral">{statusText(state)}</StatusBadge>}
        <StatusBadge tone={severityTone(message.severity)}>{message.headline}</StatusBadge>
        {state.suspect && state.status !== "retired" && <StatusBadge tone={severityTone(SUSPECT_CELL_NOTE.severity)}>{CELLS.suspect}</StatusBadge>}
      </span>
      <ChevronRightIcon className="bf-icon bf-cell-card__chevron" />
    </button>
  );
}

type Dialog =
  | { readonly kind: "install"; readonly position: CellPosition; readonly prompt: Extract<InstallPrompt, { ask: true }>; readonly displaced?: CellEntry }
  | { readonly kind: "suspect" }
  | { readonly kind: "retire" }
  | { readonly kind: "delete" }
  | undefined;

/** A cell's page: expiry and which clock set it, details, actions its state offers, the latest check, readings, and history. */
function CellPage({ entry, onEdit }: { readonly entry: CellEntry; readonly onEdit: () => void }) {
  const { cells, cellEvents, runs, settings, busy } = useApp();
  const syncs = useSyncs();
  const today = localCalendarDate(useNow(60_000));
  const [dialog, setDialog] = useState<Dialog>(undefined);
  const [message, setMessage] = useState<ScreenMessage | undefined>(undefined);
  const { record, state } = entry;
  const offered = offeredActions(state);
  const expiry = cellExpiry(record);
  const level = expiryLevel(expiry, today);
  const expiryMessage = describeExpiry(expiry, level, state.status, record.doNotUseAfter);
  const points = cellSeries(statsRuns(runs), record.id, thresholds(settings));

  const act = async (make: Parameters<typeof recordCellEvent>[0]) => {
    setDialog(undefined);
    setMessage(cellOutcomeMessage(await recordCellEvent(make)));
  };

  // Deleting this cell deletes its installs: a cell one of them took out of service goes back in.
  const restored = dialog?.kind === "delete"
    ? restoredByDeleting(record.id, cellEvents).map((item) => ({ ...item, serial: cells.find((cell) => cell.record.id === item.cellId)?.record.serial ?? item.cellId }))
    : [];

  const install = (position: CellPosition) => {
    const displaced = displacedBy(position, record.id, cells.map((cell) => cell.state));
    const displacedEntry = displaced === undefined ? undefined : cells.find((cell) => cell.record.id === displaced.cellId);
    const prompt = installPrompt(state, level === "expired", displaced);
    if (prompt.ask) setDialog({ kind: "install", position, prompt, ...(displacedEntry === undefined ? {} : { displaced: displacedEntry }) });
    else void act((context) => installEvent(state, position, context));
  };

  return (
    <div className="bf-screen bf-cell-page">
      <div className="bf-cell-page__top">
        <Button icon={<ChevronLeftIcon />} onClick={() => selectCell(undefined)} variant="quiet">{CELLS.back}</Button>
      </div>
      <header className="bf-cell-page__header">
        <h2 className="bf-cell-page__serial"><span className="bf-sr-only">{CELLS.serial} </span><span className="bf-reading">{record.serial}</span></h2>
        <p className="bf-cell-page__status">
          <StatusBadge tone="neutral">{statusText(state)}</StatusBadge>
          {state.suspect && state.status !== "retired" && <StatusBadge tone={severityTone(SUSPECT_CELL_NOTE.severity)}>{CELLS.suspect}</StatusBadge>}
        </p>
      </header>

      <OutcomeCallout message={message} />
      <HeldNotice id={record.id} of="cell" />
      {state.suspect && state.status !== "retired" && (
        <Callout title={SUSPECT_CELL_NOTE.text} tone={severityTone(SUSPECT_CELL_NOTE.severity)}>
          {state.suspectReason !== undefined && <p>{CELLS.reason}: {state.suspectReason}</p>}
        </Callout>
      )}

      <div className="bf-screen__columns">
        <section aria-labelledby="cell-expiry" className="bf-panel">
          <h2 className="bf-panel__title" id="cell-expiry">{CELLS.expiryTitle}</h2>
          <Callout title={expiryMessage.headline} tone={severityTone(expiryMessage.severity)}>
            {[expiryMessage.detail, expiryMessage.basis, ...expiryMessage.missing, expiryMessage.action].filter((line) => line !== "").map((line) => <p key={line}>{line}</p>)}
          </Callout>
        </section>

        <section aria-labelledby="cell-details" className="bf-panel">
          <h2 className="bf-panel__title" id="cell-details">{CELLS.detailsTitle}</h2>
          <dl className="bf-facts bf-facts--inline">
            <Fact label={CELLS.serial} value={record.serial} mono />
            <Fact label={CELLS.sensorType} value={record.sensorType} />
            <Fact label={CELLS.manufactureMonth} value={record.manufactureMonth} mono />
            <Fact label={CELLS.labelDate} value={record.doNotUseAfter} mono />
            <Fact label={CELLS.unpackagedOn} value={record.unpackagedOn} mono />
            <Fact label={CELLS.notes} value={record.notes} />
          </dl>
          <div className="bf-cell-page__actions">
            <Button onClick={onEdit} variant="secondary">{CELLS.edit}</Button>
          </div>
        </section>
      </div>

      <section aria-labelledby="cell-actions" className="bf-panel">
        <h2 className="bf-panel__title" id="cell-actions">{CELLS.actionsTitle}</h2>
        {state.status === "retired" ? (
          <>
            <p className="bf-panel__empty">{CELLS.retiredNote}</p>
            {state.retiredReason !== undefined && <p className="bf-cell-page__reason">{CELLS.reason}: {state.retiredReason}</p>}
          </>
        ) : (
          <div className="bf-cell-page__actions">
            {offered.installAt.map((position) => (
              <Button disabled={busy} key={position} onClick={() => install(position)} variant="secondary">{CELLS.installAt(position)}</Button>
            ))}
            {offered.remove && <Button disabled={busy} onClick={() => void act((context) => removeEvent(state, context))} variant="secondary">{CELLS.remove}</Button>}
            {offered.markSuspect && <Button disabled={busy} onClick={() => setDialog({ kind: "suspect" })} variant="secondary">{CELLS.markSuspect}</Button>}
            {offered.clearSuspect && <Button disabled={busy} onClick={() => void act((context) => clearSuspectEvent(state, context))} variant="secondary">{CELLS.clearSuspect}</Button>}
            {offered.retire && <Button disabled={busy} onClick={() => setDialog({ kind: "retire" })} variant="secondary">{CELLS.retire}</Button>}
          </div>
        )}
      </section>

      <LatestCheck cellId={record.id} points={points} runs={runs} />
      <section aria-labelledby="cell-charts" className="bf-panel">
        <h2 className="bf-panel__title" id="cell-charts">{CELLS.chartsTitle}</h2>
        <CellCharts current={thresholds(settings)} emptyText={CELLS.noReadings} lines={[{ id: record.id, label: record.serial, slot: 0, points, byPosition: false }]} runs={statsRuns(runs)} />
      </section>
      <CellTrend points={points} runs={runs} />
      <Readings points={points} runs={runs} />
      <History cells={cells} state={state} />

      <section aria-label={CELLS.delete} className="bf-cell-page__delete">
        <Button icon={<DeleteIcon />} onClick={() => setDialog({ kind: "delete" })} variant="destructive">{CELLS.delete}</Button>
      </section>

      <ConfirmDialog
        body={dialog?.kind === "install" ? (
          <div className="bf-install-confirm">
            {dialog.prompt.expired && (
              <Callout title={expiryMessage.headline} tone={severityTone(expiryMessage.severity)}>
                {expiryMessage.action !== "" && <p>{expiryMessage.action}</p>}
              </Callout>
            )}
            {dialog.prompt.suspect && (
              <Callout title={SUSPECT_CELL_NOTE.text} tone={severityTone(SUSPECT_CELL_NOTE.severity)}>
                {state.suspectReason !== undefined && <p>{CELLS.reason}: {state.suspectReason}</p>}
              </Callout>
            )}
            {dialog.displaced !== undefined && <p>{CELLS.installDisplaces(dialog.displaced.record.serial, dialog.position)}</p>}
          </div>
        ) : ""}
        confirmTone={dialog?.kind === "install" ? dialog.prompt.tone : "forward"}
        confirmLabel={dialog?.kind === "install" ? CELLS.installConfirm(dialog.position) : ""}
        onCancel={() => setDialog(undefined)}
        onConfirm={() => {
          if (dialog?.kind === "install") {
            const position = dialog.position;
            void act((context) => installEvent(state, position, context));
          }
        }}
        open={dialog?.kind === "install"}
        title={dialog?.kind === "install" ? CELLS.installTitle(dialog.position) : ""}
      />
      <ReasonDialog
        confirmLabel={CELLS.suspectConfirm}
        description={CELLS.suspectDescription}
        label={CELLS.reason}
        maxLength={REASON_MAX_LENGTH}
        onCancel={() => setDialog(undefined)}
        savedNote={CELLS.savedInHistory}
        onConfirm={(reason) => void act((context) => markSuspectEvent(state, reason, context))}
        open={dialog?.kind === "suspect"}
        title={CELLS.suspectTitle}
      />
      <ReasonDialog
        confirmLabel={CELLS.retireConfirm}
        confirmTone="irreversible"
        description={CELLS.retireDescription}
        label={CELLS.reason}
        maxLength={REASON_MAX_LENGTH}
        onCancel={() => setDialog(undefined)}
        savedNote={CELLS.savedInHistory}
        onConfirm={(reason) => void act((context) => retireEvent(state, reason, context))}
        open={dialog?.kind === "retire"}
        title={CELLS.retireTitle}
      />
      <ConfirmDialog
        body={
          <>
            {CELLS.deleteBody.map((line) => <p key={line}>{line}</p>)}
            {syncs && <p>{SYNC.deleteEverywhere}</p>}
            {restored.length > 0 && (
              <Callout title={CELLS.deleteRestoresTitle(restored.length)} tone="caution">
                {restored.map((item) => <p key={item.cellId}>{CELLS.deleteRestores(item.serial, item.position)}</p>)}
              </Callout>
            )}
          </>
        }
        confirmIcon={<DeleteIcon />}
        confirmLabel={CELLS.deleteConfirm}
        confirmTone="irreversible"
        onCancel={() => setDialog(undefined)}
        onConfirm={() => {
          setDialog(undefined);
          void deleteCell(record.id).then((error) => setMessage(error === undefined ? undefined : cellOutcomeMessage({ ok: false, storage: error })));
        }}
        open={dialog?.kind === "delete"}
        title={CELLS.deleteTitle}
      />
    </div>
  );
}

function Fact({ label, value, mono }: { readonly label: string; readonly value: string | undefined; readonly mono?: boolean }) {
  const shown = value === undefined || value === "" ? undefined : value;
  return (
    <div>
      <dt>{label}</dt>
      <dd>{shown === undefined ? <span className="bf-cell-page__missing">{CELLS.notEntered}</span> : <span className={mono ? "bf-reading" : undefined}>{shown}</span>}</dd>
    </div>
  );
}

function listName(runs: readonly LoadedRun[], runId: string): string {
  const run = runs.find((candidate) => candidate.runId === runId);
  if (run?.content === undefined) return run?.state.content.checklistId ?? runId;
  return runTitle(run.content.text, run.state.sectionIds);
}

/** The cell check of the latest run that read this cell, in the wording module's words, with the standing surface note. */
function LatestCheck({ cellId, points, runs }: { readonly cellId: string; readonly points: readonly CellPoint[]; readonly runs: readonly LoadedRun[] }) {
  const settings = useApp((state) => state.settings);
  const latest = points.at(-1);
  const run = latest === undefined ? undefined : runs.find((candidate) => candidate.runId === latest.runId);
  const report = run?.content === undefined ? undefined : describeLinearityResult(runLinearity(run.content.definition, run.state, thresholds(settings)));
  return (
    <section aria-labelledby="cell-latest-check" className="bf-panel bf-summary__section">
      <h2 className="bf-panel__title" id="cell-latest-check">{CELLS.latestCheckTitle}</h2>
      {/* Rule 5.17: a reading in a run whose merged records clash is never silently passed over for an older one. */}
      {newerUnresolvedReading(runs, { cellId }, latest?.at) && <Callout title={latest === undefined ? REPORT.onlyUnresolved : REPORT.newerUnresolved} tone="caution" />}
      {latest === undefined || report === undefined ? (
        <>
          <p className="bf-panel__empty">{CELLS.noCheck}</p>
          <Callout title={SURFACE_CHECK_NOTE.text} tone={severityTone(SURFACE_CHECK_NOTE.severity)} />
        </>
      ) : (
        <>
          <p className="bf-panel__note">{CELLS.latestCheckFrom(listName(runs, latest.runId), formatDateTime(latest.at), latest.position)}</p>
          <CellCheckReport report={report} />
        </>
      )}
    </section>
  );
}

/**
 * The check column for one reading: this cell's position in that run's check (`describeCellCheck`),
 * every word and severity from src/engine/cells/messages.ts. Each flag on the position shows in
 * full, with its threshold, possible causes, and action; two flags with the same headline stay two.
 * A reading with no usable pair is "Not checked" even when its run cannot be loaded; nothing shows
 * when its run cannot be loaded otherwise.
 */
interface CheckColumn {
  readonly line: CellCheckLine;
  /**
   * The cautions from that run's own report (`describeLinearityResult`): coarse readings, where
   * rounding alone could raise or hide a flag, and a check on oxygen below 95%. The page's full
   * report covers only the latest run, so an older run's line carries its own.
   */
  readonly cautions: readonly Notice[];
}

function checkLine(point: CellPoint, run: LoadedRun | undefined, current: LinearityThresholds): CheckColumn | undefined {
  if (point.ratio === undefined) return { line: { kind: "not-checked", notice: POSITION_NOT_CHECKED }, cautions: [] };
  if (run?.content === undefined) return undefined;
  const result = runLinearity(run.content.definition, run.state, current);
  const line = describeCellCheck(result, point.position);
  const cautions = describeLinearityResult(result).notes.filter((note) => note !== SURFACE_CHECK_NOTE && note.severity === "caution");
  return { line, cautions: line.kind === "not-checked" ? [] : cautions };
}

/** Every reading of this cell, newest first, exactly as typed, with its run's check in the cell wording module's words. */
function Readings({ points, runs }: { readonly points: readonly CellPoint[]; readonly runs: readonly LoadedRun[] }) {
  const settings = useApp((state) => state.settings);
  const newestFirst = [...points].reverse();
  const lineFor = (point: CellPoint) => checkLine(point, runs.find((candidate) => candidate.runId === point.runId), thresholds(settings));
  const checkCell = (column: CheckColumn | undefined) => {
    if (column === undefined) return null;
    const cautions = column.cautions.map((caution) => (
      <p className="bf-readings__caution" key={caution.text}>{caution.text}</p>
    ));
    const { line } = column;
    if (line.kind === "flags") {
      return (
        <div className="bf-readings__flags">
          {line.flags.map((flag, index) => (
            <div className="bf-readings__flag" key={`${String(index)} ${flag.headline}`}>
              <StatusBadge tone={severityTone(flag.severity)}>{flag.headline}</StatusBadge>
              <CellFlagBody flag={flag} />
            </div>
          ))}
          {cautions}
        </div>
      );
    }
    return (
      <span className="bf-readings__check">
        <StatusBadge tone={severityTone(line.notice.severity)}>{line.notice.text}</StatusBadge>
        {cautions}
      </span>
    );
  };
  return (
    <section aria-labelledby="cell-readings" className="bf-panel">
      <h2 className="bf-panel__title" id="cell-readings">{CELLS.readingsTitle}</h2>
      {newestFirst.length === 0 ? <p className="bf-panel__empty">{CELLS.noReadings}</p> : (
        <>
          <p className="bf-panel__note">{CELLS.readingsNote}</p>
          <div className="bf-table-wrap">
            <div className="bf-table-scroll">
            <table className="bf-table bf-table--stack bf-readings">
              <thead>
                <tr>
                  <th scope="col">{CELLS.columnWhen}</th>
                  <th scope="col">{CELLS.columnList}</th>
                  <th scope="col">{CELLS.columnPosition}</th>
                  <th className="bf-table__number" scope="col">{CELLS.columnAir}</th>
                  <th className="bf-table__number" scope="col">{CELLS.columnOxygen}</th>
                  <th scope="col">{CELLS.columnCheck}</th>
                </tr>
              </thead>
              <tbody>
                {newestFirst.map((point) => {
                  const column = lineFor(point);
                  return (
                  <tr key={`${point.runId}-${point.position}`}>
                    <td className="bf-table__lead">{formatDateTime(point.at)}</td>
                    <td className="bf-table__lead">{listName(runs, point.runId)}</td>
                    <td className="bf-reading" data-label={CELLS.columnPosition}>{point.position}</td>
                    <td className="bf-table__number bf-reading" data-label={CELLS.columnAir}>{point.air === undefined ? CELLS.noReading : `${point.air.raw}\u00a0mV`}</td>
                    <td className="bf-table__number bf-reading" data-label={CELLS.columnOxygen}>{point.oxygen === undefined ? CELLS.noReading : `${point.oxygen.raw}\u00a0mV`}</td>
                    <td className={column?.line.kind === "flags" ? "bf-readings__flagged" : undefined} data-label={CELLS.columnCheck}>{checkCell(column)}</td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          </div>
          {/* Every reading here is a surface reading, checked or not, so the standing note always shows. */}
          <Callout title={SURFACE_CHECK_NOTE.text} tone={severityTone(SURFACE_CHECK_NOTE.severity)} />
        </>
      )}
    </section>
  );
}

function History({ state, cells }: { readonly state: CellState; readonly cells: readonly CellEntry[] }) {
  const entries = [...state.history].reverse();
  const describe = (entry: CellState["history"][number]): string => cellHistoryLine(entry, cells);
  return (
    <section aria-labelledby="cell-history" className="bf-panel">
      <h2 className="bf-panel__title" id="cell-history">{CELLS.historyTitle}</h2>
      {entries.length === 0 ? <p className="bf-panel__empty">{CELLS.noHistory}</p> : (
        <ol className="bf-cell-history">
          {entries.map((entry, index) => (
            <li className="bf-cell-history__item" key={`${entry.at}-${String(index)}`}>
              <span className="bf-cell-history__when">{formatDateTime(entry.at)}</span>
              <span className="bf-cell-history__what">{describe(entry)}</span>
              {entry.reason !== undefined && <span className="bf-cell-history__reason">{CELLS.reason}: {entry.reason}</span>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
