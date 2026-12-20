/**
 * The lines for cells that are due: a position or spare, the serial, the suspect note with its
 * reason, and the expiry message. Shared by Today and by a build (above its first step, and at the
 * top of its list of steps). Every word and severity comes from the cell wording module through
 * `dueCells`; an empty action line is not shown.
 */
import { Callout, severityTone } from "../ui";
import type { DueCell } from "./due";
import { TODAY } from "./words";

export function DueCellList({ due }: { readonly due: readonly DueCell[] }) {
  return (
    <ul className="bf-due">
      {due.map((item) => (
        <li className="bf-due__item" key={item.entry.record.id}>
          <p className="bf-due__cell">
            <span>{item.position === undefined ? TODAY.spare : TODAY.position(item.position)}</span>
            <span className="bf-reading">{TODAY.serial} {item.entry.record.serial}</span>
          </p>
          {item.suspect && (
            <Callout title={item.suspect.text} tone={severityTone(item.suspect.severity)}>
              {item.entry.state.suspectReason}
            </Callout>
          )}
          {item.expiry && (
            <Callout title={item.expiry.headline} tone={severityTone(item.expiry.severity)}>
              {[item.expiry.detail, item.expiry.basis, ...item.expiry.missing, item.expiry.action].filter((line) => line !== "").map((line) => <p key={line}>{line}</p>)}
            </Callout>
          )}
        </li>
      ))}
    </ul>
  );
}
