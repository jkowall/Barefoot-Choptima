import { describe, expect, it, vi } from "vitest";

const isNativePlatform = vi.hoisted(() => vi.fn());
vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform } }));

import { canPrint } from "./print";

describe("print availability", () => {
  it("offers printing in a browser", () => {
    isNativePlatform.mockReturnValue(false);
    expect(canPrint()).toBe(true);
  });

  it("does not offer printing in the native apps, whose web views ignore it", () => {
    isNativePlatform.mockReturnValue(true);
    expect(canPrint()).toBe(false);
  });
});
