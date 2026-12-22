import { Capacitor } from "@capacitor/core";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ACCOUNT,
  ACTION_MESSAGES,
  FAILURE_MESSAGES,
  OUTCOME_MESSAGES,
  PROVIDER_NAMES,
  PROVIDERS,
  captureAccountReturn,
  clearAccountOutcome,
  createAccountClient,
  listIsFor,
  peekAccountOutcome,
  startUrl,
  type AccountClient,
  type AccountFailure,
  type AccountResult,
  type AccountSession,
  type Provider,
} from "../../auth";
import { Button, Callout, ConfirmDialog, DeleteIcon, StatusBadge, type MessageTone } from "../../ui";
import { formatFullDateTime } from "../format";
import { requestSettingsSection, useApp } from "../store";
import { syncNow } from "../sync";
import { SYNC } from "../words";
import { SyncIssues, SyncPanel } from "./SyncPanel";

// A return from a provider lands on /?account=<outcome>. Read it as the app loads, before the first
// render, so the address is clean and Settings opens with the outcome waiting for this group.
captureAccountReturn();

const client: AccountClient = createAccountClient();

type View =
  | { readonly kind: "checking"; readonly again: boolean }
  | { readonly kind: "unavailable" }
  | { readonly kind: "unreachable" }
  /** The sign-in changed between the two reads, so what they say cannot be put together. */
  | { readonly kind: "changed" }
  | { readonly kind: "signed-out"; readonly sync: boolean }
  | {
    readonly kind: "signed-in";
    /** The session this view shows. Every write names it, so it cannot act on another account. */
    readonly sessionId: string;
    /** The account's random id, which sync names in every call. */
    readonly accountId: string;
    /** Whether the server takes records. */
    readonly sync: boolean;
    readonly providers: readonly Provider[];
    readonly sessions: readonly AccountSession[] | "failed";
  };

interface Notice {
  readonly tone: MessageTone;
  readonly text: string;
}

/**
 * What the account server says now. Accounts off reads as not available, as does the native app
 * (native sign-in is a later phase). No answer to the health check reads as not available too,
 * unless this page has heard that accounts are on: then it is a server that did not answer, which
 * can be asked again. `seenOn` remembers that. Coming back from a provider is hearing it too: only a
 * server with accounts on sends anyone there, and says how it went.
 */
async function readView(seenOn: { current: boolean }): Promise<View> {
  if (Capacitor.isNativePlatform()) return { kind: "unavailable" };
  const { accounts, sync } = await client.health();
  if (accounts === "off") return { kind: "unavailable" };
  if (accounts === "no-answer") return seenOn.current ? { kind: "unreachable" } : { kind: "unavailable" };
  seenOn.current = true;
  const session = await client.session();
  if (!session.ok) return session.failure === "unavailable" ? { kind: "unavailable" } : { kind: "unreachable" };
  if (!session.value.signedIn) return { kind: "signed-out", sync };
  const sessions = await client.sessions();
  // The session can end between the two requests: then this browser is signed out, not signed in
  // with a list that failed.
  if (!sessions.ok && sessions.failure === "signed-out") return { kind: "signed-out", sync };
  if (!sessions.ok && sessions.failure === "unavailable") return { kind: "unavailable" };
  // Another tab can replace the shared cookie between the two requests: the list is then another
  // session's, and is never shown beside this one's sign-in methods.
  if (sessions.ok && !listIsFor(sessions.value, session.value.sessionId)) return { kind: "changed" };
  return { kind: "signed-in", sessionId: session.value.sessionId, accountId: session.value.accountId, sync, providers: session.value.providers, sessions: sessions.ok ? sessions.value : "failed" };
}

/**
 * Brings the heading, and the notice under it, into view with the focus on the heading, which stays
 * whatever the view below it shows. Its scroll margin (account.css) keeps it clear of the top bar.
 */
function showHeading(heading: HTMLHeadingElement | null): void {
  heading?.focus({ preventScroll: true });
  heading?.scrollIntoView({ block: "start" });
}

function failureNotice(failure: AccountFailure): Notice {
  return { tone: "caution", text: FAILURE_MESSAGES[failure] };
}

/**
 * Settings: Account. Sign-in is a full-page navigation to the Worker; every other account action is a
 * request that changes the account on the server and nothing on this device. Sync has its own part,
 * shown once the server takes records (SyncPanel.tsx). While accounts are off the
 * group says so and offers nothing to press; when the server does not answer, or the
 * sign-in changes while the account is read, it offers to ask again.
 */
export function AccountGroup() {
  const [view, setView] = useState<View>({ kind: "checking", again: false });
  const [busy, setBusy] = useState(false);
  /** The session the delete confirmation was opened for. It closes if the view shows another. */
  const [confirmingFor, setConfirmingFor] = useState<string | undefined>(undefined);
  // Each notice has its own key, so a result that reads the same as the last still mounts a new
  // alert and is announced.
  const noticeCount = useRef(0);
  const [notice, setNotice] = useState<(Notice & { readonly key: number }) | undefined>(() => {
    const outcome = peekAccountOutcome();
    return outcome === undefined ? undefined : { ...OUTCOME_MESSAGES[outcome], key: 0 };
  });
  const [cameBack] = useState(() => { const outcome = peekAccountOutcome(); return outcome !== undefined && outcome !== "unavailable"; });
  const headingRef = useRef<HTMLHeadingElement>(null);
  const seenOn = useRef(cameBack);
  /** The latest read: an older one that answers late is dropped. */
  const readCount = useRef(0);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  /** Reads the account and shows it, unless a newer read started meanwhile. */
  const refresh = useCallback(async () => {
    const ticket = ++readCount.current;
    const next = await readView(seenOn);
    if (!mounted.current || ticket !== readCount.current) return;
    setView(next);
    // A delete confirmation stays open only while the view still shows the session it was opened for.
    setConfirmingFor((shown) => (next.kind === "signed-in" && next.sessionId === shown ? shown : undefined));
  }, []);

  // Coming back from a provider: the message is on screen, so forget it, and bring the group into view.
  useEffect(() => {
    if (peekAccountOutcome() === undefined) return;
    clearAccountOutcome();
    showHeading(headingRef.current);
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  // Another screen's line about sync leads here.
  const section = useApp((state) => state.settingsSection);
  useEffect(() => {
    if (section !== "account") return;
    showHeading(headingRef.current);
    requestSettingsSection(undefined);
  }, [section]);

  // Back from a provider's page can restore this page from the browser's cache as it was left, with
  // the sign-in buttons held. What it shows may be long out of date, so its controls and any open
  // confirmation give way to a fresh read of the account.
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setConfirmingFor(undefined);
      setView({ kind: "checking", again: true });
      void refresh().then(() => { if (mounted.current) setBusy(false); });
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, [refresh]);

  const tryAgain = () => {
    showHeading(headingRef.current);
    setView({ kind: "checking", again: true });
    void refresh();
  };

  /**
   * Runs one request; on success shows `done`, on failure says why. Either way the old view, whose
   * controls may no longer apply, gives way to a fresh read of the account, with the focus on the
   * heading and the result under it in view.
   */
  const act = async <T,>(run: () => Promise<AccountResult<T>>, done: (value: T) => Notice) => {
    setBusy(true);
    setNotice(undefined);
    const result = await run();
    if (!mounted.current) return;
    showHeading(headingRef.current);
    noticeCount.current += 1;
    setNotice({ ...(result.ok ? done(result.value) : failureNotice(result.failure)), key: noticeCount.current });
    setView({ kind: "checking", again: true });
    // On a device that syncs, this says at once that it is paused, or goes on. Elsewhere it does nothing.
    void syncNow();
    await refresh();
    if (mounted.current) setBusy(false);
  };

  /** With `linkTo`, the session this view shows, links the provider to its account and to no other. */
  const signIn = (provider: Provider, linkTo?: string) => {
    setBusy(true);
    window.location.assign(startUrl(provider, linkTo));
  };

  return (
    <section aria-labelledby="settings-account" className="bf-panel bf-settings__group bf-account">
      <h2 className="bf-panel__title" id="settings-account" ref={headingRef} tabIndex={-1}>{ACCOUNT.title}</h2>
      {notice !== undefined && (
        <Callout announce key={notice.key} title={notice.text} tone={notice.tone} />
      )}
      <SyncIssues />
      {view.kind === "checking" && <p className="bf-panel__note" role="status">{view.again ? ACCOUNT.rereading : ACCOUNT.checking}</p>}
      {view.kind === "unavailable" && <p className="bf-panel__note">{ACCOUNT.unavailable}</p>}
      {view.kind === "unreachable" && (
        <Callout
          actions={<Button disabled={busy} onClick={tryAgain} variant="secondary">{ACCOUNT.tryAgain}</Button>}
          title={ACCOUNT.unreachableTitle}
          tone="caution"
        >
          <p>{ACCOUNT.unreachableBody}</p>
        </Callout>
      )}
      {view.kind === "changed" && (
        <Callout
          actions={<Button disabled={busy} onClick={tryAgain} variant="secondary">{ACCOUNT.tryAgain}</Button>}
          title={ACCOUNT.changedTitle}
          tone="caution"
        >
          <p>{ACCOUNT.changedBody}</p>
        </Callout>
      )}
      {view.kind === "signed-out" && (
        <>
          <div className="bf-settings__statement">
            <p>{ACCOUNT.intro}{view.sync && ` ${SYNC.accountHolds}`}</p>
            <p>{view.sync ? SYNC.signInNote : ACCOUNT.recordsStay}</p>
          </div>
          <div className="bf-account__providers">
            {PROVIDERS.map((provider) => (
              <Button disabled={busy} key={provider} onClick={() => signIn(provider)} variant="secondary">{ACCOUNT.signIn(PROVIDER_NAMES[provider])}</Button>
            ))}
          </div>
          <p className="bf-field__hint">{ACCOUNT.signInHint}</p>
        </>
      )}
      {view.kind === "signed-in" && (
        <>
          <p className="bf-account__state">{ACCOUNT.signedIn}</p>
          {view.sync ? <SyncPanel accountId={view.accountId} disabled={busy} /> : (
            <div className="bf-settings__statement">
              <p>{ACCOUNT.recordsStay}</p>
            </div>
          )}

          <h3 className="bf-account__subhead">{ACCOUNT.methodsTitle}</h3>
          <ul className="bf-account__list">
            {PROVIDERS.map((provider) => {
              const linked = view.providers.includes(provider);
              const name = PROVIDER_NAMES[provider];
              return (
                <li className="bf-account__item" key={provider}>
                  <div className="bf-account__line">
                    <span className="bf-account__name">{name}</span>
                    <StatusBadge tone={linked ? "info" : "pending"}>{linked ? ACCOUNT.linked : ACCOUNT.notLinked}</StatusBadge>
                  </div>
                  {!linked && <Button disabled={busy} onClick={() => signIn(provider, view.sessionId)} variant="secondary">{ACCOUNT.link(name)}</Button>}
                  {linked && view.providers.length > 1 && (
                    <Button
                      disabled={busy}
                      onClick={() => void act(() => client.unlink(provider, view.sessionId), () => ({ tone: "info", text: ACTION_MESSAGES.unlinked(name) }))}
                      variant="quiet"
                    >
                      {ACCOUNT.unlink(name)}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
          {view.providers.length === 1 && <p className="bf-field__hint">{ACCOUNT.unlinkHint}</p>}

          <h3 className="bf-account__subhead">{ACCOUNT.sessionsTitle}</h3>
          <p className="bf-panel__note">{ACCOUNT.sessionsIntro}</p>
          {view.sessions === "failed" ? (
            <p className="bf-panel__note">{ACCOUNT.sessionsFailed}</p>
          ) : (
            <ul className="bf-account__list">
              {view.sessions.map((session) => (
                <li className="bf-account__item" key={session.id}>
                  <div className="bf-account__line">
                    <span className="bf-account__name">{ACCOUNT.client(session.client)}</span>
                    {session.current && <StatusBadge tone="neutral">{ACCOUNT.thisBrowser}</StatusBadge>}
                  </div>
                  <dl className="bf-account__times">
                    <div><dt>{ACCOUNT.signedInAt}</dt><dd>{formatFullDateTime(session.createdAt)}</dd></div>
                    <div><dt>{ACCOUNT.lastUsed}</dt><dd>{formatFullDateTime(session.lastSeenAt)}</dd></div>
                    <div><dt>{ACCOUNT.endsAt}</dt><dd>{formatFullDateTime(session.expiresAt)}</dd></div>
                  </dl>
                  {!session.current && (
                    <Button
                      disabled={busy}
                      onClick={() => void act(() => client.endSession(session.id, view.sessionId), () => ({ tone: "info", text: ACTION_MESSAGES.sessionEnded }))}
                      variant="secondary"
                    >
                      {ACCOUNT.endSession}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}

          <div className="bf-setting__actions">
            <Button disabled={busy} onClick={() => void act(() => client.signOut(view.sessionId), () => ({ tone: "info", text: ACTION_MESSAGES.signedOut }))} variant="secondary">{ACCOUNT.signOut}</Button>
          </div>

          <h3 className="bf-account__subhead">{ACCOUNT.deleteTitle}</h3>
          <p className="bf-panel__note">{ACCOUNT.deleteIntro}</p>
          <div className="bf-setting__actions">
            <Button disabled={busy} icon={<DeleteIcon />} onClick={() => setConfirmingFor(view.sessionId)} variant="destructive">{ACCOUNT.deleteButton}</Button>
          </div>
          <ConfirmDialog
            body={<>{ACCOUNT.confirmBody.map((line) => <p key={line}>{line}</p>)}</>}
            confirmIcon={<DeleteIcon />}
            confirmLabel={ACCOUNT.confirmLabel}
            confirmTone="irreversible"
            onCancel={() => setConfirmingFor(undefined)}
            onConfirm={() => {
              const shown = view.sessionId;
              setConfirmingFor(undefined);
              void act(() => client.deleteAccount(shown), () => ({ tone: "info", text: ACTION_MESSAGES.deleted }));
            }}
            open={confirmingFor === view.sessionId}
            title={ACCOUNT.confirmTitle}
          />
        </>
      )}
    </section>
  );
}
