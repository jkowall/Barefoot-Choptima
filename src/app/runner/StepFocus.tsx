import { type ReactNode, useState } from "react";
import { addNote, cancelTimer, cellsByPosition, completeStep, foldCells, heldBy, reopenStep, skipStep, startTimer, stepWording, timerStatus, valuesForCompletion } from "../../engine";
import type { CommandContext, CommandResult, FieldInput, PressureUnit, RunState } from "../../engine";
import { SLOW_RESPONSE_NOTE } from "../../engine/cells/messages";
import type { CellsRevision } from "../../storage";
import { primeSignal } from "../../platform/signal";
import { Button, Callout, ConfirmDialog, InlineFlag, NoteIcon, ReasonDialog, RedoIcon, SkipIcon, StepCard, Timer, TimerIcon, formatDuration, severityTone } from "../../ui";
import type { StepVisualState } from "../../ui";
import { listTitle, addedMark, allFieldsAddedNote, fieldLabel, findStep, stepNote, usedSorbAlert, type RunContent } from "../content";
import { formatTime } from "../format";
import { deleteSpentDrafts, draftsSettled, issueOn, useApp, type LoadedRun } from "../store";
import { NOTE_MAX_LENGTH, REASON_MAX_LENGTH } from "../limits";
import { outcomeMessage, OutcomeCallout, type ScreenMessage } from "../outcome";
import { commandErrorText, RUNNER } from "../words";
import { reopenDescription, stepLabelFor } from "./preview";
import { analyzeGas } from "../../engine/gas";
import { GasNotices } from "./GasNotices";
import { StepFields, visibleFields } from "./StepFields";
import { recordedEntries } from "./values";

export interface StepFocusProps {
  readonly run: LoadedRun;
  readonly content: RunContent;
  readonly stepId: string;
  readonly now: number;
  readonly inputs: Readonly<Record<string, FieldInput>>;
  readonly onInput: (stepId: string, fieldId: string, value: FieldInput) => void;
  readonly stale: boolean;
  /** The unit this run records its pressures in. */
  readonly pressureUnit: PressureUnit;
  readonly position: { readonly index: number; readonly total: number };
  /** The way to the step before this one. Going there records nothing. */
  readonly back?: ReactNode;
  /** To the step after this one, offered once this one is completed or skipped. */
  readonly onNext: () => void;
  /** The list's progress, shown at the top of the card. */
  readonly progress?: ReactNode;
  /** After a completion or a skip. A completion has recorded what was typed, so its draft is gone. */
  readonly onCompleted: (stepId: string, how: "completed" | "skipped") => void;
  /** After a reopening that returned other steps to pending with this one: every step it reopened. */
  readonly onReopenedWith?: (stepIds: readonly string[]) => void;
  /**
   * When another tab changed the run first and nothing was recorded. The run is read again, which can
   * move the focus to another step, so the runner shows the message, not this step.
   */
  readonly onRunChanged?: (message: ScreenMessage) => void;
}

type Dialog = "skip" | "reopen" | "override" | "note" | "stop" | "restart" | undefined;

/**
 * A timer that has run this long is not thrown away at one tap: Stop and Restart ask first. Under
 * it they act at once, so a timer started by mistake is easy to clear.
 */
export const CONFIRM_TIMER_AFTER_SECONDS = 10;

/** The latest state of this run in the store, so a command is checked against what is stored. */
function latestState(runId: string, fallback: RunState): RunState {
  return useApp.getState().runs.find((candidate) => candidate.runId === runId)?.state ?? fallback;
}

/** Only the visible fields' inputs go to the engine; a field hidden by a condition holds no value. */
function inputsFor(visibleIds: readonly string[], inputs: Readonly<Record<string, FieldInput>>): Record<string, FieldInput> {
  const values: Record<string, FieldInput> = {};
  for (const id of visibleIds) {
    const value = inputs[id];
    if (value !== undefined) values[id] = value;
  }
  return values;
}

export function StepFocus({ run, content, stepId, now, inputs, onInput, stale, pressureUnit, position, back, onNext, progress, onCompleted, onReopenedWith, onRunChanged }: StepFocusProps) {
  const { definition, text } = content;
  const { settings, busy, deviceId, cellEvents, cellsRevision } = useApp();
  const [dialog, setDialog] = useState<Dialog>(undefined);
  const [error, setError] = useState<ScreenMessage | undefined>(undefined);
  const located = findStep(definition, stepId);
  const state = run.state;
  const stepState = state.steps[stepId];
  const status = stepState?.status ?? "pending";
  const nowIso = new Date(now).toISOString();
  // Rule 7.5: a timer started on another device never reaches its minimum here, nor does any while
  // this device's own id could not be read.
  const timer = located ? timerStatus(located.step, stepState, nowIso, deviceId ?? null) : ({ kind: "none" } as const);
  const elsewhere = timer.kind === "running" && timer.startedElsewhere === true;
  // Reaching the minimum is a visible change in the Timer. The tone and vibration come from
  // useTimerSignals at the app's root, so they sound on any screen, not only this one.

  // No screen assumes a pressure unit: first run guarantees the settings record, and with none the step renders nothing.
  if (located === undefined || settings === undefined) return null;
  const { step, sectionId } = located;
  const stepText = text.steps[stepId];
  const wording = stepText ? stepWording(stepText, state, status === "pending" ? { stepId, values: inputs } : undefined) : { action: stepId };
  const label = RUNNER.stepLabel(step.officialNumber, position.index);
  const visible = status === "pending" ? visibleFields(step, state, inputs) : [];
  const given = inputsFor(visible.map((field) => field.id), inputs);
  const check = status === "pending" ? valuesForCompletion(definition, state, { stepId, values: given, cellsByPosition: {} }) : undefined;
  const visual: StepVisualState = status === "pending" ? "active" : status === "skipped" ? "skipped" : stale ? "stale" : "completed";

  // Every action is on the run this screen shows: if it changes before the action is stored, here or
  // in another tab, or by an import, storage refuses it and the diver sees the run as it is now.
  const run1 = async (make: (context: CommandContext, current: RunState) => CommandResult, cells?: CellsRevision): Promise<boolean> => {
    setError(undefined);
    const outcome = await issueOn(run, make, cells);
    // A refusal that points to another step names it as this run's screens do.
    const message = outcomeMessage(outcome, (id) => stepLabelFor(definition, latestState(run.runId, state), id));
    if (!outcome.ok && "changed" in outcome && message !== undefined && onRunChanged !== undefined) {
      setError(undefined);
      onRunChanged(message);
    } else setError(message);
    if (outcome.ok && outcome.event.type === "step.reopened" && outcome.event.alsoReopened !== undefined && outcome.event.alsoReopened.length > 0) {
      onReopenedWith?.([outcome.event.stepId, ...outcome.event.alsoReopened]);
    }
    return outcome.ok;
  };

  const complete = async (overrideReason?: string) => {
    // A reading is recorded with the cell in service at its position, so only while that still
    // stands: the cells as this step showed them, with the values it showed, before any wait. By the
    // entries alone: one whose details are not here is in service all the same.
    const namesCells = visible.some((field) => "cell" in field && field.cell !== undefined);
    const installed = cellsByPosition(foldCells(cellEvents));
    await draftsSettled();
    const done = await run1((context, current) =>
      completeStep(definition, current, { stepId, values: given, cellsByPosition: installed, ...(overrideReason === undefined ? {} : { overrideReason }) }, context), namesCells ? cellsRevision : undefined);
    if (done) {
      // What comes next is decided before the stored draft is deleted: the run already shows the
      // completion, and waiting on the delete would show the next step before a pause point. Only a
      // draft this completion spent is deleted: one typed since, after a reopen in another tab, stays.
      onCompleted(stepId, "completed");
      await deleteSpentDrafts(run.runId, [stepId]);
    }
  };

  // Rule 8.7: a step held back by a pending earlier step of the redo takes no values, nor a timer,
  // until that step is done. Readings typed before the unit is calibrated would not describe it.
  const heldById = status === "pending" ? heldBy(definition, state, stepId) : undefined;
  const held = heldById === undefined ? undefined : RUNNER.heldEntry(stepLabelFor(definition, state, heldById));

  // Why the primary action is unavailable, when it is: a pending earlier step, the engine's own
  // value check, and the timer.
  let blocked: string | undefined;
  if (held !== undefined) {
    blocked = held;
  } else if (status === "pending" && check !== undefined && !check.ok) {
    if (check.error.code === "missing-value") {
      const labels = check.error.fieldIds.map((id) => {
        const field = step.fields.find((candidate) => candidate.id === id);
        return field ? fieldLabel(text, stepId, field) : id;
      });
      blocked = RUNNER.missingValues(labels.join(", "));
    } else {
      blocked = commandErrorText(check.error);
    }
  } else if (status === "pending" && elsewhere) {
    blocked = RUNNER.timerElsewhereBlocked;
  } else if (status === "pending" && timer.kind === "running" && !timer.minimumMet) {
    blocked = RUNNER.timerWaiting;
  }

  const slowMarked = (status === "pending"
    ? step.fields.filter((field) => field.role === "cell-slow-response" && given[field.id]?.kind === "toggle" && (given[field.id] as { on: boolean }).on)
    : step.fields.filter((field) => field.role === "cell-slow-response" && stepState?.values[field.id]?.kind === "toggle" && (stepState.values[field.id] as { on: boolean }).on)
  ).length > 0;

  const gases = stepState?.status === "completed" ? analyzeGas(step.fields, stepState.values) : [];

  // The content's alert for used granular absorbent: live while the diver chooses, then on what was recorded.
  const sorbAlert = status === "pending" ? usedSorbAlert(step, given) : status === "completed" && stepState ? usedSorbAlert(step, stepState.values) : undefined;

  // A timer started elsewhere has run for no time this device can tell.
  const elapsedSeconds = timer.kind === "running" && !elsewhere ? Math.floor(timer.elapsedMs / 1000) : 0;
  const askFirst = elapsedSeconds >= CONFIRM_TIMER_AFTER_SECONDS;
  const restart = () => { primeSignal(); void run1((context, current) => startTimer(definition, current, { stepId }, context)); };
  const stop = () => { void run1((context, current) => cancelTimer(definition, current, { stepId }, context)); };

  let timerElement = null;
  if (step.timer !== undefined && stepText?.timerLabel !== undefined && status === "pending" && elsewhere) {
    // No time is shown: none of it counts here. Restart times the minimum on this device.
    timerElement = (
      <Callout
        actions={(
          <>
            <Button disabled={busy} icon={<TimerIcon />} onClick={() => setDialog("override")} variant="secondary">{RUNNER.finishEarly}</Button>
            <Button disabled={busy} onClick={restart} variant="quiet">{RUNNER.restartTimer}</Button>
            <Button disabled={busy} onClick={stop} variant="quiet">{RUNNER.stopTimer}</Button>
          </>
        )}
        title={timer.kind === "running" && timer.deviceUnknown === true ? RUNNER.timerDeviceUnknownTitle : RUNNER.timerElsewhereTitle}
        tone="caution"
      >
        <p>{stepText.timerLabel}. {timer.kind === "running" && timer.deviceUnknown === true ? RUNNER.timerDeviceUnknownBody : RUNNER.timerElsewhereBody}</p>
      </Callout>
    );
  } else if (step.timer !== undefined && stepText?.timerLabel !== undefined && timer.kind === "recorded" && timer.unmeasured === true) {
    // Rule 7.6: no one clock gave the start and the end. The Timer would work out the time between
    // them all the same, and past the minimum it would read as done and leave the override out.
    timerElement = (
      <Callout title={RUNNER.timerUnmeasuredTitle} tone="caution">
        <p>{stepText.timerLabel}. {RUNNER.timerUnmeasuredBody(formatDuration(timer.record.minimumSeconds))}</p>
        {timer.record.override !== undefined && <p className="bf-timer__override"><span>{RUNNER.timerOverrideReason}</span>{timer.record.override.reason}</p>}
      </Callout>
    );
  } else if (step.timer !== undefined && stepText?.timerLabel !== undefined) {
    const record = timer.kind === "recorded" ? timer.record : undefined;
    const startedAt = timer.kind === "running" || timer.kind === "unreadable" ? Date.parse(timer.startedAt) : record ? Date.parse(record.startedAt) : undefined;
    const endedAt = record ? Date.parse(record.endedAt) : undefined;
    const overrideReason = record?.override?.reason;
    const running = timer.kind === "running";
    timerElement = (
      <Timer
        actions={status === "pending" && running ? (
          <>
            {!timer.minimumMet && <Button disabled={busy} onClick={() => setDialog("override")} variant="secondary">{RUNNER.finishEarly}</Button>}
            <Button disabled={busy} onClick={() => { if (askFirst) setDialog("restart"); else restart(); }} variant="quiet">{RUNNER.restartTimer}</Button>
            <Button disabled={busy} onClick={() => { if (askFirst) setDialog("stop"); else stop(); }} variant="quiet">{RUNNER.stopTimer}</Button>
          </>
        ) : undefined}
        label={stepText.timerLabel}
        minimumSeconds={step.timer.minimumSeconds}
        now={now}
        {...(startedAt === undefined || Number.isNaN(startedAt) ? {} : { startedAt })}
        {...(endedAt === undefined || Number.isNaN(endedAt) ? {} : { endedAt })}
        {...(overrideReason === undefined ? {} : { overrideReason })}
      />
    );
  }

  let primary: ReactNode;
  if (status === "pending") {
    primary = step.timer !== undefined && timer.kind === "not-started"
      ? <Button disabled={busy || held !== undefined} icon={<TimerIcon />} onClick={() => { primeSignal(); void run1((context, current) => startTimer(definition, current, { stepId }, context)); }} size="large" variant="primary">{RUNNER.startTimer}</Button>
      : <Button disabled={busy || blocked !== undefined} onClick={() => void complete()} size="large" variant="primary">{(stepState?.completions ?? 0) > 0 ? RUNNER.completeAgain(step.officialNumber) : RUNNER.complete(step.officialNumber)}</Button>;
  } else if (status === "completed" && stale) {
    primary = <Button disabled={busy} icon={<RedoIcon />} onClick={() => setDialog("reopen")} size="large" variant="primary">{RUNNER.redo}</Button>;
  } else {
    primary = <Button onClick={onNext} size="large" variant="secondary">{RUNNER.nextStep}</Button>;
  }

  const secondary = (
    <>
      {status === "pending" && <Button disabled={busy} icon={<SkipIcon />} onClick={() => setDialog("skip")} variant="quiet">{RUNNER.skip}</Button>}
      {status !== "pending" && !(status === "completed" && stale) && <Button disabled={busy} icon={<RedoIcon />} onClick={() => setDialog("reopen")} variant="quiet">{RUNNER.reopen}</Button>}
      <Button disabled={busy} icon={<NoteIcon />} onClick={() => setDialog("note")} variant="quiet">{RUNNER.addNote}</Button>
      {status === "completed" && stale && <Button onClick={onNext} variant="quiet">{RUNNER.nextStep}</Button>}
    </>
  );

  const sectionTitle = text.sections[sectionId]?.title;
  const note = stepNote(definition.id, stepId);
  const added = addedMark(step, text);
  const ran = formatDuration(elapsedSeconds);
  const minimumText = formatDuration(step.timer?.minimumSeconds ?? 0);

  return (
    <>
      <OutcomeCallout message={error} />
      <StepCard
        action={wording.action}
        backAction={back}
        {...(added ? { added } : {})}
        {...(stepState?.completedAt ? { completedAt: formatTime(stepState.completedAt) } : {})}
        detail={wording.detail ? <p>{wording.detail}</p> : undefined}
        listTitle={listTitle(text)}
        {...(note ? { note } : {})}
        notices={(blocked || slowMarked || sorbAlert || gases.length > 0) ? (
          <>
            {gases.map((group) => <GasNotices key={group.cylinder} group={group} />)}
            {sorbAlert && <Callout announce={status === "pending"} title={sorbAlert.text} tone={severityTone(sorbAlert.severity)} />}
            {slowMarked && <Callout title={SLOW_RESPONSE_NOTE.text} tone={severityTone(SLOW_RESPONSE_NOTE.severity)} />}
            {blocked && <InlineFlag tone="info">{blocked}</InlineFlag>}
          </>
        ) : undefined}
        officialNumber={step.officialNumber}
        position={position}
        primaryAction={primary}
        progress={progress}
        recorded={stepState?.status === "completed" ? recordedEntries(step, stepState.values, text) : undefined}
        {...(allFieldsAddedNote(step) === undefined ? {} : { recordedNote: allFieldsAddedNote(step) })}
        secondaryActions={secondary}
        {...(sectionTitle ? { sectionTitle } : {})}
        {...(stepState?.skippedReason ? { skippedReason: stepState.skippedReason } : {})}
        staleNote={stale ? <Callout title={RUNNER.staleTitle} tone="caution">{RUNNER.staleBody}</Callout> : undefined}
        state={visual}
        timer={timerElement}
      >
        {status === "pending" && held === undefined && step.fields.length > 0 && (
          <StepFields
            inputs={inputs}
            onChange={(fieldId, value) => onInput(stepId, fieldId, value)}
            pressureUnit={pressureUnit}
            state={state}
            step={step}
            text={text}
          />
        )}
      </StepCard>

      <ReasonDialog
        confirmLabel={RUNNER.skipConfirm}
        description={RUNNER.skipDescription}
        maxLength={REASON_MAX_LENGTH}
        onCancel={() => setDialog(undefined)}
        onConfirm={(reason) => { setDialog(undefined); void run1((context, current) => skipStep(definition, current, { stepId, reason }, context)).then((done) => { if (done) onCompleted(stepId, "skipped"); }); }}
        open={dialog === "skip"}
        title={RUNNER.skipTitle(label)}
      />
      <ReasonDialog
        confirmLabel={RUNNER.reopenConfirm}
        description={dialog === "reopen" ? reopenDescription(definition, state, stepId) : RUNNER.reopenDescription}
        maxLength={REASON_MAX_LENGTH}
        onCancel={() => setDialog(undefined)}
        onConfirm={(reason) => {
          setDialog(undefined);
          // Draft writes still queued are stamped first, so none typed before the reopening is stamped
          // after it and kept as fresh: a reopening of step 13 or 14 spends what was typed before it.
          void draftsSettled().then(() => run1((context, current) => reopenStep(definition, current, { stepId, ...(reason === "" ? {} : { reason }) }, context)));
        }}
        open={dialog === "reopen"}
        required={false}
        title={RUNNER.reopenTitle(label)}
      />
      <ReasonDialog
        confirmLabel={RUNNER.overrideConfirm}
        description={elsewhere ? RUNNER.overrideElsewhere(minimumText) : RUNNER.overrideDescription(ran, minimumText)}
        maxLength={REASON_MAX_LENGTH}
        onCancel={() => setDialog(undefined)}
        onConfirm={(reason) => { setDialog(undefined); void complete(reason); }}
        open={dialog === "override"}
        title={RUNNER.overrideTitle}
      />
      <ConfirmDialog
        body={RUNNER.stopTimerBody(formatDuration(elapsedSeconds))}
        confirmLabel={RUNNER.stopTimerConfirm}
        confirmTone="irreversible"
        onCancel={() => setDialog(undefined)}
        onConfirm={() => { setDialog(undefined); stop(); }}
        open={dialog === "stop"}
        title={RUNNER.stopTimerTitle}
      />
      <ConfirmDialog
        body={RUNNER.restartTimerBody(formatDuration(elapsedSeconds))}
        confirmLabel={RUNNER.restartTimerConfirm}
        confirmTone="irreversible"
        onCancel={() => setDialog(undefined)}
        onConfirm={() => { setDialog(undefined); restart(); }}
        open={dialog === "restart"}
        title={RUNNER.restartTimerTitle}
      />
      <ReasonDialog
        confirmLabel={RUNNER.noteConfirm}
        description={RUNNER.noteDescription}
        label={RUNNER.noteLabel}
        maxLength={NOTE_MAX_LENGTH}
        onCancel={() => setDialog(undefined)}
        onConfirm={(value) => { setDialog(undefined); void run1((context, current) => addNote(definition, current, { text: value, stepId }, context)); }}
        open={dialog === "note"}
        required={false}
        title={RUNNER.noteTitle}
      />
    </>
  );
}
