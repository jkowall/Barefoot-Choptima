/**
 * The one place that turns a command's outcome into what a screen shows. Every caller uses it, so
 * a refusal, a failed write, and a busy command read the same everywhere:
 *
 * - busy: another command is still being written. Nothing is shown and the control stays usable;
 * - an engine refusal: "Not recorded", with the reason in the app's words, in the alert treatment,
 *   except a step held for an earlier one, which is a caution;
 * - a run or cell deleted in another tab first: "Not recorded", saying so; storage kept nothing;
 * - a run, or the cells, changed in another tab after this one checked the command: "Not recorded",
 *   saying so;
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
  /** The treatment. Absent means the alert treatment, as for every failure. */
  readonly tone?: "alert" | "caution";
}

/**
 * Refusals shown in the caution treatment: nothing failed or went out of range, and the step is
 * held for one that comes before it (documentation/engine.md, rule 8.7).
 */
const CAUTION_REFUSALS: ReadonlySet<string> = new Set(["earlier-step-pending"]);

/** `stepLabel` lets a refusal name the step it points to; callers that know the run's content pass it. */
export function outcomeMessage(outcome: { readonly ok: true } | IssueFailure, stepLabel?: (stepId: string) => string): ScreenMessage | undefined {
  if (outcome.ok || "busy" in outcome) return undefined;
  if ("error" in outcome) {
    if (outcome.error.code === "idle-gap") return undefined;
    const body = commandErrorText(outcome.error, stepLabel);
    return CAUTION_REFUSALS.has(outcome.error.code) ? { title: ERRORS.commandTitle, body, tone: "caution" } : { title: ERRORS.commandTitle, body };
  }
  if ("deleted" in outcome) return { title: ERRORS.commandTitle, body: ERRORS.runDeletedBody };
  if ("changed" in outcome) return { title: ERRORS.commandTitle, body: ERRORS.runChangedBody };
  if ("cellsChanged" in outcome) return { title: ERRORS.commandTitle, body: ERRORS.stepCellsChangedBody };
  return { title: ERRORS.notSavedTitle, body: ERRORS.notSavedBody };
}

/** The same for a cell action or a cell's details: undefined when the action was not offered. */
export function cellOutcomeMessage(outcome: CellOutcome | undefined): ScreenMessage | undefined {
  if (outcome === undefined || outcome.ok || "busy" in outcome) return undefined;
  if ("deleted" in outcome) return { title: ERRORS.commandTitle, body: ERRORS.cellDeletedBody };
  if ("conflict" in outcome) return { title: ERRORS.notSavedTitle, body: ERRORS.cellChangedBody };
  if ("cellsChanged" in outcome) return { title: ERRORS.commandTitle, body: ERRORS.cellsChangedBody };
  return { title: ERRORS.notSavedTitle, body: ERRORS.notSavedBody };
}

/** A message from `outcomeMessage`, announced because it follows the diver's own action. */
export function OutcomeCallout({ message }: { readonly message: ScreenMessage | undefined }) {
  if (message === undefined) return null;
  return <Callout announce title={message.title} tone={message.tone ?? "alert"}>{message.body}</Callout>;
}
