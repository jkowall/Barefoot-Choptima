import type { CellPosition } from "../../checklists/types";
import { CELL_POSITIONS, cellExpiry, cellSeries, expiryLevel, positionSeries } from "../../engine";
import { describeExpiry, SUSPECT_CELL_NOTE } from "../../engine/cells/messages";
import { Button, Callout, ChevronRightIcon, PlusIcon, severityTone, Stage, StatusBadge } from "../../ui";
import { DueCellNotices, MissingCellDetails } from "../DueCells";
import { cellsWithoutDetails, dueCells, existingCells, othersWithoutDetails } from "../due";
import { formatCalendarDate, localCalendarDate } from "../format";
import { clocksOf } from "../clocks";
import { useNow } from "../hooks";
import { Mark } from "../Mark";
import { statsRuns } from "../stats";
import { cellStill } from "../stills";
import { selectCell, thresholds, useApp, type CellEntry } from "../store";
import { CELLS, NAV, STAGE, STATUS } from "../words";
import { CellNotices } from "../SyncNotices";
import { latestReadings } from "./latest";

function bySerial(a: CellEntry, b: CellEntry): number {
  return a.record.serial < b.record.serial ? -1 : a.record.serial > b.record.serial ? 1 : 0;
}

/**
 * Cells: the four positions on the stage, what each one last read and when it expires side by side,
 * the chosen position's cell, then the spares and the retired cells.
 */
export function CellList({ chosen, onChoose, onAdd }: {
  /** The position shown under the table; the first one that is due until the diver picks one. */
  readonly chosen: CellPosition | undefined;
  readonly onChoose: (position: CellPosition) => void;
  readonly onAdd: () => void;
}) {
  const { cells, cellEvents, runs, settings } = useApp();
  const now = useNow(60_000);
  const today = localCalendarDate(now);
  const current = thresholds(settings);
  const counted = statsRuns(runs);
  const clocks = clocksOf(runs, now);
  const byPosition = positionSeries(counted, current, existingCells(cells, cellEvents));
  const due = dueCells(cells, today);
  const withoutDetails = new Map(cellsWithoutDetails(cells, cellEvents).map((state) => [state.position, state]));
  const positions = CELL_POSITIONS.map((position) => {
    const entry = cells.find((candidate) => candidate.state.status === "in-service" && candidate.state.position === position);
    // A cell whose details are missing is in service all the same: what was read here without it is not of it.
    const cellId = entry?.record.id ?? withoutDetails.get(position)?.cellId;
    const points = cellId === undefined ? byPosition[position] ?? [] : cellSeries(counted, cellId, current);
    return {
      position,
      entry,
      due: due.find((item) => item.entry === entry),
      latest: latestReadings(points, runs, cellId === undefined ? { position } : { cellId }, clocks),
    };
  });
  const shown = positions.find((item) => item.position === chosen) ?? positions.find((item) => item.due) ?? positions.find((item) => item.entry) ?? positions[0];
  const spares = cells.filter((entry) => entry.state.status === "spare").sort(bySerial);
  const retired = cells.filter((entry) => entry.state.status === "retired").sort(bySerial);
  const picture = settings?.generation === undefined ? undefined : cellStill(settings.generation);

  return (
    <>
      <Stage actions={<Button icon={<PlusIcon />} onClick={onAdd} variant="secondary">{CELLS.add}</Button>} size="band" title={NAV.cells}>
        <ul aria-label={CELLS.positionsLabel} className="bf-positions">
          {positions.map(({ position, entry, due: item }) => (
            <li key={position}>
              <button aria-pressed={position === shown?.position} className="bf-positions__item" onClick={() => onChoose(position)} type="button">
                <span className="bf-positions__name">
                  <span className="bf-sr-only">{CELLS.position("")}</span>{position}
                </span>
                {entry !== undefined && picture !== undefined ? <img alt="" className="bf-positions__picture" decoding="async" src={picture.src} /> : <span className="bf-positions__empty">{withoutDetails.has(position) ? CELLS.noDetails : CELLS.noCell}</span>}
                <span className="bf-positions__mark">{item === undefined && withoutDetails.get(position)?.suspect === true && <Mark alert={SUSPECT_CELL_NOTE.severity === "alert"} words={CELLS.suspect} />}{item && <Mark alert={item.suspect?.severity === "alert" || item.expiry?.severity === "alert"} words={[item.suspect ? CELLS.suspect : undefined, item.expiry?.headline].filter((word) => word !== undefined).join(". ")} />}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="bf-positions__illustration">{STAGE.illustration}</p>
      </Stage>
      <div className="bf-screen bf-cells">
        <CellNotices />
        <MissingCellDetails />
        {cells.length === 0 && <p className="bf-panel__note">{CELLS.intro}</p>}
        <div className="bf-position-rows">
          {/* The positions are right above, on the stage; each value names its own for a screen reader. */}
          <PositionRow label={CELLS.lastAir} values={positions.map(({ position, latest }) => ({ position, value: latest.air?.raw }))} />
          <PositionRow label={CELLS.lastOxygen} values={positions.map(({ position, latest }) => ({ position, value: latest.oxygen?.raw }))} />
          <div className="bf-position-rows__row">
            <p className="bf-position-rows__label">{CELLS.expires}</p>
            <ul className="bf-position-rows__values bf-position-rows__values--dates">
              {positions.map(({ position, entry }) => <li key={position}><span className="bf-sr-only">{CELLS.position(position)}: </span>{withoutDetails.has(position) ? CELLS.noDetails : <ExpiryDate entry={entry} today={today} />}</li>)}
            </ul>
          </div>
        </div>
        {positions.filter(({ latest }) => latest.newerLeftOut).map(({ position }) => <Callout key={position} title={`${CELLS.position(position)}. ${STATUS.newerUnresolved}`} tone="caution" />)}
        {positions.filter(({ latest }) => latest.orderUnknown).map(({ position }) => <Callout key={position} title={`${CELLS.position(position)}. ${STATUS.readingOrder}`} tone="caution" />)}
        {shown !== undefined && (
          <section aria-labelledby="cells-position" className="bf-panel">
            <div className="bf-cells__head">
              <h2 className="bf-panel__title bf-cells__position" id="cells-position">{CELLS.position(shown.position)}</h2>
              {shown.entry !== undefined && <p className="bf-cells__cell"><span className="bf-reading">{shown.entry.record.serial}</span>, {shown.entry.record.sensorType === "" ? CELLS.noType : shown.entry.record.sensorType}</p>}
            </div>
            {shown.entry === undefined ? <p className="bf-panel__empty">{withoutDetails.has(shown.position) ? CELLS.noDetails : CELLS.emptyPosition}</p> : (
              <>
                {shown.due === undefined ? <ExpiryLine entry={shown.entry} today={today} /> : <DueCellNotices brief due={shown.due} />}
                <OpenCell entry={shown.entry} />
              </>
            )}
          </section>
        )}
        <CellSection cells={spares} empty={othersWithoutDetails(cells, cellEvents, "spare").length === 0 ? CELLS.noSpares : CELLS.noneWithDetails} id="cells-spares" title={CELLS.sparesTitle} today={today} />
        <CellSection cells={retired} empty={othersWithoutDetails(cells, cellEvents, "retired").length === 0 ? CELLS.noRetired : CELLS.noneWithDetails} id="cells-retired" title={CELLS.retiredTitle} today={today} />
      </div>
    </>
  );
}

/** One measure across the four positions, each value exactly as typed. */
function PositionRow({ label, values }: { readonly label: string; readonly values: readonly { readonly position: CellPosition; readonly value: string | undefined }[] }) {
  return (
    <div className="bf-position-rows__row">
      <p className="bf-position-rows__label">{label}</p>
      <ul className="bf-position-rows__values">
        {values.map(({ position, value }) => (
          <li data-missing={value === undefined ? "" : undefined} key={position}><span className="bf-sr-only">{CELLS.position(position)}: </span>{value ?? CELLS.none}</li>
        ))}
      </ul>
    </div>
  );
}

function expiryOf(entry: CellEntry, today: string) {
  const expiry = cellExpiry(entry.record);
  const level = expiryLevel(expiry, today);
  return { expiry, level, message: describeExpiry(expiry, level, entry.state.status, entry.record.doNotUseAfter) };
}

/** The date a cell expires, in its own severity. What the date rests on is under the chosen position. */
function ExpiryDate({ entry, today }: { readonly entry: CellEntry | undefined; readonly today: string }) {
  if (entry === undefined) return <span className="bf-position-rows__none">{CELLS.noCell}</span>;
  const { expiry, level, message } = expiryOf(entry, today);
  const tone = severityTone(message.severity);
  const date = expiry.expiresOn === undefined ? CELLS.expiryUnknown : formatCalendarDate(expiry.expiresOn);
  return (
    <span className="bf-expiry" data-tone={tone}>
      {level !== "none" && tone !== "info" && <Mark alert={tone === "alert"} words={`${message.headline}. `} />}
      <span>{level === "expired" ? `${CELLS.expired} ${date}` : date}{expiry.estimated && <span className="bf-expiry__estimate"> {CELLS.estimate}</span>}</span>
    </span>
  );
}

/** A cell with nothing due: its expiry line, and the estimate said plainly when the date is one. */
function ExpiryLine({ entry, today }: { readonly entry: CellEntry; readonly today: string }) {
  const { message } = expiryOf(entry, today);
  return <p className="bf-cells__expiry">{message.headline}{message.detail === "" ? "" : `. ${message.detail}`}</p>;
}

function OpenCell({ entry }: { readonly entry: CellEntry }) {
  return (
    <button className="bf-button bf-button--secondary" onClick={() => selectCell(entry.record.id)} type="button">
      <span className="bf-button__label"><span className="bf-sr-only">{CELLS.serial} {entry.record.serial} </span>{CELLS.open}</span>
    </button>
  );
}

function CellSection({ id, title, cells, empty, today }: { readonly id: string; readonly title: string; readonly cells: readonly CellEntry[]; readonly empty: string; readonly today: string }) {
  return (
    <section aria-labelledby={id} className="bf-panel">
      <h2 className="bf-panel__title" id={id}>{title}</h2>
      {cells.length === 0 ? <p className="bf-panel__empty">{empty}</p> : <ul className="bf-rows">{cells.map((entry) => <li key={entry.record.id}><CellRow entry={entry} today={today} /></li>)}</ul>}
    </section>
  );
}

/** One cell in a list: serial, type, the expiry headline in its own severity, and a suspect mark. */
function CellRow({ entry, today }: { readonly entry: CellEntry; readonly today: string }) {
  const { record, state } = entry;
  const { message } = expiryOf(entry, today);
  const tone = severityTone(message.severity);
  return (
    // The content names the button, so its expiry and suspect mark are announced with the serial.
    <button className="bf-row" onClick={() => selectCell(record.id)} type="button">
      <span className="bf-row__body">
        <span className="bf-row__title"><span className="bf-sr-only">{CELLS.serial} </span>{record.serial} </span>
        <span className="bf-row__note">{record.sensorType === "" ? CELLS.noType : record.sensorType}</span>
        {tone === "info" ? <span className="bf-row__note">{message.headline}</span> : <StatusBadge tone={tone}>{message.headline}</StatusBadge>}
        {state.suspect && state.status !== "retired" && <StatusBadge tone={severityTone(SUSPECT_CELL_NOTE.severity)}>{CELLS.suspect}</StatusBadge>}
      </span>
      <ChevronRightIcon className="bf-icon bf-row__chevron" />
    </button>
  );
}
