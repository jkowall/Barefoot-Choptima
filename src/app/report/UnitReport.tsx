import { useMemo, type ReactNode } from "react";
import { cellExpiry, cellSeries, expiryLevel, runCellReadings, runLinearity } from "../../engine";
import type { ClockOrder } from "../../engine";
import { describeCellCheck, describeExpiry, describeLinearityResult, formatCalendarDate, formatYearMonth, POSITION_NOT_CHECKED, SUSPECT_CELL_NOTE, type LinearityReport } from "../../engine/cells/messages";
import { Button, Callout, ChevronLeftIcon, DocumentIcon, Stage, StatusBadge, UnofficialNotice, severityTone } from "../../ui";
import { canPrint } from "../../platform/print";
import { CellCheckReport } from "../cellCheck";
import { cellHistoryLine } from "../cells/historyLine";
import { titleOfRun } from "../content";
import { formatDateTime, formatSpan, localCalendarDate, secondsBetween } from "../format";
import { clocksOf } from "../clocks";
import { useNow } from "../hooks";
import { MissingCellDetails } from "../DueCells";
import { latestReadings } from "../cells/latest";
import { cellsUncertain } from "../due";
import { lastReading, latestUnknown } from "../omitted";
import { isUnresolved } from "../standing";
import { statsRuns } from "../stats";
import { showUnitReport, thresholds, useApp, type CellEntry, type LoadedRun } from "../store";
import { otherSerial, otherUnit, unitSerialOf } from "../unit";
import { CELLS, GENERATION_SHORT, HISTORY, REPORT, SHEET, STATUS } from "../words";
import { byReadingTime, firstRunAt, newerUnreadableReading, otherUnitBuildCount, recentBuilds, REPORT_BUILD_COUNT, unitBuilds, unresolvedBuilds } from "./builds";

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
  // Every build for this unit is searched for the latest cell check; only the newest ten, which the
  // table lists, have their counts worked out.
  const allBuilds = useMemo(() => unitBuilds(runs, settings), [runs, settings]);
  const builds = useMemo(() => recentBuilds(runs, current, REPORT_BUILD_COUNT, settings), [runs, current, settings]);
  // Finished builds whose records from more than one device clash or could not be checked: left out
  // of the list, and never passed over for an older check.
  const leftOut = useMemo(() => unresolvedBuilds(runs, settings), [runs, settings]);
  const otherUnitBuilds = otherUnitBuildCount(runs, settings);
  const first = firstRunAt(runs);
  const uncertain = useApp(cellsUncertain);
  const serial = unitSerialOf(settings);
  // Each build's cell check, worked out once: undefined content means this build holds no copy of its list.
  const checked = useMemo(() => builds.map((build) => ({ ...build, check: buildCheck(build.run, current) })), [builds, current]);
  // The newest build that recorded, or may have recorded, cell readings: one whose list this build
  // does not hold counts, so an older check is never shown as the latest.
  const latestChecked = useMemo(() => latestCheck([...allBuilds, ...leftOut], current), [allBuilds, leftOut, current]);
  const ordered = [...cells].sort((a, b) => STATUS_ORDER[a.state.status] - STATUS_ORDER[b.state.status] || (a.state.position ?? "").localeCompare(b.state.position ?? "") || a.record.serial.localeCompare(b.record.serial));

  return (
    <>
      <Stage
        actions={canPrint() ? <Button icon={<DocumentIcon />} onClick={() => window.print()} variant="secondary">{REPORT.print}</Button> : undefined}
        back={<Button icon={<ChevronLeftIcon />} onClick={() => showUnitReport(false)} variant="secondary">{REPORT.back}</Button>}
        note={canPrint() ? REPORT.printHint : undefined}
        size="band"
        title={REPORT.kicker}
      />
      <div className="bf-screen bf-sheet bf-report">
        <header className="bf-sheet__header">
          <p className="bf-sheet__kicker">{REPORT.kicker}</p>
          <h2 className="bf-sheet__title">{REPORT.title(serial)}</h2>
          <p className="bf-sheet__record-line">{REPORT.recordLine}</p>
          <UnofficialNotice variant="compact" />
          <dl className="bf-facts bf-facts--rows bf-sheet__facts">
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
          <MissingCellDetails />
          {ordered.length === 0 ? !uncertain && <p className="bf-panel__empty">{REPORT.noCells}</p> : (
            <>
              <p className="bf-panel__note">{REPORT.cellsNote}</p>
              <ul className="bf-report__cells">
                {ordered.map((entry) => <ReportCell cells={cells} entry={entry} key={entry.record.id} shownRunId={latestChecked?.check.kind === "checked" ? latestChecked.run.runId : undefined} clocks={clocksOf(runs, now)} today={localCalendarDate(now)} />)}
              </ul>
            </>
          )}
        </section>

        <section aria-labelledby="report-latest-check" className="bf-panel bf-sheet__section">
          <h3 className="bf-panel__title" id="report-latest-check">{REPORT.latestCheckTitle}</h3>
          {latestUnknown([...allBuilds, ...leftOut], clocksOf(runs, now)) && <Callout title={STATUS.clocksDisagree} tone="caution" />}
          {latestChecked === undefined ? <p className="bf-panel__empty">{otherUnitBuilds > 0 ? REPORT.noLatestCheckThisUnit : REPORT.noLatestCheck}</p>
            : latestChecked.check.kind === "unresolved" ? <Callout title={REPORT.latestUnresolved(titleOfRun(latestChecked.run), formatDateTime(latestChecked.run.state.endedAt ?? latestChecked.run.state.startedAt))} tone="caution" />
            : latestChecked.check.kind !== "checked" ? <Callout title={REPORT.latestUnknown(titleOfRun(latestChecked.run), formatDateTime(latestChecked.run.state.endedAt ?? latestChecked.run.state.startedAt))} tone="caution" /> : (
            <>
              <p className="bf-panel__note">{REPORT.latestCheckFrom(titleOfRun(latestChecked.run), formatDateTime(latestChecked.run.state.endedAt ?? latestChecked.run.state.startedAt))}</p>
              <CellCheckReport report={latestChecked.check.report} />
            </>
          )}
        </section>

        <section aria-labelledby="report-builds" className="bf-panel bf-sheet__section">
          <h3 className="bf-panel__title" id="report-builds">{REPORT.buildsTitle}</h3>
          {otherUnitBuilds > 0 && <p className="bf-panel__note">{REPORT.otherUnits(otherUnitBuilds)}</p>}
          {leftOut.length > 0 && <Callout title={REPORT.unresolvedBuilds(leftOut.length)} tone="caution" />}
          {builds.length === 0 ? <p className="bf-panel__empty">{otherUnitBuilds > 0 ? REPORT.noBuildsThisUnit : REPORT.noBuilds}</p> : (
            <>
              <p className="bf-panel__note">{REPORT.buildsNote(Math.min(builds.length, REPORT_BUILD_COUNT))}</p>
              <div className="bf-table-wrap">
                <div className="bf-table-scroll">
                  <table className="bf-table bf-table--stack bf-report__builds">
                    <thead>
                      <tr>
                        <th scope="col">{REPORT.columnWhen}</th>
                        <th scope="col">{REPORT.columnList}</th>
                        <th scope="col">{REPORT.columnUnit}</th>
                        <th scope="col">{REPORT.columnDuration}</th>
                        <th className="bf-table__number" scope="col">{REPORT.columnSkipped}</th>
                        <th className="bf-table__number" scope="col">{REPORT.columnEarly}</th>
                        <th className="bf-table__number" scope="col">{REPORT.columnFlags}</th>
                        <th scope="col">{REPORT.columnCells}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {checked.map(({ run, counts, check }) => {
                        const ended = run.state.endedAt ?? run.state.startedAt;
                        const duration = secondsBetween(run.state.startedAt, Date.parse(ended));
                        return (
                          <tr key={run.runId}>
                            <td className="bf-table__lead">{formatDateTime(ended)}</td>
                            <td className="bf-table__lead">{titleOfRun(run)} <span className="bf-badge">{GENERATION_SHORT[run.state.generation]}</span></td>
                            <td className="bf-reading" data-label={REPORT.columnUnit}>{run.header?.unitSerial.trim() || REPORT.unitNotRecorded}</td>
                            <td data-label={REPORT.columnDuration}>{duration === undefined ? "" : formatSpan(duration)}</td>
                            <td className="bf-table__number bf-reading" data-label={REPORT.columnSkipped}>{counts?.skipped ?? ""}</td>
                            <td className="bf-table__number bf-reading" data-label={REPORT.columnEarly}>{counts?.early ?? ""}</td>
                            <td className="bf-table__number bf-reading" data-label={REPORT.columnFlags}>{counts?.flags ?? ""}</td>
                            <td data-label={REPORT.columnCells}>{check.kind === "unknown" ? HISTORY.notShown : check.kind === "unresolved" ? HISTORY.unchecked : check.kind === "none" ? REPORT.noCellCheck : <StatusBadge tone={severityTone(check.report.severity)}>{check.report.headline}</StatusBadge>}</td>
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
    </>
  );
}

type Build = ReturnType<typeof recentBuilds>[number]["run"];
type BuildCheck = { readonly kind: "unknown" } | { readonly kind: "unresolved" } | { readonly kind: "none" } | { readonly kind: "checked"; readonly report: LinearityReport };

/** A build's cell check: unresolved when its merged records clash or could not be checked, not known when this build holds no copy of its list, none when it recorded no cell reading. */
function buildCheck(run: Build, current: ReturnType<typeof thresholds>): BuildCheck {
  if (isUnresolved(run)) return { kind: lastReading(run) === undefined ? "none" : "unresolved" };
  if (run.content === undefined) return { kind: "unknown" };
  // Readings the run recorded, not fields its list offers: a build that skipped every cell step took no check.
  const hasCells = runCellReadings(run.content.definition, run.state).length > 0;
  return hasCells ? { kind: "checked", report: describeLinearityResult(runLinearity(run.content.definition, run.state, current)) } : { kind: "none" };
}

/**
 * The build whose cell readings were taken last, among those whose check is recorded or not known,
 * worked out one build at a time from the newest readings. Ordered by reading time, not by when a
 * build was finished, so an older build finished late never stands above a newer check; a build
 * this app cannot read is ordered by its own record and shown as not known.
 */
function latestCheck(builds: readonly Build[], current: ReturnType<typeof thresholds>): { readonly run: Build; readonly check: BuildCheck } | undefined {
  for (const run of byReadingTime(builds)) {
    const check = buildCheck(run, current);
    if (check.kind !== "none") return { run, check };
  }
  return undefined;
}

/** Which run a cell's latest check came from, and whether that run has finished. */
function CheckFrom({ run }: { readonly run: Build | undefined }) {
  if (run === undefined) return null;
  const text = run.state.endedAt === undefined ? REPORT.cellCheckOpen(formatDateTime(run.state.startedAt)) : REPORT.cellCheckFrom(formatDateTime(run.state.endedAt));
  return <span className="bf-report__check-from">{text}</span>;
}

function statusText(entry: CellEntry): string {
  const { state } = entry;
  if (state.status === "in-service") return CELLS.statusInService(state.position ?? "");
  return state.status === "retired" ? CELLS.statusRetired : CELLS.statusSpare;
}

/** One cell: its details and dates, the expiry in the wording module's words, its latest reading, and its history. */
function ReportCell({ entry, cells, clocks, today, shownRunId }: { readonly entry: CellEntry; readonly cells: readonly CellEntry[]; readonly clocks: ClockOrder; readonly today: string; readonly shownRunId: string | undefined }) {
  const { runs, settings } = useApp();
  const { record, state } = entry;
  const expiry = cellExpiry(record);
  const message = describeExpiry(expiry, expiryLevel(expiry, today), state.status, record.doNotUseAfter);
  const points = cellSeries(statsRuns(runs), record.id, thresholds(settings));
  const latest = points.at(-1);
  // This cell's own line in its latest run's check (`describeCellCheck`), as its page shows it: each
  // flag on its position by headline in that flag's severity, or the reach of a check with no flag.
  const latestRun = latest === undefined ? undefined : runs.find((candidate) => candidate.runId === latest.runId);
  const line = latest === undefined || latest.ratio === undefined || latestRun?.content === undefined ? undefined
    : describeCellCheck(runLinearity(latestRun.content.definition, latestRun.state, thresholds(settings)), latest.position);
  const latestCheck = latest === undefined ? undefined
    : latest.ratio === undefined || line?.kind === "not-checked" ? <StatusBadge tone={severityTone(POSITION_NOT_CHECKED.severity)}>{POSITION_NOT_CHECKED.text}</StatusBadge>
    : line === undefined ? undefined
    : line.kind === "flags" ? line.flags.map((flag, index) => <StatusBadge key={`${String(index)} ${flag.headline}`} tone={severityTone(flag.severity)}>{flag.headline}</StatusBadge>)
    : <span>{line.notice.text}</span>;
  // When this cell's latest check is not the one the report shows in full, its own run's full check
  // is shown here, so a flag or a "No flag" never stands without its thresholds, action, and limits.
  const ownRun = latest?.ratio === undefined || latest.runId === shownRunId ? undefined : runs.find((run) => run.runId === latest.runId);
  const ownReport = ownRun?.content === undefined ? undefined : describeLinearityResult(runLinearity(ownRun.content.definition, ownRun.state, thresholds(settings)));
  const suspect = state.suspect && state.status !== "retired";
  // The last reading in each gas, which can be of two runs: the check is of the run read last.
  const { air, oxygen, airFrom, oxygenFrom, newerLeftOut, orderUnknown } = latestReadings(points, runs, { cellId: record.id }, clocks);
  const unitWords = (run: LoadedRun) => (otherSerial(run, unitSerialOf(settings)) ? REPORT.unitOfSerial(run.header?.unitSerial.trim() ?? "") : REPORT.unitOfGeneration(GENERATION_SHORT[run.state.generation]));
  // One that is not of that run, or that was read at another position in it, says where it is from,
  // and each is of a unit of its own.
  const sources = ([["air", air, airFrom], ["oxygen", oxygen, oxygenFrom]] as const).flatMap(([gas, reading, from]) => {
    if (reading === undefined || from === undefined || from === latest) return [];
    const run = runs.find((candidate) => candidate.runId === from.runId);
    const when = formatDateTime(reading.at);
    return [
      from.runId === latest?.runId ? REPORT.otherPosition(gas, from.position, when) : REPORT.otherRun(gas, from.position, when),
      ...(run !== undefined && otherUnit(run, settings) ? [REPORT.gasOtherUnit(gas, unitWords(run))] : []),
    ];
  });
  // A reading in a run this app cannot read is never silently passed over for an older one. It does
  // not say in which gas, so the older of the two shown counts.
  const unreadable = newerUnreadableReading(runs, record.id, air === undefined || oxygen === undefined ? undefined : air.hlc < oxygen.hlc ? air : oxygen, clocks);
  const unresolved = !unreadable && newerLeftOut;
  return (
    <li className="bf-report__cell">
      <div className="bf-report__cell-head">
        <span className="bf-reading bf-report__serial"><span className="bf-sr-only">{CELLS.serial} </span>{record.serial}</span>
        <span className="bf-report__badges">
          <StatusBadge tone="neutral">{statusText(entry)}</StatusBadge>
          {suspect && <StatusBadge tone={severityTone(SUSPECT_CELL_NOTE.severity)}>{CELLS.suspect}</StatusBadge>}
        </span>
      </div>
      {suspect && (
        <Callout title={SUSPECT_CELL_NOTE.text} tone={severityTone(SUSPECT_CELL_NOTE.severity)}>
          {state.suspectReason !== undefined && <p>{CELLS.reason}: {state.suspectReason}</p>}
        </Callout>
      )}
      <Callout title={message.headline} tone={severityTone(message.severity)}>
        {[message.detail, message.basis, ...message.missing, message.action].filter((line) => line !== "").map((line) => <p key={line}>{line}</p>)}
      </Callout>
      <dl className="bf-facts bf-report__facts">
        <Fact label={REPORT.type}>{record.sensorType === "" ? CELLS.noType : record.sensorType}</Fact>
        <Fact label={REPORT.manufactured}>{record.manufactureMonth === undefined ? REPORT.notEntered : formatYearMonth(record.manufactureMonth)}</Fact>
        <Fact label={REPORT.unpackaged}>{record.unpackagedOn === undefined ? REPORT.notEntered : formatCalendarDate(record.unpackagedOn)}</Fact>
        <Fact label={REPORT.doNotUseAfter}>{record.doNotUseAfter === undefined ? REPORT.notEntered : record.doNotUseAfter.length === 7 ? formatYearMonth(record.doNotUseAfter) : formatCalendarDate(record.doNotUseAfter)}</Fact>
        <Fact label={REPORT.readings}><span className="bf-reading">{points.length}</span></Fact>
        {latest !== undefined && (
          <Fact label={REPORT.latestReading}>
            {formatDateTime(latest.at)}, {CELLS.position(latest.position)}.{" "}
            <span className="bf-reading">{REPORT.latestValues(air === undefined ? CELLS.noReading : `${air.raw}\u00a0mV`, oxygen === undefined ? CELLS.noReading : `${oxygen.raw}\u00a0mV`)}</span>{" "}
            {sources.map((words) => <span className="bf-report__check-from" key={words}>{words} </span>)}
            {latestCheck}{" "}
            {latest.ratio !== undefined && <CheckFrom run={latestRun} />}
            {/* A reading recorded for another unit says so, since this report is headed with this unit's serial. */}
            {latestRun !== undefined && otherUnit(latestRun, settings) && <span className="bf-report__check-from">{sources.length === 0 ? REPORT.readingOtherUnit(unitWords(latestRun)) : REPORT.gasOtherUnit(latest.air !== undefined && latest === airFrom ? "air" : "oxygen", unitWords(latestRun))}</span>}
          </Fact>
        )}
      </dl>
      {unresolved && <Callout title={latest === undefined ? REPORT.onlyUnresolved : REPORT.newerUnresolved} tone="caution" />}
      {orderUnknown && <Callout title={STATUS.readingOrder} tone="caution" />}
      {unreadable && <Callout title={latest === undefined ? REPORT.noReadableReading : REPORT.newerUnreadable} tone="caution" />}
      {ownReport !== undefined && (
        <div className="bf-report__cell-check">
          <p className="bf-sheet__label">{REPORT.cellOwnCheck}</p>
          {ownRun !== undefined && otherUnit(ownRun, settings) && <p className="bf-panel__note">{REPORT.readingOtherUnit(unitWords(ownRun))}</p>}
          <CellCheckReport report={ownReport} />
        </div>
      )}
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
