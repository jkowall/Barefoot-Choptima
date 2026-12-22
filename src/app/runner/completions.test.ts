import { describe, expect, it } from "vitest";
import type { RunEvent } from "../../engine";
import { latestSpends, spendIds, spendKeys, spentSince } from "./completions";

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

describe("spending events by id", () => {
  it("lists a step's completions and the reopenings that name it, whatever their stamps, each once", () => {
    const events = [
      completed("a", "1797000002000-0000-device1"),
      reopened("a", "1797000003000-0000-device1"),
      reopened("x", "1797000000500-0000-device2", ["a", "b"]),
      completed("b", "1797000001000-0000-device1"),
    ];
    expect(spendIds(events, "a")).toEqual(["c-1797000002000-0000-device1", "r-1797000000500-0000-device2"].sort());
    expect(spendIds(events, "b")).toEqual(["c-1797000001000-0000-device1", "r-1797000000500-0000-device2"].sort());
    expect(spendIds(events, "x")).toEqual([]);
    // An event held twice is one event.
    expect(spendIds([...events, ...events], "a")).toEqual(spendIds(events, "a"));
  });
});

describe("spending events per step", () => {
  it("change for a reset imported with an earlier stamp, where the latest stamp would not", () => {
    const before = [completed("a", "1797000002000-0000-device1")];
    const after = [...before, reopened("x", "1797000001000-0000-device2", ["a"])];
    expect(spentSince(latestSpends(before), latestSpends(after))).toEqual([]);
    expect(spentSince(spendKeys(before), spendKeys(after))).toEqual(["a"]);
  });

  it("change when another event stands where one was, though the count is the same", () => {
    const before = [completed("a", "1797000002000-0000-device1")];
    const after = [completed("a", "1797000002000-0000-device2")];
    expect(spentSince(spendKeys(before), spendKeys(after))).toEqual(["a"]);
    expect(spentSince(spendKeys(before), spendKeys([...before, ...before]))).toEqual([]);
  });
});
