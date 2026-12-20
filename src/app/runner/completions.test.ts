import { describe, expect, it } from "vitest";
import type { RunEvent } from "../../engine";
import { completedSince, latestCompletions } from "./completions";

const AT = "2026-12-20T12:00:00.000Z";

function completed(stepId: string, hlc: string): RunEvent {
  return { id: `c-${hlc}`, runId: "run", hlc, at: AT, type: "step.completed", stepId, values: {} };
}

function reopened(stepId: string, hlc: string): RunEvent {
  return { id: `r-${hlc}`, runId: "run", hlc, at: AT, type: "step.reopened", stepId };
}

describe("latest completions", () => {
  it("keeps each step's latest completion by stamp, in any order, and ignores other events", () => {
    const latest = latestCompletions([
      completed("a", "1797000002000-0000-device1"),
      completed("a", "1797000001000-0000-device1"),
      reopened("a", "1797000003000-0000-device1"),
      completed("b", "1797000001500-0000-device2"),
    ]);
    expect([...latest]).toEqual([["a", "1797000002000-0000-device1"], ["b", "1797000001500-0000-device2"]]);
  });
});

describe("steps completed since", () => {
  const seen = latestCompletions([completed("a", "1797000001000-0000-device1")]);

  it("lists a step completed for the first time and a step completed again, from any tab", () => {
    const latest = latestCompletions([
      completed("a", "1797000001000-0000-device1"),
      completed("a", "1797000004000-0000-device2"),
      completed("b", "1797000005000-0000-device2"),
    ]);
    expect(completedSince(seen, latest)).toEqual(["a", "b"]);
  });

  it("lists nothing for a reopen, so what is typed after a reopen stays", () => {
    const latest = latestCompletions([completed("a", "1797000001000-0000-device1"), reopened("a", "1797000002000-0000-device1")]);
    expect(completedSince(seen, latest)).toEqual([]);
  });
});
