import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";
import { completeStep, reopenStep, resumeRun, skipStep } from "../engine";
import { clearSuspectEvent, installEvent, markSuspectEvent } from "./cellActions";
import { currentContent } from "./content";
import { spendIds } from "./runner/completions";
import { startList } from "./start";
import { startBasis } from "./startBasis";
import { deleteSpentDrafts, firstRunComplete, issueOn, keepReturnDue, listDrafts, openApp, recordCellEvent, reload, saveCellRecord, settingsWith, signalSettings, thresholds, updateSettings, useApp, writeDraft, writeRunHeader, type LoadedRun } from "./store";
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
    const first = await startList({ kind: "survival" }, "gen2");
    const second = await startList({ kind: "preflight" }, "gen2", startBasis({ kind: "preflight" }, useApp.getState(), Date.now()));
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
   * Holds the next full reload after its last read of the records (the cells), so all it read is older than
   * a write made here before `release`.
   */
  function holdReloadAfterItsReads(): { readonly read: Promise<void>; readonly release: () => void } {
    const repo = useApp.getState().repo;
    if (repo === undefined) throw new Error("No repository");
    const readCells = repo.readCells;
    let reached = (): void => undefined;
    let release = (): void => undefined;
    const read = new Promise<void>((resolve) => { reached = resolve; });
    const gate = new Promise<void>((resolve) => { release = resolve; });
    vi.spyOn(repo, "readCells").mockImplementationOnce(async () => {
      const cells = await readCells();
      reached();
      await gate;
      return cells;
    });
    return { read, release: () => { release(); } };
  }

  it("keeps a run that a command here read again while an earlier reload was reading", async () => {
    await openApp(new IDBFactory());
    expect(await updateSettings({ generation: "gen2", pressureUnit: "bar" })).toBeUndefined();
    const run = await startList({ kind: "survival" }, "gen2");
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
    const run = await startList({ kind: "survival" }, "gen2");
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
    const run = await startList({ kind: "survival" }, "gen2");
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
    const reopened = await issueOn(heldRun(run.runId), (context, state) => reopenStep(definition, state, { stepId }, context));
    expect(reopened.ok).toBe(true);
    // The step reopened and typed again, here or in another tab: the delete queued behind that
    // write judges the draft as stored, typed by a tab that had seen the completion, and keeps it.
    const typed = writeDraft({ runId: run.runId, stepId, values: {} }, spendIds(heldRun(run.runId).events, stepId));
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
    const started = await startList({ kind: "survival" }, "gen2");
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
    const run = await startList({ kind: "survival" }, "gen2");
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
    expect(await recordCellEvent((context) => installEvent(cell.state, "1", context), useApp.getState().cellsRevision)).toEqual({ ok: false, deleted: true });
    expect(await saveCellRecord({ serial: "A-2", sensorType: "R22D", notes: "" }, saved.cellId)).toEqual({ ok: false, deleted: true });
    expect(await repo.listCellEvents(saved.cellId)).toEqual({ ok: true, value: [] });
  });
});

describe("an action judged by cells another tab has changed since", () => {
  const cellsNow = () => useApp.getState().cellsRevision;
  const stateOf = (cellId: string) => {
    const entry = useApp.getState().cells.find((cell) => cell.record.id === cellId);
    if (entry === undefined) throw new Error("No cell");
    return entry.state;
  };
  async function open(serials: readonly string[]): Promise<readonly string[]> {
    await openApp(new IDBFactory());
    expect(await updateSettings({ generation: "gen2", pressureUnit: "bar" })).toBeUndefined();
    const ids: string[] = [];
    for (const serial of serials) {
      const saved = await saveCellRecord({ serial, sensorType: "R22D", notes: "" });
      if (!saved.ok) throw new Error("The cell was not saved");
      ids.push(saved.cellId);
    }
    return ids;
  }
  /** Stores an event as another tab would: this one does not hear of it. */
  async function elsewhere(make: Parameters<typeof recordCellEvent>[0]): Promise<void> {
    const repo = useApp.getState().repo;
    if (repo === undefined) throw new Error("No repository");
    const context = await repo.commandContext(1800);
    const event = context.ok ? make(context.value) : undefined;
    if (event === undefined) throw new Error("No event");
    expect(await repo.appendCellEvent(event)).toEqual({ ok: true, value: "added" });
  }

  it("does not clear a suspect mark this tab has not shown", async () => {
    const [id = ""] = await open(["A-1"]);
    expect(await recordCellEvent((context) => markSuspectEvent(stateOf(id), "Reads low", context), cellsNow())).toMatchObject({ ok: true });
    const [seen, state] = [cellsNow(), stateOf(id)];
    await elsewhere((context) => clearSuspectEvent(state, context));
    await elsewhere((context) => markSuspectEvent({ ...state, suspect: false }, "Wet", context));
    expect(await recordCellEvent((context) => clearSuspectEvent(state, context), seen)).toEqual({ ok: false, cellsChanged: true });
    // This tab holds them now, and the diver decides on what it shows.
    expect(stateOf(id)).toMatchObject({ suspect: true, suspectReason: "Wet" });
    expect(await recordCellEvent((context) => clearSuspectEvent(stateOf(id), context), cellsNow())).toMatchObject({ ok: true });
    expect(stateOf(id).suspect).toBe(false);
  });

  it("does not install a cell whose expiry date another tab changed", async () => {
    const [id = ""] = await open(["A-1"]);
    const seen = cellsNow();
    const repo = useApp.getState().repo;
    const stamp = await repo?.nextStamp();
    if (stamp?.ok !== true) throw new Error("No stamp");
    expect(await repo?.writeCellRecord({ id, serial: "A-1", sensorType: "R22D", notes: "", doNotUseAfter: "2020-01", updated: stamp.value, deleted: false })).toMatchObject({ ok: true });
    expect(await recordCellEvent((context) => installEvent(stateOf(id), "1", context), seen)).toEqual({ ok: false, cellsChanged: true });
    expect(useApp.getState().cells[0]).toMatchObject({ record: { doNotUseAfter: "2020-01" }, state: { status: "spare" } });
  });

  it("does not take an import that swaps one entry for another as no change", async () => {
    const [first = "", other = ""] = await open(["A-1", "C-1"]);
    expect(await recordCellEvent((context) => installEvent(stateOf(first), "1", context), cellsNow())).toMatchObject({ ok: true });
    // Another device deletes that cell and installs a new one there, before this one installs a third.
    const at = (ms: number) => ({ at: new Date(ms).toISOString(), hlc: `${String(ms)}-0000-device2` });
    const [removed, installed] = [at(Date.now() - 2000), at(Date.now() - 1000)];
    const added = "0194a000-0000-7000-8000-000000000002";
    const record = { id: added, serial: "B-1", sensorType: "R22D", notes: "", updated: installed.hlc, deleted: false };
    const file = {
      format: "barefoot-choptima-export", version: 2, exportedAt: installed.at, sourceDeviceId: "device2", runRecords: [], runEvents: [],
      cellRecords: [{ id: first, serial: "", sensorType: "", notes: "", updated: removed.hlc, deleted: true }, record],
      cellEvents: [{ id: "0194a000-0000-7000-8000-000000000003", cellId: added, ...installed, type: "cell.installed", position: "1" }], drafts: [], reminders: [],
    };
    expect(await recordCellEvent((context) => installEvent(stateOf(other), "2", context), cellsNow())).toMatchObject({ ok: true });
    const seen = cellsNow();
    const count = useApp.getState().cellEvents.length;
    expect(await useApp.getState().repo?.importAll(file)).toMatchObject({ ok: true });
    expect(await recordCellEvent((context) => markSuspectEvent(stateOf(other), "", context), seen)).toEqual({ ok: false, cellsChanged: true });
    expect(useApp.getState().cellEvents).toHaveLength(count);
    expect(stateOf(added).position).toBe("1");
  });

  it("does not record a reading with a cell another tab replaced", async () => {
    const [first = "", second = ""] = await open(["A-1", "A-2"]);
    expect(await recordCellEvent((context) => installEvent(stateOf(first), "1", context), cellsNow())).toMatchObject({ ok: true });
    const started = await startList({ kind: "survival" }, "gen2");
    if (!started.ok) throw new Error("A run did not start");
    const { definition } = currentContent("survival", "gen2");
    const step = definition.sections.flatMap((section) => section.steps).find((candidate) => candidate.fields.some((field) => field.kind === "number" && field.cell !== undefined));
    if (step === undefined) throw new Error("No step reads the cells");
    const values = Object.fromEntries(step.fields.flatMap((field) => (field.kind === "number" ? [[field.id, { kind: "number" as const, ...(field.cell === undefined ? { raw: "8.0", unit: "V" as const } : { raw: "50.0", unit: "mV" as const }) }]] : [])));
    const complete = (cellId: string) => {
      const run = heldRun(started.runId);
      return issueOn(run, (context, state) => completeStep(definition, state, { stepId: step.id, values, cellsByPosition: { "1": cellId } }, context), cellsNow());
    };
    await elsewhere((context) => installEvent(stateOf(second), "1", context));
    expect(await complete(first)).toEqual({ ok: false, cellsChanged: true });
    expect(heldRun(started.runId).state.steps[step.id]?.status ?? "pending").toBe("pending");
    expect(stateOf(second).position).toBe("1");
    expect(await complete(second)).toMatchObject({ ok: true });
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
    const run = await startList({ kind: "survival" }, "gen2");
    if (!run.ok) throw new Error("A run did not start");
    expect(await writeRunHeader(run.runId, { buddy: "Sam" })).toBeUndefined();
    expect(await writeRunHeader(run.runId, { location: "Ginnie Springs" })).toBeUndefined();
    const header = useApp.getState().runs.find((candidate) => candidate.runId === run.runId)?.header;
    expect(header).toEqual({ diver: "", unitSerial: "", buddy: "Sam", location: "Ginnie Springs" });
  });
});

describe("a run's start", () => {
  it("is stored with the header of the settings it was judged by, though another tab changes them right after", async () => {
    await openApp(new IDBFactory());
    expect(await updateSettings({ generation: "gen2", pressureUnit: "bar", unitSerial: "A" })).toBeUndefined();
    const repo = useApp.getState().repo;
    const settings = useApp.getState().settings;
    if (repo === undefined || settings === undefined) throw new Error("not open");
    const start = repo.startRun;
    const changed = vi.spyOn(repo, "startRun").mockImplementation(async (...args) => {
      const result = await start(...args);
      const stamp = await repo.nextStamp();
      if (stamp.ok) await repo.writeSettings({ ...settings, unitSerial: "B", updated: stamp.value });
      await reload();
      return result;
    });
    const run = await startList({ kind: "survival" }, "gen2");
    changed.mockRestore();
    if (!run.ok) throw new Error("A run did not start");
    expect(useApp.getState().settings?.unitSerial).toBe("B");
    expect(heldRun(run.runId).header?.unitSerial).toBe("A");
  });

  it("carries its acknowledgement from the first moment, so a clock set back at once cannot lose it", async () => {
    await openApp(new IDBFactory());
    expect(await updateSettings({ generation: "gen2", pressureUnit: "bar" })).toBeUndefined();
    const repo = useApp.getState().repo;
    if (repo === undefined) throw new Error("No repository");
    const clock = vi.spyOn(Date, "now");
    const now = Date.parse("2026-12-21T12:00:00Z");
    clock.mockReturnValue(now);
    const start = repo.startRun;
    vi.spyOn(repo, "startRun").mockImplementation(async (...args) => {
      clock.mockReturnValue(now - 61_000);
      return start(...args);
    });
    const run = await startList({ kind: "preflight" }, "gen2", startBasis({ kind: "preflight" }, useApp.getState(), now));
    vi.restoreAllMocks();
    if (!run.ok) throw new Error("A run did not start");
    expect(heldRun(run.runId).state.acknowledgements).toMatchObject([{ kind: "stale-build" }]);
  });
});

describe("a device id that could not be read when the app opened", () => {
  it("is learned from the first command, even one that is refused", async () => {
    await openApp(new IDBFactory());
    expect(await updateSettings({ generation: "gen2", pressureUnit: "bar" })).toBeUndefined();
    const run = await startList({ kind: "survival" }, "gen2");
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
  it("is written again when storage refused it once, so a reload still asks for it", async () => {
    const factory = new IDBFactory();
    await openApp(factory);
    expect(await updateSettings({ generation: "gen2", pressureUnit: "bar" })).toBeUndefined();
    const run = await startList({ kind: "survival" }, "gen2");
    const repo = useApp.getState().repo;
    if (!run.ok || repo === undefined) throw new Error("A run did not start");
    const { runId, state } = heldRun(run.runId);
    const write = vi.spyOn(repo, "keepReturnDue").mockResolvedValueOnce({ ok: false, error: { code: "quota", message: "The device is full." } });
    keepReturnDue(heldRun(runId));
    await write.mock.results[0]?.value;
    expect(useApp.getState().returnsDue).toEqual({ [runId]: state.lastWorkHlc });
    expect(await repo.listReturnsDue()).toEqual({ ok: true, value: {} });
    // Seen due again at the next tick, then once more: written once.
    keepReturnDue(heldRun(runId));
    keepReturnDue(heldRun(runId));
    expect(write).toHaveBeenCalledTimes(2);
    await write.mock.results[1]?.value;
    write.mockRestore();
    useApp.setState({ returnsDue: {} });
    await openApp(factory);
    expect(useApp.getState().returnsDue).toEqual({ [runId]: state.lastWorkHlc });
  });


  it("is still asked for after the clock is corrected, and only until it is recorded", async () => {
    await openApp(new IDBFactory());
    expect(await updateSettings({ generation: "gen2", pressureUnit: "bar" })).toBeUndefined();
    const run = await startList({ kind: "survival" }, "gen2");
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
