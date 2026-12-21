import { describe, expect, it } from "vitest";
import type { RunEvent } from "../../engine";
import { latestSpends, spendCount, spendCounts, spentSince } from "./completions";

const AT = "2026-12-20T12:00:00.000Z";

function completed(stepId: string, hlc: string): RunEvent {
  return { id: `c-${hlc}`, runId: "run", hlc, at: AT, type: "step.completed", stepId, values: {} };
}

function reopened(stepId: string, hlc: string, alsoReopened?: readonly string[]): RunEvent {
  return { id: `r-${hlc}`, runId: "run", hlc, at: AT, type: "step.reopened", stepId, ...(alsoReopened === undefined ? {} : { alsoReopened }) };
}

describe("latest spending events", () => {
  it("keeps each step's latest completion by stamp, in any order, and ignores other events", () => {
    const latest = latestSpends([
      completed("a", "1797000002000-0000-device1"),
      completed("a", "1797000001000-0000-device1"),
      reopened("a", "1797000003000-0000-device1"),
      completed("b", "1797000001500-0000-device2"),
    ]);
    expect([...latest]).toEqual([["a", "1797000002000-0000-device1"], ["b", "1797000001500-0000-device2"]]);
  });
});

describe("steps spent since", () => {
  const seen = latestSpends([completed("a", "1797000001000-0000-device1")]);

  it("lists a step completed for the first time and a step completed again, from any tab", () => {
    const latest = latestSpends([
      completed("a", "1797000001000-0000-device1"),
      completed("a", "1797000004000-0000-device2"),
      completed("b", "1797000005000-0000-device2"),
    ]);
    expect(spentSince(seen, latest)).toEqual(["a", "b"]);
  });

  it("lists nothing for a reopen of the step itself, so what is typed after a reopen stays", () => {
    const latest = latestSpends([completed("a", "1797000001000-0000-device1"), reopened("a", "1797000002000-0000-device1")]);
    expect(spentSince(seen, latest)).toEqual([]);
  });

  it("lists every step a reopening names in alsoReopened, pending or not, but not the reopened step itself", () => {
    const latest = latestSpends([
      completed("a", "1797000001000-0000-device1"),
      reopened("cal", "1797000006000-0000-device1", ["flush", "cells", "later"]),
    ]);
    expect(spentSince(seen, latest)).toEqual(["flush", "cells", "later"]);
    expect(latest.get("later")).toBe("1797000006000-0000-device1");
    expect(latest.has("cal")).toBe(false);
  });

  it("keeps the later of a completion and a reopening that named the step", () => {
    const latest = latestSpends([
      reopened("cal", "1797000002000-0000-device1", ["cells"]),
      completed("cells", "1797000003000-0000-device1"),
      reopened("cal", "1797000001000-0000-device2", ["cells"]),
    ]);
    expect(latest.get("cells")).toBe("1797000003000-0000-device1");
  });
});

describe("spending events counted", () => {
  it("counts a step's completions and the reopenings that name it, whatever their stamps", () => {
    const events = [
      completed("a", "1797000002000-0000-device1"),
      reopened("a", "1797000003000-0000-device1"),
      reopened("x", "1797000000500-0000-device2", ["a", "b"]),
      completed("b", "1797000001000-0000-device1"),
    ];
    expect(spendCount(events, "a")).toBe(2);
    expect(spendCount(events, "b")).toBe(2);
    expect(spendCount(events, "x")).toBe(0);
  });
});

describe("spending events counted per step", () => {
  it("rises for a reset imported with an earlier stamp, where the latest stamp would not change", () => {
    const before = [completed("a", "1797000002000-0000-device1")];
    const after = [...before, reopened("x", "1797000001000-0000-device2", ["a"])];
    expect(spentSince(latestSpends(before), latestSpends(after))).toEqual([]);
    expect(spentSince(spendCounts(before), spendCounts(after))).toEqual(["a"]);
  });
});
