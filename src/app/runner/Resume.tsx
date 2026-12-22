import { useMemo, useState } from "react";
import { foldRun, nextStep, orderedSteps, resumeRun, reopenStep, reverificationKind, reverifyStep, stepsToReverify } from "../../engine";
import type { CommandContext, CommandResult, RunEvent, RunState } from "../../engine";
import { AddedBadge, Button, OriginNote, ReasonDialog, RedoIcon, ResumePanel, StepCard, StepList, StepRow } from "../../ui";
import { listTitle, addedMarkFor, allFieldsAddedNote, findStep, type RunContent } from "../content";
import { formatSpan, formatTime } from "../format";
import { draftsSettled, issueOn, useApp, type IssueOutcome, type LoadedRun } from "../store";
import { outcomeMessage, OutcomeCallout, type ScreenMessage } from "../outcome";
import { RESUME, RUNNER } from "../words";
import { REASON_MAX_LENGTH } from "../limits";
import { previewContext, reopenDescription } from "./preview";
import { recordedEntries } from "./values";

/**
 * The message for a command's outcome. When another tab changed the run first, the run is read
 * again, which can take this panel off the screen, so that message goes to the runner instead.
 */
function routed(outcome: IssueOutcome, onRunChanged: ((message: ScreenMessage) => void) | undefined): ScreenMessage | undefined {
  const message = outcomeMessage(outcome);
  if (!outcome.ok && "changed" in outcome && message !== undefined && onRunChanged !== undefined) {
    onRunChanged(message);
    return undefined;
  }
  return message;
}

/** Every action here is on the run this panel shows, so it is refused when the run changed since. */
async function send(
  run: LoadedRun,
  make: (context: CommandContext, current: RunState) => CommandResult,
  onRunChanged?: (message: ScreenMessage) => void,
): Promise<ScreenMessage | undefined> {
  return routed(await issueOn(run, make), onRunChanged);
}

/**
 * The steps a return would ask the diver to recheck, worked out by the engine itself: the resume
 * event the engine would issue, folded with the run's events and never stored. Nothing is written
 * until the diver records the return. Which steps await a recheck does not depend on when the
 * return happens, so the preview is stamped just after the run's last event, with a fixed id: it
 * is worked out once per change of the run's events, with no clock and no random draw.
 */
function previewRecheck(content: RunContent, run: LoadedRun): number {
  const context = previewContext(run.state);
  if (context === undefined) return 0;
  const event = resumeRun(content.definition, run.state, {}, context);
  if (!event.ok) return 0;
  const state = foldRun([...run.events, event.value]);
  return state === null ? 0 : stepsToReverify(content.definition, state).length;
}

/**
 * The run sat idle past the diver's threshold, or for a time no clock can tell (engine.md 8.1): the
 * engine refuses everything until the return is recorded.
 */
export function ReturnGate({ run, content, gapSeconds, onAbandon, onRunChanged }: {
  readonly run: LoadedRun;
  readonly content: RunContent;
  /** Undefined when no clock can tell how long the run sat. */
  readonly gapSeconds: number | undefined;
  readonly onAbandon: () => void;
  /** When another tab changed the run first and nothing was recorded. */
  readonly onRunChanged?: (message: ScreenMessage) => void;
}) {
  const { busy } = useApp();
  const [error, setError] = useState<ScreenMessage | undefined>(undefined);
  const awaiting = useMemo(() => previewRecheck(content, run), [content, run]);
  return (
    <>
      <OutcomeCallout message={error} />
      <ResumePanel
        actions={(
          <>
            <Button disabled={busy} onClick={() => void send(run, (context, current) => resumeRun(content.definition, current, {}, context), onRunChanged).then(setError)} size="large" variant="primary">{RESUME.record}</Button>
            <Button disabled={busy} onClick={onAbandon} variant="secondary">{RUNNER.abandon}</Button>
          </>
        )}
        awaiting={awaiting}
        awaitingLabel={RESUME.awaitingLabel}
        gap={gapSeconds === undefined ? RESUME.gapUnknown : formatSpan(gapSeconds)}
        gapLabel={RESUME.gapLabel}
        title={gapSeconds === undefined ? RESUME.titleUnknown : RESUME.title}
      >
        {gapSeconds === undefined && <p>{RESUME.unknownBody}</p>}
        <p>{awaiting === 0 ? RESUME.noneAwaiting : RESUME.body}</p>
      </ResumePanel>
    </>
  );
}

/** The gap the latest return recorded, in words. */
function lastResumeGap(events: readonly RunEvent[]): string {
  const latest = events.filter((event) => event.type === "run.resumed").sort((a, b) => (a.hlc < b.hlc ? 1 : -1))[0];
  if (latest === undefined) return "";
  return latest.gapSeconds === undefined ? RESUME.gapUnknown : formatSpan(latest.gapSeconds);
}

/**
 * After the return: the hold point, then each completed step awaiting re-verification, most
 * recent first (the engine's order). The first is in focus; confirming records a confirmation
 * only and never replaces a recorded value or a timer record.
 */
export function Recheck({ run, content, awaiting, onAbandon, onReopenedWith, onRunChanged }: {
  readonly run: LoadedRun;
  readonly content: RunContent;
  readonly awaiting: readonly string[];
  readonly onAbandon: () => void;
  /** Called with the reopened step and every step reopened with it, once the reopening is recorded. */
  readonly onReopenedWith?: (stepIds: readonly string[]) => void;
  /** When another tab changed the run first and nothing was recorded. */
  readonly onRunChanged?: (message: ScreenMessage) => void;
}) {
  const { busy } = useApp();
  const { definition, text } = content;
  const [error, setError] = useState<ScreenMessage | undefined>(undefined);
  const [reopening, setReopening] = useState(false);
  const held = nextStep(definition, run.state);
  const heldText = held ? text.steps[held.stepId]?.action : undefined;
  const heldAdded = held ? addedMarkFor(content, held.stepId) : undefined;
  const [first, ...rest] = awaiting;
  const located = first === undefined ? undefined : findStep(definition, first);
  const added = first === undefined ? undefined : addedMarkFor(content, first);
  const stepState = first === undefined ? undefined : run.state.steps[first];
  const index = orderedSteps(definition, run.state).findIndex((view) => view.stepId === first) + 1;
  const label = located ? RUNNER.stepLabel(located.step.officialNumber, index) : "";
  // A step with a timer, or one the content marks to be redone (Survival's flush and calibration), is
  // never confirmed after a gap: its one action is the reopen, and the diver runs it again.
  const runAgain = first !== undefined && reverificationKind(definition, first) === "run-again";
  const reopenButton = (variant: "primary" | "secondary") => (
    <Button disabled={busy} icon={<RedoIcon />} onClick={() => setReopening(true)} size={variant === "primary" ? "large" : "default"} variant={variant}>
      {runAgain ? RESUME.reopenToRunAgain(label) : RUNNER.reopenToRedo}
    </Button>
  );
  return (
    <div className="bf-runner__stack">
      <OutcomeCallout message={error} />
      <ResumePanel
        actions={<Button disabled={busy} onClick={onAbandon} variant="secondary">{RUNNER.abandon}</Button>}
        awaiting={awaiting.length}
        awaitingLabel={RESUME.awaitingLabel}
        gap={lastResumeGap(run.events)}
        gapLabel={RESUME.gapLabel}
        title={RESUME.recheckTitle}
      >
        <p>{RESUME.recheckBody}</p>
        <p className="bf-panel__note">{RESUME.recheckOrigin}</p>
        {held && (
          <p className="bf-resume-held">
            <span>{RESUME.heldAt}</span>
            {held.officialNumber !== null && <span className="bf-reading">{held.officialNumber}</span>}
            <span>{heldText}</span>
            {heldAdded && <AddedBadge label={heldAdded.label} />}
            {heldAdded?.note && <OriginNote note={heldAdded.note} />}
          </p>
        )}
      </ResumePanel>
      {first !== undefined && located !== undefined && (
        <StepCard
          action={text.steps[first]?.action ?? first}
          {...(added ? { added } : {})}
          {...(stepState?.completedAt ? { completedAt: formatTime(stepState.completedAt) } : {})}
          listTitle={listTitle(text)}
          officialNumber={located.step.officialNumber}
          primaryAction={runAgain
            ? reopenButton("primary")
            : <Button disabled={busy} onClick={() => void send(run, (context, current) => reverifyStep(definition, current, { stepId: first }, context), onRunChanged).then(setError)} size="large" variant="primary">{RESUME.confirm(label)}</Button>}
          recorded={stepState ? recordedEntries(located.step, stepState.values, text) : undefined}
          {...(allFieldsAddedNote(located.step) === undefined ? {} : { recordedNote: allFieldsAddedNote(located.step) })}
          reverifyLabel={RESUME.recheckNow}
          reverifyText={text.steps[first]?.reverify ?? ""}
          {...(runAgain ? {} : { secondaryActions: reopenButton("secondary") })}
          {...(text.sections[located.sectionId]?.title ? { sectionTitle: text.sections[located.sectionId]?.title ?? "" } : {})}
          state="reverify"
        />
      )}
      {rest.length > 0 && (
        <StepList label={RESUME.awaitingLabel}>
          {rest.map((stepId) => {
            const step = findStep(definition, stepId);
            const completedAt = run.state.steps[stepId]?.completedAt;
            const rowAdded = addedMarkFor(content, stepId);
            return <StepRow action={text.steps[stepId]?.action ?? stepId} {...(rowAdded ? { added: rowAdded } : {})} key={stepId} officialNumber={step?.step.officialNumber ?? null} state="reverify" {...(completedAt ? { time: formatTime(completedAt) } : {})} />;
          })}
        </StepList>
      )}
      <ReasonDialog
        confirmLabel={RUNNER.reopenConfirm}
        description={reopening && first !== undefined ? reopenDescription(definition, run.state, first) : RUNNER.reopenDescription}
        maxLength={REASON_MAX_LENGTH}
        onCancel={() => setReopening(false)}
        onConfirm={(reason) => {
          setReopening(false);
          if (first === undefined) return;
          // As in the runner: queued draft writes are stamped before the reopening, never after it.
          void draftsSettled().then(() => issueOn(run, (context, current) => reopenStep(definition, current, { stepId: first, ...(reason === "" ? {} : { reason }) }, context)).then((outcome) => {
            setError(routed(outcome, onRunChanged));
            // The runner focuses the earliest reopened step, as a reopening from the step itself does.
            if (outcome.ok && outcome.event.type === "step.reopened") onReopenedWith?.([outcome.event.stepId, ...(outcome.event.alsoReopened ?? [])]);
          }));
        }}
        open={reopening}
        required={false}
        title={RUNNER.reopenTitle(label)}
      />
    </div>
  );
}
