import { describe, expect, it } from "vitest";
import type { RunEvent, RunRecord, RunState } from "../engine";
import { abandonRun, acknowledge, addNote, completeStep, foldRun, formatHlc, parseHlc, reopenStep, resumeRun, skipStep, startRun, startTimer, uuidv7 } from "../engine";
import type { CellEvent, CellRecord } from "../engine/cells/types";
import { checklistText, definition, textPack } from "../engine/testing/fixtures";
import type { Repository } from "./repository";
import { openRepository } from "./repository";
import { IMPORT_CLOCK_LIMIT_MS, IMPORT_CLOCK_TOLERANCE_MS } from "./exportFormat";
import { DATABASE_VERSION, MIGRATIONS } from "./schema";
import { BASE_MS, contentFor, issue, testEnvironment } from "./testing";
import type { ReminderRecord } from "../engine/reminders/types";
import type { ExportDocument, Settings, StepDraft } from "./types";

const CELL_A = "0193e1a0-0000-7000-8000-00000000000a";
const CELL_B = "0193e1a0-0000-7000-8000-00000000000b";
const RUN_ID = "0193e1a0-0000-7000-8000-0000000000f1";

function formatStamp(ms: number): string {
  const stamp = formatHlc({ ms, counter: 0, deviceId: "elsewhere" });
  if (!stamp.ok) throw new Error("stamp");
  return stamp.value;
}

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

/** The id of the run's latest event, as a tab that had read it would name it in a draft. */
async function lastEventId(repo: Repository): Promise<string> {
  return value(await repo.listEvents(RUN_ID)).reduce((last, event) => (event.hlc > last.hlc ? event : last)).id;
}

/** Reopens the cells step to type it again, and returns the id of the completion that had stood. */
async function reopenCells(repo: Repository): Promise<string> {
  const completion = await lastEventId(repo);
  const held = await state(repo);
  await issue(repo, (c) => reopenStep(definition, held, { stepId: "cells" }, c));
  return completion;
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
    expect(result).toEqual({ ok: false, error: { code: "newer-database", version: DATABASE_VERSION } });
  });

  it("a version 1 database is upgraded in place: its records stay and the reminders store is added", async () => {
    const env = testEnvironment("upgrade");
    await new Promise<void>((resolve, reject) => {
      const req = env.factory.open(env.name, 1);
      req.onupgradeneeded = () => {
        const tx = req.transaction;
        if (tx === null) throw new Error("no upgrade transaction");
        MIGRATIONS[0]?.(req.result, tx);
      };
      req.onsuccess = () => {
        req.result.close();
        resolve();
      };
      req.onerror = () => reject(req.error);
    });
    const settings: Settings = { pressureUnit: "bar", idleGapThresholdSeconds: 1800, updated: formatStamp(BASE_MS) };
    await putRaw(env.factory, env.name, "settings", { v: 1, value: settings }, "settings");
    const repo = await env.open();
    expect(value(await repo.readSettings())).toEqual(settings);
    expect(value(await repo.listReminders())).toEqual([]);
  });

  it("a build for version 2 still open in another tab loses the database once this one opens it, and its records stay", async () => {
    const env = testEnvironment("older-tab");
    const openOlder = () => new Promise<IDBDatabase>((resolve, reject) => {
      const req = env.factory.open(env.name, 2);
      req.onupgradeneeded = () => { const tx = req.transaction; if (tx !== null) for (const step of MIGRATIONS.slice(0, 2)) step(req.result, tx); };
      req.onsuccess = () => { const db = req.result; db.onversionchange = () => db.close(); resolve(db); };
      req.onerror = () => reject(req.error ?? new Error("refused"));
    });
    const older = await openOlder();
    const settings: Settings = { pressureUnit: "bar", idleGapThresholdSeconds: 1800, updated: formatStamp(BASE_MS) };
    await putRaw(env.factory, env.name, "settings", { v: 1, value: settings }, "settings");
    const repo = await env.open();
    expect(value(await repo.readSettings())).toEqual(settings);
    expect(() => older.transaction("runEvents", "readwrite")).toThrow();
    await expect(openOlder()).rejects.toMatchObject({ name: "VersionError" });
  });
});

describe("a database that a preview of version 4 made", () => {
  it("keeps what it held, and can hold two changes under one id, stamp, and device", async () => {
    const env = testEnvironment("preview");
    const key = ["value.kind", "value.id", "value.hlc", "value.deviceId"];
    await new Promise<void>((resolve, reject) => {
      const req = env.factory.open(env.name, 4);
      req.onupgradeneeded = () => {
        const tx = req.transaction;
        if (tx === null) throw new Error("no upgrade transaction");
        for (const step of MIGRATIONS.slice(0, 4)) step(req.result, tx);
        for (const name of ["held", "secondVersions"]) {
          req.result.deleteObjectStore(name);
          const store = req.result.createObjectStore(name, { keyPath: key });
          store.createIndex("record", ["value.kind", "value.id"]);
          store.createIndex("parent", "value.parent");
        }
      };
      req.onsuccess = () => { req.result.close(); resolve(); };
      req.onerror = () => reject(req.error ?? new Error("refused"));
    });
    const hlc = formatStamp(BASE_MS + 10 * 86_400_000);
    const held = { kind: "cellRecord", id: CELL_A, hlc, deviceId: "elsewhere", deleted: false, body: "{}", reason: "clock-far-ahead", heldAt: new Date(BASE_MS).toISOString(), accounts: ["a"] };
    await putRaw(env.factory, env.name, "held", { v: 1, value: held });
    await putRaw(env.factory, env.name, "sync", { v: 1, value: { accountId: "a", cursor: 3, step: "push", answers: 2, sentCells: ["e1"] } }, "state");
    const repo = await env.open();
    expect(value(await repo.sync.overview())).toMatchObject({ held: [{ ...held, nth: 0 }], state: { accountId: "a", cursor: 3, sentCells: { a: ["e1"] } } });
    const doc = value(await repo.exportAll());
    value(await repo.importAll({ ...doc, held: [{ ...held, body: "{\"v\":1}" }] }));
    expect(value(await repo.sync.overview()).held.map(({ nth, body }) => [nth, body])).toEqual([[0, "{}"], [1, "{\"v\":1}"]]);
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

  it("a draft typed before a later completion of its step is spent: listDrafts leaves it out", async () => {
    const repo = await testEnvironment("spent").open();
    await startedRun(repo);
    const draft: StepDraft = { runId: RUN_ID, stepId: "cells", values: { c1: num("9") }, updated: value(await repo.nextStamp()) };
    value(await repo.writeDraft(draft));
    // The completion deletes the draft with it.
    await doCells(repo);
    expect(value(await repo.listDrafts(RUN_ID))).toEqual([]);
    // Typed again after a reopen, by a tab that had seen the completion, the draft is listed.
    const completion = await reopenCells(repo);
    const later: StepDraft = { ...draft, values: { c1: num("10") }, seen: [completion], updated: value(await repo.nextStamp()) };
    value(await repo.writeDraft(later));
    expect(value(await repo.listDrafts(RUN_ID))).toEqual([later]);
  });

  it("deleteSupersededDrafts deletes only the drafts a later completion spent, and returns the ones that stay", async () => {
    const repo = await testEnvironment("delete-spent").open();
    await startedRun(repo);
    const spent: StepDraft = { runId: RUN_ID, stepId: "cells", values: { c1: num("9") }, updated: value(await repo.nextStamp()) };
    value(await repo.writeDraft(spent));
    const untouched: StepDraft = { runId: RUN_ID, stepId: "pressure", values: {}, updated: value(await repo.nextStamp()) };
    value(await repo.writeDraft(untouched));
    await doCells(repo);
    // A step with no draft is left alone; a step never completed keeps its draft.
    expect(value(await repo.deleteSupersededDrafts(RUN_ID, ["cells", "pressure", "scrubber"]))).toEqual([untouched]);
    expect(value(await repo.readDraft(RUN_ID, "cells"))).toBeUndefined();
    // Typed again after a reopen, here or in another tab that had seen the completion: a tab that learns of that completion only now still leaves it in place.
    const completion = await reopenCells(repo);
    const fresh: StepDraft = { ...spent, values: { c1: num("10") }, seen: [completion], updated: value(await repo.nextStamp()) };
    value(await repo.writeDraft(fresh));
    expect(value(await repo.deleteSupersededDrafts(RUN_ID, ["cells"]))).toEqual([fresh]);
    expect(value(await repo.readDraft(RUN_ID, "cells"))).toEqual(fresh);
  });

  it("an event built from the run's latest stamp is stored; one built from an older view of the run is not", async () => {
    const repo = await testEnvironment("based-on").open();
    await startedRun(repo);
    const before = await state(repo);
    await doCells(repo);
    const after = await state(repo);
    const count = value(await repo.listEvents(RUN_ID)).length;
    // A command checked against the run as it was before step "cells" was completed.
    const context = value(await repo.commandContext());
    const stale = reopenStep(definition, after, { stepId: "cells" }, context);
    if (!stale.ok) throw new Error("reopen refused");
    expect(value(await repo.appendEvent(stale.value, { lastHlc: before.lastHlc, eventCount: count - 1 }))).toBe("stale");
    expect(value(await repo.listEvents(RUN_ID))).toHaveLength(count);
    // The latest stamp alone is not enough: the count must match too.
    expect(value(await repo.appendEvent(stale.value, { lastHlc: after.lastHlc, eventCount: count - 1 }))).toBe("stale");
    // Built from the run as stored, the same event is stored.
    expect(value(await repo.appendEvent(stale.value, { lastHlc: after.lastHlc, eventCount: count }))).toBe("added");
    expect(value(await repo.listEvents(RUN_ID))).toHaveLength(count + 1);
  });

  it("an import that adds an event stamped before the run's latest one makes a command checked before it stale", async () => {
    const repo = await testEnvironment("based-on-import").open();
    await startedRun(repo);
    await doCells(repo);
    const events = value(await repo.listEvents(RUN_ID));
    const held = await state(repo);
    // A note stamped between the run's events, as another device's export could carry.
    const first = events[0];
    if (first === undefined) throw new Error("no events");
    // The run's stamps share one millisecond here: the first is counter 0000, the latest 0002.
    const [ms, , device] = first.hlc.split("-");
    const between = `${ms ?? ""}-0001-${device ?? ""}`;
    expect(events.map((event) => event.hlc.split("-")[1]).sort()).toEqual(["0000", "0002"]);
    const note: RunEvent = { id: value(repo.newId()), runId: RUN_ID, hlc: between, at: first.at, type: "note.added", text: "From the other device" };
    const doc = value(await repo.exportAll());
    value(await repo.importAll(JSON.parse(JSON.stringify({ ...doc, runEvents: [...doc.runEvents, note] }))));
    expect((await state(repo)).lastHlc).toBe(held.lastHlc);
    const context = value(await repo.commandContext());
    const command = reopenStep(definition, held, { stepId: "cells" }, context);
    if (!command.ok) throw new Error("reopen refused");
    expect(value(await repo.appendEvent(command.value, { lastHlc: held.lastHlc, eventCount: events.length }))).toBe("stale");
  });

  it("8.7 a draft typed before a reopening that names its step, and written after it, is not stored", async () => {
    const sequenced = { ...definition, redoSequence: ["cells", "pressure"] };
    const repo = await testEnvironment("draft-based-on").open();
    await startedRun(repo);
    await doCells(repo);
    // Another tab typed for `pressure` while the run ended here; its write is still queued. It had
    // seen no event spending what was typed for `pressure`.
    const seen: readonly string[] = [];
    const s = await state(repo);
    const reset = await issue(repo, (c) => reopenStep(sequenced, s, { stepId: "cells" }, c));
    // The queued write runs now, so its own stamp is later than the reopening.
    const late: StepDraft = { runId: RUN_ID, stepId: "pressure", values: { o2: num("200", "bar") }, updated: value(await repo.nextStamp()) };
    expect(value(await repo.writeDraft({ ...late, seen: seen }))).toMatchObject({ written: false });
    expect(value(await repo.readDraft(RUN_ID, "pressure"))).toBeUndefined();
    // Typed once the tab knew of the reopening, it is stored.
    const fresh: StepDraft = { ...late, updated: value(await repo.nextStamp()) };
    expect(value(await repo.writeDraft({ ...fresh, seen: [reset.id] }))).toMatchObject({ written: true });
  });

  it("8.7 an imported reopening stamped before a draft typed here still spends it, and a draft typed before hearing of it is not stored", async () => {
    const sequenced = { ...definition, redoSequence: ["cells", "pressure"] };
    const repo = await testEnvironment("import-spends-earlier").open();
    await startedRun(repo);
    await doCells(repo);
    // Another device reopened `cells`, naming `pressure`, at a stamp earlier than what is typed here.
    const s = await state(repo);
    const context = value(await repo.commandContext());
    const command = reopenStep(sequenced, s, { stepId: "cells" }, context);
    if (!command.ok) throw new Error("reopen refused");
    expect(command.value.type === "step.reopened" && command.value.alsoReopened).toEqual(["pressure"]);
    const typed: StepDraft = { runId: RUN_ID, stepId: "pressure", values: { o2: num("200", "bar") }, updated: value(await repo.nextStamp()) };
    expect(value(await repo.writeDraft({ ...typed, seen: [] }))).toMatchObject({ written: true });
    expect(command.value.hlc < typed.updated).toBe(true);
    const doc = value(await repo.exportAll());
    value(await repo.importAll(JSON.parse(JSON.stringify({ ...doc, drafts: [], runEvents: [...doc.runEvents, command.value] }))));
    // The draft was typed here before this device heard of the reopening, so it is spent.
    expect(value(await repo.readDraft(RUN_ID, "pressure"))).toBeUndefined();
    expect(value(await repo.listDrafts(RUN_ID))).toEqual([]);
    // A tab that had not heard of it yet writes again: its draft is not stored, whatever the stamps.
    const again: StepDraft = { ...typed, updated: value(await repo.nextStamp()) };
    expect(value(await repo.writeDraft({ ...again, seen: [] }))).toMatchObject({ written: false });
    expect(value(await repo.readDraft(RUN_ID, "pressure"))).toBeUndefined();
    // The old export, from before the reopening, brings the draft back in: it was typed before an
    // event the file does not hold, so it is not stored, though its stamp is later.
    value(await repo.importAll(JSON.parse(JSON.stringify(doc))));
    expect(value(await repo.readDraft(RUN_ID, "pressure"))).toBeUndefined();
  });

  it("8.7 a file that holds one spending event twice does not pass for one that also held a reset stored here", async () => {
    const sequenced = { ...definition, redoSequence: ["cells", "pressure"] };
    const repo = await testEnvironment("spend-ids").open();
    await startedRun(repo);
    await doCells(repo);
    // A reset recorded here, which the file will hold.
    const before = await state(repo);
    const held = await issue(repo, (c) => reopenStep(sequenced, before, { stepId: "cells" }, c));
    // Done again here, with the content that names its resets (rule 5.16).
    const reset = await state(repo);
    await issue(repo, (c) => completeStep(sequenced, reset, { stepId: "cells", values: { c1: num("10.50"), c2: num("11") }, cellsByPosition: { "1": CELL_A } }, c));
    // Another device's reset, stamped before the draft below and not in the file.
    const context = value(await repo.commandContext());
    const other = reopenStep(sequenced, await state(repo), { stepId: "cells" }, context);
    if (!other.ok) throw new Error("reopen refused");
    const typed: StepDraft = { runId: RUN_ID, stepId: "pressure", values: { o2: num("200", "bar") }, updated: value(await repo.nextStamp()) };
    expect(value(await repo.writeDraft({ ...typed, seen: [held.id] }))).toMatchObject({ written: true });
    expect(other.value.hlc < typed.updated).toBe(true);
    const doc = value(await repo.exportAll());
    value(await repo.importAll(JSON.parse(JSON.stringify({ ...doc, drafts: [], runEvents: [...doc.runEvents, other.value] }))));
    expect(value(await repo.readDraft(RUN_ID, "pressure"))).toBeUndefined();
    // The file holds as many spending events of `pressure` as this device does, by holding its own
    // one twice. Its draft was typed before the other reset reached anyone, so it is not stored.
    const doubled = { ...doc, runEvents: [...doc.runEvents, held] };
    expect(value(await repo.importAll(JSON.parse(JSON.stringify(doubled))))).toMatchObject({ draftsSuperseded: 1 });
    expect(value(await repo.readDraft(RUN_ID, "pressure"))).toBeUndefined();
    // A tab that saw as many spending events, but not that one, does not store its draft either.
    const again: StepDraft = { ...typed, updated: value(await repo.nextStamp()) };
    expect(value(await repo.writeDraft({ ...again, seen: [held.id, held.id] }))).toMatchObject({ written: false });
    expect(value(await repo.writeDraft({ ...again, seen: [held.id, other.value.id] }))).toMatchObject({ written: true });
  });

  it("8.7 a reopening that names a pending step spends the draft typed for it before, and keeps one typed after", async () => {
    // The fixture with a redo sequence, as Assembly declares one: reopening `cells` names `pressure`.
    const sequenced = { ...definition, redoSequence: ["cells", "pressure"] };
    const repo = await testEnvironment("reopen-spends").open();
    await startedRun(repo);
    await doCells(repo);
    // Readings typed for the pending later step, then the earlier step is reopened.
    const before: StepDraft = { runId: RUN_ID, stepId: "pressure", values: { o2: num("200", "bar") }, updated: value(await repo.nextStamp()) };
    value(await repo.writeDraft(before));
    const s = await state(repo);
    const reopened = await issue(repo, (c) => reopenStep(sequenced, s, { stepId: "cells" }, c));
    expect(reopened).toMatchObject({ alsoReopened: ["pressure"] });
    // Storing the reopening deleted it.
    expect(value(await repo.listDrafts(RUN_ID))).toEqual([]);
    expect(value(await repo.deleteSupersededDrafts(RUN_ID, ["pressure"]))).toEqual([]);
    expect(value(await repo.readDraft(RUN_ID, "pressure"))).toBeUndefined();
    // Typed after the reopening, it is newer and stays.
    const after: StepDraft = { ...before, values: { o2: num("190", "bar") }, seen: [reopened.id], updated: value(await repo.nextStamp()) };
    value(await repo.writeDraft(after));
    expect(value(await repo.listDrafts(RUN_ID))).toEqual([after]);
    expect(value(await repo.deleteSupersededDrafts(RUN_ID, ["pressure"]))).toEqual([after]);
    // An import of the old draft alongside the reopening does not bring it back.
    const doc = value(await repo.exportAll());
    const target = await testEnvironment("reopen-spends-target").open();
    value(await target.importAll(JSON.parse(JSON.stringify({ ...doc, drafts: [before] }))));
    expect(value(await target.listDrafts(RUN_ID))).toEqual([]);
  });

  it("8.7 storing a reopening deletes a draft another tab wrote after the reopening's stamp was taken", async () => {
    const sequenced = { ...definition, redoSequence: ["cells", "pressure"] };
    const environment = testEnvironment("reopen-race");
    const [first, second] = [await environment.open(), await environment.open()];
    await startedRun(first);
    await doCells(first);
    const held = await state(first);
    const events = value(await first.listEvents(RUN_ID));
    // This tab takes its stamp for the reopening; before it stores it, the other tab saves readings.
    const context = value(await first.commandContext());
    const reset = reopenStep(sequenced, held, { stepId: "cells" }, context);
    if (!reset.ok) throw new Error("reopen refused");
    const typed: StepDraft = { runId: RUN_ID, stepId: "pressure", values: { o2: num("200", "bar") }, updated: value(await second.nextStamp()) };
    expect(value(await second.writeDraft({ ...typed, seen: [] }))).toMatchObject({ written: true });
    const other: StepDraft = { ...typed, stepId: "battery" };
    expect(value(await second.writeDraft(other))).toMatchObject({ written: true });
    expect(typed.updated > reset.value.hlc).toBe(true);
    expect(value(await first.appendEvent(reset.value, { lastHlc: held.lastHlc, eventCount: events.length }))).toBe("added");
    // Only the readings the reopening names are gone, in both tabs and in an export.
    for (const repo of [first, second]) expect(value(await repo.listDrafts(RUN_ID))).toEqual([other]);
    expect(value(await first.exportAll()).drafts).toEqual([other]);
    // The other tab, not yet told, writes again and is refused; storing the same event twice deletes nothing.
    expect(value(await second.writeDraft({ ...typed, updated: value(await second.nextStamp()) }))).toMatchObject({ written: false });
    const fresh: StepDraft = { ...typed, seen: [reset.value.id], updated: value(await second.nextStamp()) };
    expect(value(await second.writeDraft(fresh))).toMatchObject({ written: true });
    expect(value(await first.appendEvent(reset.value))).toBe("present");
    expect(value(await first.readDraft(RUN_ID, "pressure"))).toEqual(fresh);
  });

  it("8.7 a draft that 0.1.0 left behind a reset never comes back, from the database or an import, and never blocks a new one", async () => {
    const sequenced = { ...definition, redoSequence: ["cells", "pressure"] };
    const environment = testEnvironment("raced-draft");
    const repo = await environment.open();
    await startedRun(repo);
    await doCells(repo);
    const held = await state(repo);
    const reset = await issue(repo, (c) => reopenStep(sequenced, held, { stepId: "cells" }, c));
    // As 0.1.0 stored it: typed before the reset, stamped after it, and saying nothing of what it had seen.
    const raced: StepDraft = { runId: RUN_ID, stepId: "pressure", values: { o2: num("200", "bar") }, updated: value(await repo.nextStamp()) };
    const other: StepDraft = { ...raced, stepId: "battery" };
    const put = (draft: StepDraft) => new Promise<void>((resolve, reject) => {
      const open = environment.factory.open(environment.name);
      open.onsuccess = () => {
        const tx = open.result.transaction("drafts", "readwrite");
        tx.objectStore("drafts").put({ v: 1, value: draft });
        tx.oncomplete = () => { open.result.close(); resolve(); };
        tx.onerror = () => { reject(new Error("put failed")); };
      };
    });
    await put(raced);
    await put(other);
    // Its step was reset, so it cannot show that it was typed after; a draft of a step nothing spent stays.
    expect(value(await repo.listDrafts(RUN_ID))).toEqual([other]);
    const file = value(await repo.exportAll());
    const target = await testEnvironment("raced-draft-import").open();
    expect(value(await target.importAll(JSON.parse(JSON.stringify({ ...file, drafts: [raced, other] }))))).toMatchObject({ draftsSuperseded: 1 });
    expect(value(await target.listDrafts(RUN_ID))).toEqual([other]);
    // A new draft takes its place, though its stamp is the earlier one.
    const fresh: StepDraft = { ...raced, values: { o2: num("190", "bar") }, seen: [reset.id], updated: reset.hlc };
    expect(value(await repo.writeDraft(fresh))).toMatchObject({ written: true });
    expect(value(await repo.listDrafts(RUN_ID))).toContainEqual(fresh);
  });

  it("8.2 a return found due by one tab, or by a threshold it changed, holds back work another tab checked before", async () => {
    const environment = testEnvironment("return-due");
    const [first, second] = [await environment.open(), await environment.open()];
    await startedRun(first);
    await doCells(first);
    const held = await state(first);
    const revision = { lastHlc: held.lastHlc, eventCount: value(await first.listEvents(RUN_ID)).length };
    const command = async (threshold: number, elapsedMs: number) => {
      environment.setClock(elapsedMs);
      const made = completeStep(definition, held, { stepId: "pressure", values: { o2: num("200", "bar") }, cellsByPosition: {} }, value(await first.commandContext(RUN_ID)));
      if (!made.ok) throw new Error(`refused: ${made.error.code}`);
      return made.value;
    };
    // Checked, and then another tab finds a return due after the same work.
    const checked = await command(1800, 12 * 60_000);
    expect(value(await second.keepReturnDue(RUN_ID, held.lastWorkHlc))).toBe(true);
    expect(value(await second.keepReturnDue(RUN_ID, held.lastWorkHlc))).toBe(false);
    expect(value(await first.appendEvent(checked, revision))).toBe("return-due");
    expect(value(await first.commandContext(RUN_ID)).returnDueHlc).toBe(held.lastWorkHlc);
    // Two tabs that find different runs due keep both.
    await issue(second, (c) => startRun(definition, null, { runId: "0193e1a0-0000-7000-8000-000000000701", textPack }, c));
    const others = await state(second, "0193e1a0-0000-7000-8000-000000000701");
    await Promise.all([first.keepReturnDue(others.runId, others.lastWorkHlc), second.keepReturnDue(RUN_ID, held.lastWorkHlc)]);
    expect(value(await first.listReturnsDue())).toEqual({ [RUN_ID]: held.lastWorkHlc, [others.runId]: others.lastWorkHlc });
    // Nothing of it is exported: the file holds the same records, only events, records, and drafts.
    const { sourceDeviceId, exportedAt, format, version, ...records } = value(await first.exportAll());
    expect([sourceDeviceId, exportedAt, format, version]).not.toContain(undefined);
    expect(Object.keys(records).sort()).toEqual(["cellEvents", "cellRecords", "drafts", "reminders", "runEvents", "runRecords"]);
    expect(records.runEvents).toHaveLength(3);
    // The return settles it, and so does deleting the run.
    const back = resumeRun(definition, held, {}, value(await first.commandContext(RUN_ID)));
    if (!back.ok) throw new Error("return refused");
    expect(value(await first.appendEvent(back.value, revision))).toBe("added");
    value(await first.deleteRun(others.runId));
    expect(value(await first.keepReturnDue(others.runId, others.lastWorkHlc))).toBe(false);
    expect(value(await first.listReturnsDue())).toEqual({});
  });

  it("8.2 a return that falls due while a command waits for storage holds it back", async () => {
    const environment = testEnvironment("return-threshold");
    const [first, second] = [await environment.open(), await environment.open()];
    await startedRun(first);
    await doCells(first);
    const settings = async (idleGapThresholdSeconds: number) => { value(await second.writeSettings({ pressureUnit: "bar", idleGapThresholdSeconds, updated: value(await second.nextStamp()) })); };
    await settings(1800);
    environment.setClock(12 * 60_000);
    const held = await state(first);
    const checked = skipStep(definition, held, { stepId: "pressure", reason: "because" }, value(await first.commandContext(RUN_ID)));
    if (!checked.ok) throw new Error("refused");
    // The threshold passes while the command waits for storage.
    environment.setClock(31 * 60_000);
    expect(value(await first.appendEvent(checked.value, { lastHlc: held.lastHlc, eventCount: 2 }))).toBe("return-due");
    expect(value(await first.listEvents(RUN_ID))).toHaveLength(2);
  });

  it("8.2 a return that falls due while a command waits is held back by the default threshold too, when none is stored", async () => {
    const environment = testEnvironment("return-default");
    const repo = await environment.open();
    await startedRun(repo);
    await doCells(repo);
    expect(value(await repo.readSettings())).toBeUndefined();
    environment.setClock((30 * 60 - 1) * 1000);
    const held = await state(repo);
    const checked = skipStep(definition, held, { stepId: "pressure", reason: "because" }, value(await repo.commandContext(RUN_ID)));
    if (!checked.ok) throw new Error("refused");
    environment.setClock((30 * 60 + 2) * 1000);
    expect(value(await repo.appendEvent(checked.value, { lastHlc: held.lastHlc, eventCount: 2 }))).toBe("return-due");
    expect(value(await repo.listEvents(RUN_ID))).toHaveLength(2);
  });

  it("8.2 a threshold another tab lowered after the command was checked holds it back, and what was found due is kept", async () => {
    const environment = testEnvironment("return-lowered");
    const [first, second] = [await environment.open(), await environment.open()];
    await startedRun(first);
    await doCells(first);
    const settings = async (idleGapThresholdSeconds: number) => { value(await second.writeSettings({ pressureUnit: "bar", idleGapThresholdSeconds, updated: value(await second.nextStamp()) })); };
    await settings(1800);
    environment.setClock(12 * 60_000);
    const held = await state(first);
    const checked = skipStep(definition, held, { stepId: "pressure", reason: "because" }, value(await first.commandContext(RUN_ID)));
    if (!checked.ok) throw new Error("refused");
    await settings(600);
    expect(value(await first.commandContext(RUN_ID)).idleGapThresholdSeconds).toBe(600);
    expect(value(await first.appendEvent(checked.value, { lastHlc: held.lastHlc, eventCount: 2 }))).toBe("return-due");
    // Kept, so raising the threshold again, or the clock, does not take it away.
    await settings(1800);
    environment.setClock(60_000);
    expect(value(await first.appendEvent(checked.value, { lastHlc: held.lastHlc, eventCount: 2 }))).toBe("return-due");
    expect(value(await first.listEvents(RUN_ID))).toHaveLength(2);
  });

  it("8.2 a note taken while a return is due keeps that it is due, whatever the clock says later", async () => {
    const environment = testEnvironment("return-note");
    const repo = await environment.open();
    await startedRun(repo);
    await doCells(repo);
    const held = await state(repo);
    environment.setClock(31 * 60_000);
    const note = addNote(definition, held, { text: "valve was stiff" }, value(await repo.commandContext(RUN_ID)));
    if (!note.ok) throw new Error("refused");
    value(await repo.writeSettings({ pressureUnit: "bar", idleGapThresholdSeconds: 1800, updated: value(await repo.nextStamp()) }));
    expect(value(await repo.appendEvent(note.value, { lastHlc: held.lastHlc, eventCount: 2 }))).toBe("added");
    environment.setClock(60_000);
    const noted = await state(repo);
    const again = value(await repo.commandContext(RUN_ID));
    expect(again.returnDueHlc).toBe(held.lastWorkHlc);
    expect(completeStep(definition, noted, { stepId: "pressure", values: { o2: num("200", "bar") }, cellsByPosition: {} }, again)).toMatchObject({ ok: false, error: { code: "idle-gap" } });
  });

  it("a run is started only while what it was judged by still holds in storage, whole or not at all, and never twice", async () => {
    const repo = await testEnvironment("start-holds").open();
    await startedRun(repo);
    const [first, second] = value(await repo.startContexts(2));
    if (first === undefined || second === undefined) throw new Error("no contexts");
    expect(second.hlc > first.hlc && second.now === first.now && second.newId !== first.newId).toBe(true);
    const start = startRun(definition, null, { runId: "0193e1a0-0000-7000-8000-000000000702", textPack }, first);
    const started = start.ok ? foldRun([start.value]) : null;
    if (!start.ok || started === null) throw new Error("start refused");
    const acknowledged = acknowledge(definition, started, { kind: "stale-build", detail: { lastBuild: "none" } }, second);
    if (!acknowledged.ok) throw new Error("acknowledgement refused");
    const events = [start.value, acknowledged.value];
    const { runId } = start.value;
    const header = { diver: "", unitSerial: "A", location: "", buddy: "" };
    const nothing = async () => {
      expect(value(await repo.listEvents(runId))).toEqual([]);
      expect(value(await repo.readRunRecord(runId))).toBeUndefined();
    };
    const seen: number[] = [];
    expect(value(await repo.startRun(events, (stored) => { seen.push(stored.runEvents.length); return undefined; }))).toBe("stale");
    await nothing();
    // An acknowledgement that cannot be stored, or a header that cannot, takes the start with it.
    expect(await repo.startRun([start.value, { ...acknowledged.value, id: value(await repo.listEvents(RUN_ID))[0]?.id ?? "" }], () => header)).toMatchObject({ ok: false, error: { code: "conflicting-event" } });
    await nothing();
    expect(await repo.startRun(events, () => ({ ...header, unitSerial: 7 as never }))).toMatchObject({ ok: false, error: { code: "invalid-input" } });
    await nothing();
    expect(value(await repo.startRun(events, (stored) => stored.runEvents.length === seen[0] ? header : undefined))).toBe("added");
    expect((await state(repo, runId)).acknowledgements).toHaveLength(1);
    expect(value(await repo.readRunRecord(runId))?.header).toEqual(header);
    expect(value(await repo.startRun(events, () => header))).toBe("stale");
  });

  it("a finished run's header takes no late change, nor one whose records clash, and two tabs' changes to an active one both stay", async () => {
    const environment = testEnvironment("header-ended");
    const [repo, other] = [await environment.open(), await environment.open()];
    await startedRun(repo);
    expect((await Promise.all([repo.changeRunHeader(RUN_ID, { unitSerial: "A" }), other.changeRunHeader(RUN_ID, { buddy: "Sam" })])).map(value)).toEqual(["written", "written"]);
    const held = await state(repo);
    // Another device went on with a copy of the run, and so did this one.
    const file = value(await repo.exportAll());
    const away = await testEnvironment("header-away").open();
    value(await away.importAll(file));
    const resumed = await state(away);
    await issue(away, (c) => resumeRun(definition, resumed, {}, c));
    const clashing = await testEnvironment("header-clash").open();
    value(await clashing.importAll(file));
    await issue(clashing, (c) => resumeRun(definition, held, {}, c));
    expect(value(await clashing.changeRunHeader(RUN_ID, { location: "Ginnie" }))).toBe("written");
    value(await clashing.importAll(value(await away.exportAll())));
    expect(value(await clashing.changeRunHeader(RUN_ID, { unitSerial: "B" }))).toBe("unresolved");
    expect(value(await clashing.readRunRecord(RUN_ID))?.header.unitSerial).toBe("A");

    await issue(repo, (c) => abandonRun(definition, held, { linearityThresholds: { betweenCells: 0.05, absolute: 0.1 } }, c));
    expect(value(await repo.changeRunHeader(RUN_ID, { unitSerial: "B" }))).toBe("ended");
    expect(value(await repo.readRunRecord(RUN_ID))?.header).toEqual({ diver: "", unitSerial: "A", location: "", buddy: "Sam" });
    value(await repo.deleteRun(RUN_ID));
    expect(value(await repo.changeRunHeader(RUN_ID, { unitSerial: "B" }))).toBe("deleted");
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

  it("settings with none of the new fields round-trip unchanged; each new field round-trips, through storage and export", async () => {
    const repo = await testEnvironment("settings-fields").open();
    const plain: Settings = { pressureUnit: "bar", idleGapThresholdSeconds: 1800, updated: value(await repo.nextStamp()) };
    value(await repo.writeSettings(plain));
    expect(value(await repo.readSettings())).toEqual(plain);
    const full: Settings = {
      ...plain,
      diverName: "Jonah",
      unitSerial: "CM-0042",
      staleBuildThresholdSeconds: 3_600,
      signals: { sound: false, vibration: true },
      acknowledgement: { at: new Date(BASE_MS).toISOString(), noticeVersion: 2 },
      theme: "system",
      cellOrderLeadDays: 45,
      updated: value(await repo.nextStamp()),
    };
    value(await repo.writeSettings(full));
    expect(value(await repo.readSettings())).toMatchObject(full);
    const doc = value(await repo.exportAll());
    expect(doc.settings).toMatchObject(full);
    const target = await testEnvironment("settings-target").open();
    value(await target.importAll(JSON.parse(JSON.stringify(doc))));
    expect(value(await target.readSettings())).toEqual(doc.settings);
    const bad = { ...doc, settings: { ...full, staleBuildThresholdSeconds: 60 } };
    expect(await target.importAll(bad)).toEqual({ ok: false, error: { code: "invalid-import", problems: ["settings.staleBuildThresholdSeconds is not a whole number from 3600 to 604800"] } });
  });

  it("refuses a theme or an order lead time it does not know", async () => {
    const repo = await testEnvironment("settings-bounds").open();
    const plain: Settings = { pressureUnit: "bar", idleGapThresholdSeconds: 1800, updated: value(await repo.nextStamp()) };
    expect(await repo.writeSettings({ ...plain, theme: "neon" as Settings["theme"] })).toMatchObject({ ok: false, error: { code: "invalid-input" } });
    expect(await repo.writeSettings({ ...plain, cellOrderLeadDays: 0 })).toMatchObject({ ok: false, error: { code: "invalid-input" } });
    expect(await repo.writeSettings({ ...plain, cellOrderLeadDays: 366 })).toMatchObject({ ok: false, error: { code: "invalid-input" } });
    expect(await repo.writeSettings({ ...plain, cellOrderLeadDays: 1.5 })).toMatchObject({ ok: false, error: { code: "invalid-input" } });
  });

  it("a run header keeps a surface pressure exactly as typed, and refuses one longer than 12 characters", async () => {
    const repo = await testEnvironment("pressure").open();
    const record: RunRecord = { id: RUN_ID, header: { diver: "", buddy: "", location: "", unitSerial: "", surfacePressure: " 1013,5 " }, updated: value(await repo.nextStamp()), deleted: false };
    value(await repo.writeRunRecord(record));
    expect(value(await repo.readRunRecord(RUN_ID))).toEqual(record);
    const long = { ...record, header: { ...record.header, surfacePressure: "1".repeat(13) }, updated: value(await repo.nextStamp()) };
    expect(await repo.writeRunRecord(long)).toMatchObject({ ok: false, error: { code: "invalid-input" } });
  });

  it("reminders merge last write wins; a delete writes an emptied tombstone that a later edit cannot undo", async () => {
    const repo = await testEnvironment("reminders").open();
    const id = value(repo.newId());
    const reminder: ReminderRecord = { id, title: "Annual service", interval: { count: 12, unit: "months" }, lastDoneOn: "2026-03-01", noticeDays: 30, notes: "Shop in town", updated: value(await repo.nextStamp()), deleted: false };
    expect(value(await repo.writeReminder(reminder))).toEqual({ written: true, record: reminder });
    const older = { ...reminder, title: "Older", updated: formatStamp(BASE_MS - 60_000) };
    expect(value(await repo.writeReminder(older))).toEqual({ written: false, record: reminder });
    for (const bad of [
      { ...reminder, title: " padded " },
      { ...reminder, title: "" },
      { ...reminder, interval: { count: 0, unit: "days" as const } },
      { ...reminder, interval: { count: 3, unit: "weeks" as unknown as "days" } },
      { ...reminder, noticeDays: 400 },
      { ...reminder, lastDoneOn: "2026-02-30" },
    ]) expect(await repo.writeReminder(bad)).toMatchObject({ ok: false, error: { code: "invalid-input", store: "reminders" } });
    const tombstone = value(await repo.deleteReminder(id));
    expect(tombstone).toMatchObject({ id, title: "", notes: "", deleted: true });
    expect(tombstone.lastDoneOn).toBeUndefined();
    expect(value(await repo.writeReminder({ ...reminder, updated: value(await repo.nextStamp()) })).written).toBe(false);
    expect(value(await repo.listReminders())).toEqual([tombstone]);
  });

  it("a reminder edit based on an older version is refused, so a stale form cannot undo another tab's completion", async () => {
    const repo = await testEnvironment("reminder-based-on").open();
    const id = value(repo.newId());
    const opened: ReminderRecord = { id, title: "Annual service", interval: { count: 12, unit: "months" }, lastDoneOn: "2026-03-01", noticeDays: 30, notes: "", updated: value(await repo.nextStamp()), deleted: false };
    value(await repo.writeReminder(opened));
    // Tab B records Done today, based on the version it shows.
    const fields = { title: opened.title, interval: opened.interval, noticeDays: 30, notes: "" };
    const done = value(await repo.saveReminder(id, { ...fields, lastDoneOn: "2026-12-21" }, opened));
    expect(done).toMatchObject({ written: true, record: { lastDoneOn: "2026-12-21" } });
    // Tab A saves a notes change from the form it opened before: refused.
    const stale = { ...fields, lastDoneOn: "2026-03-01", notes: "New O-rings" };
    expect(value(await repo.saveReminder(id, stale, opened))).toEqual({ written: false, record: done.record });
    expect(value(await repo.listReminders())).toEqual([done.record]);
    // Based on the version now stored, the edit is written, and stamps the notes alone.
    const fresh = value(await repo.saveReminder(id, { ...stale, lastDoneOn: "2026-12-21" }, done.record));
    expect(fresh.written).toBe(true);
    expect(fresh.record.fieldStamps?.stamps).toMatchObject({ title: opened.updated, lastDoneOn: done.record.updated, notes: fresh.record.updated });
  });

  it("reminders travel in the export, merge on import, and a document without them still imports", async () => {
    const repo = await testEnvironment("reminders-source").open();
    const reminder: ReminderRecord = { id: value(repo.newId()), title: "O-rings", interval: { count: 90, unit: "days" }, noticeDays: 7, notes: "", updated: value(await repo.nextStamp()), deleted: false };
    value(await repo.writeReminder(reminder));
    const doc = value(await repo.exportAll());
    expect(doc.reminders).toEqual([reminder]);
    const target = await testEnvironment("reminders-target").open();
    value(await target.importAll(JSON.parse(JSON.stringify(doc))));
    expect(value(await target.listReminders())).toEqual([reminder]);
    const without: Record<string, unknown> = { ...doc };
    delete without.reminders;
    expect((await target.importAll(JSON.parse(JSON.stringify(without)))).ok).toBe(true);
    expect(await target.importAll({ ...doc, reminders: [{ ...reminder, noticeDays: -1 }] })).toMatchObject({ ok: false, error: { code: "invalid-import" } });
    // A tombstone that still carries the diver's text is refused, so a hidden record cannot keep it.
    for (const hidden of [{ title: "Hidden" }, { notes: "Hidden" }, { lastDoneOn: "2026-03-01" }]) {
      const tombstone = { ...reminder, title: "", notes: "", deleted: true, ...hidden };
      expect(await target.importAll({ ...doc, reminders: [tombstone] })).toMatchObject({ ok: false, error: { code: "invalid-import" } });
    }
  });

  it("putting the thresholds back to their defaults outlasts an older one from a file, and keeps what a newer build added", async () => {
    const [mine, theirs] = [await testEnvironment("defaults-mine").open(), await testEnvironment("defaults-theirs").open()];
    value(await theirs.changeSettings(() => ({ pressureUnit: "bar", linearityThresholds: { betweenCells: 0.07 } })));
    const file = value(await theirs.exportAll());
    value(await mine.changeSettings(() => ({ pressureUnit: "bar", linearityThresholds: { absolute: 0.06, drift: 0.01 } as never })));
    value(await mine.changeSettings(() => ({ linearityThresholds: { betweenCells: undefined, absolute: undefined } })));
    expect(value(await mine.readSettings())?.linearityThresholds).toEqual({ drift: 0.01 });
    value(await mine.importAll(JSON.parse(JSON.stringify(file))));
    expect(value(await mine.readSettings())?.linearityThresholds).toEqual({ drift: 0.01 });
  });

  it("settings that hold a key named id are still the settings, in a write and in an import", async () => {
    const repo = await testEnvironment("settings-id").open();
    value(await repo.changeSettings(() => ({ pressureUnit: "psi", theme: "system" })));
    const file = value(await repo.exportAll());
    value(await repo.changeSettings(() => ({ pressureUnit: "bar" })));
    const odd = { ...file, settings: { ...file.settings, fieldStamps: undefined, id: "extra" } };
    value(await repo.importAll(JSON.parse(JSON.stringify(odd))));
    expect(value(await repo.readSettings())).toMatchObject({ pressureUnit: "bar", theme: "system", id: "extra" });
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
  it("8.7 a reopening that names other steps is stored, exported, and imported unchanged, and folds the same", async () => {
    // The fixture with a redo sequence, as Assembly declares one. Same id and structure version.
    const sequenced = { ...definition, redoSequence: ["cells", "pressure"] };
    const env = testEnvironment("sequence");
    const repo = await env.open();
    await startedRun(repo);
    await doCells(repo);
    let s = await state(repo);
    await issue(repo, (c) => completeStep(sequenced, s, { stepId: "pressure", values: { o2: num("200", "bar") }, cellsByPosition: {} }, c));
    s = await state(repo);
    const reopened = await issue(repo, (c) => reopenStep(sequenced, s, { stepId: "cells" }, c));
    expect(reopened).toMatchObject({ type: "step.reopened", stepId: "cells", alsoReopened: ["pressure"] });
    expect(value(await repo.listEvents(RUN_ID)).find((e) => e.id === reopened.id)).toEqual(reopened);
    const folded = await state(repo);
    expect(folded.steps["cells"]?.status).toBe("pending");
    expect(folded.steps["pressure"]?.status).toBe("pending");
    const target = await testEnvironment("sequence-target").open();
    value(await target.importAll(JSON.parse(JSON.stringify(value(await repo.exportAll())))));
    expect(value(await target.listEvents(RUN_ID)).find((e) => e.id === reopened.id)).toEqual(reopened);
    expect(await state(target)).toEqual(folded);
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
    const ctx = value(await repo.commandContext());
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
    expect(doc).toMatchObject({ format: "barefoot-choptima-export", version: 3, exportedAt: new Date(BASE_MS).toISOString() });
    expect(doc.runEvents).toHaveLength(2);
    expect(doc.runRecords).toHaveLength(1);
    expect(doc.drafts).toHaveLength(1);
    expect(doc.settings?.pressureUnit).toBe("bar");
    const target = await testEnvironment("target").open();
    expect(value(await target.importAll(JSON.parse(JSON.stringify(doc))))).toEqual({ eventsAdded: 2, eventsAlreadyPresent: 0, eventsSkippedDeleted: 0, draftsSkippedDeleted: 0, draftsSuperseded: 0, recordsWritten: 3, recordsKept: 0, futureStampsAccepted: 0 });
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
    expect(value(await target.importAll(doc))).toEqual({ eventsAdded: 1, eventsAlreadyPresent: 1, eventsSkippedDeleted: 0, draftsSkippedDeleted: 0, draftsSuperseded: 0, recordsWritten: 3, recordsKept: 0, futureStampsAccepted: 0 });
    // Field by field: the later name stands, and the buddy that version does not hold comes back.
    expect(value(await target.readRunRecord(RUN_ID))).toMatchObject({ header: { ...doc.runRecords[0]?.header, diver: "Newer" }, updated: newer.updated });
    expect(await state(target)).toEqual(foldRun(doc.runEvents));
    // Importing again changes nothing.
    expect(value(await target.importAll(doc))).toEqual({ eventsAdded: 0, eventsAlreadyPresent: 2, eventsSkippedDeleted: 0, draftsSkippedDeleted: 0, draftsSuperseded: 0, recordsWritten: 0, recordsKept: 3, futureStampsAccepted: 0 });
  });

  it("an import never brings back a draft that a later completion of its step spent, from either side", async () => {
    const source = await testEnvironment("spent-source").open();
    await startedRun(source);
    value(await source.writeDraft({ runId: RUN_ID, stepId: "cells", values: { c1: num("9") }, updated: value(await source.nextStamp()) }));
    const older = value(await source.exportAll());
    // The runner completes the step, then deletes its draft.
    await doCells(source);
    value(await source.deleteDraft(RUN_ID, "cells"));
    const newer = value(await source.exportAll());
    expect(newer.drafts).toEqual([]);

    // The newer file first, then the older one: its draft predates the completion and is not stored.
    const first = await testEnvironment("spent-newer-first").open();
    value(await first.importAll(newer));
    expect(value(await first.importAll(older))).toMatchObject({ eventsAlreadyPresent: 1, draftsSuperseded: 1 });
    expect(value(await first.readDraft(RUN_ID, "cells"))).toBeUndefined();

    // The older file first stores the draft; the newer one brings the completion and removes it.
    const second = await testEnvironment("spent-older-first").open();
    value(await second.importAll(older));
    expect(value(await second.listDrafts(RUN_ID))).toHaveLength(1);
    expect(value(await second.importAll(newer))).toMatchObject({ eventsAdded: 1, draftsSuperseded: 1 });
    expect(value(await second.readDraft(RUN_ID, "cells"))).toBeUndefined();
    expect(await state(second)).toEqual(await state(source));

    // A draft typed after the completion, once the step was reopened, is newer and is imported.
    const completion = await reopenCells(source);
    const retyped: StepDraft = { runId: RUN_ID, stepId: "cells", values: { c1: num("10") }, seen: [completion], updated: value(await source.nextStamp()) };
    value(await source.writeDraft(retyped));
    const third = await testEnvironment("spent-retyped").open();
    expect(value(await third.importAll(value(await source.exportAll())))).toMatchObject({ draftsSuperseded: 0 });
    expect(value(await third.listDrafts(RUN_ID))).toEqual([retyped]);
  });

  function withStampAhead(doc: ExportDocument, msAhead: number): { readonly doc: ExportDocument; readonly hlc: string } {
    const [first] = doc.runEvents;
    if (first === undefined) throw new Error("fixture");
    const hlc = formatStamp(BASE_MS + msAhead);
    const ahead = { ...first, id: value(uuidv7(BASE_MS, new Uint8Array(10).fill(7))), runId: "0193e1a0-0000-7000-8000-0000000000f9", hlc } as RunEvent;
    return { doc: { ...doc, runEvents: [...doc.runEvents, ahead] }, hlc };
  }

  it("future stamps, band 1: up to 24 hours ahead is imported as usual, and the clock follows it", async () => {
    const { doc } = await populated();
    const { doc: ahead, hlc } = withStampAhead(doc, IMPORT_CLOCK_TOLERANCE_MS);
    const target = await testEnvironment("ahead-ok").open();
    expect(value(await target.importAll(ahead)).futureStampsAccepted).toBe(0);
    const stamp = value(await target.nextStamp());
    expect(stamp > hlc).toBe(true);
    expect(parseHlc(stamp).ok).toBe(true);
  });

  it("future stamps, band 2: past 24 hours and up to 10 years is refused, writes nothing, and leaves the clock alone", async () => {
    const { doc } = await populated();
    const target = await testEnvironment("ahead-refused").open();
    const before = value(await target.nextStamp());
    for (const msAhead of [IMPORT_CLOCK_TOLERANCE_MS + 1, IMPORT_CLOCK_LIMIT_MS]) {
      const { doc: ahead } = withStampAhead(doc, msAhead);
      expect(await target.importAll(ahead)).toEqual({ ok: false, error: { code: "future-stamps", latestMs: BASE_MS + msAhead, count: 1, overridable: true } });
      expect(await target.importAll(ahead, { allowFutureStamps: false })).toMatchObject({ ok: false, error: { code: "future-stamps" } });
    }
    expect(value(await target.listRuns())).toEqual([]);
    expect(value(await target.readSettings())).toBeUndefined();
    const after = value(await target.nextStamp());
    expect(after > before).toBe(true);
    expect(parseHlc(after)).toMatchObject({ ok: true, value: { ms: BASE_MS } });
    // A record stamp counts too, and every stamp past the tolerance is counted.
    const late = formatStamp(BASE_MS + IMPORT_CLOCK_TOLERANCE_MS + 1000);
    const { doc: ahead } = withStampAhead(doc, IMPORT_CLOCK_TOLERANCE_MS + 1);
    const both = { ...ahead, settings: { pressureUnit: "bar" as const, idleGapThresholdSeconds: 600, updated: late } };
    expect(await target.importAll(both)).toEqual({ ok: false, error: { code: "future-stamps", latestMs: BASE_MS + IMPORT_CLOCK_TOLERANCE_MS + 1000, count: 2, overridable: true } });
  });

  it("future stamps, band 2 with allowFutureStamps: imported, counted, and the next stamp is later than every imported one", async () => {
    for (const msAhead of [IMPORT_CLOCK_TOLERANCE_MS + 1, IMPORT_CLOCK_LIMIT_MS]) {
      const { doc } = await populated();
      const { doc: ahead, hlc } = withStampAhead(doc, msAhead);
      const target = await testEnvironment(`ahead-allowed-${msAhead}`).open();
      const report = value(await target.importAll(ahead, { allowFutureStamps: true }));
      expect(report).toMatchObject({ eventsAdded: 3, futureStampsAccepted: 1 });
      const stamp = value(await target.nextStamp());
      expect(stamp > hlc).toBe(true);
      expect(ahead.runEvents.every((event) => stamp > event.hlc)).toBe(true);
    }
  });

  it("an allowed future reminder stamp moves the clock, so the next edit of that reminder is kept", async () => {
    const source = await testEnvironment("reminder-ahead-source").open();
    const id = value(source.newId());
    const ahead = formatStamp(BASE_MS + IMPORT_CLOCK_TOLERANCE_MS + 60_000);
    const reminder: ReminderRecord = { id, title: "Annual service", interval: { count: 12, unit: "months" }, noticeDays: 30, notes: "", updated: ahead, deleted: false };
    const doc = { ...value(await source.exportAll()), reminders: [reminder] };
    const target = await testEnvironment("reminder-ahead-target").open();
    value(await target.importAll(JSON.parse(JSON.stringify(doc)), { allowFutureStamps: true }));
    const stamp = value(await target.nextStamp());
    expect(stamp > ahead).toBe(true);
    expect(value(await target.writeReminder({ ...reminder, title: "Edited", updated: stamp })).written).toBe(true);
  });

  it("future stamps, band 3: past 10 years is always refused, the option changes nothing, and nothing is written", async () => {
    const { doc } = await populated();
    const { doc: ahead } = withStampAhead(doc, IMPORT_CLOCK_LIMIT_MS + 1);
    const target = await testEnvironment("ahead-limit").open();
    const refused = { ok: false, error: { code: "future-stamps", latestMs: BASE_MS + IMPORT_CLOCK_LIMIT_MS + 1, count: 1, overridable: false } };
    expect(await target.importAll(ahead)).toEqual(refused);
    expect(await target.importAll(ahead, { allowFutureStamps: true })).toEqual(refused);
    expect(value(await target.listRuns())).toEqual([]);
    expect(parseHlc(value(await target.nextStamp()))).toMatchObject({ ok: true, value: { ms: BASE_MS } });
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
    expect(await target.importAll({ ...doc, version: 4 })).toEqual({ ok: false, error: { code: "newer-import", version: 4 } });
    const broken = { ...doc, runEvents: [{ ...doc.runEvents[0], hlc: "nope" }] };
    expect(await target.importAll(broken)).toEqual({ ok: false, error: { code: "invalid-import", problems: ["runEvents[0].hlc is not a clock stamp"] } });
    expect(value(await target.listRuns())).toEqual([]);
  });

  it("still reads a version 1 file, as release 0.1.0 wrote it, whole", async () => {
    const { doc } = await populated();
    const target = await testEnvironment("version-1").open();
    value(await target.importAll(JSON.parse(JSON.stringify({ ...doc, version: 1 }))));
    expect(value(await target.listEvents(RUN_ID))).toEqual(doc.runEvents);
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
    expect(lines[0]).toBe("run_id,checklist_id,generation,run_status,run_started_at,step_id,official_number,completed_at,completion,field_id,role,value_kind,value,unit,cell_id,run_records");
    // The columns after completed_at: completion, field, role, kind, value as typed, unit, cell, and whether the run counts.
    const tails = lines.slice(1).map((line) => line.slice(line.lastIndexOf("Z,") + 2));
    expect(tails).toEqual([
      `superseded,c1,cell-mv,number,10.50,mV,${CELL_A},clear`,
      'superseded,c2,cell-mv,number,"09,0",mV,,clear',
      `standing,c1,cell-mv,number,10.6,mV,${CELL_A},clear`,
      "standing,c2,cell-mv,number,9,mV,,clear",
    ]);

  });
});

describe("1.3 deleting a run or a cell", () => {
  async function runWithEverything(name: string): Promise<{ repo: Repository; event: RunEvent }> {
    const repo = await testEnvironment(name).open();
    await startedRun(repo);
    const event = await doCells(repo);
    value(await repo.writeRunRecord({ id: RUN_ID, header: { diver: "J", buddy: "K", location: "Reef", unitSerial: "123" }, updated: value(await repo.nextStamp()), deleted: false }));
    value(await repo.writeDraft({ runId: RUN_ID, stepId: "pressure", values: { o2: num("20") }, updated: value(await repo.nextStamp()) }));
    return { repo, event };
  }

  it("1.3 delete writes an emptied tombstone and removes the run's events and drafts; both exports show nothing else of it", async () => {
    const { repo } = await runWithEverything("delete");
    const other = "0193e1a0-0000-7000-8000-0000000000f2";
    await startedRun(repo, other);
    const tombstone = value(await repo.deleteRun(RUN_ID));
    expect(tombstone).toMatchObject({ id: RUN_ID, header: { diver: "", buddy: "", location: "", unitSerial: "" }, deleted: true });
    expect(value(await repo.listEvents(RUN_ID))).toEqual([]);
    expect(value(await repo.listDrafts(RUN_ID))).toEqual([]);
    expect(value(await repo.loadRun(RUN_ID))).toBeNull();
    const doc = value(await repo.exportAll());
    expect(doc.runRecords).toEqual([tombstone]);
    expect(doc.runEvents.every((event) => event.runId === other)).toBe(true);
    expect(doc.drafts).toEqual([]);
    const csv = value(await repo.exportRunsCsv());
    expect(csv).not.toContain(RUN_ID);
    // Deleting again changes nothing.
    expect(value(await repo.deleteRun(RUN_ID))).toEqual(tombstone);
  });

  it("1.3 events and drafts for a deleted run are not stored", async () => {
    const { repo, event } = await runWithEverything("after-delete");
    value(await repo.deleteRun(RUN_ID));
    expect(await repo.appendEvent(event)).toEqual({ ok: true, value: "skipped-deleted" });
    expect(value(await repo.writeDraft({ runId: RUN_ID, stepId: "cells", values: {}, updated: value(await repo.nextStamp()) })).written).toBe(false);
    expect(value(await repo.listEvents(RUN_ID))).toEqual([]);
    expect(value(await repo.listDrafts(RUN_ID))).toEqual([]);
  });

  it("1.3 a tombstone is final: a later record that is not deleted does not undo it", async () => {
    const { repo } = await runWithEverything("final");
    const tombstone = value(await repo.deleteRun(RUN_ID));
    const revived: RunRecord = { id: RUN_ID, header: { diver: "Back", buddy: "", location: "", unitSerial: "" }, updated: value(await repo.nextStamp()), deleted: false };
    expect(value(await repo.writeRunRecord(revived))).toEqual({ written: false, record: tombstone });
    expect(value(await repo.readRunRecord(RUN_ID))).toEqual(tombstone);
  });

  it("1.3 an older export imported after a delete does not bring the run back", async () => {
    const { repo } = await runWithEverything("old-export");
    const old = value(await repo.exportAll());
    const tombstone = value(await repo.deleteRun(RUN_ID));
    expect(value(await repo.importAll(old))).toEqual({ eventsAdded: 0, eventsAlreadyPresent: 0, eventsSkippedDeleted: 2, draftsSkippedDeleted: 1, draftsSuperseded: 0, recordsWritten: 0, recordsKept: 1, futureStampsAccepted: 0 });
    expect(value(await repo.listEvents(RUN_ID))).toEqual([]);
    expect(value(await repo.listDrafts(RUN_ID))).toEqual([]);
    expect(value(await repo.readRunRecord(RUN_ID))).toEqual(tombstone);
  });

  it("1.3 a tombstone imported onto a device that holds the run removes the run's events and drafts", async () => {
    const { repo } = await runWithEverything("source-device");
    const target = await testEnvironment("holding-device").open();
    value(await target.importAll(value(await repo.exportAll())));
    expect(value(await target.listEvents(RUN_ID))).toHaveLength(2);
    value(await repo.deleteRun(RUN_ID));
    const report = value(await target.importAll(value(await repo.exportAll())));
    expect(report).toMatchObject({ recordsWritten: 1, eventsAdded: 0 });
    expect(value(await target.listEvents(RUN_ID))).toEqual([]);
    expect(value(await target.listDrafts(RUN_ID))).toEqual([]);
    expect(value(await target.readRunRecord(RUN_ID))?.deleted).toBe(true);
    // A tombstone wins over a live record whatever the stamps, so both devices end the same.
    expect(value(await target.exportAll()).runRecords).toEqual(value(await repo.exportAll()).runRecords);
  });

  it("1.3 a tombstone with an older stamp still replaces a live record", async () => {
    const repo = await testEnvironment("older-tombstone").open();
    const early = value(await repo.nextStamp());
    const late = value(await repo.nextStamp());
    const header = { diver: "", buddy: "", location: "", unitSerial: "" };
    value(await repo.writeRunRecord({ id: RUN_ID, header: { ...header, diver: "Live" }, updated: late, deleted: false }));
    expect(value(await repo.writeRunRecord({ id: RUN_ID, header, updated: early, deleted: true })).written).toBe(true);
    expect(value(await repo.readRunRecord(RUN_ID))?.deleted).toBe(true);
  });

  it("1.3 deleting a cell writes its tombstone and removes its events; later events are not stored; the export carries only the tombstone", async () => {
    const repo = await testEnvironment("cell-delete").open();
    const at = new Date(BASE_MS).toISOString();
    const installed: CellEvent = { id: value(repo.newId()), cellId: CELL_A, hlc: value(await repo.nextStamp()), at, type: "cell.installed", position: "1" };
    const kept: CellEvent = { id: value(repo.newId()), cellId: CELL_B, hlc: value(await repo.nextStamp()), at, type: "cell.installed", position: "2" };
    value(await repo.appendCellEvent(installed));
    value(await repo.appendCellEvent(kept));
    value(await repo.writeCellRecord({ id: CELL_A, serial: "R22-1", sensorType: "R22D", doNotUseAfter: "2027-06", notes: "spare", updated: value(await repo.nextStamp()), deleted: false }));
    const tombstone = value(await repo.deleteCell(CELL_A));
    expect(tombstone).toMatchObject({ id: CELL_A, serial: "", sensorType: "", notes: "", deleted: true });
    expect(tombstone).not.toHaveProperty("doNotUseAfter");
    expect(value(await repo.listCellEvents(CELL_A))).toEqual([]);
    const removed: CellEvent = { id: value(repo.newId()), cellId: CELL_A, hlc: value(await repo.nextStamp()), at, type: "cell.removed" };
    expect(await repo.appendCellEvent(removed)).toEqual({ ok: true, value: "skipped-deleted" });
    const doc = value(await repo.exportAll());
    expect(doc.cellRecords).toEqual([tombstone]);
    expect(doc.cellEvents).toEqual([kept]);
  });
});
