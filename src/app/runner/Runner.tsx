import { type ReactNode, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { abandonRun, cellsByPosition, completeRun, foldCells, heldBy, nextStep, orderedSteps, progress, staleSteps, stepsToReverify } from "../../engine";
import type { FieldInput } from "../../engine";
import { useWakeLock } from "../../platform/wakeLock";
import { AddedBadge, Button, Callout, ChevronLeftIcon, ConfirmDialog, EmptyState, EnlargeIcon, IconButton, ListIcon, OriginNote, ProgressStrip, RunIcon, ShrinkIcon, Stage, type StepVisualState } from "../../ui";
import { ManualName } from "../ManualName";
import { addedMarkFor, findStep, runPressureUnit, runTitle, type RunContent } from "../content";
import { useNow, navigate } from "../hooks";
import { useReturnGap } from "../returnGap";
import { deleteSpentDrafts, draftsSettled, issueOn, listDrafts, reloadRun, selectRun, thresholds, useApp, writeDraft, type LoadedRun } from "../store";
import { outcomeMessage, OutcomeCallout, type ScreenMessage } from "../outcome";
import { spendIds, spendKeys, spentSince } from "./completions";
import { ERRORS, GENERATION_SHORT, NAV, RUNNER, STAGE } from "../words";
import { standingOf } from "../standing";
import { ClashNotice } from "../ClashNotice";
import { HeldNotice, ReopenedNotice } from "../SyncNotices";
import { DueCellList, MissingCellDetails } from "../DueCells";
import { cellsWithoutDetails, dueCells } from "../due";
import { localCalendarDate } from "../format";
import { BackLink } from "../StageLink";
import { stepStill, unitStill } from "../stills";
import { useUnitModel } from "../unitModel";
import { scrubberMedia, stepCaption } from "./modelView";
import { Overview } from "./Overview";
import { chosenRunGone, pickRun } from "./pickRun";
import { RunDetails } from "./RunDetails";
import { Recheck, ReturnGate } from "./Resume";
import { StepFocus } from "./StepFocus";
import { StepModel } from "./StepModel";
import { Summary } from "./Summary";
import { UnheldRun } from "./UnheldRun";
import { inRunUnit, standingTyped, typedIn, withInput, type Typed } from "./typedFor";
import { initialRig } from "../../rig/config";
import { drawsModel } from "../../rig/webgl";

export function Runner() {
  const { runs, currentRunId, settings } = useApp();
  const run = pickRun(runs, currentRunId);
  const model = useUnitModel(settings?.generation, settings?.rig);
  // The runner's message lives here, above the active run and its summary: an action refused
  // because another tab finished or abandoned the run reloads it as ended, and the summary that
  // replaces the active run must still say that nothing was recorded.
  const [message, setMessage] = useState<{ readonly runId: string; readonly message: ScreenMessage | undefined } | undefined>(undefined);
  const gone = chosenRunGone(runs, currentRunId);
  // The run that the runner came to by itself is the one chosen from here on, so that its deletion
  // elsewhere is noticed and no other run takes its place under what the diver is typing. One that
  // had ended is let go again when the diver leaves: the next time, a run in progress comes first.
  const picked = currentRunId === undefined && run !== undefined ? run.runId : undefined;
  const ended = run !== undefined && run.state.status !== "active";
  const letGo = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (picked === undefined) return;
    letGo.current = ended ? picked : undefined;
    selectRun(picked);
  }, [picked, ended]);
  useEffect(() => () => {
    if (letGo.current !== undefined && useApp.getState().currentRunId === letGo.current) selectRun(undefined);
  }, []);
  if (settings === undefined) return null;
  if (gone) {
    return (
      <>
        <Stage illustration={STAGE.illustration} model={model} picture={settings.generation === undefined ? undefined : unitStill(settings.generation, settings.rig?.unit)} size="short" title={NAV.run} />
        <div className="bf-screen">
          <Callout actions={<Button onClick={() => { selectRun(undefined); navigate("today"); }} variant="primary">{RUNNER.goToday}</Button>} announce title={RUNNER.deletedTitle} tone="caution">
            <p>{RUNNER.deletedBody}</p>
          </Callout>
        </div>
      </>
    );
  }
  if (run === undefined) {
    return (
      <>
        <Stage illustration={STAGE.illustration} model={model} picture={settings.generation === undefined ? undefined : unitStill(settings.generation, settings.rig?.unit)} size="short" title={NAV.run} />
        <div className="bf-screen">
          <EmptyState action={<Button onClick={() => navigate("today")} variant="primary">{RUNNER.goToday}</Button>} icon={<RunIcon />} title={RUNNER.noRun}>
            {RUNNER.noRunBody}
          </EmptyState>
        </div>
      </>
    );
  }
  if (run.content === undefined) {
    return <UnheldRun key={run.runId} run={run} />;
  }
  const shown = message?.runId === run.runId ? message.message : undefined;
  const runId = run.runId;
  if (run.state.status !== "active") {
    return <Summary content={run.content} key={run.runId} message={shown} run={run} />;
  }
  return <ActiveRun content={run.content} error={shown} key={run.runId} run={run} setError={(next) => setMessage({ runId, message: next })} />;
}

type Drafts = Readonly<Record<string, Typed>>;

interface ActiveRunProps {
  readonly run: LoadedRun;
  readonly content: RunContent;
  /** The runner's message, kept by `Runner` so it outlives this run's end. */
  readonly error: ScreenMessage | undefined;
  readonly setError: (message: ScreenMessage | undefined) => void;
}

function ActiveRun({ run, content, error, setError }: ActiveRunProps) {
  const { busy, runs, cells, cellEvents, cellsHeld, settings } = useApp();
  const now = useNow();
  const { definition, text } = content;
  const state = run.state;
  const unitModel = useUnitModel(state.generation, settings?.rig);
  const [draws] = useState(drawsModel);
  const [view, setView] = useState<"step" | "overview">("step");
  const [modelLive, setModelLive] = useState(false);
  const [largeModel, setLargeModel] = useState(false);
  const [focus, setFocus] = useState<string | undefined>(undefined);
  const [pause, setPause] = useState<string | undefined>(undefined);
  const [drafts, setDrafts] = useState<Drafts>({});
  const [abandoning, setAbandoning] = useState(false);
  // The steps whose latest draft write failed: what was typed for them is kept only in this tab, so
  // a reload would lose it. Writes are queued in order, so each step's last result stands. A step
  // leaves once its draft is saved, or its values are recorded or spent by a completion.
  const [unsaved, setUnsaved] = useState<ReadonlySet<string>>(() => new Set());
  const markUnsaved = (stepIds: readonly string[], failed: boolean) => {
    setUnsaved((current) => {
      if (stepIds.every((stepId) => current.has(stepId) === failed)) return current;
      const next = new Set(current);
      for (const stepId of stepIds) {
        if (failed) next.add(stepId);
        else next.delete(stepId);
      }
      return next;
    });
  };
  const focusRef = useRef<HTMLDivElement>(null);
  useWakeLock(true);
  const gap = useReturnGap(run, now);

  // What the diver typed but did not complete survives a reload: it is read back from the drafts.
  useEffect(() => {
    let cancelled = false;
    void listDrafts(run.runId).then((list) => {
      if (cancelled) return;
      const loaded: Record<string, Typed> = {};
      for (const draft of list) loaded[draft.stepId] = typedIn(draft);
      setDrafts((current) => ({ ...loaded, ...current }));
    });
    return () => { cancelled = true; };
  }, [run.runId]);

  // A step completed here or in another tab reaches this one with a reload of the run. What this
  // tab holds typed for that step is spent then: it goes from the screen at once, so a reopened step
  // asks for fresh values and nothing typed before the completion is written again. Storage then
  // deletes the stored copy only if that completion spent it, judged in one transaction with the
  // run's events: a draft typed after the completion, once the step was reopened, here or in
  // another tab, is newer and stays, however late this tab learns of the completion. A draft that
  // stays comes back on screen, as a reload would show it, unless this tab typed for the step, or
  // saw it completed again, while storage was deciding. A reopening of Assembly's step 13 or 14
  // spends the same way what was typed for every step it names (rule 8.7): calibrating again takes
  // the unit apart, so readings typed for step 15 or later before it no longer describe the unit.
  const completionsSeen = useRef<{ readonly runId: string; readonly stamps: ReadonlyMap<string, string> } | undefined>(undefined);
  const draftTurns = useRef(new Map<string, number>());
  const nextTurn = (stepId: string): number => {
    const turn = (draftTurns.current.get(stepId) ?? 0) + 1;
    draftTurns.current.set(stepId, turn);
    return turn;
  };
  useEffect(() => {
    // By ids, not stamps: an imported reset may carry an earlier stamp than the latest seen.
    const stamps = spendKeys(run.events);
    const seen = completionsSeen.current;
    completionsSeen.current = { runId: run.runId, stamps };
    if (seen?.runId !== run.runId) return;
    const spent = spentSince(seen.stamps, stamps);
    if (spent.length === 0) return;
    setDrafts((current) => Object.fromEntries(Object.entries(current).filter(([stepId]) => !spent.includes(stepId))));
    markUnsaved(spent, false);
    const turns = new Map(spent.map((stepId) => [stepId, nextTurn(stepId)]));
    void deleteSpentDrafts(run.runId, spent).then((kept) => {
      const back = (kept ?? []).filter((draft) => draftTurns.current.get(draft.stepId) === turns.get(draft.stepId));
      if (back.length === 0) return;
      setDrafts((current) => ({ ...current, ...Object.fromEntries(back.map((draft) => [draft.stepId, typedIn(draft)])) }));
    });
  }, [run.events, run.runId]);

  // A reopening that takes other steps along (Assembly's step 13 or 14), recorded in another tab,
  // reaches this one with a reload of the run. The step this tab had chosen may now come after
  // pending steps of the redo, so the choice goes and the run continues from its next step, as it
  // does in the tab that reopened.
  const coupledSeen = useRef<{ readonly runId: string; readonly ids: ReadonlySet<string> } | undefined>(undefined);
  useEffect(() => {
    const ids = new Set(run.events.filter((event) => event.type === "step.reopened" && (event.alsoReopened?.length ?? 0) > 0).map((event) => event.id));
    const seen = coupledSeen.current;
    coupledSeen.current = { runId: run.runId, ids };
    if (seen?.runId !== run.runId) return;
    if ([...ids].some((id) => !seen.ids.has(id))) {
      setFocus(undefined);
      setPause(undefined);
    }
  }, [run.events, run.runId]);

  const onInput = (stepId: string, fieldId: string, value: FieldInput) => {
    // A step held back by a pending earlier step of the redo takes no values (rule 8.7).
    if (heldBy(definition, useApp.getState().runs.find((candidate) => candidate.runId === run.runId)?.state ?? state, stepId) !== undefined) return;
    const turn = nextTurn(stepId);
    // By the cells this screen shows, like the value that was typed into it.
    const typed = withInput(findStep(definition, stepId)?.step, drafts[stepId], cellsByPosition(foldCells(cellEvents)), fieldId, value);
    setDrafts((current) => ({ ...current, [stepId]: typed }));
    // A later keystroke or a completion since makes this result stale: the later one's stands.
    // The run as this tab knows it now: a draft typed before a completion or reopening it has not
    // heard of yet is then dropped by storage, not stamped as if typed after it.
    const known = useApp.getState().runs.find((candidate) => candidate.runId === run.runId)?.events ?? run.events;
    void writeDraft({ runId: run.runId, stepId, ...typed }, spendIds(known, stepId)).then((result) => {
      if (draftTurns.current.get(stepId) !== turn) return;
      if (result !== undefined && "dropped" in result) {
        // Storage kept nothing of this write, though nothing failed: the step was spent, or
        // another tab's later values stand. The screen shows what storage holds, and the run
        // as it stands is read again, so this tab hears of whatever changed it.
        markUnsaved([stepId], false);
        const stored = result.stored;
        setDrafts((current) => {
          const rest = Object.fromEntries(Object.entries(current).filter(([id]) => id !== stepId));
          return stored === undefined ? rest : { ...rest, [stepId]: typedIn(stored) };
        });
        setError({ title: ERRORS.notSavedTitle, body: stored === undefined ? ERRORS.draftDroppedBody : ERRORS.draftReplacedBody, tone: "caution" });
        void reloadRun(run.runId);
        return;
      }
      markUnsaved([stepId], result !== undefined);
    });
  };

  const views = orderedSteps(definition, state);
  const stale = staleSteps(definition, text, state);
  const next = nextStep(definition, state);
  const counts = progress(definition, state);
  const focusedId = focus !== undefined && views.some((candidate) => candidate.stepId === focus) ? focus : next?.stepId ?? stale[0];
  const title = runTitle(text, state.sectionIds);

  useEffect(() => {
    focusRef.current?.focus({ preventScroll: true });
    // Each step starts at the top, with its picture and its action in view.
    window.scrollTo(0, 0);
  }, [focusedId, pause, view]);

  const abandon = async () => {
    setAbandoning(false);
    // Details typed just before are written first: once the run ends, its record does not change.
    await draftsSettled();
    const outcome = await issueOn(run, (context, current) => abandonRun(definition, current, { linearityThresholds: thresholds(useApp.getState().settings) }, context));
    setError(outcomeMessage(outcome));
  };

  const abandonDialog = (
    <ConfirmDialog
      body={RUNNER.abandonBody}
      confirmLabel={RUNNER.abandonConfirm}
      confirmTone="irreversible"
      onCancel={() => setAbandoning(false)}
      onConfirm={() => void abandon()}
      open={abandoning}
      title={RUNNER.abandonTitle}
    />
  );

  // Rule 5.17: a run that cannot be finished shows no progress, so nothing in it reads as done.
  const unresolved = standingOf(run).kind !== "clear";
  const count = RUNNER.progress(counts.completed + counts.skipped, counts.applicable);
  // Where the run is held, and over the list of steps: its name, and how far it is.
  const band = (back: ReactNode) => (
    <Stage
      back={back}
      heading={title}
      illustration={STAGE.illustration}
      note={<><span>{GENERATION_SHORT[state.generation]}</span><ManualName kind={state.kind} />{!unresolved && <span className="bf-runner__count">{count}</span>}</>}
      model={unitModel}
      picture={unitStill(state.generation, settings?.rig?.unit)}
      size="band"
      title={NAV.run}
      titleHidden
    />
  );

  // Rule 5.17: records that clash, are incomplete, or could not be checked. The run is never finished: the
  // diver abandons it and starts the list again, so it never stands as a finished list.
  // Nothing more is done in it either: abandoning comes first, the steps offer nothing, and what was
  // recorded stays in reach below.
  if (unresolved) {
    return (
      <>
        {band(<BackLink to="today" />)}
        <div className="bf-screen bf-runner">
          <ClashNotice inRunner run={run} />
          <HeldNotice id={run.runId} of="run" />
          <OutcomeCallout message={error} />
          <div className="bf-runner__focus" ref={focusRef} tabIndex={-1}>
            <div className="bf-runner__footer">
              <Button disabled={busy} onClick={() => setAbandoning(true)} variant="secondary">{RUNNER.abandon}</Button>
            </div>
            <RunDetails key={run.runId} readOnly run={run} />
            <Overview content={content} recheck={stepsToReverify(definition, state)} stale={stale} state={state} />
          </div>
          {abandonDialog}
        </div>
      </>
    );
  }

  // What another device did to the run, said before anything more is recorded in it (sync.md section 7).
  const fromElsewhere = (
    <>
      <ReopenedNotice
        runId={run.runId}
        stepLabel={(stepId) => {
          const number = views.find((candidate) => candidate.stepId === stepId)?.officialNumber ?? null;
          return `${number === null ? "" : `${String(number)}. `}${text.steps[stepId]?.action ?? stepId}`;
        }}
      />
      <HeldNotice id={run.runId} of="run" />
    </>
  );

  // Rule 8.1: when no clock can tell how long the run sat, that is a gap like one past the threshold.
  // Rule 8.2: once shown, the return stays due whatever the clock reads next.
  if (gap.due) {
    return (
      <>
        {band(<BackLink to="today" />)}
        <div className="bf-screen bf-runner">
          <OutcomeCallout message={error} />
          {fromElsewhere}
          <ReturnGate content={content} gapSeconds={gap.gapSeconds} onAbandon={() => setAbandoning(true)} onRunChanged={setError} run={run} />
          {abandonDialog}
        </div>
      </>
    );
  }

  // The steps reopened together are run again in order: the earliest of them takes the focus, and
  // any pause point goes. A reopening from the recheck after a gap does the same, so a step chosen
  // before the gap, such as the prebreathe, does not stay in focus while steps before it are pending.
  const onReopenedWith = (stepIds: readonly string[]) => {
    setError(undefined);
    const latest = useApp.getState().runs.find((candidate) => candidate.runId === run.runId)?.state ?? state;
    setFocus(orderedSteps(definition, latest).find((candidate) => stepIds.includes(candidate.stepId))?.stepId);
    setPause(undefined);
  };

  const recheck = stepsToReverify(definition, state);
  if (recheck.length > 0) {
    return (
      <>
        {band(<BackLink to="today" />)}
        <div className="bf-screen bf-runner">
          <OutcomeCallout message={error} />
          {fromElsewhere}
          <Recheck awaiting={recheck} content={content} onAbandon={() => setAbandoning(true)} onReopenedWith={onReopenedWith} onRunChanged={setError} run={run} />
          {abandonDialog}
        </div>
      </>
    );
  }

  // Called once the completion or skip is recorded. By then the run's new state has already
  // rendered with the next pending step in focus, so these updates are applied at once: left to a
  // later render, the next section's first step would show before its pause point replaced it.
  // The view stays as the diver left it. A step completes only from the step view, so the view is
  // the list of steps here only when the diver opened it while the completion was being saved:
  // the list stays open, with the next step or the pause point behind it.
  const onCompleted = (stepId: string, how: "completed" | "skipped") => {
    flushSync(() => {
      // A message about an earlier action that was not recorded no longer applies.
      setError(undefined);
      if (how === "completed") {
        // The values are recorded in the run and the stored draft is deleted, so what was typed goes
        // too: reopening the step asks for fresh values, as it does after a reload.
        setDrafts((current) => Object.fromEntries(Object.entries(current).filter(([id]) => id !== stepId)));
        markUnsaved([stepId], false);
      }
      const latest = useApp.getState().runs.find((candidate) => candidate.runId === run.runId)?.state;
      setFocus(undefined);
      if (latest === undefined) return;
      const after = orderedSteps(definition, latest);
      const section = views.find((candidate) => candidate.stepId === stepId)?.sectionId;
      const sectionOpen = after.some((candidate) => candidate.sectionId === section && candidate.status === "pending");
      const upcoming = nextStep(definition, latest);
      if (section !== undefined && !sectionOpen && upcoming !== undefined && upcoming.sectionId !== section) setPause(section);
      else setPause(undefined);
    });
  };

  const finish = async () => {
    // Finish was offered for the run on screen, whose records fit together (rule 5.17). The command
    // is checked against that run, and storage appends it only while the log is still that one: an
    // import, or another tab's entry, that lands while this waits is never finished unseen.
    await draftsSettled();
    const outcome = await issueOn(run, (context, current) => completeRun(definition, current, { text, linearityThresholds: thresholds(useApp.getState().settings) }, context));
    setError(outcomeMessage(outcome));
  };

  const messages = (
    <>
      <OutcomeCallout message={error} />
      {fromElsewhere}
      {unsaved.size > 0 && <Callout announce title={ERRORS.notSavedTitle} tone="alert">{ERRORS.draftNotSavedBody}</Callout>}
    </>
  );

  // A build shows Today's lines for cells in service that are due: above the step until the first
  // step is completed, and at the top of the list of steps for the whole run.
  const isBuild = state.kind === "assembly" || state.kind === "survival";
  const dueInService = isBuild ? dueCells(cells, localCalendarDate(now)).filter((item) => item.entry.state.status === "in-service") : [];
  const anyCompleted = Object.values(state.steps).some((step) => step?.status === "completed");
  const duePanel = dueInService.length === 0 && !(isBuild && (cellsWithoutDetails(cells, cellEvents).length > 0 || cellsHeld.length > 0)) ? null : (
    <section aria-labelledby="run-due" className="bf-panel bf-runner__due">
      <h2 className="bf-panel__title" id="run-due">{RUNNER.dueTitle}</h2>
      <MissingCellDetails inServiceOnly />
      {dueInService.length > 0 && <DueCellList due={dueInService} />}
    </section>
  );

  if (view === "overview") {
    return (
      <>
        {band(<Button className="bf-stage__back" icon={<ChevronLeftIcon />} onClick={() => setView("step")} variant="secondary">{RUNNER.backToStep}</Button>)}
        <div className="bf-screen bf-runner">
          {messages}
          <div className="bf-runner__focus" ref={focusRef} tabIndex={-1}>
            {duePanel}
            <RunDetails key={run.runId} onRefused={(why) => setError({ title: ERRORS.notSavedTitle, body: why === "ended" ? ERRORS.detailsEndedBody : ERRORS.detailsUnresolvedBody, tone: "caution" })} run={run} />
            <Overview content={content} focusedId={focusedId} onOpen={(stepId) => { setFocus(stepId); setPause(undefined); setView("step"); }} stale={stale} state={state} />
            <div className="bf-runner__footer">
              <Button disabled={busy} onClick={() => setAbandoning(true)} variant="secondary">{RUNNER.abandon}</Button>
            </div>
          </div>
          {abandonDialog}
        </div>
      </>
    );
  }

  // The way back, as in any set of steps: to the step before the one on screen, whatever its state.
  // It only looks. A completed step shows what was recorded, and changes only once it is reopened.
  const backTo = (stepId: string | undefined) => {
    const view = stepId === undefined ? undefined : views.find((candidate) => candidate.stepId === stepId);
    if (view === undefined) return undefined;
    return (
      <Button className="bf-back" disabled={busy} icon={<ChevronLeftIcon />} onClick={() => { setPause(undefined); setFocus(view.stepId); }} size="large" variant="secondary">
        {RUNNER.back}<span className="bf-sr-only"> {RUNNER.backTo(RUNNER.stepLabel(view.officialNumber, views.indexOf(view) + 1))}</span>
      </Button>
    );
  };

  const atStep = pause === undefined && !(focus === undefined && next === undefined && stale.length === 0);
  // Between sections the stage shows what comes next; at a step, the part the step is about.
  const picturedId = pause === undefined ? focusedId : next?.stepId;
  const shownId = atStep || pause !== undefined ? picturedId : undefined;
  const rig = settings?.rig ?? initialRig;
  const scrubber = scrubberMedia(run, runs, rig);
  const picture = stepStill(state.generation, shownId, rig.unit, scrubber.media);
  const strip = <ProgressStrip sections={progressSections(views, stale, atStep ? focusedId : undefined)} />;
  const progressLine = <p className="bf-sr-only bf-runner__count">{count}</p>;

  let body;
  if (pause !== undefined && next !== undefined) {
    const done = views.filter((candidate) => candidate.sectionId === pause);
    const nextSection = text.sections[next.sectionId]?.title ?? next.sectionId;
    const nextAdded = addedMarkFor(content, next.stepId);
    body = (
      <section aria-labelledby="pause-title" className="bf-pause">
        {strip}
        <h2 id="pause-title">{RUNNER.pauseTitle(text.sections[pause]?.title ?? pause)}</h2>
        <p>{RUNNER.pauseDone(done.filter((candidate) => candidate.status === "completed").length, done.filter((candidate) => candidate.status === "skipped").length)}</p>
        <p className="bf-pause__next">
          <span>{RUNNER.pauseNext}</span>
          <span>{nextSection}</span>
          <span className="bf-pause__step">{next.officialNumber !== null && <span className="bf-reading">{next.officialNumber}</span>}{text.steps[next.stepId]?.action}{nextAdded && <AddedBadge label={nextAdded.label} />}</span>
          {nextAdded?.note && <OriginNote note={nextAdded.note} />}
        </p>
        <div className="bf-pause__actions">
          <div className="bf-action-row">
            {backTo(done.at(-1)?.stepId)}
            <Button onClick={() => setPause(undefined)} size="large" variant="primary">{RUNNER.pauseContinue(nextSection)}</Button>
          </div>
        </div>
      </section>
    );
  } else if (focus === undefined && next === undefined && stale.length === 0) {
    body = (
      <section aria-labelledby="finish-title" className="bf-pause">
        {strip}
        <h2 id="finish-title">{RUNNER.finishTitle}</h2>
        <p>{RUNNER.finishBody}</p>
        <div className="bf-pause__actions">
          <div className="bf-action-row">
            {backTo(views.at(-1)?.stepId)}
            <Button disabled={busy} onClick={() => void finish()} size="large" variant="primary">{RUNNER.finish(title)}</Button>
          </div>
          <Button disabled={busy} onClick={() => setAbandoning(true)} variant="secondary">{RUNNER.abandon}</Button>
        </div>
      </section>
    );
  } else if (focusedId !== undefined) {
    const index = views.findIndex((candidate) => candidate.stepId === focusedId);
    const typed = standingTyped(findStep(definition, focusedId)?.step, drafts[focusedId], cellsByPosition(foldCells(cellEvents)));
    const pressureUnit = runPressureUnit(run.events, Object.values(drafts).map((draft) => draft.values), settings?.pressureUnit ?? "bar");
    const inUnit = inRunUnit(typed.values, pressureUnit);
    body = (
      <>
        {!anyCompleted && duePanel}
        {typed.replaced.length > 0 && <Callout announce title={ERRORS.readingReplacedTitle(typed.replaced.join(" and "))} tone="caution">{ERRORS.readingReplacedBody}</Callout>}
        {typed.unknown.length > 0 && <Callout announce title={ERRORS.readingUnknownTitle(typed.unknown.join(", "))} tone="caution">{ERRORS.readingUnknownBody}</Callout>}
        {inUnit.other !== undefined && <Callout announce title={ERRORS.pressureUnitTitle(pressureUnit)} tone="caution">{ERRORS.pressureUnitBody(inUnit.other, pressureUnit)}</Callout>}
        <StepFocus
          back={backTo(views[index - 1]?.stepId)}
          content={content}
          inputs={inUnit.values}
          key={focusedId}
          now={now}
          onCompleted={onCompleted}
          onInput={onInput}
          onNext={() => {
            // Past the last step, the run goes to whatever is left: a pending step, one to redo, or the finish.
            const after = views[index + 1]?.stepId;
            setFocus(after === next?.stepId ? undefined : after);
          }}
          onReopenedWith={onReopenedWith}
          onRunChanged={setError}
          position={{ index: index + 1, total: views.length }}
          pressureUnit={pressureUnit}
          progress={strip}
          run={run}
          stale={stale.includes(focusedId)}
          stepId={focusedId}
        />
        <NextSteps content={content} steps={views.slice(index + 1).filter((candidate) => candidate.status === "pending").slice(0, 2)} />
      </>
    );
  }

  return (
    <div className="bf-first">
      <Stage
        actions={<Button icon={<ListIcon />} onClick={() => setView("overview")} variant="secondary">{RUNNER.allSteps}</Button>}
        back={<BackLink to="today" />}
        corner={modelLive && (
          <IconButton
            icon={largeModel ? <ShrinkIcon /> : <EnlargeIcon />}
            label={largeModel ? STAGE.shrink3d : STAGE.enlarge3d}
            onClick={() => setLargeModel(!largeModel)}
            title={largeModel ? STAGE.shrink3d : STAGE.enlarge3d}
          />
        )}
        illustration={STAGE.illustration}
        model={draws ? {
          content: <StepModel generation={state.generation} media={scrubber.media} onLive={setModelLive} rig={rig} step={shownId} />,
          large: largeModel,
          live: modelLive,
          ...stepCaption(state.generation, shownId, rig, scrubber),
        } : undefined}
        named={picture.label !== STAGE.wholeUnit}
        picture={picture}
        title={NAV.run}
        titleHidden
      />
      <div className="bf-lead bf-runner">
        {messages}
        {progressLine}
        <div className="bf-runner__focus" ref={focusRef} tabIndex={-1}>{body}</div>
        {abandonDialog}
      </div>
    </div>
  );
}

/** The next pending steps, where a wide screen has room for them under the step in focus. */
function NextSteps({ content, steps }: { readonly content: RunContent; readonly steps: ReturnType<typeof orderedSteps> }) {
  if (steps.length === 0) return null;
  return (
    <section aria-labelledby="next-steps" className="bf-next-steps">
      <h2 id="next-steps">{RUNNER.pauseNext}</h2>
      <ul>
        {steps.map((step) => {
          const added = addedMarkFor(content, step.stepId);
          return (
            <li key={step.stepId}>
              <span className="bf-next-steps__number">{step.officialNumber}</span>
              <span>{content.text.steps[step.stepId]?.action} {added && <AddedBadge label={added.label} />}</span>
              {added?.note && <OriginNote note={added.note} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Each step that applies, by section, in the state its overview row shows. */
function progressSections(views: ReturnType<typeof orderedSteps>, stale: readonly string[], focusedId: string | undefined) {
  const sections: { id: string; steps: { id: string; state: StepVisualState }[] }[] = [];
  for (const view of views) {
    let section = sections.find((candidate) => candidate.id === view.sectionId);
    if (section === undefined) sections.push(section = { id: view.sectionId, steps: [] });
    const visual = view.status === "completed" ? (stale.includes(view.stepId) ? "stale" : "completed") : view.status === "skipped" ? "skipped" : view.stepId === focusedId ? "active" : "pending";
    section.steps.push({ id: view.stepId, state: visual });
  }
  return sections;
}
