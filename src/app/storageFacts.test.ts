import { describe, expect, it } from "vitest";
import { showStorageLine } from "./storageFacts";

describe("Today's storage line", () => {
  it("shows while the device holds records, the app is not installed, and storage is not persistent", () => {
    expect(showStorageLine({ installed: "no", persisted: "no" }, true)).toBe(true);
    // A browser that cannot say is not a yes.
    expect(showStorageLine({ installed: "unknown", persisted: "unknown" }, true)).toBe(true);
  });

  it("does not show with no records, when installed, when persistent, or before the browser answers", () => {
    expect(showStorageLine({ installed: "no", persisted: "no" }, false)).toBe(false);
    expect(showStorageLine({ installed: "yes", persisted: "no" }, true)).toBe(false);
    expect(showStorageLine({ installed: "no", persisted: "yes" }, true)).toBe(false);
    expect(showStorageLine({ installed: "no" }, true)).toBe(false);
  });
});
