import { Capacitor } from "@capacitor/core";
import { useEffect, useRef, useState } from "react";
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
  peekAccountOutcome,
  startUrl,
  type AccountClient,
  type AccountFailure,
  type AccountSession,
  type Provider,
} from "../../auth";
import { Button, Callout, ConfirmDialog, DeleteIcon, StatusBadge, type MessageTone } from "../../ui";
import { formatFullDateTime } from "../format";

// A return from a provider lands on /?account=<outcome>. Read it as the app loads, before the first
// render, so the address is clean and Settings opens with the outcome waiting for this group.
captureAccountReturn();

const client: AccountClient = createAccountClient();

type View =
  | { readonly kind: "checking" }
  | { readonly kind: "unavailable" }
  | { readonly kind: "unreachable" }
  | { readonly kind: "signed-out" }
  | {
    readonly kind: "signed-in";
    readonly providers: readonly Provider[];
    readonly sessions: readonly AccountSession[] | "failed";
  };

interface Notice {
  readonly tone: MessageTone;
  readonly text: string;
}

/**
 * What the account server says now. Accounts off, no answer, or an answer the app cannot read all
 * read as not available, as does the native app (native sign-in is a later phase).
 */
async function readView(): Promise<View> {
  if (Capacitor.isNativePlatform()) return { kind: "unavailable" };
  if (!(await client.health())) return { kind: "unavailable" };
  const session = await client.session();
  if (!session.ok) return session.failure === "unavailable" ? { kind: "unavailable" } : { kind: "unreachable" };
  if (!session.value.signedIn) return { kind: "signed-out" };
  const sessions = await client.sessions();
  return { kind: "signed-in", providers: session.value.providers, sessions: sessions.ok ? sessions.value : "failed" };
}

function failureNotice(failure: AccountFailure): Notice {
  return { tone: "caution", text: FAILURE_MESSAGES[failure] };
}

/**
 * Settings: Account. Sign-in is a full-page navigation to the Worker; everything else is a request
 * that changes the account on the server and nothing on this device. While accounts are off, or
 * the server does not answer, the group says so and offers nothing to press.
 */
export function AccountGroup() {
  const [view, setView] = useState<View>({ kind: "checking" });
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState<Notice | undefined>(() => {
    const outcome = peekAccountOutcome();
    return outcome === undefined ? undefined : OUTCOME_MESSAGES[outcome];
  });
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Coming back from a provider: the message is on screen, so forget it, and bring the group into view.
  useEffect(() => {
    if (peekAccountOutcome() === undefined) return;
    clearAccountOutcome();
    headingRef.current?.scrollIntoView({ block: "start" });
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  // Back from a provider's page can restore this page from the browser's cache as it was left, with
  // the sign-in buttons held: free them, and read the account again.
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setBusy(false);
      setReload((count) => count + 1);
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);

  useEffect(() => {
    let live = true;
    void readView().then((next) => { if (live) setView(next); });
    return () => { live = false; };
  }, [reload]);

  /** Runs one request; on success shows `done`, on failure says why, and reads the account again either way. */
  const act = async <T,>(run: () => Promise<{ readonly ok: true; readonly value: T } | { readonly ok: false; readonly failure: AccountFailure }>, done: (value: T) => Notice) => {
    setBusy(true);
    const result = await run();
    setBusy(false);
    setNotice(result.ok ? done(result.value) : failureNotice(result.failure));
    setReload((count) => count + 1);
  };

  const signIn = (provider: Provider, link: boolean) => {
    setBusy(true);
    window.location.assign(startUrl(provider, link));
  };

  return (
    <section aria-labelledby="settings-account" className="bf-panel bf-settings__group bf-account">
      <h2 className="bf-panel__title" id="settings-account" ref={headingRef} tabIndex={-1}>{ACCOUNT.title}</h2>
      {notice !== undefined && (
        <Callout announce title={notice.text} tone={notice.tone} />
      )}
      {view.kind === "checking" && <p className="bf-panel__note" role="status">{ACCOUNT.checking}</p>}
      {view.kind === "unavailable" && <p className="bf-panel__note">{ACCOUNT.unavailable}</p>}
      {view.kind === "unreachable" && (
        <Callout
          actions={<Button disabled={busy} onClick={() => setReload((count) => count + 1)} variant="secondary">{ACCOUNT.tryAgain}</Button>}
          title={ACCOUNT.unreachableTitle}
          tone="caution"
        >
          <p>{ACCOUNT.unreachableBody}</p>
        </Callout>
      )}
      {view.kind === "signed-out" && (
        <>
          <div className="bf-settings__statement">
            <p>{ACCOUNT.intro}</p>
            <p>{ACCOUNT.recordsStay}</p>
          </div>
          <div className="bf-account__providers">
            {PROVIDERS.map((provider) => (
              <Button disabled={busy} key={provider} onClick={() => signIn(provider, false)} variant="secondary">{ACCOUNT.signIn(PROVIDER_NAMES[provider])}</Button>
            ))}
          </div>
          <p className="bf-field__hint">{ACCOUNT.signInHint}</p>
        </>
      )}
      {view.kind === "signed-in" && (
        <>
          <p className="bf-account__state">{ACCOUNT.signedIn}</p>
          <div className="bf-settings__statement">
            <p>{ACCOUNT.recordsStay}</p>
          </div>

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
                  {!linked && <Button disabled={busy} onClick={() => signIn(provider, true)} variant="secondary">{ACCOUNT.link(name)}</Button>}
                  {linked && view.providers.length > 1 && (
                    <Button
                      disabled={busy}
                      onClick={() => void act(() => client.unlink(provider), () => ({ tone: "info", text: ACTION_MESSAGES.unlinked(name) }))}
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
                      onClick={() => void act(() => client.endSession(session.id), () => ({ tone: "info", text: ACTION_MESSAGES.sessionEnded }))}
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
            <Button disabled={busy} onClick={() => void act(() => client.signOut(), () => ({ tone: "info", text: ACTION_MESSAGES.signedOut }))} variant="secondary">{ACCOUNT.signOut}</Button>
          </div>

          <h3 className="bf-account__subhead">{ACCOUNT.deleteTitle}</h3>
          <p className="bf-panel__note">{ACCOUNT.deleteIntro}</p>
          <div className="bf-setting__actions">
            <Button disabled={busy} icon={<DeleteIcon />} onClick={() => setConfirming(true)} variant="destructive">{ACCOUNT.deleteButton}</Button>
          </div>
          <ConfirmDialog
            body={<>{ACCOUNT.confirmBody.map((line) => <p key={line}>{line}</p>)}</>}
            confirmIcon={<DeleteIcon />}
            confirmLabel={ACCOUNT.confirmLabel}
            confirmTone="irreversible"
            onCancel={() => setConfirming(false)}
            onConfirm={() => {
              setConfirming(false);
              void act(() => client.deleteAccount(), () => ({ tone: "info", text: ACTION_MESSAGES.deleted }));
            }}
            open={confirming}
            title={ACCOUNT.confirmTitle}
          />
        </>
      )}
    </section>
  );
}
