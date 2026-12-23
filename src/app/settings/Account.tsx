import { Capacitor } from "@capacitor/core";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import {
  ACCOUNT,
  ACTION_MESSAGES,
  FAILURE_MESSAGES,
  OUTCOME_MESSAGES,
  PROVIDER_NAMES,
  PROVIDERS,
  captureAccountReturn,
  clearAccountOutcome,
  confirmUrl,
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
import { Button, Callout, ConfirmDialog, DeleteIcon, type MessageTone } from "../../ui";
import { formatFullDateTime } from "../format";
import { openSettingsSection } from "../store";
import { captureSignInStart, holdSignInStart } from "../signInStart";
import { checkSync } from "../sync";
import { SYNC } from "../words";
import { EmailPart, useEmailSwitch } from "./Email";
import { SyncIssues, SyncPanel } from "./SyncPanel";

// A return from a provider lands on /?account=<outcome>. Read it as the app loads, before the first
// render, so the address is clean and Settings opens on this screen with the outcome waiting for it.
captureAccountReturn();
captureSignInStart();
if (peekAccountOutcome() !== undefined) openSettingsSection("account");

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
    /** Whether the last sign-in is recent enough to link a method or delete the account. */
    readonly confirmed: boolean;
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
  return { kind: "signed-in", sessionId: session.value.sessionId, accountId: session.value.accountId, confirmed: session.value.confirmed, sync, providers: session.value.providers, sessions: sessions.ok ? sessions.value : "failed" };
}

/**
 * Brings the screen's title, and the notice under it, into view with the focus on the title, which
 * stays whatever the view below it shows. Does nothing once another screen has taken its place.
 */
export function showHeading(heading: HTMLHeadingElement | null): void {
  if (heading === null) return;
  heading.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function failureNotice(failure: AccountFailure): Notice {
  return { tone: "caution", text: FAILURE_MESSAGES[failure] };
}

/** What Settings holds of the account while it is open: its list shows the state, its Account screen all of it. */
export interface Account {
  readonly view: View;
  readonly busy: boolean;
  readonly notice: (Notice & { readonly key: number }) | undefined;
  readonly confirmingFor: string | undefined;
  readonly setConfirmingFor: (sessionId: string | undefined) => void;
  /** Whether the diver chose something that needs a fresh sign-in, and is asked for one. */
  readonly signInFirst: boolean;
  readonly setSignInFirst: (ask: boolean) => void;
  /** Has the diver sign in again, for the account of the session the view shows. */
  readonly signInAgain: (provider: Provider, sessionId: string) => void;
  readonly act: <T>(run: () => Promise<AccountResult<T>>, done: (value: T) => Notice) => Promise<void>;
  readonly signIn: (provider: Provider, linkTo?: string) => void;
  readonly tryAgain: () => void;
  /** Forgets the last message, once the diver has left the screen that showed it. */
  readonly dismiss: () => void;
}

/**
 * Reads the account once, when Settings opens, and again after every action. Sign-in is a full-page
 * navigation to the Worker; every other account action is a request that changes the account on the
 * server and nothing on this device. Sync has its own part (SyncPanel.tsx). `headingRef` is the title of the Account screen, while it shows.
 */
export function useAccount(headingRef: RefObject<HTMLHeadingElement | null>): Account {
  const [view, setView] = useState<View>({ kind: "checking", again: false });
  const [busy, setBusy] = useState(false);
  /** The session the delete confirmation was opened for. It closes if the view shows another. */
  const [confirmingFor, setConfirmingFor] = useState<string | undefined>(undefined);
  const [signInFirst, setAsking] = useState(() => peekAccountOutcome() === "confirm-first" || peekAccountOutcome() === "confirm-other");
  // Each notice has its own key, so a result that reads the same as the last still mounts a new
  // alert and is announced.
  const noticeCount = useRef(0);
  const [notice, setNotice] = useState<(Notice & { readonly key: number }) | undefined>(() => {
    const outcome = peekAccountOutcome();
    return outcome === undefined ? undefined : { ...OUTCOME_MESSAGES[outcome], key: 0 };
  });
  const [cameBack] = useState(() => { const outcome = peekAccountOutcome(); return outcome !== undefined && outcome !== "unavailable"; });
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
    if (next.kind !== "signed-in" || next.confirmed) setAsking(false);
    setConfirmingFor((shown) => (next.kind === "signed-in" && next.sessionId === shown ? shown : undefined));
  }, []);

  // Coming back from a provider: the message is on screen, so forget it, and bring it into view.
  useEffect(() => {
    if (peekAccountOutcome() === undefined) return;
    clearAccountOutcome();
    showHeading(headingRef.current);
  }, [headingRef]);

  useEffect(() => { void refresh(); }, [refresh]);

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
    setAsking(false);
    const result = await run();
    // On a device that syncs, this says at once that it is paused, or goes on, also once the diver has left
    // this screen. Elsewhere it does nothing.
    void checkSync();
    if (!mounted.current) return;
    showHeading(headingRef.current);
    noticeCount.current += 1;
    setNotice({ ...(result.ok ? done(result.value) : failureNotice(result.failure)), key: noticeCount.current });
    if (!result.ok && result.failure === "confirm-first") setAsking(true);
    setView({ kind: "checking", again: true });
    await refresh();
    if (mounted.current) setBusy(false);
  };

  /** With `linkTo`, the session this view shows, links the provider to its account and to no other. */
  const signIn = (provider: Provider, linkTo?: string) => {
    setBusy(true);
    window.location.assign(startUrl(provider, linkTo));
  };

  const signInAgain = (provider: Provider, sessionId: string) => {
    setBusy(true);
    window.location.assign(confirmUrl(provider, sessionId));
  };

  const setSignInFirst = (ask: boolean) => {
    setNotice(undefined);
    setAsking(ask);
    showHeading(headingRef.current);
  };

  const dismiss = useCallback(() => { setNotice(undefined); setAsking(false); }, []);

  return { view, busy, notice, confirmingFor, setConfirmingFor, signInFirst, setSignInFirst, signInAgain, act, signIn, tryAgain, dismiss };
}

/** The account in a word, for Settings' list. Nothing while it is not known. */
export function accountValue({ view }: Account): string {
  return view.kind === "signed-in" ? ACCOUNT.valueSignedIn : view.kind === "signed-out" ? ACCOUNT.valueSignedOut : view.kind === "unavailable" ? ACCOUNT.valueUnavailable : "";
}

/**
 * Settings: Account. While accounts are off it says so and offers nothing to press; when the server
 * does not answer, or the sign-in changes while the account is read, it offers to ask again.
 */
export function AccountPanel({ account }: { readonly account: Account }) {
  const emailSwitch = useEmailSwitch();
  const { view, busy, notice, confirmingFor, setConfirmingFor, signInFirst, setSignInFirst, signInAgain, act, signIn, tryAgain } = account;
  return (
    <>
      {notice !== undefined && <Callout announce key={notice.key} title={notice.text} tone={notice.tone} />}
      {view.kind === "signed-in" && signInFirst && (
        <Callout
          actions={
            <>
              {view.providers.map((provider) => (
                <Button disabled={busy} key={provider} onClick={() => signInAgain(provider, view.sessionId)} variant="secondary">{ACCOUNT.confirmWith(PROVIDER_NAMES[provider])}</Button>
              ))}
              <Button disabled={busy} onClick={() => setSignInFirst(false)} variant="quiet">{ACCOUNT.confirmCancel}</Button>
            </>
          }
          announce
          title={ACCOUNT.confirmFirstTitle}
          tone="info"
        >
          <p>{ACCOUNT.confirmFirstBody}</p>
        </Callout>
      )}
      <SyncIssues />
      {view.kind === "checking" && <p className="bf-panel__note" role="status">{view.again ? ACCOUNT.rereading : ACCOUNT.checking}</p>}
      {view.kind === "unavailable" && <p>{ACCOUNT.unavailable}</p>}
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
          <p>{ACCOUNT.intro}</p>
          {view.sync ? <><p>{SYNC.signInNote}</p><p>{SYNC.offer}</p><p>{SYNC.offerDeletes}</p></> : <p>{ACCOUNT.recordsStay}</p>}
          {emailSwitch.element}
          <div className="bf-account__buttons">
            {PROVIDERS.map((provider) => (
              <Button disabled={busy} key={provider} onClick={() => { emailSwitch.hold(); if (view.sync) holdSignInStart(); signIn(provider); }} variant="secondary">{ACCOUNT.signIn(PROVIDER_NAMES[provider])}</Button>
            ))}
          </div>
          <p className="bf-panel__note">{ACCOUNT.signInHint}</p>
        </>
      )}
      {view.kind === "signed-in" && (
        <>
          {view.sync ? <SyncPanel accountId={view.accountId} disabled={busy} /> : <p>{ACCOUNT.recordsStay}</p>}

          <div className="bf-account__part">
            <h2 className="bf-panel__title">{ACCOUNT.methodsTitle}</h2>
            <ul className="bf-account__list">
              {PROVIDERS.map((provider) => {
                const linked = view.providers.includes(provider);
                const name = PROVIDER_NAMES[provider];
                return (
                  <li className="bf-account__item" key={provider}>
                    <span className="bf-account__name">{name}</span>
                    <span className="bf-account__state">{linked ? ACCOUNT.linked : ACCOUNT.notLinked}</span>
                    {!linked && <Button disabled={busy} onClick={() => (view.confirmed ? signIn(provider, view.sessionId) : setSignInFirst(true))} variant="secondary">{ACCOUNT.link(name)}</Button>}
                    {linked && view.providers.length > 1 && (
                      <Button
                        disabled={busy}
                        onClick={() => void act(() => client.unlink(provider, view.sessionId), () => ({ tone: "info", text: ACTION_MESSAGES.unlinked(name) }))}
                        variant="secondary"
                      >
                        {ACCOUNT.unlink(name)}
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="bf-panel__note">{ACCOUNT.methodsNote}</p>
            {view.providers.length === 1 && <p className="bf-panel__note">{ACCOUNT.unlinkHint}</p>}
          </div>

          <EmailPart client={client} disabled={busy} key={view.sessionId} onSignInAgain={(provider) => signInAgain(provider, view.sessionId)} providers={view.providers} sessionId={view.sessionId} />

          <div className="bf-account__part">
            <h2 className="bf-panel__title">{ACCOUNT.sessionsTitle}</h2>
            {view.sessions === "failed" ? <p className="bf-panel__empty">{ACCOUNT.sessionsFailed}</p> : (
              <ul className="bf-account__list">
                {view.sessions.map((session) => (
                  <li className="bf-account__item" key={session.id}>
                    <div className="bf-account__session">
                      <span className="bf-account__name">{session.current ? ACCOUNT.thisBrowser : ACCOUNT.client(session.client, session.app)}</span>
                      <dl className="bf-account__times">
                        <div><dt>{ACCOUNT.signedInAt}</dt><dd>{formatFullDateTime(session.createdAt)}</dd></div>
                        <div><dt>{ACCOUNT.lastUsed}</dt><dd>{formatFullDateTime(session.lastSeenAt)}</dd></div>
                        <div><dt>{ACCOUNT.endsAt}</dt><dd>{formatFullDateTime(session.expiresAt)}</dd></div>
                      </dl>
                    </div>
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
            <p className="bf-panel__note">{ACCOUNT.sessionsIntro}</p>
          </div>

          <div className="bf-account__buttons">
            <Button disabled={busy} onClick={() => void act(() => client.signOut(view.sessionId), () => ({ tone: "info", text: ACTION_MESSAGES.signedOut }))} variant="secondary">{ACCOUNT.signOut}</Button>
            <Button disabled={busy} icon={<DeleteIcon />} onClick={() => (view.confirmed ? setConfirmingFor(view.sessionId) : setSignInFirst(true))} variant="destructive">{ACCOUNT.deleteButton}</Button>
          </div>
          <p className="bf-panel__note">{ACCOUNT.deleteIntro}</p>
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
    </>
  );
}
