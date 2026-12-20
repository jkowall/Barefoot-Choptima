import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { startTimer } from "../engine";
import { currentContent } from "./content";
import { startList } from "./start";
import { issue, openApp, updateSettings, useApp } from "./store";
import { EMPTY_SIGNAL_MEMORY, evaluateTimers, runningTimers, type RunningTimer } from "./timerSignals";

const timer = (key: string, minimumAtMs: number): RunningTimer => ({ key, minimumAtMs });

describe("when a timer's minimum is signaled", () => {
  it("signals once when a timer seen short of its minimum reaches it", () => {
    const first = evaluateTimers([timer("a", 1_000)], 0, EMPTY_SIGNAL_MEMORY);
    expect(first).toMatchObject({ signal: false, nextMs: 1_000 });
    const reached = evaluateTimers([timer("a", 1_000)], 1_000, first.memory);
    expect(reached.signal).toBe(true);
    expect(reached.nextMs).toBeUndefined();
    expect(evaluateTimers([timer("a", 1_000)], 2_000, reached.memory).signal).toBe(false);
  });

  it("never signals a timer first seen past its minimum, as after a reload", () => {
    const seen = evaluateTimers([timer("a", 1_000)], 5_000, EMPTY_SIGNAL_MEMORY);
    expect(seen.signal).toBe(false);
    expect(evaluateTimers([timer("a", 1_000)], 6_000, seen.memory).signal).toBe(false);
  });

  it("treats a timer started again as a new one, and forgets timers that stopped running", () => {
    const started = evaluateTimers([timer("a@0", 1_000)], 0, EMPTY_SIGNAL_MEMORY);
    const reached = evaluateTimers([timer("a@0", 1_000)], 1_000, started.memory);
    expect(reached.signal).toBe(true);
    const again = evaluateTimers([timer("a@5", 6_000)], 5_000, reached.memory);
    expect(again.memory.signaled.size).toBe(0);
    expect(evaluateTimers([timer("a@5", 6_000)], 6_000, again.memory).signal).toBe(true);
  });

  it("looks again at the earliest minimum still ahead", () => {
    expect(evaluateTimers([timer("a", 3_000), timer("b", 2_000)], 0, EMPTY_SIGNAL_MEMORY).nextMs).toBe(2_000);
  });

  it("lists the started timers of pending steps in active runs, with when each reaches its minimum", async () => {
    await openApp(new IDBFactory());
    expect(await updateSettings({ generation: "gen2", pressureUnit: "bar" })).toBeUndefined();
    const run = await startList({ kind: "assembly" }, "gen2", []);
    if (!run.ok) throw new Error("A run did not start");
    expect(runningTimers(useApp.getState().runs)).toEqual([]);
    const { definition } = currentContent("assembly", "gen2");
    const outcome = await issue((context) => {
      const state = useApp.getState().runs.find((candidate) => candidate.runId === run.runId)?.state;
      if (state === undefined) throw new Error("No run");
      return startTimer(definition, state, { stepId: "negative-test" }, context);
    });
    expect(outcome.ok).toBe(true);
    const startedAt = useApp.getState().runs.find((candidate) => candidate.runId === run.runId)?.state.steps["negative-test"]?.timerStartedAt;
    if (startedAt === undefined) throw new Error("The timer did not start");
    expect(runningTimers(useApp.getState().runs)).toEqual([
      { key: `${run.runId} negative-test ${startedAt}`, minimumAtMs: Date.parse(startedAt) + 30_000 },
    ]);
  });
});
