import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChecklistKind, UnitGeneration } from "../checklists/types";
import { abandonRun, DEFAULT_LINEARITY_THRESHOLDS } from "../engine";
import type { RunEvent } from "../engine";
import { driveRun } from "../engine/testing/realRuns";
import { installEvent } from "./cellActions";
import { startList } from "./start";
import { lastBuild, startBasis, type StartBasis } from "./startBasis";
import { deleteRun, importDocument, issueOn, openApp, recordCellEvent, saveCellRecord, updateSettings, useApp, type LoadedRun } from "./store";

const HOUR = 3_600_000;
const build = (seed: number, generation: UnitGeneration = "gen2", kind: ChecklistKind = "assembly", startSeconds = 0): readonly RunEvent[] => driveRun({ kind, generation, seed, startSeconds }).events;
const endOf = (events: readonly RunEvent[]): number => Math.max(...events.map((event) => Date.parse(event.at)));

async function importRuns(events: readonly RunEvent[], serials: Readonly<Record<string, string>> = {}): Promise<void> {
  const runRecords = Object.entries(serials).map(([id, unitSerial]) => ({ id, header: { diver: "", unitSerial, location: "", buddy: "" }, updated: events[0]?.hlc ?? "", deleted: false }));
  const file = { format: "barefoot-choptima-export", version: 2, exportedAt: new Date().toISOString(), sourceDeviceId: "device2", runRecords, runEvents: events, cellRecords: [], cellEvents: [], drafts: [], reminders: [] };
  expect(await importDocument(file, false)).toMatchObject({ ok: true });
}

const PREFLIGHT = { kind: "preflight" } as const;
/** What Today would show and ask now, as the tab holds it. */
const shown = (kind: ChecklistKind = "preflight"): StartBasis => startBasis({ kind }, useApp.getState(), Date.now());
const started = (): readonly LoadedRun[] => useApp.getState().runs.filter((run) => run.state.kind === "preflight");
const CHANGED = { ok: false, basisChanged: true };

for (const generation of ["gen1", "gen2"] as const) {
  describe(`a start and what it was judged by, ${generation}`, () => {
    const assembly = build(11, generation);
    let clock: ReturnType<typeof vi.spyOn>;
    const setNow = (ms: number) => { clock.mockReturnValue(ms); };

    beforeEach(async () => {
      clock = vi.spyOn(Date, "now");
      setNow(endOf(assembly) + 2 * HOUR);
      await openApp(new IDBFactory());
      expect(await updateSettings({ generation, pressureUnit: "bar", unitSerial: "A" })).toBeUndefined();
      await importRuns(assembly);
    });
    afterEach(() => { clock.mockRestore(); });

    it("starts Preflight on a recent build with nothing to acknowledge", async () => {
      expect(shown().acknowledgements).toEqual([]);
      expect(await startList(PREFLIGHT, generation, shown())).toMatchObject({ ok: true });
      expect(started()[0]?.state.acknowledgements).toEqual([]);
    });

    it("does not start when the threshold was lowered, or the build went stale, since it was shown", async () => {
      const before = shown();
      const repo = useApp.getState().repo;
      const settings = useApp.getState().settings;
      if (repo === undefined || settings === undefined) throw new Error("not open");
      // Another tab lowers the threshold, and this one has not heard of it.
      const stamp = await repo.nextStamp();
      if (!stamp.ok) throw new Error("no stamp");
      await repo.writeSettings({ ...settings, staleBuildThresholdSeconds: 3600, updated: stamp.value });
      expect(await startList(PREFLIGHT, generation, before)).toEqual(CHANGED);
      // The tab holds what is stored by now, and asks.
      expect(shown().acknowledgements).toMatchObject([{ kind: "stale-build", detail: { staleBuildSeconds: 3600 } }]);
      expect(await updateSettings({ staleBuildThresholdSeconds: undefined })).toBeUndefined();
      const fresh = shown();
      setNow(endOf(assembly) + 25 * HOUR);
      expect(await startList(PREFLIGHT, generation, fresh)).toEqual(CHANGED);
      expect(started()).toEqual([]);
      expect(await startList(PREFLIGHT, generation)).toEqual(CHANGED);
      const asked = shown();
      setNow(endOf(assembly) + 25 * HOUR + 60_000);
      expect(await startList(PREFLIGHT, generation, asked)).toMatchObject({ ok: true });
      expect(started()[0]?.state.acknowledgements).toMatchObject([{ kind: "stale-build", detail: { lastBuildRunId: assembly[0]?.runId } }]);
    });

    it("asks before a Preflight on a build dated later than now, and records that its age was not known", async () => {
      const fresh = shown();
      setNow(endOf(assembly) - HOUR);
      expect(await startList(PREFLIGHT, generation, fresh)).toEqual(CHANGED);
      const asked = shown();
      expect(asked.acknowledgements).toEqual([{ kind: "stale-build", detail: { lastBuildRunId: assembly[0]?.runId, lastBuildEndedAt: new Date(endOf(assembly)).toISOString(), lastBuild: "ahead", staleBuildSeconds: 86_400 } }]);
      expect(await startList(PREFLIGHT, generation, asked)).toMatchObject({ ok: true });
      expect(started()[0]?.state.acknowledgements).toMatchObject([{ kind: "stale-build", detail: { lastBuild: "ahead" } }]);
    });

    it("records with the acknowledgement that another build may have been the last one", () => {
      const state = useApp.getState();
      const [run] = state.runs;
      if (run === undefined) throw new Error("no build");
      const end = endOf(assembly);
      // The same build, as if another device had finished it: its stamp says one order and its date the other.
      const as = (runId: string, at: number, stamp: number, device: string): LoadedRun => ({ ...run, runId, state: { ...run.state, runId, endedAt: new Date(at).toISOString(), lastWorkAt: new Date(at).toISOString(), lastWorkHlc: `${String(stamp)}-0000-${device}` } });
      const runs = [as("older", end, end + 9 * HOUR, "device1"), as("newer", end + 2 * HOUR, end + 2 * HOUR, "device2")];
      const asked = startBasis(PREFLIGHT, { ...state, runs }, end + 25 * HOUR);
      expect(asked.acknowledgements).toMatchObject([{ kind: "stale-build", detail: { lastBuildRunId: "older", ageSeconds: 90_000, otherBuilds: 1 } }]);
    });

    it("does not record the build's age as known when the clock was set back while the confirmation was open", async () => {
      setNow(endOf(assembly) + 25 * HOUR);
      const asked = shown();
      expect(asked.acknowledgements).toMatchObject([{ detail: { ageSeconds: 90_000 } }]);
      setNow(endOf(assembly) - HOUR);
      expect(await startList(PREFLIGHT, generation, asked)).toEqual(CHANGED);
      expect(started()).toEqual([]);
    });

    it("does not record an acknowledgement about a build deleted while the confirmation was open", async () => {
      setNow(endOf(assembly) + 30 * HOUR);
      const confirming = shown();
      expect(confirming.acknowledgements).toHaveLength(1);
      expect(await deleteRun(assembly[0]?.runId ?? "")).toBeUndefined();
      expect(await startList(PREFLIGHT, generation, confirming)).toEqual(CHANGED);
      expect(started()).toEqual([]);
      expect(shown().acknowledgements).toMatchObject([{ detail: { lastBuild: "none" } }]);
    });

    it("goes by this unit's builds alone: not another generation's, nor one recorded for another serial", async () => {
      const other = generation === "gen1" ? "gen2" : "gen1";
      expect(await deleteRun(assembly[0]?.runId ?? "")).toBeUndefined();
      const otherGeneration = build(12, other);
      const otherSerial = build(13, generation);
      await importRuns([...otherGeneration, ...otherSerial], { [otherSerial[0]?.runId ?? ""]: "B" });
      expect(lastBuild(useApp.getState(), Date.now())).toEqual({ stale: true });
      expect(shown().acknowledgements).toMatchObject([{ detail: { lastBuild: "none" } }]);
      // The same build counts once Settings names its unit, and one with no serial counts for any.
      expect(await updateSettings({ unitSerial: "B" })).toBeUndefined();
      expect(shown().acknowledgements).toEqual([]);
      const unnamed = build(14, generation);
      await importRuns(unnamed);
      expect(await updateSettings({ unitSerial: "C" })).toBeUndefined();
      expect(lastBuild(useApp.getState(), Date.now()).latest?.runId).toBe(unnamed[0]?.runId);
    });

    it("lets a run be abandoned whose latest entry has another version under a later stamp", async () => {
      expect(await startList({ kind: "survival" }, generation, shown("survival"))).toMatchObject({ ok: true });
      const running = () => useApp.getState().runs.find((run) => run.state.kind === "survival");
      const first = running()?.events[0];
      const repo = useApp.getState().repo;
      if (first === undefined || repo === undefined) throw new Error("no run");
      const [stored, later] = [await repo.exportAll(), await repo.nextStamp()];
      if (!stored.ok || !later.ok) throw new Error("no file");
      const second = { kind: "runEvent", id: first.id, hlc: later.value, deviceId: "elsewhere", parent: `runRecord:${first.runId}`, accounts: ["a"], event: { ...first, hlc: later.value } };
      expect(await importDocument({ ...stored.value, secondVersions: [second] }, false)).toMatchObject({ ok: true });
      const run = running();
      if (run?.content === undefined) throw new Error("no run");
      const { definition } = run.content;
      expect(run.events).toHaveLength(2);
      expect(run.state.lastHlc < later.value).toBe(true);
      expect(await issueOn(run, (context, state) => abandonRun(definition, state, { linearityThresholds: DEFAULT_LINEARITY_THRESHOLDS }, context))).toMatchObject({ ok: true });
      expect(running()?.state.status).toBe("abandoned");
    });

    it("does not start a build when a cell in service came to be without details, or suspect, since it was shown", async () => {
      const repo = useApp.getState().repo;
      if (repo === undefined) throw new Error("not open");
      const id = "0193e1a0-0000-7000-8000-00000000000c";
      let before = shown("assembly");
      for (const more of [{ type: "cell.installed", position: "2" }, { type: "cell.marked-suspect", reason: "slow" }] as const) {
        const context = await repo.commandContext();
        if (!context.ok) throw new Error("no context");
        const { newId, hlc, now } = context.value;
        expect(await repo.appendCellEvent({ id: newId, cellId: id, hlc, at: now, ...more })).toMatchObject({ ok: true });
        expect(await startList({ kind: "assembly" }, generation, before)).toEqual(CHANGED);
        before = shown("assembly");
      }
      expect(await startList({ kind: "assembly" }, generation, before)).toMatchObject({ ok: true });
    });

    it("does not start a build when a change to a cell came to be held since it was shown", async () => {
      const before = shown("assembly");
      const repo = useApp.getState().repo;
      const file = repo === undefined ? undefined : await repo.exportAll();
      if (repo === undefined || file?.ok !== true) throw new Error("not open");
      const id = "0193e1a0-0000-7000-8000-00000000000c";
      const held = { kind: "cellRecord", id, hlc: `${String(Date.now())}-0000-device2`, deviceId: "device2", deleted: false, body: "{", accounts: ["account-1"], reason: "newer-format", heldAt: new Date().toISOString(), parent: `cellRecord:${id}` };
      expect(await repo.importAll(JSON.parse(JSON.stringify({ ...file.value, held: [held] })))).toMatchObject({ ok: true });
      expect(await startList({ kind: "assembly" }, generation, before)).toEqual(CHANGED);
      expect(useApp.getState().cellsHeld).toMatchObject([{ id }]);
      expect(await startList({ kind: "assembly" }, generation, shown("assembly"))).toMatchObject({ ok: true });
    });

    it("does not start for a unit that Settings no longer names", async () => {
      const before = shown();
      expect(await updateSettings({ unitSerial: "Z" })).toBeUndefined();
      expect(await startList(PREFLIGHT, generation, before)).toEqual(CHANGED);
      expect(await updateSettings({ unitSerial: "A", generation: generation === "gen1" ? "gen2" : "gen1" })).toBeUndefined();
      expect(await startList({ kind: "postDive" }, generation)).toEqual(CHANGED);
    });

    it("does not start a build on an acknowledgement of a cell that changed since", async () => {
      const saved = await saveCellRecord({ serial: "OLD-1", sensorType: "R22D", notes: "", doNotUseAfter: "2025-01" });
      if (!saved.ok) throw new Error("not saved");
      const cell = useApp.getState().cells.find((entry) => entry.record.id === saved.cellId);
      if (cell === undefined) throw new Error("No cell");
      const installed = await recordCellEvent((context) => installEvent(cell.state, "1", context), useApp.getState().cellsRevision);
      expect(installed).toMatchObject({ ok: true });
      const confirming = shown("survival");
      expect(confirming.acknowledgements).toMatchObject([{ kind: "expired-cell", detail: { serial: "OLD-1" } }]);
      expect(await startList({ kind: "survival" }, generation)).toEqual(CHANGED);
      expect(await saveCellRecord({ serial: "OLD-2", sensorType: "R22D", notes: "", doNotUseAfter: "2025-01" }, cell.record)).toMatchObject({ ok: true });
      expect(await startList({ kind: "survival" }, generation, confirming)).toEqual(CHANGED);
      expect(await startList({ kind: "survival" }, generation, shown("survival"))).toMatchObject({ ok: true });
    });
  });
}
