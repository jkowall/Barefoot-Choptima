import { Capacitor } from "@capacitor/core";
import type { CustomerInfo, PurchasesPackage } from "@revenuecat/purchases-capacitor";

/**
 * The native subscription, through RevenueCat. Only the iOS and Android apps have one: the website
 * never loads RevenueCat (the plugin's module is imported only once a store platform is known) and is
 * never gated. The SDK talks to the stores from native code, so the
 * web view's Content-Security-Policy needs no allowance for it.
 */

/** The RevenueCat entitlement that the subscription grants, in project "Barefoot Choptima". */
export const ENTITLEMENT_ID = "pro";

/** Store product identifiers the annual package may carry, if the offering does not mark it annual. */
const ANNUAL_PRODUCT_IDS: ReadonlySet<string> = new Set(["barefoot_choptima_pro_annual", "barefoot_choptima_pro", "barefoot_choptima_pro:annual"]);

export type StorePlatform = "ios" | "android";

/** Why a check could not answer, so the screen can say what to do. */
export type SubscriptionProblem = "not-configured" | "no-offer" | "unavailable";

export interface SubscriptionStatus {
  /** The entitlement is active. Always true on the website, where nothing is gated. */
  readonly active: boolean;
  readonly platform: StorePlatform | "web";
  /** When the entitlement ends or renews, ISO 8601, if the store says. */
  readonly expiresAt?: string;
  /** Set when the check could not reach an answer. */
  readonly problem?: SubscriptionProblem;
  /** The store's own message for the problem, shown under ours. */
  readonly detail?: string;
  /** The diver closed the store's purchase sheet: not a failure, so nothing is shown. */
  readonly cancelled?: boolean;
}

/** The annual offer as the store prices it in the diver's currency. */
export interface SubscriptionOffer {
  readonly price: string;
  readonly title: string;
}

const API_KEYS: Readonly<Record<StorePlatform, string | undefined>> = {
  ios: import.meta.env.VITE_REVENUECAT_IOS_API_KEY,
  android: import.meta.env.VITE_REVENUECAT_ANDROID_API_KEY,
};

/** A local debug build may skip the store. Never set for a build that is uploaded. */
const DEBUG_BYPASS = import.meta.env.VITE_DEBUG_SUBSCRIPTION_BYPASS === "true";

type RevenueCat = typeof import("@revenuecat/purchases-capacitor");

let configured: StorePlatform | undefined;
/** The configuration in progress, shared so concurrent first calls configure the SDK once. */
let configuring: Promise<RevenueCat> | undefined;
let revenueCat: Promise<RevenueCat> | undefined;

/** The plugin's module, loaded on first use in the apps only, so the website bundle never runs it. */
function loadRevenueCat(): Promise<RevenueCat> {
  revenueCat ??= import("@revenuecat/purchases-capacitor");
  return revenueCat;
}
let managementUrl: string | undefined;

/** The store platform the app runs on, or undefined on the website. */
export function storePlatform(): StorePlatform | undefined {
  if (!Capacitor.isNativePlatform()) return undefined;
  const platform = Capacitor.getPlatform();
  return platform === "ios" || platform === "android" ? platform : undefined;
}

/** Whether this build gates anything: only the native apps, and not a local debug build. */
export function subscriptionGates(): boolean {
  return storePlatform() !== undefined && !DEBUG_BYPASS;
}

class ProblemError extends Error {
  constructor(readonly problem: SubscriptionProblem, message: string) {
    super(message);
  }
}

function messageOf(error: unknown): string | undefined {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error) return String((error as { message: unknown }).message);
  return undefined;
}

function userCancelled(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const record = error as { userCancelled?: unknown; code?: unknown };
  return record.userCancelled === true || record.code === "1" || record.code === 1;
}

function configure(platform: StorePlatform): Promise<RevenueCat> {
  if (configured === platform) return loadRevenueCat();
  configuring ??= (async () => {
    const apiKey = API_KEYS[platform];
    if (apiKey === undefined || apiKey === "") throw new ProblemError("not-configured", `No RevenueCat key for ${platform} in this build.`);
    const module = await loadRevenueCat();
    // No device identifiers: RevenueCat keeps only its own anonymous app user ID.
    await module.Purchases.configure({ apiKey, automaticDeviceIdentifierCollectionEnabled: false });
    configured = platform;
    return module;
  })().finally(() => {
    configuring = undefined;
  });
  return configuring;
}

function fromCustomerInfo(info: CustomerInfo, platform: StorePlatform): SubscriptionStatus {
  managementUrl = info.managementURL ?? undefined;
  const entitlement = info.entitlements.active[ENTITLEMENT_ID];
  const expiresAt = entitlement?.expirationDate ?? undefined;
  return { active: entitlement?.isActive === true, platform, ...(expiresAt === undefined ? {} : { expiresAt }) };
}

function failed(platform: StorePlatform, error: unknown): SubscriptionStatus {
  if (userCancelled(error)) return { active: false, platform, cancelled: true };
  const problem = error instanceof ProblemError ? error.problem : "unavailable";
  const detail = messageOf(error);
  return { active: false, platform, problem, ...(detail === undefined ? {} : { detail }) };
}

async function annualPackage({ Purchases, PACKAGE_TYPE }: RevenueCat): Promise<PurchasesPackage> {
  const offerings = await Purchases.getOfferings();
  const current = offerings.current;
  const found =
    current?.annual ??
    current?.availablePackages.find((item) => item.packageType === PACKAGE_TYPE.ANNUAL) ??
    current?.availablePackages.find((item) => ANNUAL_PRODUCT_IDS.has(item.product.identifier));
  if (found === undefined || found === null) throw new ProblemError("no-offer", "The store has no annual subscription for this app yet.");
  return found;
}

/**
 * Runs one store action. On the website, and in a local debug build, nothing is gated, so the
 * answer is active without asking anyone.
 */
async function withStore(action: (module: RevenueCat, platform: StorePlatform) => Promise<SubscriptionStatus>): Promise<SubscriptionStatus> {
  const platform = storePlatform();
  if (platform === undefined) return { active: true, platform: "web" };
  if (DEBUG_BYPASS) return { active: true, platform };
  try {
    return await action(await configure(platform), platform);
  } catch (error) {
    return failed(platform, error);
  }
}

/** The current status. The SDK answers from its cache when the device is offline. */
export function checkSubscription(): Promise<SubscriptionStatus> {
  return withStore(async ({ Purchases }, platform) => fromCustomerInfo((await Purchases.getCustomerInfo()).customerInfo, platform));
}

/** Opens the store's purchase sheet for the annual subscription. */
export function purchaseAnnual(): Promise<SubscriptionStatus> {
  return withStore(async (module, platform) => {
    const aPackage = await annualPackage(module);
    return fromCustomerInfo((await module.Purchases.purchasePackage({ aPackage })).customerInfo, platform);
  });
}

/** Asks the store for purchases made with this store account, on this or another device. */
export function restorePurchases(): Promise<SubscriptionStatus> {
  return withStore(async ({ Purchases }, platform) => fromCustomerInfo((await Purchases.restorePurchases()).customerInfo, platform));
}

/** The annual offer's price as the store shows it, or undefined when it cannot be read. */
export async function annualOffer(): Promise<SubscriptionOffer | undefined> {
  const platform = storePlatform();
  if (platform === undefined || DEBUG_BYPASS) return undefined;
  try {
    const { product } = await annualPackage(await configure(platform));
    return { price: product.priceString, title: product.title };
  } catch {
    return undefined;
  }
}

/** The store's own subscription management page: cancelling and refunds happen there. */
export function manageSubscriptionUrl(): string {
  if (managementUrl !== undefined) return managementUrl;
  return storePlatform() === "android" ? "https://play.google.com/store/account/subscriptions" : "https://apps.apple.com/account/subscriptions";
}

/** For tests: forget the configured platform and the management address. */
export function resetSubscriptionForTests(): void {
  configured = undefined;
  configuring = undefined;
  revenueCat = undefined;
  managementUrl = undefined;
}
