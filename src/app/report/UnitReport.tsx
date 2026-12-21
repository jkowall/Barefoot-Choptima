import type { ReactNode } from "react";
import { cellExpiry, cellSeries, expiryLevel, runLinearity } from "../../engine";
import { describeExpiry, describeLinearityResult, formatCalendarDate, formatYearMonth, POSITION_NOT_CHECKED, SUSPECT_CELL_NOTE } from "../../engine/cells/messages";
import { Button, ChevronLeftIcon, DocumentIcon, StatusBadge, UnofficialNotice, severityTone } from "../../ui";
import { cellHistoryLine } from "../cells/historyLine";
import { runTitle } from "../content";
import { formatDateTime, formatSpan, localCalendarDate, secondsBetween } from "../format";
import { useNow } from "../hooks";
import { statsRuns } from "../stats";
import { showUnitReport, thresholds, useApp, type CellEntry } from "../store";
import { CELLS, GENERATION_SHORT, REPORT, SHEET } from "../words";
import { firstRunAt, recentBuilds, REPORT_BUILD_COUNT } from "./builds";

const STATUS_ORDER = { "in-service": 0, spare: 1, retired: 2 } as const;

function Fact({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd><span className="bf-facts__value">{children}</span></dd>
    </div>
  );
}

/**
 * The unit history report: the unit, every cell with its dates, readings, and history, and the
 * most recent builds. A record of what was entered on this device, never a certificate: it
 * carries its record line, and every cell word comes from the wording module.
 */
export function UnitReport() {
  const { runs, cells, settings } = useApp();
  const now = useNow(60_000);
  const current = thresholds(settings);
  const builds = recentBuilds(runs, current);
  const first = firstRunAt(runs);
  const serial = settings?.unitSerial;
  const ordered = [...cells].sort((a, b) => STATUS_ORDER[a.state.status] - STATUS_ORDER[b.state.status] || (a.state.position ?? "").localeCompare(b.state.position ?? "") || a.record.serial.localeCompare(b.record.serial));

  return (
    <div className="bf-screen bf-sheet bf-report">
      <div className="bf-sheet__top">
        <Button icon={<ChevronLeftIcon />} onClick={() => showUnitReport(false)} variant="quiet">{REPORT.back}</Button>
        <div className="bf-report__print">
          <Button icon={<DocumentIcon />} onClick={() => window.print()} variant="secondary">{REPORT.print}</Button>
          <p className="bf-field__hint">{REPORT.printHint}</p>
        </div>
      </div>
      <header className="bf-sheet__header">
        <p className="bf-sheet__kicker">{REPORT.kicker}</p>
        <h2 className="bf-sheet__title">{REPORT.title(serial)}</h2>
        <p className="bf-sheet__record-line">{REPORT.recordLine}</p>
        <UnofficialNotice variant="compact" />
        <dl className="bf-facts bf-sheet__facts">
          {settings?.diverName !== undefined && <Fact label={SHEET.diver}>{settings.diverName}</Fact>}
          {serial !== undefined && <Fact label={SHEET.unitSerial}><span className="bf-reading">{serial}</span></Fact>}
          {settings?.generation !== undefined && <Fact label={SHEET.generation}>{GENERATION_SHORT[settings.generation]}</Fact>}
          <Fact label={REPORT.printed}>{formatDateTime(new Date(now).toISOString())}</Fact>
          <Fact label={REPORT.runsRecorded}><span className="bf-reading">{runs.length}</span></Fact>
          <Fact label={REPORT.firstRecord}>{first === undefined ? REPORT.noRuns : formatDateTime(first)}</Fact>
        </dl>
      </header>

      <section aria-labelledby="report-cells" className="bf-panel bf-sheet__section">
        <h3 className="bf-panel__title" id="report-cells">{REPORT.cellsTitle}</h3>
        {ordered.length === 0 ? <p className="bf-panel__empty">{REPORT.noCells}</p> : (
          <>
            <p className="bf-panel__note">{REPORT.cellsNote}</p>
            <ul className="bf-report__cells">
              {ordered.map((entry) => <ReportCell cells={cells} entry={entry} key={entry.record.id} today={localCalendarDate(now)} />)}
            </ul>
          </>
        )}
      </section>

      <section aria-labelledby="report-builds" className="bf-panel bf-sheet__section">
        <h3 className="bf-panel__title" id="report-builds">{REPORT.buildsTitle}</h3>
        {builds.length === 0 ? <p className="bf-panel__empty">{REPORT.noBuilds}</p> : (
          <>
            <p className="bf-panel__note">{REPORT.buildsNote(Math.min(builds.length, REPORT_BUILD_COUNT))}</p>
            <div className="bf-table-wrap">
              <div className="bf-table-scroll">
                <table className="bf-table bf-table--stack bf-report__builds">
                  <thead>
                    <tr>
                      <th scope="col">{REPORT.columnWhen}</th>
                      <th scope="col">{REPORT.columnList}</th>
                      <th scope="col">{REPORT.columnDuration}</th>
                      <th className="bf-table__number" scope="col">{REPORT.columnSkipped}</th>
                      <th className="bf-table__number" scope="col">{REPORT.columnEarly}</th>
                      <th className="bf-table__number" scope="col">{REPORT.columnFlags}</th>
                      <th scope="col">{REPORT.columnCells}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {builds.map(({ run, counts }) => {
                      const ended = run.state.endedAt ?? run.state.startedAt;
                      const duration = secondsBetween(run.state.startedAt, Date.parse(ended));
                      const hasCells = run.content?.definition.sections.some((section) => section.steps.some((step) => step.fields.some((field) => field.role === "cell-mv"))) === true;
                      const report = run.content !== undefined && hasCells ? describeLinearityResult(runLinearity(run.content.definition, run.state, current)) : undefined;
                      return (
                        <tr key={run.runId}>
                          <td className="bf-table__lead">{formatDateTime(ended)}</td>
                          <td className="bf-table__lead">{run.content === undefined ? run.state.content.checklistId : runTitle(run.content.text, run.state.sectionIds)} <span className="bf-badge">{GENERATION_SHORT[run.state.generation]}</span></td>
                          <td data-label={REPORT.columnDuration}>{duration === undefined ? "" : formatSpan(duration)}</td>
                          <td className="bf-table__number bf-reading" data-label={REPORT.columnSkipped}>{counts?.skipped ?? ""}</td>
                          <td className="bf-table__number bf-reading" data-label={REPORT.columnEarly}>{counts?.early ?? ""}</td>
                          <td className="bf-table__number bf-reading" data-label={REPORT.columnFlags}>{counts?.flags ?? ""}</td>
                          <td data-label={REPORT.columnCells}>{report === undefined ? REPORT.noCellCheck : <StatusBadge tone={severityTone(report.severity)}>{report.headline}</StatusBadge>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function statusText(entry: CellEntry): string {
  const { state } = entry;
  if (state.status === "in-service") return CELLS.statusInService(state.position ?? "");
  return state.status === "retired" ? CELLS.statusRetired : CELLS.statusSpare;
}

/** One cell: its details and dates, the expiry in the wording module's words, its latest reading, and its history. */
function ReportCell({ entry, cells, today }: { readonly entry: CellEntry; readonly cells: readonly CellEntry[]; readonly today: string }) {
  const { runs, settings } = useApp();
  const { record, state } = entry;
  const expiry = cellExpiry(record);
  const message = describeExpiry(expiry, expiryLevel(expiry, today), state.status);
  const points = cellSeries(statsRuns(runs), record.id, thresholds(settings));
  const latest = points.at(-1);
  // A flag shows in the severity its own run's report gives it; this screen picks no tone.
  const flagTone = (runId: string) => {
    const run = runs.find((candidate) => candidate.runId === runId);
    if (run?.content === undefined) return undefined;
    const flag = describeLinearityResult(runLinearity(run.content.definition, run.state, thresholds(settings))).flags[0];
    return flag === undefined ? undefined : severityTone(flag.severity);
  };
  const latestCheck = latest === undefined ? undefined
    : latest.ratio === undefined ? <StatusBadge tone={severityTone(POSITION_NOT_CHECKED.severity)}>{POSITION_NOT_CHECKED.text}</StatusBadge>
    : latest.flags.length > 0 ? <StatusBadge tone={flagTone(latest.runId) ?? "neutral"}>{CELLS.flagged}</StatusBadge>
    : <span>{CELLS.noFlag}</span>;
  return (
    <li className="bf-report__cell">
      <div className="bf-report__cell-head">
        <span className="bf-reading bf-report__serial"><span className="bf-sr-only">{CELLS.serial} </span>{record.serial}</span>
        <span className="bf-report__badges">
          <StatusBadge tone="neutral">{statusText(entry)}</StatusBadge>
          <StatusBadge tone={severityTone(message.severity)}>{message.headline}</StatusBadge>
          {state.suspect && state.status !== "retired" && <StatusBadge tone={severityTone(SUSPECT_CELL_NOTE.severity)}>{CELLS.suspect}</StatusBadge>}
        </span>
      </div>
      <dl className="bf-facts bf-report__facts">
        <Fact label={REPORT.type}>{record.sensorType === "" ? CELLS.noType : record.sensorType}</Fact>
        <Fact label={REPORT.manufactured}>{record.manufactureMonth === undefined ? REPORT.notEntered : formatYearMonth(record.manufactureMonth)}</Fact>
        <Fact label={REPORT.unpackaged}>{record.unpackagedOn === undefined ? REPORT.notEntered : formatCalendarDate(record.unpackagedOn)}</Fact>
        <Fact label={REPORT.doNotUseAfter}>{record.doNotUseAfter === undefined ? REPORT.notEntered : record.doNotUseAfter.length === 7 ? formatYearMonth(record.doNotUseAfter) : formatCalendarDate(record.doNotUseAfter)}</Fact>
        <Fact label={REPORT.readings}><span className="bf-reading">{points.length}</span></Fact>
        {latest !== undefined && (
          <Fact label={REPORT.latestReading}>
            {formatDateTime(latest.at)}, {CELLS.position(latest.position)}.{" "}
            <span className="bf-reading">{REPORT.latestValues(latest.air === undefined ? CELLS.noReading : `${latest.air.raw}\u00a0mV`, latest.oxygen === undefined ? CELLS.noReading : `${latest.oxygen.raw}\u00a0mV`)}</span>{" "}
            {latestCheck}
          </Fact>
        )}
      </dl>
      {state.history.length > 0 && (
        <>
          <p className="bf-sheet__label">{REPORT.history}</p>
          <ol className="bf-cell-history">
            {[...state.history].reverse().map((item, index) => (
              <li className="bf-cell-history__item" key={`${item.at}-${String(index)}`}>
                <span className="bf-cell-history__when">{formatDateTime(item.at)}</span>
                <span className="bf-cell-history__what">{cellHistoryLine(item, cells)}</span>
                {item.reason !== undefined && <span className="bf-cell-history__reason">{CELLS.reason}: {item.reason}</span>}
              </li>
            ))}
          </ol>
        </>
      )}
    </li>
  );
}
