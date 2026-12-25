import { useEffect, useRef, useState } from "react";
import type { ChecklistKind, UnitGeneration } from "../checklists/types";
import { compareInstants, nextStep, progress } from "../engine";
import { AddedBadge, Button, Callout, CautionIcon, CheckIcon, ChevronRightIcon, ConfirmDialog, ExternalIcon, OriginNote, severityTone, Stage, StatusBadge } from "../ui";
import { dayLists, type DayList } from "./day";
import { DueCellRows, MissingCellDetails } from "./DueCells";
import { showStorageLine, useStorageFacts } from "./storageFacts";
import { addedMarkFor, currentContent, isNewerContent, listTitle, runTitle, titleOfRun } from "./content";
import { cellsUncertain, dueCells, mostUrgentFirst, undatedCells, type DueCell } from "./due";
import { formatDateTime, formatSpan, formatTimeOrDay, localCalendarDate, secondsBetween, splitSpan } from "./format";
import { clockNow, navigate, useNow } from "./hooks";
import { startList } from "./start";
import { unitStill } from "./stills";
import { useUnitModel } from "./unitModel";
import { BUILD_KINDS, currentUnitRuns, lastBuild, nextList, startBasis, type StartBasis } from "./startBasis";
import { useReturnGap } from "./returnGap";
import { noteOpenedFromTag, openSettingsSection, selectRun, staleThreshold, useApp, type LoadedRun } from "./store";
import { AFTER_DIVE_SECTION, buildFacts, END_OF_DAY_SECTION, type ListChoice } from "./suggest";
import { unresolvedLast } from "./omitted";
import { canGoOn, countedStates, isUnresolved, standingOf } from "./standing";
import { useSyncs } from "./sync";
import { CellNotices, SyncLine } from "./SyncNotices";
import { outcomeMessage, OutcomeCallout, type ScreenMessage } from "./outcome";
import { ACKNOWLEDGE, CONFLICT, DAY, ERRORS, GENERATION_SHORT, LIST_NAMES, RESUME, STAGE, SUGGESTION_REASONS, SYNC, TAG, TODAY, UNHELD } from "./words";
import { RigShortcut } from "../rig/RigViewer";
import { ManualName } from "./ManualName";
import { MaintenanceDue } from "./maintenance/DuePanel";
import { Paywall } from "./subscription/Paywall";
import { mayStartBuild } from "./subscription/state";
import { subscriptionGates } from "../platform/subscription";

const KINDS: readonly ChecklistKind[] = ["assembly", "survival", "preflight", "postDive"];
/** The Assembly step whose completion time Today reports as the prebreathe. */
const PREBREATHE_STEP_ID = "prebreathe";

function choiceTitle(choice: ListChoice, generation: UnitGeneration): string {
  const { text } = currentContent(choice.kind, generation);
  return runTitle(text, choice.sectionId === undefined ? undefined : [choice.sectionId]);
}

interface PendingStart {
  readonly choice: ListChoice;
  readonly title: string;
  readonly body: readonly string[];
  /** What the confirmation is about. It holds for that alone, so the start is refused once it changed. */
  readonly basis: StartBasis;
}

export function Today() {
  const uncertain = useApp(cellsUncertain);
  const { runs, cells, reminders, settings, busy, openedFromTag } = useApp();
  const now = useNow();
  const [pending, setPending] = useState<PendingStart | undefined>(undefined);
  const [error, setError] = useState<ScreenMessage | undefined>(undefined);
  // A build the diver asked for in the app without an active subscription, held while the paywall shows.
  const [gated, setGated] = useState<ListChoice | undefined>(undefined);
  // Counts start requests. A store answer for an older request, or one that arrives after Today
  // has closed, starts nothing.
  const startRequest = useRef(0);
  useEffect(() => () => {
    startRequest.current += 1;
  }, []);
  const storageFacts = useStorageFacts();
  const syncs = useSyncs();
  // First run guarantees a generation before Today shows; no screen assumes one.
  const generation = settings?.generation;
  const staleSeconds = staleThreshold(settings);
  const model = useUnitModel(generation, settings?.rig);
  // Another unit's lists say nothing about this one: not its build, nor where its diver is in the day,
  // and none stands in the way of a caution about this one.
  const unitRuns = currentUnitRuns({ runs, ...(settings === undefined ? {} : { settings }) });
  // Rule 5.17: a run whose merged records clash counts as no finished list, for the suggestion,
  // the last build, the stale-build acknowledgement, and the start from a Preflight tag alike.
  const states = countedStates(unitRuns);
  const facts = lastBuild({ runs, ...(settings === undefined ? {} : { settings }) }, now);
  // An unresolved run finished after every run that counts, whichever list it was.
  const unresolved = unresolvedLast(unitRuns);
  const unresolvedKind = unresolved === undefined ? "clear" : standingOf(unresolved).kind;
  // Its entries fit together, and this device may hold only part of them.
  const onlyHeld = unresolved?.hold !== undefined && standingOf({ events: unresolved.events, ...(unresolved.content === undefined ? {} : { content: unresolved.content }) }).kind === "clear";
  const [unresolvedTitle, unresolvedBody] = onlyHeld ? [SYNC.todayHoldTitle, SYNC.todayHoldBody]
    : unresolvedKind === "unchecked" ? [CONFLICT.todayUncheckedTitle, CONFLICT.todayUncheckedBody]
    : unresolvedKind === "incomplete" ? [CONFLICT.todayIncompleteTitle, CONFLICT.todayIncompleteBody]
    : [CONFLICT.todayTitle, CONFLICT.todayBody];
  const suggestion = nextList({ runs, ...(settings === undefined ? {} : { settings }) }, now);
  const today = localCalendarDate(now);
  const due = mostUrgentFirst(dueCells(cells, today));
  const undated = undatedCells(cells, today).length;
  const active = runs
    .filter((run) => run.state.status === "active")
    .sort((a, b) => compareInstants(b.state.lastEventAt, a.state.lastEventAt));
  // The runs that can go on: not one whose records are unresolved (rule 5.17), or whose list is not held.
  const going = active.filter(canGoOn);

  if (generation === undefined) return null;
  const storageLine = !syncs && showStorageLine(storageFacts, runs.length > 0 || cells.length > 0 || reminders.length > 0);

  const begin = async (choice: ListChoice, basis: StartBasis) => {
    setPending(undefined);
    setError(undefined);
    const outcome = await startList(choice, generation, basis);
    if (outcome.ok) navigate("run");
    else setError("basisChanged" in outcome ? { title: ERRORS.notStartedTitle, body: ERRORS.startChangedBody, tone: "caution" } : outcomeMessage(outcome));
  };

  const requestStart = (choice: ListChoice) => {
    // In the apps, only a new build needs the subscription. Nothing else is gated, and a run
    // already in progress is never stopped. The website never gates, so it never waits here.
    const request = ++startRequest.current;
    if (BUILD_KINDS.has(choice.kind) && subscriptionGates()) {
      void mayStartBuild().then((allowed) => {
        if (request !== startRequest.current) return;
        if (allowed) continueStart(choice);
        else setGated(choice);
      });
      return;
    }
    continueStart(choice);
  };

  const continueStart = (choice: ListChoice) => {
    // Judged by the records and the clock now, not by the render that asked: in the apps a store check
    // or a purchase can run in between, possibly across midnight on a cell's expiry date.
    const basis = startBasis(choice, useApp.getState(), clockNow());
    if (basis.acknowledgements.length === 0) {
      void begin(choice, basis);
      return;
    }
    const last = basis.build?.latest;
    const body = basis.build === undefined
      ? [ACKNOWLEDGE.expiredBody]
      : [last === undefined ? ACKNOWLEDGE.staleNone : last.ageSeconds === undefined ? ACKNOWLEDGE.staleAhead : ACKNOWLEDGE.staleOld(formatSpan(last.ageSeconds), formatSpan(staleSeconds)), ...(basis.build?.others === undefined ? [] : [last?.ageSeconds === undefined ? TODAY.buildOrderAhead : TODAY.buildOrder]), ACKNOWLEDGE.staleBody];
    setPending({ choice, title: choiceTitle(choice, generation), body, basis });
  };

  const expiredToShow = pending?.basis.acknowledgements.filter((item) => item.kind === "expired-cell") ?? [];

  const suggestionPanel = (
    <section aria-label={TODAY.suggestedTitle} className="bf-suggestion">
      <h2 className="bf-suggestion__list">{choiceTitle(suggestion.primary, generation)}</h2>
      <ManualName kind={suggestion.primary.kind} />
      <p className="bf-suggestion__reason">{SUGGESTION_REASONS[suggestion.reason]}</p>
      {unresolved !== undefined && (
        <Callout title={unresolvedTitle} tone="caution">
          {unresolvedBody(titleOfRun(unresolved), formatDateTime(unresolved.state.endedAt ?? ""))}
        </Callout>
      )}
      <div className="bf-suggestion__actions">
        <Button disabled={busy} onClick={() => requestStart(suggestion.primary)} size="large" variant={going.length === 0 && openedFromTag !== true ? "primary" : "secondary"}>
          {TODAY.start(choiceTitle(suggestion.primary, generation))}
        </Button>
        <div className="bf-suggestion__others">
          {suggestion.alternatives.map((choice) => (
            <Button disabled={busy} key={`${choice.kind}-${choice.sectionId ?? ""}`} onClick={() => requestStart(choice)} variant="quiet">
              {TODAY.start(choiceTitle(choice, generation))}
            </Button>
          ))}
          <Button onClick={() => showSection("today-lists")} variant="quiet">{TODAY.anotherList}</Button>
        </div>
      </div>
    </section>
  );

  return (
    <>
      <div className="bf-first">
        <Stage
          illustration={STAGE.illustration}
          lead={<TodayFigures due={due} facts={facts} run={going[0]} />}
          model={model}
          picture={unitStill(generation, settings?.rig?.unit)}
          title={TODAY.title}
        />
        <div className="bf-lead">
          <OutcomeCallout message={error} />
          <SyncLine />
          <CellNotices />

          {openedFromTag === true && <TagPrompt active={active.filter((run) => unitRuns.includes(run))} busy={busy} onStart={() => { noteOpenedFromTag(false); requestStart({ kind: "preflight" }); }} />}

          <DiveDay generation={generation} lists={dayLists(states, going.filter((run) => unitRuns.includes(run)).map((run) => run.state), suggestion)} now={now} />

          {active.length > 0 ? (
            <section aria-label={TODAY.inProgress}>
              <ul className="bf-run-cards">
                {active.map((run) => <InProgress key={run.runId} now={now} primary={going[0] === run} run={run} />)}
              </ul>
            </section>
          ) : suggestionPanel}
        </div>
      </div>

    <div className="bf-screen">
      {active.length > 0 && (
        <div className="bf-panel">
          <p aria-hidden="true" className="bf-panel__title">{TODAY.suggestedTitle}</p>
          {suggestionPanel}
        </div>
      )}

      <div className="bf-screen__columns">
        <section aria-labelledby="today-build" className="bf-panel">
          <h2 className="bf-panel__title" id="today-build">{TODAY.buildTitle}</h2>
          <BuildFacts facts={facts} now={now} runs={runs} staleSeconds={staleSeconds} />
        </section>

        <section aria-labelledby="today-due" className="bf-panel">
          <h2 className="bf-panel__title" id="today-due" tabIndex={-1}>{TODAY.dueTitle}</h2>
          <MissingCellDetails />
          {due.length > 0 ? (
            <DueCellRows due={due} />
          ) : uncertain ? null : (
            <p className="bf-panel__empty">{cells.length === 0 ? TODAY.dueNoCells : undated === 0 ? TODAY.dueNone : TODAY.dueNoneUndated(undated)}</p>
          )}
        </section>
      </div>

      <MaintenanceDue today={today} />

      <RigShortcut generation={generation} />

      <section aria-labelledby="today-lists" className="bf-panel">
        <h2 className="bf-panel__title" id="today-lists" tabIndex={-1}>{TODAY.listsTitle}</h2>
        <p className="bf-panel__note">{TODAY.listsNote}</p>
        <ul className="bf-lists">
          {KINDS.map((kind) => {
            const { definition, text } = currentContent(kind, generation);
            const choices: readonly ListChoice[] = kind === "postDive" ? [{ kind, sectionId: AFTER_DIVE_SECTION }, { kind, sectionId: END_OF_DAY_SECTION }] : [{ kind }];
            return (
              <li className="bf-lists__item" key={kind}>
                <div className="bf-lists__head">
                  <h3>{listTitle(text)}</h3>
                  <StatusBadge tone="neutral">{GENERATION_SHORT[generation]}</StatusBadge>
                </div>
                <ManualName kind={kind} />
                <p className="bf-lists__purpose">{text.purpose}</p>
                <a className="bf-lists__source" href={definition.source.url} rel="noopener noreferrer" target="_blank">
                  <span>{TODAY.officialDocument}: {definition.source.title}, {definition.source.revision}</span>
                  <ExternalIcon />
                  <span className="bf-sr-only"> ({TODAY.opensNewTab})</span>
                </a>
                <div className="bf-lists__actions">
                  {choices.map((choice) => (
                    <Button disabled={busy} key={choice.sectionId ?? kind} onClick={() => requestStart(choice)} variant="secondary">
                      {TODAY.start(choiceTitle(choice, generation))}
                    </Button>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {storageLine && (
        <section aria-label={TODAY.storageLink} className="bf-storage-line">
          <p>{TODAY.storageLine}</p>
          <a
            href="#/settings"
            onClick={(event) => {
              event.preventDefault();
              openSettingsSection("records");
              navigate("settings");
            }}
          >
            {TODAY.storageLink}
            <ChevronRightIcon />
          </a>
        </section>
      )}

      <Paywall
        onActive={() => {
          const choice = gated;
          setGated(undefined);
          if (choice !== undefined) continueStart(choice);
        }}
        onClose={() => setGated(undefined)}
        open={gated !== undefined}
      />

      <ConfirmDialog
        body={pending ? (
          <>
            {pending.body.map((line) => <p key={line}>{line}</p>)}
            {expiredToShow.length > 0 && (
              <ul className="bf-dialog-list">
                {expiredToShow.map((item) => (
                  <li key={String(item.detail.cellId)}>
                    {TODAY.position(String(item.detail.position))}, {TODAY.serial} <span className="bf-reading">{String(item.detail.serial)}</span>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : ""}
        confirmLabel={ACKNOWLEDGE.confirm}
        onCancel={() => setPending(undefined)}
        onConfirm={() => { if (pending) void begin(pending.choice, pending.basis); }}
        open={pending !== undefined}
        title={pending?.choice.kind === "preflight" ? ACKNOWLEDGE.staleTitle : ACKNOWLEDGE.expiredTitle}
      />
    </div>
    </>
  );
}

/** Moves to a section further down Today and puts the focus on its heading. */
function showSection(headingId: string): void {
  const heading = document.getElementById(headingId);
  heading?.scrollIntoView({ block: "start" });
  heading?.focus({ preventScroll: true });
}

/** Beside the picture: how far the run in progress is, or how long since the last build, and a cell that needs a look. */
function TodayFigures({ run, facts, due }: { readonly run: LoadedRun | undefined; readonly facts: ReturnType<typeof buildFacts>; readonly due: readonly DueCell[] }) {
  const [first, ...more] = due;
  const message = first?.expiry ? { title: first.expiry.headline, severity: first.expiry.severity } : first?.suspect ? { title: first.suspect.text, severity: first.suspect.severity } : undefined;
  return (
    <>
      {run?.content !== undefined ? <RunFigure content={run.content} run={run} /> : facts.latest === undefined ? <p className="bf-stage__figureline">{TODAY.noBuildYet}</p> : facts.latest.ageSeconds === undefined ? <p className="bf-stage__figureline">{TODAY.buildAhead}</p> : <BuildFigure ageSeconds={facts.latest.ageSeconds} kind={facts.latest.kind} />}
      {first !== undefined && message !== undefined && (
        <button className="bf-stage__flag" data-tone={severityTone(message.severity)} onClick={() => showSection("today-due")} type="button">
          <strong><CautionIcon />{first.position === undefined ? TODAY.spare : TODAY.position(first.position)}</strong>
          <span>{message.title}{more.length > 0 && ` ${TODAY.moreDue(more.length)}`}</span>
        </button>
      )}
    </>
  );
}

function BuildFigure({ ageSeconds, kind }: { readonly ageSeconds: number; readonly kind: ChecklistKind }) {
  const [largest, rest] = splitSpan(ageSeconds);
  // Both parts of the span are set as figures, so "52 min since your last Build" is never read on its own.
  return (
    <p className="bf-stage__figureline">
      <span className="bf-stage__number">{largest}</span>{" "}
      {rest !== "" && <span className="bf-stage__number bf-stage__number--rest">{rest} </span>}
      <span>{TODAY.sinceLast(LIST_NAMES[kind])}</span>
    </p>
  );
}

function RunFigure({ run, content }: { readonly run: LoadedRun; readonly content: NonNullable<LoadedRun["content"]> }) {
  const counts = progress(content.definition, run.state);
  return (
    <p className="bf-stage__figureline">
      <span className="bf-stage__number">{counts.completed + counts.skipped}</span>{" "}
      <span>{TODAY.stepsDone(counts.applicable)}</span>
    </p>
  );
}

/** A list's name in the strip, where a Post Dive section stands alone. */
function dayTitle(choice: ListChoice, generation: UnitGeneration): string {
  if (choice.sectionId === AFTER_DIVE_SECTION) return DAY.afterDive;
  return choice.sectionId === END_OF_DAY_SECTION ? DAY.endOfDay : choiceTitle(choice, generation);
}

/** The lists of the day in order. Green marks a list the diver finished: it says nothing about the unit. */
function DiveDay({ lists, generation, now }: { readonly lists: readonly DayList[]; readonly generation: UnitGeneration; readonly now: number }) {
  return (
    <ol aria-label={DAY.label} className="bf-day">
      {lists.map(({ choice, standing, endedAt }) => (
        <li className="bf-day__list" data-standing={standing} key={`${choice.kind}-${choice.sectionId ?? ""}`}>
          <span className="bf-day__name">{dayTitle(choice, generation)}</span>
          <span className="bf-day__standing">
            {standing === "done" && <><CheckIcon /><span className="bf-sr-only">{DAY.done} </span>{formatTimeOrDay(endedAt ?? "", now)}</>}
            {standing === "in-progress" && DAY.inProgress}
            {standing === "next" && DAY.next}
            {standing === "not-yet" && DAY.notYet}
          </span>
        </li>
      ))}
    </ol>
  );
}

function InProgress({ run, now, primary }: { readonly run: LoadedRun; readonly now: number; readonly primary: boolean }) {
  const content = run.content;
  const title = titleOfRun(run);
  const next = content ? nextStep(content.definition, run.state) : undefined;
  const nextText = next && content ? content.text.steps[next.stepId]?.action : undefined;
  const nextAdded = next && content ? addedMarkFor(content, next.stepId) : undefined;
  const unresolved = isUnresolved(run);
  const { gapSeconds } = useReturnGap(run, now);
  const idle = gapSeconds === undefined ? RESUME.gapUnknown : formatSpan(gapSeconds);
  const open = () => {
    selectRun(run.runId);
    navigate("run");
  };
  return (
    <li className="bf-run-card">
      <div className="bf-run-card__body">
        <h2 className="bf-run-card__title">{title}</h2>
        <p className="bf-run-card__step">
          {content === undefined ? (isNewerContent(run.state.content) ? UNHELD.activeNewer : UNHELD.activeOlder) : unresolved ? (run.hold === undefined ? CONFLICT.activeNote : SYNC.activeHold) : next ? (
            <>
              <span className="bf-run-card__label">{TODAY.atStep}</span>
              {next.officialNumber !== null && <span className="bf-reading">{next.officialNumber}</span>}
              <span>{nextText}</span>
              {nextAdded && <AddedBadge label={nextAdded.label} />}
              {nextAdded?.note && <OriginNote note={nextAdded.note} />}
            </>
          ) : TODAY.noPending}
        </p>
        <dl className="bf-run-card__facts">
          <div><dt>{TODAY.idle}</dt><dd>{idle}</dd></div>
          <div><dt>{TODAY.started}</dt><dd>{formatDateTime(run.state.startedAt)}</dd></div>
        </dl>
      </div>
      <Button onClick={open} size="large" variant={primary ? "primary" : "secondary"}>{canGoOn(run) ? TODAY.continue : CONFLICT.activeOpen}</Button>
    </li>
  );
}

function BuildFacts({ facts, runs, now, staleSeconds }: { readonly facts: ReturnType<typeof buildFacts>; readonly runs: readonly LoadedRun[]; readonly now: number; readonly staleSeconds: number }) {
  if (facts.latest === undefined) return <p className="bf-panel__empty">{TODAY.buildNone}</p>;
  const build = runs.find((run) => run.runId === facts.latest?.runId);
  const prebreatheAt = build?.state.steps[PREBREATHE_STEP_ID]?.completedAt;
  const prebreatheAge = prebreatheAt === undefined ? undefined : secondsBetween(prebreatheAt, now);
  const { ageSeconds } = facts.latest;
  return (
    <>
      <dl className="bf-facts">
        <div>
          <dt>{LIST_NAMES[facts.latest.kind]}</dt>
          <dd><span className="bf-facts__value">{ageSeconds === undefined ? TODAY.aheadAge : TODAY.ago(formatSpan(ageSeconds))}</span><span className="bf-facts__when">{formatDateTime(facts.latest.endedAt)}</span></dd>
        </div>
        {prebreatheAt !== undefined && prebreatheAge !== undefined && (
          <div>
            <dt>{TODAY.prebreathe}</dt>
            <dd><span className="bf-facts__value">{ageSeconds === undefined ? TODAY.aheadAge : TODAY.ago(formatSpan(prebreatheAge))}</span><span className="bf-facts__when">{formatDateTime(prebreatheAt)}</span></dd>
          </div>
        )}
      </dl>
      {facts.others !== undefined && <Callout title={ageSeconds === undefined ? TODAY.buildOrderAhead : TODAY.buildOrder} tone="caution" />}
      {facts.stale && (
        <Callout title={ageSeconds === undefined ? TODAY.aheadTitle : TODAY.staleTitle} tone="caution">
          {ageSeconds === undefined ? TODAY.aheadBody : TODAY.staleBody(formatSpan(ageSeconds), formatSpan(staleSeconds))}
        </Callout>
      )}
    </>
  );
}

/**
 * Shown after a Preflight tag opened the app. It starts nothing: the diver taps to continue the
 * Preflight of this unit in progress or to start one through Today's own start path and acknowledgements.
 */
function TagPrompt({ active, busy, onStart }: { readonly active: readonly LoadedRun[]; readonly busy: boolean; readonly onStart: () => void }) {
  // One whose records are unresolved cannot be finished (rule 5.17), so a new one is offered instead.
  const inProgress = active.filter((run) => run.state.kind === "preflight");
  const preflight = inProgress.find(canGoOn);
  return (
    <section aria-labelledby="today-tag" className="bf-panel bf-tag-prompt">
      <h2 className="bf-panel__title" id="today-tag">{TAG.promptTitle}</h2>
      <p>{preflight !== undefined ? TAG.promptBodyActive : inProgress.length > 0 ? TAG.promptBodyUnresolved : TAG.promptBody}</p>
      <div className="bf-suggestion__actions">
        {preflight === undefined ? (
          <Button disabled={busy} onClick={onStart} size="large" variant="primary">{TAG.start}</Button>
        ) : (
          <Button
            icon={<ChevronRightIcon />}
            onClick={() => {
              noteOpenedFromTag(false);
              selectRun(preflight.runId);
              navigate("run");
            }}
            size="large"
            variant="primary"
          >
            {TAG.continue}
          </Button>
        )}
        <Button onClick={() => noteOpenedFromTag(false)} variant="quiet">{TAG.close}</Button>
      </div>
    </section>
  );
}
