/**
 * What the screens say of sync outside Settings (documentation/sync.md section 7): one line on
 * Today, a run or a cell this device may hold only part of, the steps another device reopened, and
 * the cells a deletion elsewhere put back in service. All of it is a caution: nothing here failed a
 * check, and nothing here is one. A device that never synced shows none of it.
 */
import type { RunHold, SyncOverview } from "../storage";
import { Button, Callout } from "../ui";
import { navigate } from "./hooks";
import { useShownSyncStatus } from "./sync";
import { dismissCellNotice, dismissReopened, openSettingsSection, useApp, type LoadedRun } from "./store";
import { SYNC } from "./words";

/** Whether anything did not come here or did not go out. */
export function hasSyncIssues(sync: SyncOverview | undefined): boolean {
  return sync !== undefined && sync.held.length + sync.seconds.length + sync.unsent.length > 0;
}

/** Today's one line about sync: that it waits for the diver, or that some records did not get through. */
export function SyncLine() {
  const sync = useApp((state) => state.sync);
  const { outcome } = useShownSyncStatus();
  const waitsForDiver = outcome === "signed-out" || outcome === "other-account" || outcome === "stamp-reused" || outcome === "full";
  const issues = hasSyncIssues(sync);
  if (sync?.state === undefined ? !issues : !waitsForDiver && !issues) return null;
  const paused = sync?.state !== undefined && waitsForDiver;
  return (
    <Callout
      actions={<Button onClick={() => { openSettingsSection("account"); navigate("settings"); }} variant="secondary">{SYNC.toAccount}</Button>}
      title={!paused ? SYNC.todayIssues : outcome === "stamp-reused" ? SYNC.todayStoppedTitle : outcome === "full" ? SYNC.todayFullTitle : SYNC.todayPausedTitle}
      tone="caution"
    >
      {paused && <p>{SYNC.outcomes[outcome]}</p>}
      {paused && issues && <p>{SYNC.todayIssues}</p>}
    </Callout>
  );
}

function holdWords(hold: RunHold): readonly (readonly [title: string, body: string])[] {
  return [
    ...(hold.arriving ? [[SYNC.arrivingTitle, SYNC.arriving] as const] : []),
    ...(hold.held.length > 0 ? [[SYNC.runHeldTitle, SYNC.runHeld] as const] : []),
    // While records arrive, what they lack is not known yet, so it is not said.
    ...(hold.uncovered.length > 0 && !hold.arriving ? [[SYNC.uncoveredTitle, SYNC.uncovered] as const] : []),
    ...(hold.headerless && !hold.arriving ? [[SYNC.headerlessTitle, SYNC.headerless] as const] : []),
  ];
}

/** Why a run may lack records that its entries do not show. Nothing for a run without a hold. */
export function HoldNotice({ run }: { readonly run: Pick<LoadedRun, "hold"> }) {
  if (run.hold === undefined) return null;
  return holdWords(run.hold).map(([title, body]) => <Callout key={title} title={title} tone="caution"><p>{body}</p></Callout>);
}

/** A version of the run's details, or of a cell, that is held says that what is shown may be out of date, and blocks nothing. */
export function HeldNotice({ of, id }: { readonly of: "run" | "cell"; readonly id: string }) {
  const held = useApp((state) => (of === "run" ? state.sync?.held : state.cellsHeld));
  const applies = held?.some((change) => (of === "run" ? change.kind === "runRecord" && change.id === id : change.parent === `cellRecord:${id}`)) === true;
  if (!applies) return null;
  return <Callout title={of === "run" ? SYNC.headerHeldTitle : SYNC.cellHeldTitle} tone="caution"><p>{SYNC.heldHere}</p></Callout>;
}

/** The steps another device reopened in the run on screen, by name, until the diver goes on. */
export function ReopenedNotice({ runId, stepLabel }: { readonly runId: string; readonly stepLabel: (stepId: string) => string }) {
  const steps = useApp((state) => state.reopenedElsewhere[runId]);
  if (steps === undefined) return null;
  return (
    <Callout actions={<Button onClick={() => dismissReopened(runId)} variant="secondary">{SYNC.reopenedDismiss}</Button>} announce title={SYNC.reopenedTitle} tone="caution">
      <p>{SYNC.reopenedBody}</p>
      <ul className="bf-dialog-list">{steps.map((stepId) => <li key={stepId}>{stepLabel(stepId)}</li>)}</ul>
    </Callout>
  );
}

/** Each cell deleted on another device whose deletion put other cells back in service here, or took entries that only this device had, until closed. */
export function CellNotices() {
  const notices = useApp((state) => state.sync?.notices) ?? [];
  const cells = useApp((state) => state.cells);
  const serialOf = (cellId: string) => cells.find((cell) => cell.record.id === cellId)?.record.serial ?? cellId;
  // A cell taken out of service, or deleted, since then is no longer one to check.
  const shown = notices.map((notice) => ({
    ...notice,
    returned: notice.returned.filter(({ cellId, position }) => cells.some(({ record, state }) => record.id === cellId && state.status === "in-service" && state.position === position)),
  })).filter(({ returned, lost }) => returned.length > 0 || lost > 0);
  return shown.map((notice) => (
    <Callout
      actions={<Button onClick={() => void dismissCellNotice(notice.cellId)} variant="secondary">{SYNC.cellDismiss}</Button>}
      key={notice.cellId}
      title={SYNC.cellDeletedTitle(notice.serial)}
      tone="caution"
    >
      {notice.returned.length > 0 && (
        <>
          <p>{SYNC.cellReturned}</p>
          <ul className="bf-dialog-list">{notice.returned.map(({ cellId, position }) => <li key={cellId}>{SYNC.cellReturnedAt(serialOf(cellId), position ?? "")}</li>)}</ul>
        </>
      )}
      {notice.lost > 0 && <p>{SYNC.cellLost(notice.lost)}</p>}
    </Callout>
  ));
}
