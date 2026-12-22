import { describe, expect, it } from "vitest";
import { acknowledgementText, acknowledgementTitle } from "./acknowledgements";

describe("an acknowledgement in words", () => {
  it("names an expired cell by position, serial, and expiry date, never by its id", () => {
    const line = acknowledgementText({ kind: "expired-cell", detail: { cellId: "0190-abcd", serial: "AI-1234", position: "3C", expiresOn: "2026-12-01", today: "2026-12-19" } });
    expect(line).toContain("Position 3C");
    expect(line).toContain("serial AI-1234");
    expect(line).toContain("2026");
    expect(line).not.toContain("0190-abcd");
    expect(line).not.toContain("cellId");
  });

  it("says how old the last build was and the setting then in force, never in seconds", () => {
    expect(acknowledgementText({ kind: "stale-build", detail: { lastBuildRunId: "run-1", lastBuildEndedAt: "2026-12-20T08:00:00Z", lastBuild: "ahead", staleBuildSeconds: 86_400 } }))
      .toBe("The last Build or Quick check was dated later than this device's clock, so its age was not known. The age limit in Settings was 24 h.");
    const line = acknowledgementText({ kind: "stale-build", detail: { lastBuildRunId: "run-1", lastBuildEndedAt: "2026-12-18T08:00:00Z", ageSeconds: 93_840, staleBuildSeconds: 86_400 } });
    expect(line).toBe("The last Build or Quick check had been completed 26 h 4 min before. The age limit in Settings was 24 h.");
    expect(line).not.toMatch(/86400|93840|seconds/);
  });

  it("says when another build may have been the last one", () => {
    const detail = { lastBuildRunId: "run-1", lastBuildEndedAt: "2026-12-18T08:00:00Z", otherBuilds: 1, staleBuildSeconds: 86_400 };
    expect(acknowledgementText({ kind: "stale-build", detail: { ...detail, ageSeconds: 93_840 } }))
      .toBe("The clocks of two devices did not agree on which Build or Quick check came last. The older one had been completed 26 h 4 min before. The age limit in Settings was 24 h.");
    expect(acknowledgementText({ kind: "stale-build", detail: { ...detail, lastBuild: "ahead" } }))
      .toBe("The clocks of two devices did not agree on which Build or Quick check came last. One was dated later than this device's clock, so its age was not known. The age limit in Settings was 24 h.");
    // A recent build can be among them, so the heading does not say that there was none.
    expect(acknowledgementTitle({ kind: "stale-build", detail })).toBe("Started without knowing which Build or Quick check was last");
    expect(acknowledgementTitle({ kind: "stale-build", detail: { lastBuild: "none", staleBuildSeconds: 86_400 } })).toBe("Started with no recent Build or Quick check");
  });

  it("says when no build was recorded", () => {
    expect(acknowledgementText({ kind: "stale-build", detail: { lastBuild: "none", staleBuildSeconds: 86_400 } })).toBe("No Build or Quick check was recorded on this device. The age limit in Settings was 24 h.");
  });

  it("never shows raw keys when the details cannot be read", () => {
    expect(acknowledgementText({ kind: "stale-build", detail: {} })).toBe("The details of this acknowledgement could not be read.");
  });
});
