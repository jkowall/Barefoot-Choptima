import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";
import { completeStep } from "../engine";
import { currentContent } from "./content";
import { startList } from "./start";
import { issue, openApp, saveSettings, useApp } from "./store";

describe("app state after a command", () => {
  it("reads again only the run the command touched", async () => {
    await openApp(new IDBFactory());
    expect(useApp.getState().phase).toBe("ready");
    expect(await saveSettings({ generation: "gen2", pressureUnit: "bar" })).toBeUndefined();
    const first = await startList({ kind: "survival" }, "gen2", []);
    const second = await startList({ kind: "preflight" }, "gen2", []);
    if (!first.ok || !second.ok) throw new Error("A run did not start");
    expect(useApp.getState().runs).toHaveLength(2);
    const untouched = useApp.getState().runs.find((run) => run.runId === second.runId);

    const repo = useApp.getState().repo;
    if (repo === undefined) throw new Error("No repository");
    const listRuns = vi.spyOn(repo, "listRuns");
    const listEvents = vi.spyOn(repo, "listEvents");
    const { definition } = currentContent("survival", "gen2");
    const firstStep = definition.sections[0]?.steps[0]?.id ?? "";
    const outcome = await issue((context) => {
      const state = useApp.getState().runs.find((run) => run.runId === first.runId)?.state;
      if (state === undefined) throw new Error("No run");
      return completeStep(definition, state, { stepId: firstStep, values: {}, cellsByPosition: {} }, context);
    });

    expect(outcome.ok).toBe(true);
    expect(listRuns).not.toHaveBeenCalled();
    expect(listEvents.mock.calls).toEqual([[first.runId]]);
    expect(useApp.getState().runs.find((run) => run.runId === first.runId)?.state.steps[firstStep]?.status).toBe("completed");
    // The other run is the same object as before: it was not read or folded again.
    expect(useApp.getState().runs.find((run) => run.runId === second.runId)).toBe(untouched);
  });
});
