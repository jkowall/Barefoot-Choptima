import { describe, expect, it } from "vitest";
import type { RunEvent, RunRecord, RunState } from "../engine";
import { abandonRun, completeStep, foldRun, parseHlc, reopenStep, skipStep, startRun, startTimer, uuidv7 } from "../engine";
import type { CellEvent, CellRecord } from "../engine/cells/types";
import { checklistText, definition, textPack } from "../engine/testing/fixtures";
import type { Repository } from "./repository";
import { openRepository } from "./repository";
import { BASE_MS, contentFor, issue, testEnvironment } from "./testing";
import type { ExportDocument, Settings, StepDraft } from "./types";

const CELL_A = "0193e1a0-0000-7000-8000-00000000000a";
const CELL_B = "0193e1a0-0000-7000-8000-00000000000b";
const RUN_ID = "0193e1a0-0000-7000-8000-0000000000f1";

function value<T>(result: { ok: true; value: T } | { ok: false; error: { code: string } }): T {
  if (!result.ok) throw new Error(`expected ok, got ${result.error.code}`);
  return result.value;
}

async function state(repo: Repository, runId = RUN_ID): Promise<RunState> {
  const loaded = value(await repo.loadRun(runId));
  if (loaded === null) throw new Error("no run");
  return loaded;
}

async function startedRun(repo: Repository, runId = RUN_ID): Promise<void> {
  await issue(repo, (c) => startRun(definition, null, { runId, textPack }, c));
}

const num = (raw: string, unit: "mV" | "bar" | "psi" | "V" | "min" = "mV") => ({ kind: "number", raw, unit }) as const;

async function doCells(repo: Repository, c1 = "10.50", c2 = "11") {
  const s = await state(repo);
  return issue(repo, (c) => completeStep(definition, s, { stepId: "cells", values: { c1: num(c1), c2: num(c2) }, cellsByPosition: { "1": CELL_A } }, c));
}

/** Writes a raw value straight into a store, bypassing the repository, to simulate damage. */
async function putRaw(factory: IDBFactory, name: string, store: string, raw: unknown, key?: IDBValidKey): Promise<void> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = factory.open(name);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    if (key === undefined) tx.objectStore(store).put(raw);
    else tx.objectStore(store).put(raw, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

describe("events", () => {
  it("appending an event twice is harmless: same id, one record", async () => {
    const env = testEnvironment();
    const repo = await env.open();
    await startedRun(repo);
    const event = await doCells(repo);
    expect(await repo.appendEvent(event)).toEqual({ ok: true, value: "present" });
    expect(await repo.appendEvent({ ...event })).toEqual({ ok: true, value: "present" });
    expect(value(await repo.listEvents(RUN_ID))).toHaveLength(2);
  });

  it("3.2 a different event with a stored id is rejected and the stored one is kept", async () => {
    const repo = await testEnvironment().open();
    await startedRun(repo);
    const event = await doCells(repo);
    const changed = { ...event, at: new Date(BASE_MS + 999_000).toISOString() } as RunEvent;
    expect(await repo.appendEvent(changed)).toEqual({ ok: false, error: { code: "conflicting-event", store: "runEvents", ids: [event.id] } });
    expect(value(await repo.listEvents(RUN_ID)).find((e) => e.id === event.id)).toEqual(event);
  });

  it("rejects a malformed event without writing anything", async () => {
    const repo = await testEnvironment().open();
    const bad = { id: "nope", runId: RUN_ID, hlc: "x", at: "today", type: "run.completed" } as unknown as RunEvent;
    const result = await repo.appendEvent(bad);
    expect(result).toMatchObject({ ok: false, error: { code: "invalid-input", store: "runEvents" } });
    if (!result.ok && result.error.code === "invalid-input") {
      expect(result.error.problems).toEqual(["event.id is not a UUIDv7", "event.hlc is not a clock stamp", "event.at is not an ISO 8601 UTC instant"]);
    }
    expect(value(await repo.listRuns())).toEqual([]);
  });

  it("a reload in the middle of a run restores the same state and the clock keeps going forward", async () => {
    const env = testEnvironment();
    let repo = await env.open();
    await startedRun(repo);
    await doCells(repo);
    const s = await state(repo);
    await issue(repo, (c) => startTimer(definition, s, { stepId: "prebreathe" }, c));
    const before = await state(repo);
    const device = value(await repo.deviceId());
    repo.close();

    // The wall clock jumps backwards across the reload.
    env.setClock(-60_000);
    repo = await env.open();
    expect(await state(repo)).toEqual(before);
    expect(value(await repo.deviceId())).toBe(device);
    const stamp = value(await repo.nextStamp());
    expect(stamp > before.lastHlc).toBe(true);
    // Commands still pass rule 5.13 after the reload.
    const after = await state(repo);
    await issue(repo, (c) => skipStep(definition, after, { stepId: "pressure", reason: "gauge broken" }, c));
    expect((await state(repo)).steps["pressure"]?.status).toBe("skipped");
    repo.close();
  });

  it("lists every event of a run, and only that run", async () => {
    const repo = await testEnvironment().open();
    await startedRun(repo);
    await startedRun(repo, "0193e1a0-0000-7000-8000-0000000000f2");
    expect(value(await repo.listEvents(RUN_ID)).map((e) => e.runId)).toEqual([RUN_ID]);
  });
});

describe("validation on read", () => {
  it("a malformed stored record is a typed error naming its key, and it is never dropped or overwritten", async () => {
    const env = testEnvironment("damaged");
    const repo = await env.open();
    await startedRun(repo);
    const id = "0193e1a0-0000-7000-8000-0000000000e1";
    await putRaw(env.factory, env.name, "runEvents", { v: 1, value: { id, runId: RUN_ID, type: "run.completed" } });
    expect(await repo.listEvents(RUN_ID)).toEqual({ ok: false, error: { code: "invalid-record", store: "runEvents", keys: [id] } });
    expect(await repo.listRuns()).toMatchObject({ ok: false, error: { code: "invalid-record" } });

    const recordId = "0193e1a0-0000-7000-8000-0000000000e2";
    await putRaw(env.factory, env.name, "runRecords", { v: 1, value: { id: recordId, header: "broken" } });
    const record: RunRecord = { id: recordId, header: { diver: "A", buddy: "", location: "", unitSerial: "" }, updated: value(await repo.nextStamp()), deleted: false };
    expect(await repo.writeRunRecord(record)).toEqual({ ok: false, error: { code: "invalid-record", store: "runRecords", keys: [recordId] } });
    expect(await repo.readRunRecord(recordId)).toMatchObject({ ok: false, error: { code: "invalid-record" } });
  });

  it("a record from a newer app version is reported as such", async () => {
    const env = testEnvironment("newer");
    const repo = await env.open();
    await putRaw(env.factory, env.name, "settings", { v: 2, value: { anything: true } }, "settings");
    expect(await repo.readSettings()).toEqual({ ok: false, error: { code: "newer-record", store: "settings", keys: ["settings"] } });
  });

  it("a database from a newer app version is a typed error", async () => {
    const env = testEnvironment("future");
    await new Promise<void>((resolve) => {
      const req = env.factory.open(env.name, 9);
      req.onsuccess = () => {
        req.result.close();
        resolve();
      };
    });
    const result = await openRepository({ indexedDB: env.factory, name: env.name, nowMs: () => BASE_MS, randomBytes: (n) => new Uint8Array(n), contentFor });
    expect(result).toEqual({ ok: false, error: { code: "newer-database", version: 1 } });
  });
});

describe("records, drafts, settings, cells", () => {
  it("run records merge last write wins by their stamp", async () => {
    const repo = await testEnvironment().open();
    const early = value(await repo.nextStamp());
    const late = value(await repo.nextStamp());
    const header = { diver: "Jonah", buddy: "", location: "Blue Heron Bridge", unitSerial: "" };
    const newer: RunRecord = { id: RUN_ID, header, updated: late, deleted: false };
    expect(value(await repo.writeRunRecord(newer))).toEqual({ written: true, record: newer });
    const older: RunRecord = { ...newer, header: { ...header, location: "Old" }, updated: early };
    expect(value(await repo.writeRunRecord(older))).toEqual({ written: false, record: newer });
    expect(value(await repo.readRunRecord(RUN_ID))).toEqual(newer);
  });

  it("drafts are kept per run and step, and deleted on request", async () => {
    const repo = await testEnvironment().open();
    const draft: StepDraft = { runId: RUN_ID, stepId: "cells", values: { c1: num(" 10.5") }, updated: value(await repo.nextStamp()) };
    value(await repo.writeDraft(draft));
    expect(value(await repo.readDraft(RUN_ID, "cells"))).toEqual(draft);
    expect(value(await repo.listDrafts(RUN_ID))).toEqual([draft]);
    value(await repo.deleteDraft(RUN_ID, "cells"));
    expect(value(await repo.readDraft(RUN_ID, "cells"))).toBeUndefined();
    const withCell = { ...draft, values: { c1: { ...num("1"), cellId: CELL_A } } } as unknown as StepDraft;
    expect(await repo.writeDraft(withCell)).toMatchObject({ ok: false, error: { code: "invalid-input" } });
  });

  it("settings are absent until written, then last write wins", async () => {
    const repo = await testEnvironment().open();
    expect(value(await repo.readSettings())).toBeUndefined();
    const settings: Settings = { pressureUnit: "psi", idleGapThresholdSeconds: 1800, generation: "gen2", updated: value(await repo.nextStamp()) };
    value(await repo.writeSettings(settings));
    expect(value(await repo.readSettings())).toEqual(settings);
    expect(await repo.writeSettings({ ...settings, idleGapThresholdSeconds: -1 })).toMatchObject({ ok: false, error: { code: "invalid-input" } });
  });

  it("cell events are listed per cell and in full; cell records merge last write wins", async () => {
    const repo = await testEnvironment().open();
    const stamp = value(await repo.nextStamp());
    const at = new Date(BASE_MS).toISOString();
    const installed: CellEvent = { id: value(repo.newId()), cellId: CELL_A, hlc: stamp, at, type: "cell.installed", position: "1" };
    const other: CellEvent = { id: value(repo.newId()), cellId: CELL_B, hlc: value(await repo.nextStamp()), at, type: "cell.installed", position: "2" };
    value(await repo.appendCellEvent(installed));
    value(await repo.appendCellEvent(other));
    expect(value(await repo.listCellEvents(CELL_A))).toEqual([installed]);
    expect(value(await repo.listCellEvents())).toHaveLength(2);
    const record: CellRecord = { id: CELL_A, serial: "R22-1234", sensorType: "R22D", doNotUseAfter: "2027-06", notes: "", updated: value(await repo.nextStamp()), deleted: false };
    value(await repo.writeCellRecord(record));
    expect(value(await repo.listCellRecords())).toEqual([record]);
    expect(await repo.writeCellRecord({ ...record, unpackagedOn: "2026-13-01" })).toMatchObject({ ok: false, error: { code: "invalid-input" } });
  });
});

describe("run summaries", () => {
  it("lists runs with kind, generation, started, status, and progress, kept in step with the log", async () => {
    const repo = await testEnvironment().open();
    await startedRun(repo);
    await doCells(repo);
    const [summary] = value(await repo.listRuns());
    expect(summary).toMatchObject({
      runId: RUN_ID,
      eventCount: 2,
      started: { kind: "assembly", generation: "gen2", status: "active", progress: { applicable: 6, completed: 1, skipped: 0, pending: 5 }, openSteps: false, anomalies: 0 },
    });
    const s = await state(repo);
    await issue(repo, (c) => reopenStep(definition, s, { stepId: "cells" }, c));
    expect(value(await repo.listRuns())[0]?.started?.progress).toEqual({ applicable: 6, completed: 0, skipped: 0, pending: 6 });
  });

  it("a run whose content this app does not hold is listed without progress; a header with no log is listed too", async () => {
    const repo = await testEnvironment().open();
    const ctx = value(await repo.commandContext(3600));
    const foreign = { ...definition, id: "survival.gen1", kind: "survival" as const };
    const start = startRun(foreign, null, { runId: RUN_ID, textPack: { id: "original", checklists: { "survival.gen1": { ...checklistText, checklistId: "survival.gen1" } } } }, ctx);
    value(await repo.appendEvent(value(start)));
    const lonely = "0193e1a0-0000-7000-8000-0000000000f3";
    value(await repo.writeRunRecord({ id: lonely, header: { diver: "", buddy: "", location: "", unitSerial: "" }, updated: value(await repo.nextStamp()), deleted: true }));
    const summaries = value(await repo.listRuns());
    expect(summaries.map((s) => s.runId)).toEqual([RUN_ID, lonely]);
    expect(summaries[0]?.started).not.toHaveProperty("progress");
    expect(summaries[1]).toMatchObject({ runId: lonely, eventCount: 0, record: { deleted: true } });
    expect(summaries[1]).not.toHaveProperty("started");
  });
});

describe("export and import", () => {
  async function populated(): Promise<{ repo: Repository; doc: ExportDocument }> {
    const repo = await testEnvironment("source").open();
    await startedRun(repo);
    await doCells(repo);
    value(await repo.writeRunRecord({ id: RUN_ID, header: { diver: "J", buddy: "K", location: "Reef", unitSerial: "123" }, updated: value(await repo.nextStamp()), deleted: false }));
    value(await repo.writeSettings({ pressureUnit: "bar", idleGapThresholdSeconds: 900, updated: value(await repo.nextStamp()) }));
    value(await repo.writeDraft({ runId: RUN_ID, stepId: "pressure", values: { o2: num("20") }, updated: value(await repo.nextStamp()) }));
    return { repo, doc: value(await repo.exportAll()) };
  }

  it("exports one versioned document of everything, and it survives JSON", async () => {
    const { doc } = await populated();
    expect(doc).toMatchObject({ format: "barefoot-choptima-export", version: 1, exportedAt: new Date(BASE_MS).toISOString() });
    expect(doc.runEvents).toHaveLength(2);
    expect(doc.runRecords).toHaveLength(1);
    expect(doc.drafts).toHaveLength(1);
    expect(doc.settings?.pressureUnit).toBe("bar");
    const target = await testEnvironment("target").open();
    expect(value(await target.importAll(JSON.parse(JSON.stringify(doc))))).toEqual({ eventsAdded: 2, eventsAlreadyPresent: 0, recordsWritten: 3, recordsKept: 0 });
    expect(value(await target.exportAll())).toMatchObject({ ...doc, sourceDeviceId: expect.any(String) as unknown as string });
    expect(value(await target.deviceId())).not.toBe(doc.sourceDeviceId);
  });

  it("5.15 an ending event's thresholds survive export and import unchanged", async () => {
    const repo = await testEnvironment("ended").open();
    await startedRun(repo);
    const s = await state(repo);
    await issue(repo, (c) => abandonRun(definition, s, { reason: "weather", linearityThresholds: { betweenCells: 0.045, absolute: 0.07 } }, c));
    const doc = value(await repo.exportAll());
    const target = await testEnvironment("ended-target").open();
    value(await target.importAll(JSON.parse(JSON.stringify(doc))));
    expect((await state(target)).linearityThresholds).toEqual({ betweenCells: 0.045, absolute: 0.07 });
  });

  it("imports into a store that already holds part of the data, merging by id and by stamp", async () => {
    const { repo, doc } = await populated();
    const target = await testEnvironment("partial").open();
    const [first] = doc.runEvents;
    if (first === undefined) throw new Error("fixture");
    value(await target.appendEvent(first));
    const newer = { ...doc.runRecords[0], header: { diver: "Newer", buddy: "", location: "", unitSerial: "" }, updated: value(await repo.nextStamp()) } as RunRecord;
    value(await target.writeRunRecord(newer));
    expect(value(await target.importAll(doc))).toEqual({ eventsAdded: 1, eventsAlreadyPresent: 1, recordsWritten: 2, recordsKept: 1 });
    expect(value(await target.readRunRecord(RUN_ID))).toEqual(newer);
    expect(await state(target)).toEqual(foldRun(doc.runEvents));
    // Importing again changes nothing.
    expect(value(await target.importAll(doc))).toEqual({ eventsAdded: 0, eventsAlreadyPresent: 2, recordsWritten: 0, recordsKept: 3 });
  });

  it("5.13 after an import the clock is later than every imported stamp, even one far in the future", async () => {
    const { doc } = await populated();
    const [first] = doc.runEvents;
    if (first === undefined) throw new Error("fixture");
    const future = { ...first, id: value(uuidv7(BASE_MS, new Uint8Array(10).fill(7))), runId: "0193e1a0-0000-7000-8000-0000000000f9", hlc: "9000000000000-0000-farfuture" };
    const target = await testEnvironment("future-stamp").open();
    value(await target.importAll({ ...doc, runEvents: [...doc.runEvents, future] }));
    const stamp = value(await target.nextStamp());
    expect(stamp > future.hlc).toBe(true);
    expect(parseHlc(stamp).ok).toBe(true);
  });

  it("an import is all or nothing: a conflicting event aborts it and nothing is written", async () => {
    const { doc } = await populated();
    const target = await testEnvironment("conflict").open();
    const [first, second] = doc.runEvents;
    if (first === undefined || second === undefined) throw new Error("fixture");
    value(await target.appendEvent({ ...second, at: new Date(BASE_MS + 5).toISOString() } as RunEvent));
    expect(await target.importAll(doc)).toEqual({ ok: false, error: { code: "conflicting-event", store: "runEvents", ids: [second.id] } });
    expect(value(await target.listEvents(RUN_ID))).toHaveLength(1);
    expect(value(await target.readRunRecord(RUN_ID))).toBeUndefined();
    expect(value(await target.readSettings())).toBeUndefined();
  });

  it("rejects a malformed or newer export with a typed error", async () => {
    const { doc } = await populated();
    const target = await testEnvironment("bad-import").open();
    expect(await target.importAll({ format: "something-else" })).toMatchObject({ ok: false, error: { code: "invalid-import" } });
    expect(await target.importAll({ ...doc, version: 2 })).toEqual({ ok: false, error: { code: "newer-import", version: 2 } });
    const broken = { ...doc, runEvents: [{ ...doc.runEvents[0], hlc: "nope" }] };
    expect(await target.importAll(broken)).toEqual({ ok: false, error: { code: "invalid-import", problems: ["runEvents[0].hlc is not a clock stamp"] } });
    expect(value(await target.listRuns())).toEqual([]);
  });

  it("exports runs as CSV, one row per recorded value, exactly as typed", async () => {
    const repo = await testEnvironment().open();
    await startedRun(repo);
    await doCells(repo, "10.50", "09,0");
    const s = await state(repo);
    await issue(repo, (c) => reopenStep(definition, s, { stepId: "cells" }, c));
    await doCells(repo, "10.6", "9");
    const csv = value(await repo.exportRunsCsv());
    const lines = csv.trimEnd().split("\r\n");
    expect(lines[0]).toBe("run_id,checklist_id,generation,run_status,run_started_at,step_id,official_number,completed_at,completion,field_id,role,value_kind,value,unit,cell_id");
    // The columns after completed_at: completion, field, role, kind, value as typed, unit, cell.
    const tails = lines.slice(1).map((line) => line.slice(line.lastIndexOf("Z,") + 2));
    expect(tails).toEqual([
      `superseded,c1,cell-mv,number,10.50,mV,${CELL_A}`,
      'superseded,c2,cell-mv,number,"09,0",mV,',
      `standing,c1,cell-mv,number,10.6,mV,${CELL_A}`,
      "standing,c2,cell-mv,number,9,mV,",
    ]);

  });
});
