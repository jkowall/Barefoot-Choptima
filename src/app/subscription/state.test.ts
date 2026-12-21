import { beforeEach, describe, expect, it, vi } from "vitest";

const platform = vi.hoisted(() => ({
  subscriptionGates: vi.fn(),
  checkSubscription: vi.fn(),
  purchaseAnnual: vi.fn(),
  restorePurchases: vi.fn(),
  annualOffer: vi.fn(),
}));
vi.mock("../../platform/subscription", () => platform);

import { mayStartBuild, restore, subscribe, useSubscription } from "./state";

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

  it("asks the store in the apps when no status is known", async () => {
    platform.subscriptionGates.mockReturnValue(true);
    platform.checkSubscription.mockResolvedValue({ active: false, platform: "ios" });
    expect(await mayStartBuild()).toBe(false);
    platform.checkSubscription.mockResolvedValue({ active: true, platform: "ios" });
    expect(await mayStartBuild()).toBe(true);
    // Once active, the known status answers without another request.
    expect(await mayStartBuild()).toBe(true);
    expect(platform.checkSubscription).toHaveBeenCalledTimes(2);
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
