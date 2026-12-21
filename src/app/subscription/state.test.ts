import { beforeEach, describe, expect, it, vi } from "vitest";

const platform = vi.hoisted(() => ({
  subscriptionGates: vi.fn(),
  checkSubscription: vi.fn(),
  purchaseAnnual: vi.fn(),
  restorePurchases: vi.fn(),
  annualOffer: vi.fn(),
}));
vi.mock("../../platform/subscription", () => platform);

import { loadOffer, mayStartBuild, refreshSubscription, restore, subscribe, useSubscription } from "./state";

beforeEach(() => {
  for (const fn of Object.values(platform)) fn.mockReset();
  useSubscription.setState({ status: undefined, offer: undefined, offerMissing: false, working: false, restoredNone: false });
});

describe("starting a build", () => {
  it("is never gated on the website", async () => {
    platform.subscriptionGates.mockReturnValue(false);
    expect(await mayStartBuild()).toBe(true);
    expect(platform.checkSubscription).not.toHaveBeenCalled();
  });

  it("asks the store in the apps before every build, so a lapsed entitlement is seen", async () => {
    platform.subscriptionGates.mockReturnValue(true);
    platform.checkSubscription.mockResolvedValue({ active: false, platform: "ios" });
    expect(await mayStartBuild()).toBe(false);
    platform.checkSubscription.mockResolvedValue({ active: true, platform: "ios" });
    expect(await mayStartBuild()).toBe(true);
    platform.checkSubscription.mockResolvedValue({ active: false, platform: "ios" });
    expect(await mayStartBuild()).toBe(false);
    expect(platform.checkSubscription).toHaveBeenCalledTimes(3);
  });
});

describe("the price", () => {
  it("can be asked for again after the store gave none", async () => {
    platform.annualOffer.mockResolvedValueOnce(undefined);
    await loadOffer();
    expect(useSubscription.getState().offerMissing).toBe(true);
    platform.annualOffer.mockResolvedValueOnce({ price: "$4.99", title: "Pro" });
    await loadOffer();
    expect(useSubscription.getState()).toMatchObject({ offerMissing: false, offer: { price: "$4.99" } });
  });
});

describe("store actions", () => {
  it("keeps the known status when the diver closes the purchase sheet", async () => {
    useSubscription.setState({ status: { active: false, platform: "ios" } });
    platform.purchaseAnnual.mockResolvedValue({ active: false, platform: "ios", cancelled: true });
    await subscribe();
    expect(useSubscription.getState().status).toEqual({ active: false, platform: "ios" });
    expect(useSubscription.getState().working).toBe(false);
  });

  it("keeps a restore's answer when an older status check finishes after it", async () => {
    let answerCheck: (status: unknown) => void = () => undefined;
    platform.checkSubscription.mockReturnValue(new Promise((resolve) => { answerCheck = resolve; }));
    platform.restorePurchases.mockResolvedValue({ active: true, platform: "ios" });
    const check = refreshSubscription();
    await restore();
    answerCheck({ active: false, platform: "ios", problem: "unavailable" });
    expect(await check).toEqual({ active: true, platform: "ios" });
    expect(useSubscription.getState().status).toEqual({ active: true, platform: "ios" });
  });

  it("keeps a check's answer when a restore that failed finishes first", async () => {
    let answerCheck: (status: unknown) => void = () => undefined;
    platform.checkSubscription.mockReturnValue(new Promise((resolve) => { answerCheck = resolve; }));
    platform.restorePurchases.mockResolvedValue({ active: false, platform: "ios", problem: "unavailable" });
    const check = refreshSubscription();
    await restore();
    answerCheck({ active: true, platform: "ios" });
    expect(await check).toEqual({ active: true, platform: "ios" });
    expect(useSubscription.getState().status).toEqual({ active: true, platform: "ios" });
  });

  it("keeps a confirmed entitlement when a later restore fails", async () => {
    useSubscription.setState({ status: { active: true, platform: "ios", expiresAt: "2027-12-21T00:00:00Z" } });
    platform.restorePurchases.mockResolvedValue({ active: false, platform: "ios", problem: "unavailable" });
    await restore();
    expect(useSubscription.getState().status).toEqual({ active: true, platform: "ios", expiresAt: "2027-12-21T00:00:00Z" });
  });

  it("says when a restore found nothing", async () => {
    platform.restorePurchases.mockResolvedValue({ active: false, platform: "android" });
    await restore();
    expect(useSubscription.getState().restoredNone).toBe(true);
  });

  it("does not say a restore found nothing when the store did not answer", async () => {
    platform.restorePurchases.mockResolvedValue({ active: false, platform: "android", problem: "unavailable" });
    await restore();
    expect(useSubscription.getState().restoredNone).toBe(false);
  });
});
