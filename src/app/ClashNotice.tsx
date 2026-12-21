import { Callout } from "../ui";
import type { Standing } from "./standing";
import { CONFLICT, conflictText } from "./words";

/**
 * Rule 5.17: the caution for a run whose merged records clash, or could not be checked. Violet,
 * never red or green: it says the records do not fit together and what to do, then names each
 * clash with the event it concerns. Nothing for a run whose records fit.
 */
export function ClashNotice({ standing, body = CONFLICT.body }: { readonly standing: Standing; readonly body?: string }) {
  if (standing.kind === "clear") return null;
  return (
    <Callout title={CONFLICT.title} tone="caution">
      <p>{standing.kind === "unchecked" ? CONFLICT.unchecked : body}</p>
      {standing.conflicts.length > 0 && <p>{CONFLICT.listTitle}:</p>}
      {standing.conflicts.map((conflict) => (
        <p key={`${conflict.eventId}-${conflict.kind}`}>
          {conflictText(conflict)} <span className="bf-reading">{conflict.eventId}</span>
        </p>
      ))}
    </Callout>
  );
}
