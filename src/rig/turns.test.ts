import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { atOnce, inTurns } from "./turns";

describe("work in turns with the page", () => {
  let now = 0;
  let done: number[] = [];
  /** Six pieces of 4 ms each. */
  function* build() {
    for (let piece = 1; piece <= 6; piece++) {
      now += 4;
      done.push(piece);
      yield;
    }
    return "unit";
  }
  beforeEach(() => {
    now = 0;
    done = [];
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    vi.spyOn(performance, "now").mockImplementation(() => now);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("stops for the page every few pieces, and gives the result at the end", async () => {
    const result = inTurns(build(), () => true);
    expect(done).toEqual([1, 2, 3]);
    await vi.advanceTimersToNextTimerAsync();
    expect(done).toEqual([1, 2, 3, 4, 5, 6]);
    await vi.runAllTimersAsync();
    await expect(result).resolves.toBe("unit");
  });

  it("goes no further once the work is not wanted any more", async () => {
    let wanted = true;
    const result = inTurns(build(), () => wanted);
    wanted = false;
    await vi.runAllTimersAsync();
    await expect(result).resolves.toBeUndefined();
    expect(done).toEqual([1, 2, 3]);
  });

  it("does the same work in one go where nobody waits for it", () => {
    expect(atOnce(build())).toBe("unit");
    expect(done).toHaveLength(6);
  });
});
