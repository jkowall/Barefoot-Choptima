import { describe, expect, it } from "vitest";
import type { LoadedRun } from "../store";
import { pickRun } from "./pickRun";

const run = (runId: string, held: boolean, lastEventAt: string, endedAt?: string): LoadedRun =>
  ({ runId, events: [], state: { status: endedAt === undefined ? "active" : "completed", lastEventAt, endedAt }, ...(held ? { content: {} } : {}) }) as unknown as LoadedRun;

describe("pickRun", () => {
  const old = run("old", false, "2026-12-22T10:00:00Z");
  const going = run("going", true, "2026-12-22T09:00:00Z");
  const done = run("done", true, "2026-12-21T09:00:00Z", "2026-12-21T09:00:00Z");

  it("never comes by itself to a run whose list this app does not hold", () => {
    expect(pickRun([old, going], undefined)?.runId).toBe("going");
    expect(pickRun([old, done], undefined)?.runId).toBe("done");
    expect(pickRun([old], undefined)).toBeUndefined();
  });

  it("shows it when the diver chose it", () => {
    expect(pickRun([old, going], "old")?.runId).toBe("old");
  });
});
