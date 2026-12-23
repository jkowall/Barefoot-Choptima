/**
 * Settings, Account: sync. Signing in starts it (signInStart.ts). On a device that was signed in without
 * it, the button here does, for the account shown. It asks again before this device's records go to another account
 * (documentation/sync.md sections 7 and 9.3).
 */
import { useState } from "react";
import type { HeldReason, SyncState, UnsentEntry } from "../../storage";
import { Button, Callout, ConfirmDialog } from "../../ui";
import { formatDateTime } from "../format";
import { navigate } from "../hooks";
import { acceptHeldAhead, selectCell, selectSheet, useApp } from "../store";
import { beginSync, syncNow, useShownSyncStatus } from "../sync";
import { hasSyncIssues } from "../SyncNotices";
import { ERRORS, SYNC } from "../words";

export function SyncPanel({ accountId, disabled }: { readonly accountId: string; readonly disabled: boolean }) {
  const sync = useApp((state) => state.sync);
  const { running, outcome } = useShownSyncStatus();
  const [confirming, setConfirming] = useState(false);
  /** The move that the diver chose and that did not begin: from sync's state as that try left it, to an account. */
  const [failed, setFailed] = useState<{ readonly from: SyncState; readonly to: string } | undefined>(undefined);
  const state = sync?.state;
  const held = disabled || running;

  if (state === undefined) {
    return (
      <div className="bf-account__part">
        <h2 className="bf-panel__title">{SYNC.title}</h2>
        {!running && <p>{SYNC.notStarted}</p>}
        <p>{SYNC.offer}</p>
        <p>{SYNC.offerDeletes}</p>
        <SyncOutcomeLine />
        <div className="bf-setting__actions">
          <Button disabled={held} onClick={() => void beginSync(accountId)} variant="secondary">{SYNC.start}</Button>
        </div>
      </div>
    );
  }
  if (state.accountId !== accountId) {
    return (
      <div className="bf-account__part">
        <h2 className="bf-panel__title">{SYNC.title}</h2>
        <Callout actions={<Button disabled={held} onClick={() => setConfirming(true)} variant="secondary">{SYNC.otherAdd}</Button>} title={SYNC.otherTitle} tone="caution">
          <p>{SYNC.otherBody}</p>
        </Callout>
        {failed?.from.accountId === state.accountId && failed.from.answers === state.answers && failed.to === accountId && !running && <Callout announce title={SYNC.otherFailed} tone="caution" />}
        <ConfirmDialog
          body={<>{SYNC.otherConfirmBody.map((line) => <p key={line}>{line}</p>)}</>}
          confirmLabel={SYNC.otherConfirm}
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            setFailed(undefined);
            void beginSync(accountId, state).then((now) => { if (now !== undefined && now.accountId !== accountId) setFailed({ from: now, to: accountId }); });
          }}
          open={confirming}
          title={SYNC.otherConfirmTitle}
        />
      </div>
    );
  }
  return (
    <div className="bf-account__part">
      <h2 className="bf-panel__title">{SYNC.title}</h2>
      <dl className="bf-account__times">
        <div><dt>{SYNC.lastSynced}</dt><dd>{state.syncedAt === undefined || state.step === "pull" ? SYNC.neverFinished : formatDateTime(state.syncedAt)}</dd></div>
        <div><dt>{SYNC.waiting}</dt><dd>{String(sync?.waiting ?? 0)}</dd></div>
      </dl>
      <SyncOutcomeLine />
      {(outcome === undefined || outcome === "done") && <p>{SYNC.automatic}</p>}
      <p className="bf-field__hint">{SYNC.lastNote}</p>
      <div className="bf-setting__actions">
        <Button disabled={held} onClick={() => void syncNow()} variant="secondary">{SYNC.now}</Button>
      </div>
      <p className="bf-field__hint">{SYNC.signOutNote}</p>
    </div>
  );
}

/** That a sync runs, or why the last one did not finish. Nothing after one that did: its time says so. */
export function SyncOutcomeLine() {
  const { running, outcome } = useShownSyncStatus();
  if (running) return <p className="bf-panel__note" role="status">{SYNC.running}</p>;
  if (outcome === undefined || outcome === "done" || outcome === "stopped") return null;
  return <Callout announce title={SYNC.outcomes[outcome]} tone="caution" />;
}

const HELD_WORDS: readonly (readonly [readonly HeldReason[], (count: number) => string])[] = [
  [["newer-format", "unknown-kind"], SYNC.held.newer],
  [["clock-ahead"], SYNC.held.ahead],
  [["clock-far-ahead"], SYNC.held.far],
  [["invalid"], SYNC.held.invalid],
  [["merge-failed"], SYNC.held.failed],
];

/** What did not come here and what did not go out, by reason. Shown signed in or not: the records are on this device. */
export function SyncIssues() {
  const sync = useApp((state) => state.sync);
  const [failed, setFailed] = useState(false);
  if (sync === undefined || !hasSyncIssues(sync)) return null;
  const { held, seconds, unsent } = sync;
  const lines = HELD_WORDS.map(([reasons, words]) => ({ count: held.filter((change) => reasons.includes(change.reason)).length, words })).filter(({ count }) => count > 0);
  const ahead = held.some((change) => change.reason === "clock-ahead");
  return (
    <>
      {held.length + seconds.length > 0 && (
        <Callout
          actions={ahead && <Button onClick={() => void acceptHeldAhead().then((error) => setFailed(error !== undefined))} variant="secondary">{SYNC.acceptAhead}</Button>}
          title={held.length > 0 ? SYNC.heldTitle : SYNC.held.conflicting(seconds.length)}
          tone="caution"
        >
          {held.length > 0 && (
            <>
              <p>{SYNC.heldBody}</p>
              <ul className="bf-dialog-list">
                {lines.map(({ count, words }) => <li key={words(count)}>{words(count)}</li>)}
                {seconds.length > 0 && <li>{SYNC.held.conflicting(seconds.length)}</li>}
              </ul>
              {ahead && <p>{SYNC.acceptAheadHint}</p>}
            </>
          )}
        </Callout>
      )}
      {failed && <Callout announce title={ERRORS.notSavedTitle} tone="alert">{ERRORS.notSavedBody}</Callout>}
      {unsent.length > 0 && (
        <Callout title={SYNC.unsentTitle} tone="caution">
          <p>{SYNC.unsentBody}</p>
          <ul className="bf-account__list">
            {onePerRun(unsent).map((entry) => <Unsent entry={entry} key={`${entry.kind}-${entry.id}-${entry.hlc}`} />)}
          </ul>
        </Callout>
      )}
    </>
  );
}

/** Every entry of a run that waits for the rest of it says the same, so the run is listed once. */
function onePerRun(unsent: readonly UnsentEntry[]): readonly UnsentEntry[] {
  return unsent.filter((entry, index) => entry.reason !== "partial" || unsent.findIndex((other) => other.reason === "partial" && other.parent === entry.parent) === index);
}

/** One record that stays here, with the way to it: its run in History, its cell, or Maintenance. */
function Unsent({ entry }: { readonly entry: UnsentEntry }) {
  const [parentKind, parentId] = entry.parent === undefined ? [undefined, ""] : [entry.parent.slice(0, entry.parent.indexOf(":")), entry.parent.slice(entry.parent.indexOf(":") + 1)];
  const [what, open] = parentKind === "runRecord" ? [SYNC.unsentKinds.run, () => { selectSheet(parentId); navigate("history"); }]
    : parentKind === "cellRecord" ? [SYNC.unsentKinds.cell, () => { selectCell(parentId); navigate("cells"); }]
    : parentKind === "reminder" ? [SYNC.unsentKinds.reminder, () => navigate("maintenance")]
    : [SYNC.unsentKinds.settings, undefined];
  return (
    <li className="bf-account__item">
      <span className="bf-account__session">{what}: {SYNC.unsentReasons[entry.reason]}</span>
      {open !== undefined && <Button onClick={open} variant="quiet">{SYNC.unsentOpen}</Button>}
    </li>
  );
}
