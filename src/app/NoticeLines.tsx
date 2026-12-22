import type { Notice } from "../engine/cells/messages";
import { Callout, InfoIcon, severityTone } from "../ui";

/** Standing notes: a note reads as information; a caution or an alert takes its callout. `quiet` sets a note small, under a chart. */
export function NoticeLines({ notices, quiet = false }: { readonly notices: readonly Notice[]; readonly quiet?: boolean }) {
  return (
    <div className="bf-chart-notes">
      {notices.map((notice) =>
        notice.severity === "note" ? (
          <p className={quiet ? "bf-notice bf-notice--compact" : "bf-notice"} key={notice.text}><InfoIcon />{notice.text}</p>
        ) : (
          <Callout key={notice.text} title={notice.text} tone={severityTone(notice.severity)} />
        ),
      )}
    </div>
  );
}
