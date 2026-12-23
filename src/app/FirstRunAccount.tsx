/**
 * First run: the way in for a diver whose records are already in an account. It shows only once the
 * server takes records and stays optional. Signing in starts syncing (signInStart.ts), which brings the
 * records, settings included, and can end first run. A diver who was signed in already presses once.
 */
import { Capacitor } from "@capacitor/core";
import { useEffect, useState } from "react";
import { ACCOUNT, OUTCOME_MESSAGES, PROVIDER_NAMES, PROVIDERS, clearAccountOutcome, createAccountClient, peekAccountOutcome, sendEmailChoice, startUrl } from "../auth";
import { Button, Callout } from "../ui";
import { useEmailSwitch } from "./settings/Email";
import { SyncOutcomeLine } from "./settings/SyncPanel";
import { holdSignInStart } from "./signInStart";
import { useApp } from "./store";
import { beginSync, useSyncStatus } from "./sync";
import { SYNC } from "./words";

type Standing = "hidden" | "signed-out" | { readonly accountId: string };

const client = createAccountClient();

async function readStanding(): Promise<Standing> {
  if (Capacitor.isNativePlatform()) return "hidden";
  const health = await client.health();
  if (health.accounts !== "on" || !health.sync) return "hidden";
  const session = await client.session();
  if (!session.ok) return "hidden";
  if (!session.value.signedIn) return "signed-out";
  void sendEmailChoice(client, session.value.sessionId);
  return { accountId: session.value.accountId };
}

/** `onLeave` runs as a sign-in starts, just before the browser leaves the page. */
export function FirstRunAccount({ onLeave }: { readonly onLeave: () => void }) {
  const [standing, setStanding] = useState<Standing>("hidden");
  const [outcome] = useState(peekAccountOutcome);
  const [leaving, setLeaving] = useState(false);
  const emailSwitch = useEmailSwitch();
  const { running, outcome: ended } = useSyncStatus();
  const settings = useApp((state) => state.settings);

  useEffect(() => {
    let current = true;
    void readStanding().then((next) => {
      if (!current) return;
      setStanding(next);
      // Said here, so Settings does not say it again later.
      if (next !== "hidden") clearAccountOutcome();
    });
    // Back from the provider's page, the browser can show this one again as it was left, with its
    // buttons still disabled.
    const restored = (event: PageTransitionEvent) => { if (event.persisted) setLeaving(false); };
    window.addEventListener("pageshow", restored);
    return () => { current = false; window.removeEventListener("pageshow", restored); };
  }, []);

  if (standing === "hidden") return null;
  return (
    <section aria-labelledby="first-run-account" className="bf-panel">
      <h2 className="bf-panel__title" id="first-run-account">{SYNC.firstRunTitle}</h2>
      {outcome !== undefined && <Callout title={OUTCOME_MESSAGES[outcome].text} tone={OUTCOME_MESSAGES[outcome].tone} />}
      <p className="bf-panel__note">{standing === "signed-out" ? SYNC.firstRunBody : SYNC.firstRunSignedInBody}</p>
      <p className="bf-field__hint">{SYNC.offer}</p>
      <p className="bf-field__hint">{SYNC.offerDeletes}</p>
      {standing === "signed-out" ? (
        <>
          {emailSwitch.element}
          <div className="bf-account__buttons">
            {PROVIDERS.map((provider) => (
              <Button disabled={leaving} key={provider} onClick={() => { setLeaving(true); emailSwitch.hold(); onLeave(); holdSignInStart(); window.location.assign(startUrl(provider)); }} variant="secondary">{ACCOUNT.signIn(PROVIDER_NAMES[provider])}</Button>
            ))}
          </div>
        </>
      ) : (
        <>
          <SyncOutcomeLine />
          {ended === "done" && settings?.generation === undefined && <p role="status">{SYNC.firstRunNone}</p>}
          <div className="bf-setting__actions">
            <Button disabled={running} onClick={() => void beginSync(standing.accountId)} variant="secondary">{SYNC.firstRunBring}</Button>
          </div>
        </>
      )}
    </section>
  );
}
