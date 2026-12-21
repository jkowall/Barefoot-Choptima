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
/** Counts store actions (purchase, restore) the store answered, so an older check cannot overwrite one. */
let actionsDone = 0;

/**
 * Asks the store for the current status. Concurrent callers share one request. If a purchase or
 * restore finished while the check ran, the check's answer is older than it and is dropped: the
 * status the action wrote stands, and callers get that.
 */
export function refreshSubscription(): Promise<SubscriptionStatus> {
  const startedAfter = actionsDone;
  inFlight ??= checkSubscription().then((status) => {
    inFlight = undefined;
    const current = useSubscription.getState().status;
    if (actionsDone !== startedAfter && current !== undefined) return current;
    useSubscription.setState({ status });
    return status;
  });
  return inFlight;
}

/** Reads the annual price, for the paywall. Called again to retry after the store gave none. */
export async function loadOffer(): Promise<void> {
  if (useSubscription.getState().offer !== undefined) return;
  useSubscription.setState({ offerMissing: false });
  const offer = await annualOffer();
  useSubscription.setState(offer === undefined ? { offerMissing: true } : { offer, offerMissing: false });
}

async function run(action: () => Promise<SubscriptionStatus>, restoring: boolean): Promise<SubscriptionStatus> {
  useSubscription.setState({ working: true, restoredNone: false });
  const status = await action();
  // A closed purchase sheet changes nothing, and a failed action never takes away an entitlement the
  // store already confirmed: keep the status the app already had.
  const current = useSubscription.getState().status;
  const kept = status.cancelled === true || (status.problem !== undefined && current?.active === true) ? current : status;
  // Only an answer from the store supersedes a check in flight; a failed action knows nothing newer.
  if (status.cancelled !== true && status.problem === undefined) actionsDone += 1;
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
 * apps, the store is asked again before every build, so an entitlement that lapsed while the app
 * stayed open is seen; RevenueCat answers from its cache when the device is offline.
 */
export async function mayStartBuild(): Promise<boolean> {
  if (!subscriptionGates()) return true;
  return (await refreshSubscription()).active;
}
