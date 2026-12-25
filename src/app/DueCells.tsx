/**
 * The cells that are due. Today lists them as short rows that open the cell's page
 * (`DueCellRows`); a build shows each one's full lines (`DueCellList`), above its first step and at
 * the top of its list of steps. Every word and severity comes from the cell wording module through
 * `dueCells`; an empty action line is not shown.
 */
import { Fragment } from "react";
import { Callout, ChevronRightIcon, severityTone, StatusBadge } from "../ui";
import { REPLACEMENT_RULE_NOTE, SUSPECT_CELL_NOTE } from "../engine/cells/messages";
import { cellsWithoutDetails, othersWithoutDetails, type DueCell } from "./due";
import { navigate } from "./hooks";
import { selectCell, useApp } from "./store";
import { CELLS, SYNC, TODAY } from "./words";

/** A cell in service whose details have not come here: it can be past its date, and no other line would say so, nor that it is marked suspect. And a change to a cell that is held here, which can be to its dates. */
export function MissingCellDetails({ inServiceOnly = false }: { readonly inServiceOnly?: boolean }) {
  const cells = useApp((state) => state.cells);
  const events = useApp((state) => state.cellEvents);
  const held = useApp((state) => state.cellsHeld.length > 0);
  const missing = cellsWithoutDetails(cells, events).map(({ cellId, position, suspect, suspectReason }) => (
    <Fragment key={cellId}>
      {suspect && <Callout title={`${CELLS.position(position)}: ${SUSPECT_CELL_NOTE.text}`} tone={severityTone(SUSPECT_CELL_NOTE.severity)}>{suspectReason}</Callout>}
      <Callout title={CELLS.noDetailsTitle(position)} tone="caution">{CELLS.noDetailsBody}</Callout>
    </Fragment>
  ));
  const spares = inServiceOnly ? [] : othersWithoutDetails(cells, events, "spare");
  const unmarked = spares.filter(({ suspect }) => !suspect).length;
  return (
    <>
      {held && <Callout title={SYNC.cellsHeldTitle} tone="caution">{SYNC.cellsHeld}</Callout>}
      {missing}
      {spares.filter(({ suspect }) => suspect).map(({ cellId, suspectReason }) => (
        <Callout key={cellId} title={CELLS.noDetailsSpareTitle} tone={severityTone(SUSPECT_CELL_NOTE.severity)}>
          {suspectReason !== undefined && <p>{CELLS.reason}: {suspectReason}</p>}
          <p>{CELLS.noDetailsSpareBody}</p>
        </Callout>
      ))}
      {unmarked > 0 && <Callout title={CELLS.noDetailsSparesTitle(unmarked)} tone="caution">{CELLS.noDetailsSparesBody}</Callout>}
    </>
  );
}

/**
 * Today's rows: which cell, its state in a badge, the date, and what to do. What the date rests on,
 * the dates not entered, and the reason a cell is suspect are on the cell's page, which the row
 * opens. Cells with no date share one line that says what to enter, under the last of them.
 */
export function DueCellRows({ due }: { readonly due: readonly DueCell[] }) {
  const enterDates = due.find(({ expiry, expiresOn }) => expiry !== undefined && expiresOn === undefined)?.expiry?.action;
  return (
    <>
      <ul className="bf-rows">
        {due.map(({ entry: { record }, position, suspect, expiry, expiresOn }) => (
          <li key={record.id}>
            {/* The content names the button, so its state and what to do are announced with the cell. */}
            <button className="bf-row" onClick={() => { selectCell(record.id); navigate("cells"); }} type="button">
              <span className="bf-row__body bf-due-row">
                <span className="bf-due-row__cell">
                  <span className="bf-row__title">{position === undefined ? TODAY.spare : TODAY.position(position)} </span>
                  <span className="bf-row__note"><span className="bf-sr-only">{TODAY.serial} </span>{record.serial} </span>
                </span>
                <span className="bf-due-row__state">
                  {suspect && <StatusBadge tone={severityTone(suspect.severity)}>{CELLS.suspect}</StatusBadge>}
                  {expiry && <StatusBadge tone={severityTone(expiry.severity)}>{expiry.headline}</StatusBadge>}
                </span>
                {suspect && <span className="bf-due-row__line">{REPLACEMENT_RULE_NOTE.text} </span>}
                {expiry && expiresOn !== undefined && <span className="bf-due-row__line">{expiry.detail} {expiry.action}</span>}
              </span>
              <ChevronRightIcon className="bf-icon bf-row__chevron" />
            </button>
          </li>
        ))}
      </ul>
      {enterDates !== undefined && <p className="bf-panel__note">{enterDates}</p>}
    </>
  );
}

export function DueCellList({ due }: { readonly due: readonly DueCell[] }) {
  return (
    <ul className="bf-due">
      {due.map((item) => (
        <li className="bf-due__item" key={item.entry.record.id}>
          <p className="bf-due__cell">
            <span>{item.position === undefined ? TODAY.spare : TODAY.position(item.position)}</span>
            <span className="bf-reading">{TODAY.serial} {item.entry.record.serial}</span>
          </p>
          <DueCellNotices due={item} />
        </li>
      ))}
    </ul>
  );
}

/** What is due for one cell: the suspect note with its reason, and the expiry message. `brief` leaves the basis to the cell's own page. */
export function DueCellNotices({ due, brief = false }: { readonly due: DueCell; readonly brief?: boolean }) {
  const { suspect, expiry, entry } = due;
  return (
    <>
      {suspect && <Callout title={suspect.text} tone={severityTone(suspect.severity)}>{entry.state.suspectReason}</Callout>}
      {expiry && (
        <Callout title={expiry.headline} tone={severityTone(expiry.severity)}>
          {[expiry.detail, brief ? "" : expiry.basis, ...expiry.missing, expiry.action].filter((line) => line !== "").map((line) => <p key={line}>{line}</p>)}
        </Callout>
      )}
    </>
  );
}
