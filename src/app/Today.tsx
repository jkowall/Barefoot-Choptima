import { useEffect, useRef, useState } from "react";
import type { ChecklistKind, UnitGeneration } from "../checklists/types";
import { compareInstants, nextStep } from "../engine";
import { AddedBadge, Button, Callout, ChevronRightIcon, ConfirmDialog, ExternalIcon, OriginNote, PlusIcon, RunIcon, StatusBadge } from "../ui";
import { DueCellList } from "./DueCells";
import { showStorageLine, useStorageFacts } from "./storageFacts";
import { addedMarkFor, currentContent, runTitle } from "./content";
import { dueCells, expiredInService } from "./due";
import { formatDateTime, formatSpan, localCalendarDate, localCalendarDateNow, secondsBetween } from "./format";
import { navigate, useNow } from "./hooks";
import { startList, type PendingAcknowledgement } from "./start";
import { useReturnGap } from "./returnGap";
import { noteOpenedFromTag, requestSettingsSection, selectRun, staleThreshold, useApp, type LoadedRun } from "./store";
import { AFTER_DIVE_SECTION, buildFacts, END_OF_DAY_SECTION, suggestNext, type ListChoice } from "./suggest";
import { newerUnresolvedFinish } from "./omitted";
import { countedStates, isUnresolved, standingOf } from "./standing";
import { outcomeMessage, OutcomeCallout, type ScreenMessage } from "./outcome";
import { ACKNOWLEDGE, CONFLICT, ERRORS, GENERATION_SHORT, RESUME, SUGGESTION_REASONS, TAG, TODAY } from "./words";
import { RigShortcut } from "../rig/RigViewer";
import { MaintenanceDue } from "./maintenance/DuePanel";
import { Paywall } from "./subscription/Paywall";
import { mayStartBuild } from "./subscription/state";
import { subscriptionGates } from "../platform/subscription";

const KINDS: readonly ChecklistKind[] = ["assembly", "survival", "preflight", "postDive"];
const BUILD_KINDS: ReadonlySet<ChecklistKind> = new Set(["assembly", "survival"]);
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
  readonly acknowledgements: readonly PendingAcknowledgement[];
}

export function Today() {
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
  // First run guarantees a generation before Today shows; no screen assumes one.
  const generation = settings?.generation;
  const staleSeconds = staleThreshold(settings);
  // Rule 5.17: a run whose merged records clash counts as no finished list, for the suggestion,
  // the last build, the stale-build acknowledgement, and the start from a Preflight tag alike.
  const states = countedStates(runs);
  const facts = buildFacts(states, now, staleSeconds);
  // An unresolved run finished after every run that counts, whichever list it was.
  const latestCounted = states
    .flatMap((state) => (state.status === "completed" && state.endedAt !== undefined ? [state.endedAt] : []))
    .sort((a, b) => compareInstants(b, a))[0];
  const unresolved = newerUnresolvedFinish(runs, KINDS, latestCounted);
  const unresolvedKind = unresolved === undefined ? "clear" : standingOf(unresolved).kind;
  const [unresolvedTitle, unresolvedBody] = unresolvedKind === "unchecked" ? [CONFLICT.todayUncheckedTitle, CONFLICT.todayUncheckedBody]
    : unresolvedKind === "incomplete" ? [CONFLICT.todayIncompleteTitle, CONFLICT.todayIncompleteBody]
    : [CONFLICT.todayTitle, CONFLICT.todayBody];
  const suggestion = suggestNext(states, now, staleSeconds);
  const today = localCalendarDate(now);
  const due = dueCells(cells, today);
  const active = runs
    .filter((run) => run.state.status === "active")
    .sort((a, b) => compareInstants(b.state.lastEventAt, a.state.lastEventAt));
  // Rule 5.17: the runs that can go on. One whose records are unresolved cannot be finished.
  const going = active.filter((run) => !isUnresolved(run));

  if (generation === undefined) return null;
  const storageLine = showStorageLine(storageFacts, runs.length > 0 || cells.length > 0 || reminders.length > 0);

  const begin = async (choice: ListChoice, acknowledgements: readonly PendingAcknowledgement[]) => {
    setPending(undefined);
    setError(undefined);
    // A Preflight goes on what this screen says of the last build, so it starts only on that build.
    const build = choice.kind === "preflight" ? runs.find((run) => run.runId === facts.latest?.runId) : undefined;
    const outcome = await startList(choice, generation, acknowledgements, build);
    // A run that started without its acknowledgement stays on Today, in progress, with the message.
    if (outcome.ok) navigate("run");
    else setError("buildChanged" in outcome ? { title: ERRORS.notStartedTitle, body: ERRORS.buildChangedBody, tone: "caution" } : outcomeMessage(outcome));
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
    const title = choiceTitle(choice, generation);
    if (BUILD_KINDS.has(choice.kind)) {
      // Read the cells and the date now, not from the render that asked: in the apps a store check
      // or a purchase can run in between, possibly across midnight on a cell's expiry date.
      const day = localCalendarDateNow();
      const expired = expiredInService(useApp.getState().cells, day);
      if (expired.length > 0) {
        setPending({
          choice,
          title,
          body: [ACKNOWLEDGE.expiredBody],
          acknowledgements: expired.map(({ entry, expiresOn }) => ({
            kind: "expired-cell",
            detail: { cellId: entry.record.id, serial: entry.record.serial, position: entry.state.position ?? "", expiresOn, today: day },
          })),
        });
        return;
      }
    }
    if (choice.kind === "preflight" && facts.stale) {
      const age = facts.latest === undefined ? undefined : formatSpan(facts.latest.ageSeconds);
      setPending({
        choice,
        title,
        body: [age === undefined ? ACKNOWLEDGE.staleNone : ACKNOWLEDGE.staleOld(age, formatSpan(staleSeconds)), ACKNOWLEDGE.staleBody],
        acknowledgements: [{
          kind: "stale-build",
          detail: facts.latest === undefined
            ? { lastBuild: "none", staleBuildSeconds: staleSeconds }
            : { lastBuildRunId: facts.latest.runId, lastBuildEndedAt: facts.latest.endedAt, ageSeconds: facts.latest.ageSeconds, staleBuildSeconds: staleSeconds },
        }],
      });
      return;
    }
    void begin(choice, []);
  };

  const expiredToShow = pending?.acknowledgements.filter((item) => item.kind === "expired-cell") ?? [];

  return (
    <div className="bf-screen">
      <OutcomeCallout message={error} />

      {openedFromTag === true && <TagPrompt active={active} busy={busy} onStart={() => { noteOpenedFromTag(false); requestStart({ kind: "preflight" }); }} />}

      {active.length > 0 && (
        <section aria-labelledby="today-progress" className="bf-panel">
          <h2 className="bf-panel__title" id="today-progress">{TODAY.inProgress}</h2>
          <ul className="bf-run-cards">
            {active.map((run) => <InProgress key={run.runId} now={now} primary={going[0] === run} run={run} />)}
          </ul>
        </section>
      )}

      <section aria-labelledby="today-suggested" className="bf-panel">
        <h2 className="bf-panel__title" id="today-suggested">{TODAY.suggestedTitle}</h2>
        <div className="bf-suggestion">
          <p className="bf-suggestion__list">{choiceTitle(suggestion.primary, generation)}</p>
          <p className="bf-suggestion__reason">{SUGGESTION_REASONS[suggestion.reason]}</p>
          {unresolved !== undefined && (
            <Callout title={unresolvedTitle} tone="caution">
              {unresolvedBody(unresolved.content ? runTitle(unresolved.content.text, unresolved.state.sectionIds) : unresolved.state.content.checklistId, formatDateTime(unresolved.state.endedAt ?? ""))}
            </Callout>
          )}
          <div className="bf-suggestion__actions">
            <Button disabled={busy} icon={<PlusIcon />} onClick={() => requestStart(suggestion.primary)} size="large" variant={going.length === 0 && openedFromTag !== true ? "primary" : "secondary"}>
              {TODAY.start(choiceTitle(suggestion.primary, generation))}
            </Button>
            {suggestion.alternatives.map((choice) => (
              <Button disabled={busy} key={`${choice.kind}-${choice.sectionId ?? ""}`} onClick={() => requestStart(choice)} variant="secondary">
                {TODAY.start(choiceTitle(choice, generation))}
              </Button>
            ))}
          </div>
          <p className="bf-panel__note">{TODAY.suggestedNote}</p>
        </div>
      </section>

      <RigShortcut generation={generation} />

      <div className="bf-screen__columns">
        <section aria-labelledby="today-build" className="bf-panel">
          <h2 className="bf-panel__title" id="today-build">{TODAY.buildTitle}</h2>
          <BuildFacts facts={facts} now={now} runs={runs} staleSeconds={staleSeconds} />
        </section>

        <section aria-labelledby="today-due" className="bf-panel">
          <h2 className="bf-panel__title" id="today-due">{TODAY.dueTitle}</h2>
          {cells.length === 0 ? (
            <p className="bf-panel__empty">{TODAY.dueNoCells}</p>
          ) : due.length === 0 ? (
            <p className="bf-panel__empty">{TODAY.dueNone}</p>
          ) : (
            <DueCellList due={due} />
          )}
        </section>
      </div>

      <MaintenanceDue today={today} />

      <section aria-labelledby="today-lists" className="bf-panel">
        <h2 className="bf-panel__title" id="today-lists">{TODAY.listsTitle}</h2>
        <p className="bf-panel__note">{TODAY.listsNote}</p>
        <ul className="bf-lists">
          {KINDS.map((kind) => {
            const { definition, text } = currentContent(kind, generation);
            const choices: readonly ListChoice[] = kind === "postDive" ? [{ kind, sectionId: AFTER_DIVE_SECTION }, { kind, sectionId: END_OF_DAY_SECTION }] : [{ kind }];
            return (
              <li className="bf-lists__item" key={kind}>
                <div className="bf-lists__head">
                  <h3>{text.title}</h3>
                  <StatusBadge tone="neutral">{GENERATION_SHORT[generation]}</StatusBadge>
                </div>
                <p className="bf-lists__purpose">{text.purpose}</p>
                <a className="bf-lists__source" href={definition.source.url} rel="noopener noreferrer" target="_blank">
                  <span>{TODAY.officialDocument}: {definition.source.title}, {definition.source.revision}</span>
                  <ExternalIcon />
                  <span className="bf-sr-only"> ({TODAY.opensNewTab})</span>
                </a>
                <div className="bf-lists__actions">
                  {choices.map((choice) => (
                    <Button disabled={busy} key={choice.sectionId ?? kind} onClick={() => requestStart(choice)} variant="secondary">
                      {TODAY.start(choice.sectionId === undefined ? text.title : choiceTitle(choice, generation))}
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
              requestSettingsSection("storage");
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
        onConfirm={() => { if (pending) void begin(pending.choice, pending.acknowledgements); }}
        open={pending !== undefined}
        title={pending?.choice.kind === "preflight" ? ACKNOWLEDGE.staleTitle : ACKNOWLEDGE.expiredTitle}
      />
    </div>
  );
}

function InProgress({ run, now, primary }: { readonly run: LoadedRun; readonly now: number; readonly primary: boolean }) {
  const content = run.content;
  const title = content ? runTitle(content.text, run.state.sectionIds) : run.state.content.checklistId;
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
        <p className="bf-run-card__title"><RunIcon />{title}</p>
        <p className="bf-run-card__step">
          {unresolved ? CONFLICT.activeNote : next ? (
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
      <Button icon={<ChevronRightIcon />} onClick={open} size="large" variant={primary ? "primary" : "secondary"}>{unresolved ? CONFLICT.activeOpen : TODAY.continue}</Button>
    </li>
  );
}

function BuildFacts({ facts, runs, now, staleSeconds }: { readonly facts: ReturnType<typeof buildFacts>; readonly runs: readonly LoadedRun[]; readonly now: number; readonly staleSeconds: number }) {
  if (facts.latest === undefined) return <p className="bf-panel__empty">{TODAY.buildNone}</p>;
  const build = runs.find((run) => run.runId === facts.latest?.runId);
  const title = build?.content?.text.title ?? facts.latest.kind;
  const prebreatheAt = build?.state.steps[PREBREATHE_STEP_ID]?.completedAt;
  const prebreatheAge = prebreatheAt === undefined ? undefined : secondsBetween(prebreatheAt, now);
  return (
    <>
      <dl className="bf-facts">
        <div>
          <dt>{title}</dt>
          <dd><span className="bf-facts__value">{TODAY.ago(formatSpan(facts.latest.ageSeconds))}</span><span className="bf-facts__when">{formatDateTime(facts.latest.endedAt)}</span></dd>
        </div>
        {prebreatheAt !== undefined && prebreatheAge !== undefined && (
          <div>
            <dt>{TODAY.prebreathe}</dt>
            <dd><span className="bf-facts__value">{TODAY.ago(formatSpan(prebreatheAge))}</span><span className="bf-facts__when">{formatDateTime(prebreatheAt)}</span></dd>
          </div>
        )}
      </dl>
      {facts.stale && (
        <Callout title={TODAY.staleTitle} tone="caution">{TODAY.staleBody(formatSpan(facts.latest.ageSeconds), formatSpan(staleSeconds))}</Callout>
      )}
    </>
  );
}

/**
 * Shown after a Preflight tag opened the app. It starts nothing: the diver taps to continue the
 * Preflight in progress or to start one through Today's own start path and acknowledgements.
 */
function TagPrompt({ active, busy, onStart }: { readonly active: readonly LoadedRun[]; readonly busy: boolean; readonly onStart: () => void }) {
  // One whose records are unresolved cannot be finished (rule 5.17), so a new one is offered instead.
  const inProgress = active.filter((run) => run.state.kind === "preflight");
  const preflight = inProgress.find((run) => !isUnresolved(run));
  return (
    <section aria-labelledby="today-tag" className="bf-panel bf-tag-prompt">
      <h2 className="bf-panel__title" id="today-tag">{TAG.promptTitle}</h2>
      <p>{preflight !== undefined ? TAG.promptBodyActive : inProgress.length > 0 ? TAG.promptBodyUnresolved : TAG.promptBody}</p>
      <div className="bf-suggestion__actions">
        {preflight === undefined ? (
          <Button disabled={busy} icon={<PlusIcon />} onClick={onStart} size="large" variant="primary">{TAG.start}</Button>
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
