/**
 * The account's email: the switch beside the sign-in buttons, and the part of Settings, Account that
 * shows each address, which one is used, and whether to email it. Nothing here waits for syncing.
 */
import { useEffect, useRef, useState } from "react";
import { ACCOUNT, EMAIL_WORDING, EMAIL_WORDINGS, FAILURE_MESSAGES, PROVIDER_NAMES, holdEmailChoice, sendEmailChoice, type AccountClient, type AccountEmail, type AccountFailure, type AccountResult, type Provider } from "../../auth";
import { Button, Callout, Toggle } from "../../ui";

const WORDS = EMAIL_WORDINGS[EMAIL_WORDING];

/** On until the diver turns it off. `hold` keeps what it says while the diver is away at the provider. */
export function useEmailSwitch() {
  const [set, setSet] = useState<boolean | undefined>(undefined);
  const wanted = set ?? true;
  return {
    hold: () => holdEmailChoice(wanted, set !== undefined),
    element: <Toggle checked={wanted} description={WORDS.signIn} label={WORDS.label} onChange={setSet} />,
  };
}

export function EmailPart({ client, sessionId, providers, disabled, onSignInAgain }: {
  readonly client: AccountClient;
  readonly sessionId: string;
  readonly providers: readonly Provider[];
  readonly disabled: boolean;
  readonly onSignInAgain: (provider: Provider) => void;
}) {
  const [email, setEmail] = useState<AccountEmail | "reading" | "failed">("reading");
  const [failure, setFailure] = useState<AccountFailure | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    void (async () => {
      await sendEmailChoice(client, sessionId);
      const read = await client.email(sessionId);
      if (mounted.current) setEmail(read.ok ? read.value : "failed");
    })();
    return () => { mounted.current = false; };
  }, [client, sessionId]);

  const change = async (run: () => Promise<AccountResult<AccountEmail>>) => {
    setBusy(true);
    setFailure(undefined);
    const result = await run();
    if (!mounted.current) return;
    if (result.ok) setEmail(result.value);
    else setFailure(result.failure);
    setBusy(false);
  };

  const held = disabled || busy;
  const missing = typeof email === "string" ? [] : providers.filter((provider) => !email.addresses.some((address) => address.provider === provider));
  return (
    <div className="bf-account__part">
      <h2 className="bf-panel__title">{ACCOUNT.emailTitle}</h2>
      {email === "reading" && <p className="bf-panel__note">{ACCOUNT.emailReading}</p>}
      {email === "failed" && <p className="bf-panel__empty">{ACCOUNT.emailFailed}</p>}
      {typeof email !== "string" && (
        <>
          <ul className="bf-account__list">
            {email.addresses.map(({ provider, email: address, relay }) => (
              <li className="bf-account__item" key={provider}>
                <div className="bf-account__session">
                  <span className="bf-account__name">{address}</span>
                  <span className="bf-field__hint">{relay ? ACCOUNT.emailRelay : ACCOUNT.emailFrom(PROVIDER_NAMES[provider])}</span>
                </div>
                {email.addresses.length > 1 && (email.used === provider
                  ? <span className="bf-account__state">{ACCOUNT.emailUsed}</span>
                  : <Button aria-label={ACCOUNT.emailUseThis(address)} disabled={held} onClick={() => void change(() => client.useEmailOf(provider, sessionId))} variant="secondary">{ACCOUNT.emailUse}</Button>)}
              </li>
            ))}
            {missing.map((provider) => (
              <li className="bf-account__item" key={provider}>
                <div className="bf-account__session">
                  <span className="bf-account__name">{ACCOUNT.emailNone(PROVIDER_NAMES[provider])}</span>
                  <span className="bf-field__hint">{provider === "google" ? ACCOUNT.emailAddHint : ACCOUNT.emailAppleHint}</span>
                </div>
                {provider === "google" && <Button disabled={held} onClick={() => onSignInAgain(provider)} variant="secondary">{ACCOUNT.emailAdd}</Button>}
              </li>
            ))}
          </ul>
          <Toggle
            checked={email.wanted === true}
            description={WORDS.account}
            disabled={disabled}
            label={WORDS.label}
            onChange={(wanted) => void change(() => client.chooseEmail({ wanted, chosen: true, wording: EMAIL_WORDING }, sessionId))}
          />
        </>
      )}
      {failure !== undefined && <Callout announce title={FAILURE_MESSAGES[failure]} tone="caution" />}
    </div>
  );
}
