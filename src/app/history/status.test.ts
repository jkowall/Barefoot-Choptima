import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { startList } from "../start";
import { openApp, updateSettings, useApp } from "../store";
import { runStatus } from "./status";

describe("the status History shows for a run", () => {
  it("names a completed run with open steps as such, in the caution tone, and other runs by their status", async () => {
    await openApp(new IDBFactory());
    expect(await updateSettings({ generation: "gen2", pressureUnit: "bar" })).toBeUndefined();
    const started = await startList({ kind: "survival" }, "gen2", []);
    if (!started.ok) throw new Error("A run did not start");
    const run = useApp.getState().runs.find((candidate) => candidate.runId === started.runId);
    if (run === undefined) throw new Error("The run is not loaded");
    expect(runStatus(run)).toEqual({ label: "In progress", tone: "neutral" });
    // As a merge of records from two devices can leave a run: completed, with its steps still pending.
    const merged = { ...run, state: { ...run.state, status: "completed" as const } };
    expect(runStatus(merged)).toEqual({ label: "Finished with open steps", tone: "caution" });
    expect(runStatus({ ...run, state: { ...run.state, status: "abandoned" as const } })).toEqual({ label: "Abandoned", tone: "neutral" });
    // Without the content its steps cannot be checked, so the stored status is shown as it is.
    expect(runStatus({ state: merged.state, events: merged.events })).toEqual({ label: "Completed", tone: "neutral" });
  });
});
