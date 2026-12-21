import { useEffect, useId, useRef } from "react";
import { Button, Callout, CloseIcon, DialogFrame, IconButton } from "../../ui";
import { manageSubscriptionUrl, storePlatform, type SubscriptionStatus } from "../../platform/subscription";
import { formatDateTime } from "../format";
import { LEGAL_URLS, SUBSCRIPTION } from "../words";
import { loadOffer, refreshSubscription, restore, subscribe, useSubscription } from "./state";

function storeName(): string {
  return SUBSCRIPTION.store[storePlatform() ?? "ios"];
}

/** What the store last said, when it is worth a line: a problem, or a restore that found nothing. */
function StoreMessage({ status, restoredNone }: { readonly status: SubscriptionStatus | undefined; readonly restoredNone: boolean }) {
  if (status?.problem !== undefined) {
    return (
      <Callout announce title={SUBSCRIPTION.problemTitle} tone="caution">
        <p>{SUBSCRIPTION.problems[status.problem]}</p>
        {status.detail !== undefined && <p className="bf-reading">{status.detail}</p>}
      </Callout>
    );
  }
  if (restoredNone) return <Callout announce title={SUBSCRIPTION.restoredNone} tone="info" />;
  return null;
}

/** Subscribe, restore, and manage, with the price and the renewal terms the stores require beside them. */
export function SubscriptionActions({ onActive }: { readonly onActive?: () => void }) {
  const { status, offer, offerMissing, working, restoredNone } = useSubscription();
  const store = storeName();
  // Closing the paywall unmounts this; a store answer that arrives after that still updates the
  // status, but starts nothing the diver has since dismissed.
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    void loadOffer();
    return () => {
      mounted.current = false;
    };
  }, []);

  const act = async (action: () => Promise<SubscriptionStatus>) => {
    const result = await action();
    if (result.active && mounted.current) onActive?.();
  };

  return (
    <div className="bf-subscription">
      <p className="bf-subscription__price">{offer !== undefined ? SUBSCRIPTION.price(offer.price) : offerMissing ? SUBSCRIPTION.priceUnknown : SUBSCRIPTION.priceLoading}</p>
      {offerMissing && (
        <div className="bf-subscription__actions">
          <Button disabled={working} onClick={() => void loadOffer()} variant="secondary">{SUBSCRIPTION.retryPrice}</Button>
        </div>
      )}
      <p className="bf-panel__note">{SUBSCRIPTION.renews(store)}</p>
      <p className="bf-panel__note">{SUBSCRIPTION.network}</p>
      <StoreMessage restoredNone={restoredNone} status={status} />
      <div className="bf-subscription__actions">
        <Button disabled={working || offer === undefined} onClick={() => void act(subscribe)} variant="primary">
          {working ? SUBSCRIPTION.working : SUBSCRIPTION.subscribe}
        </Button>
        <Button disabled={working} onClick={() => void act(restore)} variant="secondary">{SUBSCRIPTION.restore}</Button>
        <a className="bf-button bf-button--quiet" href={manageSubscriptionUrl()} rel="noopener noreferrer" target="_blank">
          {SUBSCRIPTION.manage}
          <span className="bf-sr-only"> ({SUBSCRIPTION.newTab})</span>
        </a>
      </div>
      <nav aria-label={SUBSCRIPTION.title} className="bf-link-list">
        <a href={LEGAL_URLS.privacy} rel="noopener noreferrer" target="_blank">{SUBSCRIPTION.privacy}<span className="bf-sr-only"> ({SUBSCRIPTION.newTab})</span></a>
        <a href={LEGAL_URLS.terms} rel="noopener noreferrer" target="_blank">{SUBSCRIPTION.terms}<span className="bf-sr-only"> ({SUBSCRIPTION.newTab})</span></a>
      </nav>
    </div>
  );
}

/**
 * The paywall, opened when a build is about to start in the app without an active subscription.
 * It opens on "Not now", so a stray tap buys nothing. Once the store reports the subscription
 * active, `onActive` starts the build the diver asked for.
 */
export function Paywall({ open, onClose, onActive }: { readonly open: boolean; readonly onClose: () => void; readonly onActive: () => void }) {
  const id = useId();
  return (
    <DialogFrame focusSelector="[data-dialog-cancel]" onCancel={onClose} open={open} presentation="modal" titleId={`${id}-title`}>
      <div aria-describedby={`${id}-body`} aria-labelledby={`${id}-title`} className="bf-dialog__panel" role="group">
        <header className="bf-dialog__header">
          <h2 className="bf-dialog__title" id={`${id}-title`}>{SUBSCRIPTION.title}</h2>
          <IconButton icon={<CloseIcon />} label={SUBSCRIPTION.notNow} onClick={onClose} variant="quiet" />
        </header>
        <div className="bf-dialog__description" id={`${id}-body`}>
          <p>{SUBSCRIPTION.gateBody}</p>
          <SubscriptionActions onActive={onActive} />
        </div>
        <footer className="bf-dialog__actions">
          <Button data-dialog-cancel="" onClick={onClose} variant="secondary">{SUBSCRIPTION.notNow}</Button>
        </footer>
      </div>
    </DialogFrame>
  );
}

/** The Settings group in the apps: what the store says, and the same actions as the paywall. */
export function SubscriptionPanel() {
  const status = useSubscription((state) => state.status);
  useEffect(() => {
    void refreshSubscription();
  }, []);
  if (status?.active === true) {
    return (
      <>
        <Callout title={SUBSCRIPTION.activeTitle} tone="info">
          <p>{status.expiresAt !== undefined ? SUBSCRIPTION.activeUntil(formatDateTime(status.expiresAt)) : SUBSCRIPTION.activeNoDate}</p>
        </Callout>
        <div className="bf-subscription__actions">
          <a className="bf-button bf-button--secondary" href={manageSubscriptionUrl()} rel="noopener noreferrer" target="_blank">
            {SUBSCRIPTION.manage}
            <span className="bf-sr-only"> ({SUBSCRIPTION.newTab})</span>
          </a>
        </div>
      </>
    );
  }
  return (
    <>
      <p className="bf-panel__note">{SUBSCRIPTION.inactive}</p>
      <SubscriptionActions />
    </>
  );
}
