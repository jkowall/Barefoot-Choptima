import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { skipStep, startTimer } from "../engine";
import { currentContent } from "./content";
import { startList } from "./start";
import { issue, openApp, updateSettings, useApp } from "./store";
import { EMPTY_SIGNAL_MEMORY, evaluateTimers, LONGEST_TIMER_DELAY_MS, runningTimers, wakeDelayMs, type RunningTimer } from "./timerSignals";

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

  it("waits no longer than a browser timer holds, so a minimum weeks ahead is reached in steps", () => {
    const now = Date.parse("2026-12-20T10:00:00Z");
    const thirtyDays = 30 * 24 * 60 * 60 * 1000;
    expect(thirtyDays).toBeGreaterThan(LONGEST_TIMER_DELAY_MS);
    expect(wakeDelayMs(now + thirtyDays, now)).toBe(LONGEST_TIMER_DELAY_MS);
    // After the capped wait the minimum is still ahead: the timer stays armed and the next wait
    // is what remains, not zero.
    const later = now + LONGEST_TIMER_DELAY_MS;
    const timer: RunningTimer = { key: "run step start", minimumAtMs: now + thirtyDays };
    const first = evaluateTimers([timer], now, EMPTY_SIGNAL_MEMORY);
    const second = evaluateTimers([timer], later, first.memory);
    expect(second.signal).toBe(false);
    expect(wakeDelayMs(second.nextMs ?? 0, later)).toBe(thirtyDays - LONGEST_TIMER_DELAY_MS);
    expect(wakeDelayMs(now + 30_000, now)).toBe(30_000);
    expect(wakeDelayMs(now - 5_000, now)).toBe(0);
  });

  it("looks again at the earliest minimum still ahead", () => {
    expect(evaluateTimers([timer("a", 3_000), timer("b", 2_000)], 0, EMPTY_SIGNAL_MEMORY).nextMs).toBe(2_000);
  });

  it("lists the started timers of pending steps in active runs, with when each reaches its minimum", async () => {
    await openApp(new IDBFactory());
    expect(await updateSettings({ generation: "gen2", pressureUnit: "bar" })).toBeUndefined();
    const run = await startList({ kind: "assembly" }, "gen2", []);
    if (!run.ok) throw new Error("A run did not start");
    expect(runningTimers(useApp.getState().runs, useApp.getState().deviceId)).toEqual([]);
    const { definition } = currentContent("assembly", "gen2");
    // A timed step after the calibration sequence waits for it (rule 8.7): the sequence is skipped here.
    for (const stepId of ["oxygen-flush", "calibrate", "cells-in-oxygen"]) {
      const skipped = await issue((context) => {
        const state = useApp.getState().runs.find((candidate) => candidate.runId === run.runId)?.state;
        if (state === undefined) throw new Error("No run");
        return skipStep(definition, state, { stepId, reason: "not part of this test" }, context);
      });
      expect(skipped.ok).toBe(true);
    }
    const outcome = await issue((context) => {
      const state = useApp.getState().runs.find((candidate) => candidate.runId === run.runId)?.state;
      if (state === undefined) throw new Error("No run");
      return startTimer(definition, state, { stepId: "negative-test" }, context);
    });
    expect(outcome.ok).toBe(true);
    const startedAt = useApp.getState().runs.find((candidate) => candidate.runId === run.runId)?.state.steps["negative-test"]?.timerStartedAt;
    if (startedAt === undefined) throw new Error("The timer did not start");
    expect(runningTimers(useApp.getState().runs, useApp.getState().deviceId)).toEqual([
      { key: `${run.runId} negative-test ${startedAt}`, minimumAtMs: Date.parse(startedAt) + 30_000 },
    ]);
    // Another device's timer, or a timer this device cannot tell is its own, gives no signal here.
    expect(runningTimers(useApp.getState().runs, "another-device")).toEqual([]);
    expect(runningTimers(useApp.getState().runs)).toEqual([]);
  });
});
