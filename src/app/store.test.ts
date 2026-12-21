import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";
import { completeStep, resumeRun, skipStep } from "../engine";
import { installEvent } from "./cellActions";
import { currentContent } from "./content";
import { startList } from "./start";
import { deleteSpentDrafts, firstRunComplete, issueOn, listDrafts, openApp, recordCellEvent, reload, saveCellRecord, settingsWith, signalSettings, thresholds, updateSettings, useApp, writeDraft, writeRunHeader, type LoadedRun } from "./store";
import { NOTICE_VERSION } from "./words";

/** The run as this tab holds it now, as a screen would pass it. */
function heldRun(runId: string): LoadedRun {
  const run = useApp.getState().runs.find((candidate) => candidate.runId === runId);
  if (run === undefined) throw new Error("No run");
  return run;
}

describe("app state after a command", () => {
  it("reads again only the run the command touched", async () => {
    await openApp(new IDBFactory());
    expect(useApp.getState().phase).toBe("ready");
    expect(await updateSettings({ generation: "gen2", pressureUnit: "bar" })).toBeUndefined();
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
    const outcome = await issueOn(heldRun(first.runId), (context, state) => completeStep(definition, state, { stepId: firstStep, values: {}, cellsByPosition: {} }, context));

    expect(outcome.ok).toBe(true);
    expect(listRuns).not.toHaveBeenCalled();
    expect(listEvents.mock.calls).toEqual([[first.runId]]);
    expect(useApp.getState().runs.find((run) => run.runId === first.runId)?.state.steps[firstStep]?.status).toBe("completed");
    // The other run is the same object as before: it was not read or folded again.
    expect(useApp.getState().runs.find((run) => run.runId === second.runId)).toBe(untouched);
  });
});

describe("reads that overlap", () => {
  /**
   * Holds the next full reload after its last read (the cell events), so all it read is older than
   * a write made here before `release`.
   */
  function holdReloadAfterItsReads(): { readonly read: Promise<void>; readonly release: () => void } {
    const repo = useApp.getState().repo;
    if (repo === undefined) throw new Error("No repository");
    const listCellEvents = repo.listCellEvents;
    let reached = (): void => undefined;
    let release = (): void => undefined;
    const read = new Promise<void>((resolve) => { reached = resolve; });
    const gate = new Promise<void>((resolve) => { release = resolve; });
    vi.spyOn(repo, "listCellEvents").mockImplementationOnce(async (cellId) => {
      const events = await listCellEvents(cellId);
      reached();
      await gate;
      return events;
    });
    return { read, release: () => { release(); } };
  }

  it("keeps a run that a command here read again while an earlier reload was reading", async () => {
    await openApp(new IDBFactory());
    expect(await updateSettings({ generation: "gen2", pressureUnit: "bar" })).toBeUndefined();
    const run = await startList({ kind: "survival" }, "gen2", []);
    if (!run.ok) throw new Error("A run did not start");
    const { definition } = currentContent("survival", "gen2");
    const firstStep = definition.sections[0]?.steps[0]?.id ?? "";
    const hold = holdReloadAfterItsReads();
    const reloading = reload();
    await hold.read;
    const outcome = await issueOn(heldRun(run.runId), (context, state) => completeStep(definition, state, { stepId: firstStep, values: {}, cellsByPosition: {} }, context));
    expect(outcome.ok).toBe(true);
    hold.release();
    await reloading;
    expect(useApp.getState().runs.find((candidate) => candidate.runId === run.runId)?.state.steps[firstStep]?.status).toBe("completed");
  });

  it("keeps a settings change saved here while an earlier reload was reading", async () => {
    await openApp(new IDBFactory());
    expect(await updateSettings({ generation: "gen2", pressureUnit: "bar" })).toBeUndefined();
    const hold = holdReloadAfterItsReads();
    const reloading = reload();
    await hold.read;
    expect(await updateSettings({ pressureUnit: "psi" })).toBeUndefined();
    hold.release();
    await reloading;
    expect(useApp.getState().settings?.pressureUnit).toBe("psi");
  });

  it("keeps a cell saved here while an earlier reload was reading", async () => {
    await openApp(new IDBFactory());
    const hold = holdReloadAfterItsReads();
    const reloading = reload();
    await hold.read;
    const saved = await saveCellRecord({ serial: "A-1", sensorType: "R22D", notes: "" });
    expect(saved.ok).toBe(true);
    hold.release();
    await reloading;
    expect(useApp.getState().cells.map((cell) => cell.record.serial)).toEqual(["A-1"]);
  });

  it("still takes what a reload that started later read", async () => {
    await openApp(new IDBFactory());
    expect(await updateSettings({ generation: "gen2", pressureUnit: "bar" })).toBeUndefined();
    const repo = useApp.getState().repo;
    if (repo === undefined) throw new Error("No repository");
    // Another tab's write: stored directly, then this tab reads everything again.
    const stored = await repo.readSettings();
    if (!stored.ok || stored.value === undefined) throw new Error("No settings");
    const stamp = await repo.nextStamp();
    if (!stamp.ok) throw new Error("No stamp");
    expect((await repo.writeSettings(settingsWith(stored.value, { pressureUnit: "psi" }, stamp.value))).ok).toBe(true);
    await reload();
    expect(useApp.getState().settings?.pressureUnit).toBe("psi");
  });
});

describe("draft writes", () => {
  it("returns the storage error when a draft is not stored, and nothing once one is", async () => {
    await openApp(new IDBFactory());
    expect(await updateSettings({ generation: "gen2", pressureUnit: "bar" })).toBeUndefined();
    const run = await startList({ kind: "survival" }, "gen2", []);
    if (!run.ok) throw new Error("A run did not start");
    const stepId = currentContent("survival", "gen2").definition.sections[0]?.steps[0]?.id ?? "";
    const repo = useApp.getState().repo;
    if (repo === undefined) throw new Error("No repository");
    const full = { code: "quota", message: "The device is full." } as const;
    vi.spyOn(repo, "writeDraft").mockResolvedValueOnce({ ok: false, error: full });
    expect(await writeDraft({ runId: run.runId, stepId, values: {} })).toEqual(full);
    expect(await listDrafts(run.runId)).toHaveLength(0);
    expect(await writeDraft({ runId: run.runId, stepId, values: {} })).toBeUndefined();
    expect(await listDrafts(run.runId)).toHaveLength(1);
  });
});

describe("spent drafts", () => {
  it("deletes a draft typed before its step's completion, and keeps one typed after it, even while that write is queued", async () => {
    await openApp(new IDBFactory());
    expect(await updateSettings({ generation: "gen2", pressureUnit: "bar" })).toBeUndefined();
    const run = await startList({ kind: "survival" }, "gen2", []);
    if (!run.ok) throw new Error("A run did not start");
    const repo = useApp.getState().repo;
    if (repo === undefined) throw new Error("No repository");
    const { definition } = currentContent("survival", "gen2");
    const stepId = definition.sections[0]?.steps[0]?.id ?? "";
    expect(await writeDraft({ runId: run.runId, stepId, values: {} })).toBeUndefined();
    const completed = await issueOn(heldRun(run.runId), (context, state) => completeStep(definition, state, { stepId, values: {}, cellsByPosition: {} }, context));
    expect(completed.ok).toBe(true);
    expect(await deleteSpentDrafts(run.runId, [stepId])).toEqual([]);
    expect(await repo.readDraft(run.runId, stepId)).toEqual({ ok: true, value: undefined });
    // The step reopened and typed again, here or in another tab: the delete queued behind that
    // write judges the draft as stored, newer than the completion, and keeps it.
    const typed = writeDraft({ runId: run.runId, stepId, values: {} });
    const kept = await deleteSpentDrafts(run.runId, [stepId]);
    expect(await typed).toBeUndefined();
    expect(kept?.map((draft) => draft.stepId)).toEqual([stepId]);
    expect(await listDrafts(run.runId)).toHaveLength(1);
  });
});

describe("a command on the run a screen shows", () => {
  it("is refused, and stores nothing, when the run changed since, even though this tab holds the change by then", async () => {
    await openApp(new IDBFactory());
    expect(await updateSettings({ generation: "gen2", pressureUnit: "bar" })).toBeUndefined();
    const started = await startList({ kind: "survival" }, "gen2", []);
    if (!started.ok) throw new Error("A run did not start");
    const { definition } = currentContent("survival", "gen2");
    const [first, second] = definition.sections[0]?.steps.map((step) => step.id) ?? [];
    const shown = heldRun(started.runId);
    // The run moves on, as an import or another tab's entry would move it, and this tab reads it.
    expect((await issueOn(shown, (context, state) => skipStep(definition, state, { stepId: first ?? "", reason: "done ashore" }, context))).ok).toBe(true);
    const now = heldRun(started.runId);
    expect(now.events).toHaveLength(shown.events.length + 1);
    // What the diver presses on the older screen is not carried over to the run as it is now.
    const late = await issueOn(shown, (context, state) => {
      expect(state).toBe(shown.state);
      return skipStep(definition, state, { stepId: second ?? "", reason: "done ashore" }, context);
    });
    expect(late).toEqual({ ok: false, changed: true });
    expect(heldRun(started.runId).events).toEqual(now.events);
  });
});

describe("a run or a cell another tab deleted first", () => {
  it("reports a command on the run as not recorded, and stores nothing", async () => {
    await openApp(new IDBFactory());
    expect(await updateSettings({ generation: "gen2", pressureUnit: "bar" })).toBeUndefined();
    const run = await startList({ kind: "survival" }, "gen2", []);
    if (!run.ok) throw new Error("A run did not start");
    const repo = useApp.getState().repo;
    if (repo === undefined) throw new Error("No repository");
    const held = heldRun(run.runId);
    // Another tab deletes the run, and this tab has not read it again yet.
    expect((await repo.deleteRun(run.runId)).ok).toBe(true);
    const { definition } = currentContent("survival", "gen2");
    const stepId = definition.sections[0]?.steps[0]?.id ?? "";
    const outcome = await issueOn(held, (context, state) => completeStep(definition, state, { stepId, values: {}, cellsByPosition: {} }, context));
    expect(outcome).toEqual({ ok: false, deleted: true });
    expect(await repo.listEvents(run.runId)).toEqual({ ok: true, value: [] });
  });

  it("reports a cell action, or an edit of the cell, as not recorded, and stores nothing", async () => {
    await openApp(new IDBFactory());
    const saved = await saveCellRecord({ serial: "A-1", sensorType: "R22D", notes: "" });
    if (!saved.ok) throw new Error("The cell was not saved");
    const repo = useApp.getState().repo;
    if (repo === undefined) throw new Error("No repository");
    const cell = useApp.getState().cells.find((entry) => entry.record.id === saved.cellId);
    if (cell === undefined) throw new Error("No cell");
    // Another tab deletes the cell, and this tab has not read it again yet.
    expect((await repo.deleteCell(saved.cellId)).ok).toBe(true);
    expect(await recordCellEvent((context) => installEvent(cell.state, "1", context))).toEqual({ ok: false, deleted: true });
    expect(await saveCellRecord({ serial: "A-2", sensorType: "R22D", notes: "" }, saved.cellId)).toEqual({ ok: false, deleted: true });
    expect(await repo.listCellEvents(saved.cellId)).toEqual({ ok: true, value: [] });
  });
});

describe("settings writes", () => {
  it("applies overlapping saves in order, so a later save keeps an earlier one's change", async () => {
    await openApp(new IDBFactory());
    expect(await updateSettings({ generation: "gen2", pressureUnit: "bar" })).toBeUndefined();
    const outcomes = await Promise.all([updateSettings({ pressureUnit: "psi" }), updateSettings({ signals: { sound: false, vibration: true } })]);
    expect(outcomes).toEqual([undefined, undefined]);
    expect(useApp.getState().settings).toMatchObject({ pressureUnit: "psi", signals: { sound: false, vibration: true } });
    const stored = await useApp.getState().repo?.readSettings();
    expect(stored?.ok ? stored.value : undefined).toMatchObject({ pressureUnit: "psi", signals: { sound: false, vibration: true } });
  });

  it("merges a nested edit into the stored record in the queue, so two quick edits of one group both stay", async () => {
    await openApp(new IDBFactory());
    expect(await updateSettings({ generation: "gen2", pressureUnit: "bar" })).toBeUndefined();
    // As the screen sends them: two threshold edits and two signal edits, made before any is written.
    const outcomes = await Promise.all([
      updateSettings((stored) => ({ linearityThresholds: { ...thresholds(stored), betweenCells: 0.04 } })),
      updateSettings((stored) => ({ linearityThresholds: { ...thresholds(stored), absolute: 0.06 } })),
      updateSettings((stored) => ({ signals: { ...signalSettings(stored), sound: false } })),
      updateSettings((stored) => ({ signals: { ...signalSettings(stored), vibration: false } })),
    ]);
    expect(outcomes).toEqual([undefined, undefined, undefined, undefined]);
    const expected = { linearityThresholds: { betweenCells: 0.04, absolute: 0.06 }, signals: { sound: false, vibration: false } };
    expect(useApp.getState().settings).toMatchObject(expected);
    const stored = await useApp.getState().repo?.readSettings();
    expect(stored?.ok ? stored.value : undefined).toMatchObject(expected);
    // Using the defaults again is still an explicit removal of the whole group.
    expect(await updateSettings({ linearityThresholds: undefined })).toBeUndefined();
    expect(useApp.getState().settings).not.toHaveProperty("linearityThresholds");
  });
});

describe("run header writes", () => {
  it("writes only the fields given, so a field another tab stored since is kept", async () => {
    await openApp(new IDBFactory());
    expect(await updateSettings({ generation: "gen2", pressureUnit: "bar" })).toBeUndefined();
    const run = await startList({ kind: "survival" }, "gen2", []);
    if (!run.ok) throw new Error("A run did not start");
    expect(await writeRunHeader(run.runId, { buddy: "Sam" })).toBeUndefined();
    expect(await writeRunHeader(run.runId, { location: "Ginnie Springs" })).toBeUndefined();
    const header = useApp.getState().runs.find((candidate) => candidate.runId === run.runId)?.header;
    expect(header).toEqual({ diver: "", unitSerial: "", buddy: "Sam", location: "Ginnie Springs" });
  });
});

describe("a device id that could not be read when the app opened", () => {
  it("is learned from the first command, even one that is refused", async () => {
    await openApp(new IDBFactory());
    expect(await updateSettings({ generation: "gen2", pressureUnit: "bar" })).toBeUndefined();
    const run = await startList({ kind: "survival" }, "gen2", []);
    if (!run.ok) throw new Error("A run did not start");
    const deviceId = useApp.getState().deviceId;
    expect(deviceId).toBeDefined();
    useApp.setState({ deviceId: undefined } as never);
    const { definition } = currentContent("survival", "gen2");
    expect(await issueOn(heldRun(run.runId), (context, state) => completeStep(definition, state, { stepId: "no such step", values: {}, cellsByPosition: {} }, context))).toMatchObject({ ok: false });
    expect(useApp.getState().deviceId).toBe(deviceId);
  });
});

describe("a return found due", () => {
  it("is still asked for after the clock is corrected, and only until it is recorded", async () => {
    await openApp(new IDBFactory());
    expect(await updateSettings({ generation: "gen2", pressureUnit: "bar" })).toBeUndefined();
    const run = await startList({ kind: "survival" }, "gen2", []);
    if (!run.ok) throw new Error("A run did not start");
    const { definition } = currentContent("survival", "gen2");
    const firstStep = definition.sections[0]?.steps[0]?.id ?? "";
    const complete = () => issueOn(heldRun(run.runId), (context, state) => completeStep(definition, state, { stepId: firstStep, values: {}, cellsByPosition: {} }, context));
    const clock = vi.spyOn(Date, "now");
    const start = Date.parse(heldRun(run.runId).state.lastWorkAt);
    clock.mockReturnValue(start + 45 * 60_000);
    expect(await complete()).toMatchObject({ ok: false, error: { code: "idle-gap", gapSeconds: 2700 } });
    clock.mockReturnValue(start + 60_000);
    expect(await complete()).toEqual({ ok: false, error: { code: "idle-gap" } });
    const returned = await issueOn(heldRun(run.runId), (context, state) => resumeRun(definition, state, {}, context));
    expect(returned).toMatchObject({ ok: true, event: { type: "run.resumed" } });
    expect(returned.ok && returned.event).not.toHaveProperty("gapSeconds");
    expect(await complete()).toMatchObject({ ok: true });
    clock.mockRestore();
  });
});

describe("a Preflight started on a build", () => {
  it("does not start when storage no longer holds that build as the screen does, and reads the runs again", async () => {
    await openApp(new IDBFactory());
    expect(await updateSettings({ generation: "gen2", pressureUnit: "bar" })).toBeUndefined();
    const build = await startList({ kind: "survival" }, "gen2", []);
    if (!build.ok) throw new Error("A run did not start");
    const { definition } = currentContent("survival", "gen2");
    const shown = heldRun(build.runId);
    // Another tab changes the build, and this one has not heard of it.
    const repo = useApp.getState().repo;
    if (repo === undefined) throw new Error("No repository");
    const context = await repo.commandContext(1800);
    if (!context.ok) throw new Error("No context");
    const change = completeStep(definition, shown.state, { stepId: definition.sections[0]?.steps[0]?.id ?? "", values: {}, cellsByPosition: {} }, context.value);
    if (!change.ok) throw new Error("refused");
    await repo.appendEvent(change.value);
    expect(await startList({ kind: "preflight" }, "gen2", [], shown)).toEqual({ ok: false, buildChanged: true });
    expect(useApp.getState().runs.map((run) => run.runId)).toEqual([build.runId]);
    expect(heldRun(build.runId).events).toHaveLength(2);
    expect(await startList({ kind: "preflight" }, "gen2", [], heldRun(build.runId))).toMatchObject({ ok: true });
  });
});

const STAMP = "1797000000000-0000-device1";
const LATER = "1797000001000-0000-device1";
const ACK = { at: "2026-12-19T13:00:00.000Z", noticeVersion: NOTICE_VERSION };

describe("settings writes", () => {
  it("keeps every stored field when one changes, and removes a field given as undefined", () => {
    const stored = { pressureUnit: "bar", idleGapThresholdSeconds: 1800, generation: "gen1", diverName: "Ana", acknowledgement: ACK, updated: STAMP } as const;
    expect(settingsWith(stored, { pressureUnit: "psi", diverName: undefined }, LATER)).toEqual({ pressureUnit: "psi", idleGapThresholdSeconds: 1800, generation: "gen1", acknowledgement: ACK, updated: LATER });
  });

  it("puts the record the repository returns into app state", async () => {
    await openApp(new IDBFactory());
    const repo = useApp.getState().repo;
    if (repo === undefined) throw new Error("No repository");
    expect(await updateSettings({ generation: "gen2", pressureUnit: "bar", acknowledgement: ACK })).toBeUndefined();
    // The repository keeps the newer stored copy when a write loses the merge; app state must show that copy.
    const stored = { ...useApp.getState().settings, pressureUnit: "psi" } as const;
    const writeSettings = vi.spyOn(repo, "writeSettings").mockResolvedValueOnce({ ok: true, value: { written: false, record: stored as never } });
    expect(await updateSettings({ pressureUnit: "bar" })).toBeUndefined();
    expect(writeSettings).toHaveBeenCalledOnce();
    expect(useApp.getState().settings?.pressureUnit).toBe("psi");
  });
});

describe("first run is complete only with a generation and an acceptance of the current notice", () => {
  const base = { pressureUnit: "bar", idleGapThresholdSeconds: 1800, updated: STAMP } as const;
  it("is not complete with no record, no generation, no acknowledgement, or an older notice", () => {
    expect(firstRunComplete(undefined)).toBe(false);
    expect(firstRunComplete({ ...base, acknowledgement: ACK })).toBe(false);
    expect(firstRunComplete({ ...base, generation: "gen2" })).toBe(false);
    expect(firstRunComplete({ ...base, generation: "gen2", acknowledgement: { ...ACK, noticeVersion: NOTICE_VERSION - 1 } })).toBe(false);
  });
  it("is complete with both", () => {
    expect(firstRunComplete({ ...base, generation: "gen1", acknowledgement: ACK })).toBe(true);
  });
});
