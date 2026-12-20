/**
 * The one place that turns a command's outcome into what a screen shows. Every caller uses it, so
 * a refusal, a failed write, and a busy command read the same everywhere:
 *
 * - busy: another command is still being written. Nothing is shown and the control stays usable;
 * - an engine refusal: "Not recorded", with the reason in the app's words;
 * - a run or cell deleted in another tab first: "Not recorded", saying so; storage kept nothing;
 * - a failed write: "Not saved". The diver is never left believing an action was recorded.
 *
 * An idle-gap refusal shows nothing either: the runner replaces the step with the return panel.
 */
import { Callout } from "../ui";
import type { CellOutcome, IssueFailure } from "./store";
import { commandErrorText, ERRORS } from "./words";

export interface ScreenMessage {
  readonly title: string;
  readonly body: string;
}

export function outcomeMessage(outcome: { readonly ok: true } | IssueFailure): ScreenMessage | undefined {
  if (outcome.ok || "busy" in outcome) return undefined;
  if ("error" in outcome) {
    if (outcome.error.code === "idle-gap") return undefined;
    return { title: ERRORS.commandTitle, body: commandErrorText(outcome.error) };
  }
  if ("deleted" in outcome) return { title: ERRORS.commandTitle, body: ERRORS.runDeletedBody };
  return { title: ERRORS.notSavedTitle, body: ERRORS.notSavedBody };
}

/** The same for a cell action or a cell's details: undefined when the action was not offered. */
export function cellOutcomeMessage(outcome: CellOutcome | undefined): ScreenMessage | undefined {
  if (outcome === undefined || outcome.ok || "busy" in outcome) return undefined;
  if ("deleted" in outcome) return { title: ERRORS.commandTitle, body: ERRORS.cellDeletedBody };
  return { title: ERRORS.notSavedTitle, body: ERRORS.notSavedBody };
}

/** A message from `outcomeMessage`, announced because it follows the diver's own action. */
export function OutcomeCallout({ message }: { readonly message: ScreenMessage | undefined }) {
  if (message === undefined) return null;
  return <Callout announce title={message.title} tone="alert">{message.body}</Callout>;
}
