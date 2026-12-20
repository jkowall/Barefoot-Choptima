/**
 * A cell check result, in the words `describeLinearityResult` produces: the headline and summary
 * under the report's severity, each flag with its possible causes and its action, and the standing
 * notes, the last of which says what a surface check cannot show. Shared by the summary of a
 * finished list and a cell's page. Every word and every severity comes from
 * src/engine/cells/messages.ts; nothing here picks a tone.
 */
import type { LinearityReport } from "../engine/cells/messages";
import { Callout, severityTone } from "../ui";

export function CellCheckReport({ report }: { readonly report: LinearityReport }) {
  return (
    <>
      <Callout title={report.headline} tone={severityTone(report.severity)}>
        {report.summary.map((line) => <p key={line}>{line}</p>)}
      </Callout>
      {report.flags.map((flag) => (
        <Callout key={flag.headline + flag.detail} title={flag.headline} tone={severityTone(flag.severity)}>
          <p>{flag.detail}</p>
          {flag.causes.length > 0 && (
            <>
              <p className="bf-summary__causes-label">{flag.causesTitle}</p>
              <ol className="bf-summary__causes">{flag.causes.map((cause) => <li key={cause}>{cause}</li>)}</ol>
            </>
          )}
          {flag.action !== "" && <p>{flag.action}</p>}
        </Callout>
      ))}
      {report.notes.map((note) => <Callout key={note.text} title={note.text} tone={severityTone(note.severity)} />)}
    </>
  );
}
