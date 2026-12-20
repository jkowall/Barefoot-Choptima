import { describe, expect, it } from "vitest";
import { formatDuration, spokenDuration, timerView } from "./timerModel";

const T0 = 1_766_000_000_000;

describe("timerView", () => {
  it("shows the full minimum before the timer starts", () => {
    expect(timerView({ minimumSeconds: 180, now: T0 })).toMatchObject({ phase: "idle", remainingSeconds: 180, fraction: 0, minimumReached: false });
  });

  it("counts down to the minimum while running", () => {
    expect(timerView({ minimumSeconds: 180, startedAt: T0, now: T0 + 46_900 })).toMatchObject({
      phase: "running", elapsedSeconds: 46, remainingSeconds: 134, overSeconds: 0, minimumReached: false,
    });
  });

  it("switches to time past the minimum once it is reached", () => {
    expect(timerView({ minimumSeconds: 180, startedAt: T0, now: T0 + 180_000 })).toMatchObject({ phase: "reached", remainingSeconds: 0, overSeconds: 0, fraction: 1, minimumReached: true });
    expect(timerView({ minimumSeconds: 180, startedAt: T0, now: T0 + 221_000 })).toMatchObject({ phase: "reached", overSeconds: 41, fraction: 1 });
  });

  it("tells an early finish from a finish after the minimum", () => {
    expect(timerView({ minimumSeconds: 180, startedAt: T0, endedAt: T0 + 95_000, now: T0 + 500_000 }).phase).toBe("finished-early");
    expect(timerView({ minimumSeconds: 180, startedAt: T0, endedAt: T0 + 200_000, now: T0 + 500_000 }).phase).toBe("finished");
  });

  it("counts a clock that went backwards as zero elapsed", () => {
    expect(timerView({ minimumSeconds: 60, startedAt: T0, now: T0 - 5_000 })).toMatchObject({ elapsedSeconds: 0, remainingSeconds: 60 });
  });
});

describe("durations", () => {
  it("formats minutes and hours", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(125)).toBe("2:05");
    expect(formatDuration(3725)).toBe("1:02:05");
    expect(formatDuration(-3)).toBe("0:00");
  });

  it("speaks durations in words", () => {
    expect(spokenDuration(125)).toBe("2 minutes 5 seconds");
    expect(spokenDuration(60)).toBe("1 minute");
    expect(spokenDuration(0)).toBe("0 seconds");
  });
});
