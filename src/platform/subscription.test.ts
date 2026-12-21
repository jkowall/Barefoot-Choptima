import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const capacitor = vi.hoisted(() => ({ isNativePlatform: vi.fn(), getPlatform: vi.fn() }));
const purchases = vi.hoisted(() => ({
  configure: vi.fn(),
  getCustomerInfo: vi.fn(),
  getOfferings: vi.fn(),
  purchasePackage: vi.fn(),
  restorePurchases: vi.fn(),
}));
vi.mock("@capacitor/core", () => ({ Capacitor: capacitor }));
vi.mock("@revenuecat/purchases-capacitor", () => ({ Purchases: purchases, PACKAGE_TYPE: { ANNUAL: "ANNUAL" } }));

function info(active: boolean, expirationDate: string | null = "2027-12-21T00:00:00Z") {
  return {
    customerInfo: {
      managementURL: active ? "https://apps.apple.com/account/subscriptions/manage" : null,
      entitlements: { active: active ? { pro: { isActive: true, expirationDate } } : {} },
    },
  };
}

const annual = { packageType: "ANNUAL", product: { identifier: "barefoot_choptima_pro_annual", priceString: "$4.99", title: "Pro" } };

async function load() {
  return import("./subscription");
}

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
  for (const fn of [...Object.values(purchases), ...Object.values(capacitor)]) fn.mockReset();
  capacitor.isNativePlatform.mockReturnValue(true);
  capacitor.getPlatform.mockReturnValue("ios");
  vi.stubEnv("VITE_REVENUECAT_IOS_API_KEY", "appl_test");
  vi.stubEnv("VITE_REVENUECAT_ANDROID_API_KEY", "goog_test");
  vi.stubEnv("VITE_DEBUG_SUBSCRIPTION_BYPASS", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the subscription on the website", () => {
  it("is active without contacting the store, and gates nothing", async () => {
    capacitor.isNativePlatform.mockReturnValue(false);
    const subscription = await load();
    expect(subscription.subscriptionGates()).toBe(false);
    expect(await subscription.checkSubscription()).toEqual({ active: true, platform: "web" });
    expect(await subscription.annualOffer()).toBeUndefined();
    expect(purchases.configure).not.toHaveBeenCalled();
  });
});

describe("the subscription in the apps", () => {
  it("configures RevenueCat once with the platform's key and no device identifiers", async () => {
    purchases.getCustomerInfo.mockResolvedValue(info(false));
    const subscription = await load();
    await subscription.checkSubscription();
    await subscription.checkSubscription();
    expect(purchases.configure).toHaveBeenCalledTimes(1);
    expect(purchases.configure).toHaveBeenCalledWith({ apiKey: "appl_test", automaticDeviceIdentifierCollectionEnabled: false });
  });

  it("configures the SDK once when the status and the price are asked for together", async () => {
    purchases.getCustomerInfo.mockResolvedValue(info(false));
    purchases.getOfferings.mockResolvedValue({ current: { annual, availablePackages: [annual] } });
    let finish: () => void = () => undefined;
    purchases.configure.mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));
    const subscription = await load();
    const both = Promise.all([subscription.checkSubscription(), subscription.annualOffer()]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    finish();
    const [status, offer] = await both;
    expect(purchases.configure).toHaveBeenCalledTimes(1);
    expect(status.active).toBe(false);
    expect(offer?.price).toBe("$4.99");
  });

  it("tries the configuration again after it failed", async () => {
    purchases.configure.mockRejectedValueOnce(new Error("offline"));
    purchases.getCustomerInfo.mockResolvedValue(info(true));
    const subscription = await load();
    expect((await subscription.checkSubscription()).problem).toBe("unavailable");
    expect((await subscription.checkSubscription()).active).toBe(true);
    expect(purchases.configure).toHaveBeenCalledTimes(2);
  });

  it("uses the Android key on Android", async () => {
    capacitor.getPlatform.mockReturnValue("android");
    purchases.getCustomerInfo.mockResolvedValue(info(false));
    const subscription = await load();
    expect(subscription.manageSubscriptionUrl()).toBe("https://play.google.com/store/account/subscriptions");
    await subscription.checkSubscription();
    expect(purchases.configure).toHaveBeenCalledWith({ apiKey: "goog_test", automaticDeviceIdentifierCollectionEnabled: false });
  });

  it("reports the pro entitlement and its date, and keeps the store's management address", async () => {
    purchases.getCustomerInfo.mockResolvedValue(info(true));
    const subscription = await load();
    expect(subscription.subscriptionGates()).toBe(true);
    expect(await subscription.checkSubscription()).toEqual({ active: true, platform: "ios", expiresAt: "2027-12-21T00:00:00Z" });
    expect(subscription.manageSubscriptionUrl()).toBe("https://apps.apple.com/account/subscriptions/manage");
  });

  it("is inactive when the entitlement is missing", async () => {
    purchases.getCustomerInfo.mockResolvedValue(info(false));
    const subscription = await load();
    expect(await subscription.checkSubscription()).toEqual({ active: false, platform: "ios" });
  });

  it("says the build has no key instead of calling the store", async () => {
    vi.stubEnv("VITE_REVENUECAT_IOS_API_KEY", "");
    const subscription = await load();
    const status = await subscription.checkSubscription();
    expect(status.active).toBe(false);
    expect(status.problem).toBe("not-configured");
    expect(purchases.configure).not.toHaveBeenCalled();
  });

  it("reports a store failure as unavailable, with the store's message", async () => {
    purchases.getCustomerInfo.mockRejectedValue(new Error("offline"));
    const subscription = await load();
    expect(await subscription.checkSubscription()).toEqual({ active: false, platform: "ios", problem: "unavailable", detail: "offline" });
  });

  it("buys the annual package from the current offering", async () => {
    purchases.getOfferings.mockResolvedValue({ current: { annual, availablePackages: [annual] } });
    purchases.purchasePackage.mockResolvedValue(info(true));
    const subscription = await load();
    expect((await subscription.purchaseAnnual()).active).toBe(true);
    expect(purchases.purchasePackage).toHaveBeenCalledWith({ aPackage: annual });
  });

  it("finds the annual package by product identifier when the offering does not mark it", async () => {
    const unmarked = { ...annual, packageType: "CUSTOM" };
    purchases.getOfferings.mockResolvedValue({ current: { annual: null, availablePackages: [unmarked] } });
    const subscription = await load();
    expect(await subscription.annualOffer()).toEqual({ price: "$4.99", title: "Pro" });
  });

  it("says there is no offer when the store has none", async () => {
    purchases.getOfferings.mockResolvedValue({ current: null });
    const subscription = await load();
    const status = await subscription.purchaseAnnual();
    expect(status.problem).toBe("no-offer");
    expect(purchases.purchasePackage).not.toHaveBeenCalled();
    expect(await subscription.annualOffer()).toBeUndefined();
  });

  it("treats a closed purchase sheet as cancelled, not as a failure", async () => {
    purchases.getOfferings.mockResolvedValue({ current: { annual, availablePackages: [annual] } });
    purchases.purchasePackage.mockRejectedValue({ code: "1", message: "Purchase was cancelled.", userCancelled: true });
    const subscription = await load();
    expect(await subscription.purchaseAnnual()).toEqual({ active: false, platform: "ios", cancelled: true });
  });

  it("restores purchases through the store", async () => {
    purchases.restorePurchases.mockResolvedValue(info(true, null));
    const subscription = await load();
    expect(await subscription.restorePurchases()).toEqual({ active: true, platform: "ios" });
  });

  it("gates nothing in a local debug build and never contacts the store", async () => {
    vi.stubEnv("VITE_DEBUG_SUBSCRIPTION_BYPASS", "true");
    const subscription = await load();
    expect(subscription.subscriptionGates()).toBe(false);
    expect(await subscription.checkSubscription()).toEqual({ active: true, platform: "ios" });
    expect(purchases.configure).not.toHaveBeenCalled();
  });
});
