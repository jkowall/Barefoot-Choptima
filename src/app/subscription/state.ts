/**
 * The subscription as the app knows it: the last answer from the store, the annual offer's price,
 * and whether an action is waiting on the store. Only the native apps gate anything; on the website
 * `mayStartBuild` is always true and nothing here contacts anyone.
 */
import { create } from "zustand";
import {
  annualOffer,
  checkSubscription,
  purchaseAnnual,
  restorePurchases,
  subscriptionGates,
  type SubscriptionOffer,
  type SubscriptionStatus,
} from "../../platform/subscription";

export interface SubscriptionState {
  readonly status: SubscriptionStatus | undefined;
  readonly offer: SubscriptionOffer | undefined;
  /** The offer was asked for and the store gave no price. */
  readonly offerMissing: boolean;
  readonly working: boolean;
  /** Set after a restore that found nothing, so the screen can say so. */
  readonly restoredNone: boolean;
}

export const useSubscription = create<SubscriptionState>(() => ({
  status: undefined,
  offer: undefined,
  offerMissing: false,
  working: false,
  restoredNone: false,
}));

let inFlight: Promise<SubscriptionStatus> | undefined;

/** Asks the store for the current status. Concurrent callers share one request. */
export function refreshSubscription(): Promise<SubscriptionStatus> {
  inFlight ??= checkSubscription().then((status) => {
    useSubscription.setState({ status });
    inFlight = undefined;
    return status;
  });
  return inFlight;
}

/** Reads the annual price, for the paywall. */
export async function loadOffer(): Promise<void> {
  if (useSubscription.getState().offer !== undefined) return;
  const offer = await annualOffer();
  useSubscription.setState(offer === undefined ? { offerMissing: true } : { offer, offerMissing: false });
}

async function run(action: () => Promise<SubscriptionStatus>, restoring: boolean): Promise<SubscriptionStatus> {
  useSubscription.setState({ working: true, restoredNone: false });
  const status = await action();
  // A closed purchase sheet changes nothing: keep the status the app already had.
  const kept = status.cancelled === true ? useSubscription.getState().status : status;
  useSubscription.setState({
    status: kept,
    working: false,
    restoredNone: restoring && !status.active && status.problem === undefined,
  });
  return status;
}

export function subscribe(): Promise<SubscriptionStatus> {
  return run(purchaseAnnual, false);
}

export function restore(): Promise<SubscriptionStatus> {
  return run(restorePurchases, true);
}

/**
 * Whether a new build may start now. On the website, and in a local debug build, always. In the
 * apps, when the store says the entitlement is active; a fresh check runs when none is known.
 */
export async function mayStartBuild(): Promise<boolean> {
  if (!subscriptionGates()) return true;
  const known = useSubscription.getState().status;
  if (known?.active === true) return true;
  return (await refreshSubscription()).active;
}
