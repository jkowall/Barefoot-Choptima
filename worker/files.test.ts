/**
 * What a device keeps of changes it cannot apply, entries with two versions, and runs in part, and
 * what its files say of them (documentation/sync.md sections 3.2, 5.4, 6, 7.6, 8.6, and 9).
 */
import { beforeEach, describe, expect, it } from "vitest";
import { addNote, foldRun, resumeRun, runStanding, startRun } from "../src/engine";
import type { CommandContext, RunEvent } from "../src/engine";
import { foldCells } from "../src/engine/cells/fold";
import { checklistText, definition, textPack } from "../src/engine/testing/fixtures";
import type { ExportDocument } from "../src/storage";
import { cellsRevision } from "../src/storage/revision";
import { MAX_CHANGES_PER_PUSH } from "../src/sync/transport";
import { addCell, battery, command, createWorld, editCell, install, offline, overview, pushRaw, settleAll, shared, stampAt, start, value } from "./testing/devices";
import type { Device, World } from "./testing/devices";

const RUN = "0193e1a0-0000-7000-8000-0000000000f1";
const content = { definition, text: checklistText };
const DAY = 86_400;

let world: World;
let phone: Device;
let tablet: Device;
beforeEach(async () => {
  world = createWorld();
  phone = await world.device("phone");
  tablet = await world.device("tablet");
});

const holdOf = async (device: Device, runId = RUN) => value(await device.repo.listRunHolds(runId))[0];
const standing = async (device: Device) => runStanding(value(await device.repo.listEvents(RUN)), content).kind;
const fileOf = async (device: Device) => JSON.parse(JSON.stringify(value(await device.repo.exportAll()))) as ExportDocument;
const cellsOf = async (device: Device) => foldCells(value(await device.repo.listCellEvents()));
const refusedBy = async (device: Device, file: unknown) => {
  const result = await device.repo.importAll(file);
  return result.ok ? undefined : result.error;
};
const body = (record: unknown, v = 1) => JSON.stringify({ v, value: record });
async function switchTo(device: Device, account: string): Promise<void> {
  device.account = account;
  device.cookie = await world.server.signIn(account);
  expect((await device.sync({ replace: true })).kind).toBe("done");
}
/** Lets this many of a device's calls through, then none. */
async function cutAfter(device: Device, calls: number): Promise<void> {
  let left = calls;
  device.network = (send) => {
    left -= 1;
    return left < 0 ? offline() : send();
  };
  await device.sync();
  device.network = (send) => send();
}

describe("a file that says something this app cannot take in", () => {
  it("is refused when it gives a reason it does not know for a run in part, or a second version of nothing it holds", async () => {
    await start(phone, RUN);
    const event = await battery(phone, RUN);
    const file = await fileOf(phone);
    for (const reason of ["held", "conflicting"]) expect(await refusedBy(tablet, { ...file, partialRuns: [{ runId: RUN, [reason]: [event.id] }] })).toMatchObject({ code: "invalid-import" });
    const second = { kind: "runEvent", id: event.id, hlc: event.hlc, deviceId: "elsewhere", parent: `runRecord:${RUN}`, accounts: ["account-1"], nth: 0, event: { ...event, stepId: "loop" } };
    expect(await refusedBy(tablet, { ...file, secondVersions: [second] })).toBeUndefined();
    const other = await world.device("other");
    for (const doc of [
      { ...file, runEvents: file.runEvents.filter(({ id }) => id !== event.id), secondVersions: [second] },
      { ...file, secondVersions: [{ ...second, event }] },
      { ...file, secondVersions: [{ ...second, event: { ...event, runId: "0193e1a0-0000-7000-8000-0000000000f2" } }] },
    ]) expect(await refusedBy(other, doc)).toMatchObject({ code: "invalid-import", problems: ["secondVersions[0] is not another version of an entry in the file"] });
    expect(value(await other.repo.listEvents(RUN))).toEqual([]);
  });
});

describe("a held change", () => {
  it("whose body is damaged in a file still belongs to its run", async () => {
    await start(phone, RUN);
    const file = await fileOf(phone);
    const change = { kind: "runEvent", id: "x", hlc: stampAt(1, "elsewhere"), deviceId: "elsewhere", deleted: false, body: "{", accounts: ["account-1"], reason: "invalid", heldAt: "2026-12-21T00:00:00.000Z", parent: `runRecord:${RUN}` };
    value(await tablet.repo.importAll({ ...file, held: [change] }));
    expect((await holdOf(tablet))?.held).toEqual(["x"]);
    expect((await fileOf(tablet)).held).toMatchObject([{ body: "{", parent: `runRecord:${RUN}` }]);
    expect(await refusedBy(tablet, { ...file, held: [{ ...change, parent: "elsewhere" }] })).toMatchObject({ code: "invalid-import" });
  });

  it("stands beside another under the same key, on this device and in its files, and one that comes twice is one", async () => {
    await start(phone, RUN);
    const event = await battery(phone, RUN);
    const file = await fileOf(phone);
    const held = (more: number, account: string) => ({ kind: "runEvent", id: "x", hlc: event.hlc, deviceId: "elsewhere", deleted: false, body: body({ ...event, id: "x", more }, 2), accounts: [account], reason: "newer-format", heldAt: "2026-12-21T00:00:00.000Z", parent: `runRecord:${RUN}` });
    for (const changes of [[held(1, "account-1")], [held(2, "account-1")], [held(1, "account-2")]]) value(await tablet.repo.importAll({ ...file, held: changes }));
    const kept = [{ body: held(1, "").body, accounts: ["account-1", "account-2"] }, { body: held(2, "").body, accounts: ["account-1"] }];
    const byBody = async (device: Device) => [...(await overview(device)).held].sort((a, b) => ((a.body ?? "") < (b.body ?? "") ? -1 : 1));
    expect(await byBody(tablet)).toMatchObject(kept);
    const third = await world.device("third");
    value(await third.repo.importAll(await fileOf(tablet)));
    value(await third.repo.importAll(await fileOf(tablet)));
    expect(await byBody(third)).toMatchObject(kept);
  });

  it("dated years ahead is applied once this device's clock is right", async () => {
    world.setSkew(tablet, -11 * 365.25 * DAY);
    const cell = await addCell(phone, "S1");
    await phone.settle();
    await tablet.settle();
    expect((await overview(tablet)).held).toMatchObject([{ reason: "clock-far-ahead" }]);
    world.setSkew(tablet, 0);
    await tablet.settle();
    expect((await overview(tablet)).held).toEqual([]);
    expect(value(await tablet.repo.readCellRecord(cell))?.serial).toBe("S1");
  });

  it("that a file does not name stays held when the file is imported, and what the file's own do is counted", async () => {
    const [mine, theirs] = [await addCell(tablet, "S1"), await addCell(tablet, "S2")];
    await tablet.settle();
    const ahead = stampAt(DAY + 100, "elsewhere");
    const gone = (id: string) => ({ kind: "cellRecord", id, hlc: ahead, deleted: true, body: null });
    await pushRaw(world, "account-1", "elsewhere", [gone(mine)]);
    await tablet.settle();
    expect((await overview(tablet)).held).toHaveLength(1);
    world.wait(200);
    const file = await fileOf(await world.device("other"));
    const change = { ...gone(theirs), deviceId: "elsewhere", accounts: ["account-1"], reason: "clock-ahead", heldAt: "2026-12-21T00:00:00.000Z" };
    expect(value(await tablet.repo.importAll({ ...file, held: [change] }))).toMatchObject({ recordsWritten: 1 });
    expect(value(await tablet.repo.listCellRecords()).filter(({ deleted }) => deleted).map(({ id }) => id)).toEqual([theirs]);
    expect((await overview(tablet)).held).toMatchObject([{ id: mine }]);
    await tablet.settle();
    expect((await overview(tablet)).held).toEqual([]);
  });
});

describe("a deletion that is held", () => {
  it("keeps its run from counting as one that is whole", async () => {
    await start(phone, RUN);
    await settleAll([phone, tablet]);
    await pushRaw(world, "account-1", "elsewhere", [{ kind: "runRecord", id: RUN, hlc: stampAt(DAY + 100, "elsewhere"), deleted: true, body: null }]);
    await tablet.settle();
    expect(await holdOf(tablet)).toMatchObject({ held: [RUN], arriving: false });
    world.wait(200);
    await tablet.settle();
    expect(await holdOf(tablet)).toBeUndefined();
    expect(value(await tablet.repo.readRunRecord(RUN))?.deleted).toBe(true);
  });
});

describe("the version of the cells a screen showed", () => {
  it("is another one when an older change to another field comes, though the record's stamp stays", async () => {
    const cell = await addCell(phone, "S1");
    await settleAll([phone, tablet]);
    await editCell(phone, cell, { doNotUseAfter: "2026-01-01" });
    world.wait(60);
    await editCell(tablet, cell, { notes: "tablet" });
    const seen = async () => {
      const { records, events, held } = value(await tablet.repo.readCells());
      return { updated: records[0]?.updated, revision: cellsRevision(records, events, held) };
    };
    const before = await seen();
    await phone.settle();
    await tablet.settle();
    const after = await seen();
    expect(after.updated).toBe(before.updated);
    expect(after.revision).not.toBe(before.revision);
    const c = value(await tablet.repo.commandContext());
    expect(await tablet.repo.appendCellEvent({ id: c.newId, cellId: cell, hlc: c.hlc, at: c.now, type: "cell.installed", position: "1" }, before.revision)).toEqual({ ok: true, value: "cells-stale" });
  });
});

describe("a change to a cell that is held", () => {
  it("makes the version of the cells another one, so an answer given before it came does not stand", async () => {
    const cell = await addCell(phone, "S1");
    await settleAll([phone, tablet]);
    const revision = async () => {
      const { records, events, held } = value(await tablet.repo.readCells());
      return cellsRevision(records, events, held);
    };
    const before = await revision();
    // Of a reminder it is none of the cells' business.
    const [reminder, hlc] = ["0193e1a0-0000-7000-8000-00000000000b", stampAt(DAY + 100, "elsewhere")];
    await pushRaw(world, "account-1", "elsewhere", [{ kind: "reminder", id: reminder, hlc, deleted: true, body: null }]);
    await tablet.settle();
    expect((await overview(tablet)).held).toHaveLength(1);
    expect(await revision()).toBe(before);
    await pushRaw(world, "account-1", "elsewhere", [{ kind: "cellRecord", id: cell, hlc, deleted: false, body: body({ id: cell, serial: "S1", sensorType: "R22", doNotUseAfter: "2020-01-01", notes: "", deleted: false, updated: hlc }) }]);
    await tablet.settle();
    expect(await revision()).not.toBe(before);
    const c = value(await tablet.repo.commandContext());
    const event = { id: c.newId, cellId: cell, hlc: c.hlc, at: c.now, type: "cell.installed", position: "1" } as const;
    expect(await tablet.repo.appendCellEvent(event, before)).toEqual({ ok: true, value: "cells-stale" });
    expect(await tablet.repo.deleteCell(cell, before)).toEqual({ ok: true, value: "cells-stale" });
    expect(await tablet.repo.appendCellEvent(event, await revision())).toEqual({ ok: true, value: "added" });
  });
});

describe("the version of the cells on a device that starts to sync", () => {
  it("is the same after its records went out under new stamps, so an answer given meanwhile stands", async () => {
    const cell = await addCell(phone, "S1");
    const seen = value(await phone.repo.readCells());
    world.wait(5);
    await phone.settle();
    const now = value(await phone.repo.readCells());
    expect(now.records[0]?.updated).not.toBe(seen.records[0]?.updated);
    expect(value(await phone.repo.deleteCell(cell, cellsRevision(seen.records, seen.events, seen.held)))).toMatchObject({ deleted: true });
  });
});

describe("a push", () => {
  it("never ends between a run's record and what the run's device did under it", async () => {
    await phone.settle();
    for (let count = 1; count < MAX_CHANGES_PER_PUSH; count += 1) await addCell(phone, `S${String(count)}`);
    await start(phone, RUN);
    value(await phone.repo.changeRunHeader(RUN, { unitSerial: "X" }));
    await battery(phone, RUN);
    const pushes: string[][] = [];
    phone.network = (send, request) => {
      if (request.changes.length > 0) pushes.push(request.changes.map(({ kind }) => kind).filter((kind) => kind.startsWith("run")));
      return send();
    };
    await phone.settle();
    expect(pushes[0]).toEqual([]);
    const [first, ...rest] = pushes[1] ?? [];
    expect(first).toBe("runRecord");
    expect(rest.filter((kind) => kind === "runEvent")).toHaveLength(2);
    expect(value(await phone.repo.sync.overview()).waiting).toBe(0);
  });
});

describe("the unit a run is of", () => {
  const record = (unitSerial: string, hlc: string) => ({ id: RUN, header: { diver: "", unitSerial, location: "", buddy: "" }, updated: hlc, deleted: false });

  it("is in doubt while a later version that names another, or that cannot be read, is held", async () => {
    await start(phone, RUN);
    value(await phone.repo.changeRunHeader(RUN, { unitSerial: "A" }));
    await settleAll([phone, tablet]);
    const push = (seconds: number, serial: string, v: number) => pushRaw(world, "account-1", "elsewhere", [{ kind: "runRecord", id: RUN, hlc: stampAt(seconds, "elsewhere"), deleted: false, body: body(record(serial, stampAt(seconds, "elsewhere")), v) }]);
    // Of an earlier version than the serial here, and of one that names the same unit, nothing is to be feared.
    await push(-50, "B", 2);
    await push(DAY + 50, "A", 1);
    await tablet.settle();
    expect((await overview(tablet)).held).toHaveLength(2);
    expect(await holdOf(tablet)).toBeUndefined();
    await push(DAY + 100, "B", 1);
    await tablet.settle();
    expect(await holdOf(tablet)).toMatchObject({ headerless: true });
    world.wait(200);
    await tablet.settle();
    expect(value(await tablet.repo.readRunRecord(RUN))?.header.unitSerial).toBe("B");
    expect(await holdOf(tablet)).toBeUndefined();
    await push(DAY + 300, "B", 2);
    await tablet.settle();
    expect(await holdOf(tablet)).toMatchObject({ headerless: true });
  });

  it("is in doubt whichever came first, a file without the run's record or one that says it is missing, until a record says", async () => {
    await start(tablet, RUN);
    const whole = await fileOf(tablet);
    const without = { ...whole, runRecords: [] };
    const told = { ...without, partialRuns: [{ runId: RUN, headerless: true }] };
    for (const [index, files] of [[without, told], [told, without]].entries()) {
      const device = await world.device(`x${String(index)}`, `account-x${String(index)}`);
      // It syncs, so it gives a run that came without a record an empty one.
      await device.settle();
      for (const file of files) {
        value(await device.repo.importAll(file));
        await device.settle();
      }
      expect(await holdOf(device)).toMatchObject({ headerless: true });
      expect((await fileOf(device)).partialRuns).toMatchObject([{ headerless: true }]);
      // The device the run is from names no unit, and says so.
      value(await device.repo.importAll(whole));
      expect(await holdOf(device)).toBeUndefined();
    }
  });

  it("is not in doubt when a record from an older version of the app says that the run names none", async () => {
    await start(phone, RUN);
    const whole = await fileOf(phone);
    const old = { ...whole, runRecords: whole.runRecords.map((run) => record("", run.updated)) };
    const told = { ...whole, runRecords: [], partialRuns: [{ runId: RUN, headerless: true }] };
    const direct = await world.device("direct", "account-3");
    value(await direct.repo.importAll(told));
    expect(await holdOf(direct)).toMatchObject({ headerless: true });
    value(await direct.repo.importAll(old));
    expect(await holdOf(direct)).toBeUndefined();
    // Nor by a device that gets it by sync, from one that took it over and has changed it since.
    const [from, to] = [await world.device("from", "account-4"), await world.device("to", "account-4")];
    value(await from.repo.importAll(old));
    value(await from.repo.changeRunHeader(RUN, { location: "Reef" }));
    await from.settle();
    value(await to.repo.importAll(told));
    await to.settle();
    expect(await holdOf(to)).toBeUndefined();
    // It was written whole, so a serial that an earlier version names was gone by then, and a later one stands.
    value(await direct.repo.importAll({ ...whole, runRecords: [record("A", stampAt(-100, "elsewhere"))] }));
    expect(value(await direct.repo.readRunRecord(RUN))?.header.unitSerial).toBe("");
    value(await direct.repo.importAll({ ...whole, runRecords: [record("A", stampAt(1, "elsewhere"))] }));
    expect(value(await direct.repo.readRunRecord(RUN))?.header.unitSerial).toBe("A");
  });

  it("goes out before the run's entries, so that a device with an older record is never left with that one", async () => {
    await start(phone, RUN);
    value(await phone.repo.changeRunHeader(RUN, { unitSerial: "Y" }));
    const early = await fileOf(phone);
    value(await phone.repo.changeRunHeader(RUN, { unitSerial: "X" }));
    await battery(phone, RUN);
    // The first sync is cut off after what one push takes.
    for (let count = 0; count < MAX_CHANGES_PER_PUSH; count += 1) await command(phone, RUN, (state, c) => addNote(definition, state, { text: "n" }, c));
    let pushes = 0;
    phone.network = (send, request) => {
      if (request.changes.length > 0) pushes += 1;
      return pushes > 1 ? offline() : send();
    };
    await phone.sync();
    expect(world.server.rows()).toHaveLength(MAX_CHANGES_PER_PUSH);
    value(await tablet.repo.importAll(early));
    await tablet.settle();
    expect(value(await tablet.repo.readRunRecord(RUN))?.header.unitSerial).toBe("X");
    phone.network = (send) => send();
    await settleAll([phone, tablet]);
    expect(await shared(phone)).toEqual(await shared(tablet));
  });

  it("says which entries are still to come when the run takes more than one request, here and in a file", async () => {
    await start(phone, RUN);
    value(await phone.repo.changeRunHeader(RUN, { unitSerial: "Y" }));
    for (let count = 0; count < MAX_CHANGES_PER_PUSH; count += 1) await command(phone, RUN, (state, c) => addNote(definition, state, { text: "n" }, c));
    value(await tablet.repo.importAll(await fileOf(phone)));
    const back = async (device: Device) => {
      await command(device, RUN, (state, c) => resumeRun(definition, state, {}, c));
      await battery(device, RUN);
    };
    // The tablet goes on with the run for Y. The phone puts it down to X, and does something else in it.
    await back(tablet);
    value(await phone.repo.changeRunHeader(RUN, { unitSerial: "X" }));
    await back(phone);
    let pushes = 0;
    phone.network = (send, request) => {
      if (request.changes.length > 0) pushes += 1;
      return pushes > 1 ? offline() : send();
    };
    await phone.sync();
    await tablet.settle();
    expect(value(await tablet.repo.readRunRecord(RUN))?.header.unitSerial).toBe("X");
    // Every entry that came is one it had: only the record says that there is more.
    expect(await standing(tablet)).toBe("clear");
    expect(await holdOf(tablet)).toMatchObject({ arriving: true });
    const third = await world.device("third", "account-3");
    value(await third.repo.importAll(await fileOf(tablet)));
    expect(await holdOf(third)).toMatchObject({ arriving: true });
    phone.network = (send) => send();
    await settleAll([phone, tablet]);
    expect(await holdOf(tablet)).toBeUndefined();
    expect(await standing(tablet)).toBe("conflict");
    expect(await shared(phone)).toEqual(await shared(tablet));
    value(await third.repo.importAll(await fileOf(tablet)));
    expect(await holdOf(third)).toBeUndefined();
  });

  it("does not go to another account by an edit of the run's details while the run is a part there", async () => {
    await start(phone, RUN);
    value(await phone.repo.changeRunHeader(RUN, { unitSerial: "Y" }));
    await settleAll([phone, tablet]);
    // It names the same unit, so nothing here is in doubt and the run goes on.
    const ahead = stampAt(DAY + 100, "elsewhere");
    await pushRaw(world, "account-1", "elsewhere", [{ kind: "runRecord", id: RUN, hlc: ahead, deleted: false, body: body(record("Y", ahead)) }]);
    await tablet.settle();
    await switchTo(tablet, "account-2");
    const partial = [{ kind: "runEvent", reason: "partial" }, { kind: "runRecord", reason: "partial" }];
    expect((await overview(tablet)).unsent).toMatchObject(partial);
    value(await tablet.repo.changeRunHeader(RUN, { unitSerial: "X" }));
    expect(value(await tablet.repo.readRunRecord(RUN))?.header.unitSerial).toBe("X");
    expect((await overview(tablet)).unsent).toMatchObject(partial);
    await tablet.settle();
    expect((await overview(tablet)).unsent).toMatchObject(partial);
    const fresh = await world.device("fresh", "account-2");
    await fresh.settle();
    expect(value(await fresh.repo.readRunRecord(RUN))).toBeUndefined();
  });

  it("keeps a run from another account as a part while that account's version of its record is held", async () => {
    await start(phone, RUN);
    await settleAll([phone, tablet]);
    await pushRaw(world, "account-1", "elsewhere", [{ kind: "runRecord", id: RUN, hlc: stampAt(DAY + 100, "elsewhere"), deleted: false, body: body(record("B", stampAt(DAY + 100, "elsewhere"))) }]);
    await tablet.settle();
    await switchTo(tablet, "account-2");
    expect((await overview(tablet)).unsent).toMatchObject([{ kind: "runEvent", reason: "partial" }, { kind: "runRecord", reason: "partial" }]);
    world.wait(200);
    await tablet.settle();
    expect((await overview(tablet)).unsent).toEqual([]);
    const fresh = await world.device("fresh", "account-2");
    await fresh.settle();
    expect(value(await fresh.repo.readRunRecord(RUN))?.header.unitSerial).toBe("B");
    expect(await holdOf(fresh)).toBeUndefined();
    expect(value(await fresh.repo.listEvents(RUN))).toHaveLength(1);
  });
});

describe("a pull that goes on", () => {
  it("is not ended by word that it ended as it was when an earlier file was made", async () => {
    await start(phone, RUN);
    await battery(phone, RUN);
    await phone.settle();
    world.server.setPage(1);
    await cutAfter(tablet, 2);
    expect((await holdOf(tablet))?.arriving).toBe(true);
    const midway = await fileOf(tablet);
    // Another device of the account takes the file, pulls to the end, and says so in its own.
    value(await phone.repo.importAll(midway));
    await phone.settle();
    const receipt = await fileOf(phone);
    expect(receipt.partialRuns?.[0]?.arrived).toHaveLength(1);
    // Meanwhile more of the run comes to the first one, and not all of it.
    const last = value(await phone.repo.listEvents(RUN)).find(({ type }) => type === "step.completed");
    if (last === undefined) throw new Error("no step");
    const note = (id: string): RunEvent => ({ runId: RUN, id, hlc: stampAt(5, "elsewhere"), at: last.at, type: "note.added", text: id, after: [last.id] });
    const ids = ["0193e1a0-0000-7000-8000-0000000000a1", "0193e1a0-0000-7000-8000-0000000000a2"];
    await pushRaw(world, "account-1", "elsewhere", ids.map((id) => ({ kind: "runEvent", id, hlc: stampAt(5, "elsewhere"), deleted: false, parent: RUN, body: body(note(id)) })));
    for (let calls = 0; calls < 10 && !value(await tablet.repo.listEvents(RUN)).some(({ id }) => id === ids[0]); calls += 1) await cutAfter(tablet, 1);
    expect(value(await tablet.repo.listEvents(RUN)).some(({ id }) => id === ids[1])).toBe(false);
    value(await tablet.repo.importAll(receipt));
    expect((await holdOf(tablet))?.arriving).toBe(true);
    // Its own end ends what every earlier file of it said.
    const third = await world.device("third", "account-3");
    value(await third.repo.importAll(midway));
    await tablet.settle();
    expect(await holdOf(tablet)).toBeUndefined();
    value(await third.repo.importAll(await fileOf(tablet)));
    expect(await holdOf(third)).toBeUndefined();
  });

  it("is not ended by word from a copy of this device, which knew it under the same id", async () => {
    await start(phone, RUN);
    const last = await battery(phone, RUN);
    await phone.settle();
    world.server.setPage(1);
    await cutAfter(tablet, 2);
    const copy = await world.device("copy", "account-1", tablet);
    await fileOf(copy);
    await copy.settle();
    const receipt = await fileOf(copy);
    // The copy's own id for the pull, and the one it had from this device.
    expect(receipt.partialRuns?.[0]?.arrived).toHaveLength(2);
    const ids = ["0193e1a0-0000-7000-8000-0000000000a1", "0193e1a0-0000-7000-8000-0000000000a2"];
    await pushRaw(world, "account-1", "elsewhere", ids.map((id) => ({ kind: "runEvent", id, hlc: stampAt(5, "elsewhere"), deleted: false, parent: RUN, body: body({ runId: RUN, id, hlc: stampAt(5, "elsewhere"), at: last.at, type: "note.added", text: id, after: [last.id] }) })));
    const holds = async (id: string | undefined) => value(await tablet.repo.listEvents(RUN)).some((event) => event.id === id);
    for (let calls = 0; calls < 10 && !(await holds(ids[0])); calls += 1) await cutAfter(tablet, 1);
    expect(await holds(ids[1])).toBe(false);
    value(await tablet.repo.importAll(receipt));
    expect((await holdOf(tablet))?.arriving).toBe(true);
    await tablet.settle();
    expect(await holdOf(tablet)).toBeUndefined();
  });

  it("has a run in part from the page with its record on, before any of its entries is here", async () => {
    await start(phone, RUN);
    await battery(phone, RUN);
    await settleAll([phone, tablet]);
    value(await phone.repo.changeRunHeader(RUN, { unitSerial: "B" }));
    const more = await command(phone, RUN, (state, c) => addNote(definition, state, { text: "n" }, c));
    await phone.settle();
    world.server.setPage(1);
    await cutAfter(tablet, 1);
    expect(value(await tablet.repo.readRunRecord(RUN))?.header.unitSerial).toBe("B");
    expect(value(await tablet.repo.listEvents(RUN)).some(({ id }) => id === more.id)).toBe(false);
    expect((await holdOf(tablet))?.arriving).toBe(true);
    await tablet.settle();
    expect(await holdOf(tablet)).toBeUndefined();
  });

  it("ends every name that its mark had, for a device that knew it by an earlier one", async () => {
    await start(phone, RUN);
    const last = await battery(phone, RUN);
    await phone.settle();
    world.server.setPage(1);
    await cutAfter(tablet, 2);
    const early = await fileOf(tablet);
    const third = await world.device("third", "account-3");
    value(await third.repo.importAll(early));
    expect((await holdOf(third))?.arriving).toBe(true);
    // More of the run comes, and not all: the mark has another name now, and a later file says that one.
    const ids = ["0193e1a0-0000-7000-8000-0000000000a1", "0193e1a0-0000-7000-8000-0000000000a2"];
    await pushRaw(world, "account-1", "elsewhere", ids.map((id) => ({ kind: "runEvent", id, hlc: stampAt(5, "elsewhere"), deleted: false, parent: RUN, body: body({ runId: RUN, id, hlc: stampAt(5, "elsewhere"), at: last.at, type: "note.added", text: id, after: [last.id] }) })));
    const holds = async (id: string | undefined) => value(await tablet.repo.listEvents(RUN)).some((event) => event.id === id);
    for (let calls = 0; calls < 10 && !(await holds(ids[0])); calls += 1) await cutAfter(tablet, 1);
    const late = await fileOf(tablet);
    expect(late.partialRuns?.[0]?.arriving?.[0]?.id).not.toBe(early.partialRuns?.[0]?.arriving?.[0]?.id);
    // The phone has the whole run, and says that the later one is done with.
    value(await phone.repo.importAll(late));
    await phone.settle();
    value(await tablet.repo.importAll(await fileOf(phone)));
    expect(await holdOf(tablet)).toBeUndefined();
    value(await third.repo.importAll(await fileOf(tablet)));
    expect(await holdOf(third)).toBeUndefined();
  });

  it("is not ended by an answer to a call from before the account was left and came back", async () => {
    value(await tablet.repo.sync.beginAccount("account-1", false));
    const early = value(await tablet.repo.sync.nextBatch("account-1"));
    if (early === undefined) throw new Error("no batch");
    for (const account of ["account-2", "account-1"]) value(await tablet.repo.sync.beginAccount(account, true));
    expect(value(await tablet.repo.sync.applyPage(early, { accepted: 0, cursor: 0, more: false, changes: [] }))).toMatchObject({ ended: false });
  });
});

describe("a copy of an installation", () => {
  it("does not stop syncing for good over a deletion that a file brings under a stamp both gave", async () => {
    const cell = await addCell(phone, "S1");
    await phone.settle();
    const copy = await world.device("copy", "account-1", phone);
    await editCell(phone, cell, { notes: "phone" });
    const gone = value(await copy.repo.deleteCell(cell));
    expect(gone.updated).toBe(value(await phone.repo.readCellRecord(cell))?.updated);
    // The server has the edit under that stamp, and takes no deletion under it from this device.
    await phone.settle();
    value(await phone.repo.importAll(await fileOf(copy)));
    await settleAll([phone, tablet, copy]);
    for (const device of [tablet, phone, copy]) expect(value(await device.repo.readCellRecord(cell))).toMatchObject({ deleted: true });
  });

  it("is found by what it wrote to one record under one stamp, when nothing waited here any more", async () => {
    const cell = await addCell(phone, "S1");
    await phone.settle();
    const copy = await world.device("copy", "account-1", phone);
    await editCell(phone, cell, { notes: "phone" });
    await editCell(copy, cell, { notes: "copy" });
    await phone.settle();
    // What the copy had waiting goes with the account it leaves.
    for (const account of ["account-9", "account-1"]) value(await copy.repo.sync.beginAccount(account, true));
    await cutAfter(copy, 1);
    expect(value(await phone.repo.deviceId())).not.toBe(value(await copy.repo.deviceId()));
    await settleAll([phone, copy]);
    expect(await shared(phone)).toEqual(await shared(copy));
  });

  it.each(["serial", "doNotUseAfter"] as const)("is found by that too when it has changed the record again since: its %s", async (field) => {
    const cell = await addCell(phone, "S1");
    await phone.settle();
    const copy = await world.device("copy", "account-1", phone);
    await editCell(phone, cell, { notes: "phone" });
    await editCell(copy, cell, { serial: "copy" });
    expect(value(await copy.repo.readCellRecord(cell))?.updated).toBe(value(await phone.repo.readCellRecord(cell))?.updated);
    await phone.settle();
    world.wait(1);
    await editCell(copy, cell, field === "serial" ? { serial: "again" } : { doNotUseAfter: "2028-01-01" });
    for (const account of ["account-9", "account-1"]) value(await copy.repo.sync.beginAccount(account, true));
    await cutAfter(copy, 1);
    expect(value(await phone.repo.deviceId())).not.toBe(value(await copy.repo.deviceId()));
    await settleAll([phone, copy]);
    expect(await shared(phone)).toEqual(await shared(copy));
  });

  it("is found by what it wrote when another device merged that and sent the record as its own", async () => {
    const cell = await addCell(phone, "S1");
    await phone.settle();
    const copy = await world.device("copy", "account-1", phone);
    await editCell(phone, cell, { notes: "phone" });
    await editCell(copy, cell, { serial: "copy" });
    await tablet.settle();
    value(await tablet.repo.importAll(await fileOf(copy)));
    world.wait(1);
    await editCell(tablet, cell, { doNotUseAfter: "2028-01-01" });
    // The copy's own version never goes out: only the tablet's, which holds what it wrote.
    await tablet.settle();
    const id = value(await phone.repo.deviceId());
    await phone.settle();
    expect(value(await phone.repo.deviceId())).not.toBe(id);
    await settleAll([phone, tablet]);
    expect(await shared(phone)).toEqual(await shared(tablet));
  });

  it("starts no run and records nothing of a cell under the id it shares, by a command made before that was known", async () => {
    const cell = await addCell(phone, "S1");
    await phone.settle();
    const copy = await world.device("copy", "account-1", phone);
    const revision = async () => {
      const { records, events, held } = value(await phone.repo.readCells());
      return cellsRevision(records, events, held);
    };
    await addCell(copy, "S2");
    const contexts = [value(await phone.repo.commandContext()), value(await phone.repo.commandContext())] as const;
    const attempt = async ([one, two]: readonly [CommandContext, CommandContext]) => {
      const started = startRun(definition, null, { runId: RUN, textPack }, one);
      if (!started.ok) throw new Error(started.error.code);
      return [
        value(await phone.repo.startRun([started.value], () => ({ diver: "", unitSerial: "", location: "", buddy: "" }))),
        value(await phone.repo.appendCellEvent({ id: two.newId, cellId: cell, hlc: two.hlc, at: two.now, type: "cell.installed", position: "1" }, await revision())),
      ];
    };
    const id = value(await phone.repo.deviceId());
    await copy.settle();
    await phone.settle();
    expect(value(await phone.repo.deviceId())).not.toBe(id);
    expect(await attempt(contexts)).toEqual(["stale", "stale"]);
    expect(value(await phone.repo.listEvents(RUN))).toEqual([]);
    expect(await attempt([value(await phone.repo.commandContext()), value(await phone.repo.commandContext())])).toEqual(["added", "added"]);
  });

  it("gets word that a pull ended, also when only the other one told a file of it", async () => {
    await start(phone, RUN);
    await battery(phone, RUN);
    await phone.settle();
    world.server.setPage(1);
    await cutAfter(tablet, 2);
    const copy = await world.device("copy", "account-1", tablet);
    const third = await world.device("third", "account-3");
    value(await third.repo.importAll(await fileOf(copy)));
    expect((await holdOf(third))?.arriving).toBe(true);
    await tablet.settle();
    value(await third.repo.importAll(await fileOf(tablet)));
    expect(await holdOf(third)).toBeUndefined();
  });

  it("waits for them also when the record that names them is held", async () => {
    await start(phone, RUN);
    for (let count = 0; count < MAX_CHANGES_PER_PUSH; count += 1) await command(phone, RUN, (state, c) => addNote(definition, state, { text: "n" }, c));
    value(await tablet.repo.importAll(await fileOf(phone)));
    await command(phone, RUN, (state, c) => resumeRun(definition, state, {}, c));
    await battery(phone, RUN);
    // Its clock is two days ahead when it first syncs, and only the first of two requests gets through.
    world.setSkew(phone, 2 * 86_400);
    let pushes = 0;
    phone.network = (send, request) => {
      if (request.changes.length > 0) pushes += 1;
      return pushes > 1 ? offline() : send();
    };
    await phone.sync();
    await tablet.settle();
    expect((await overview(tablet)).held).toMatchObject([{ kind: "runRecord", reason: "clock-ahead" }]);
    // The tablet has every entry that came, and names the same unit. Only the held record says that more is to come.
    expect(await standing(tablet)).toBe("clear");
    expect(await holdOf(tablet)).toMatchObject({ arriving: true });
    const third = await world.device("third", "account-3");
    value(await third.repo.importAll(await fileOf(tablet)));
    expect(await holdOf(third)).toMatchObject({ arriving: true });
    phone.network = (send) => send();
    await settleAll([phone, tablet]);
    expect(await holdOf(tablet)).not.toMatchObject({ arriving: true });
  });

  it("is found when it set a field alone at a time when the other still wrote records whole", async () => {
    const id = "device1";
    const cellId = "0193e1a0-0000-7000-8000-0000000000c7";
    const spare = { id: cellId, serial: "S-1", sensorType: "R22D", notes: "", updated: stampAt(-20, id), deleted: false };
    // One database, copied before either was updated. The first copy was updated, and set a date.
    const first = await world.device("first", "account-3", undefined, { deviceId: id, lastHlc: stampAt(-20, id), cellRecords: [spare] });
    value(await first.repo.saveCellRecord(cellId, { serial: "S-1", sensorType: "R22D", notes: "", doNotUseAfter: "2027-06" }, spare));
    value(await tablet.repo.importAll(await fileOf(first)));
    await tablet.settle();
    // The second went on in the old version, was updated after that, and then changed the notes.
    const second = await world.device("second", "account-1", undefined, { deviceId: id, lastHlc: stampAt(50, id), cellRecords: [spare] });
    value(await second.repo.saveCellRecord(cellId, { serial: "S-1", sensorType: "R22D", notes: "n" }, spare));
    await second.settle();
    expect(value(await second.repo.deviceId())).not.toBe(id);
    await settleAll([second, tablet]);
    expect(await shared(second)).toEqual(await shared(tablet));
  });

  it("is not suspected over what 0.1.0 removed, however many older versions of it come back", async () => {
    const cell = value(phone.repo.newId());
    const id = value(await phone.repo.deviceId());
    const at = (seconds: number) => stampAt(seconds, id);
    const record = (seconds: number, more: object = {}) => ({ id: cell, serial: "S1", sensorType: "R22", notes: "", updated: at(seconds), deleted: false, ...more });
    const older = await world.device("older", "account-1", undefined, { deviceId: id, lastHlc: at(-10), cellRecords: [record(-10)] });
    // Two files it made before it cleared the date, which another device takes and sends one by one.
    const file = { ...(await fileOf(tablet)), version: 1 };
    for (const version of [record(-30, { doNotUseAfter: "2027-01-01" }), record(-20, { doNotUseAfter: "2028-01-01" })]) {
      value(await tablet.repo.importAll({ ...file, cellRecords: [version] }));
      await settleAll([tablet, older]);
      expect(value(await older.repo.deviceId())).toBe(id);
    }
    expect(await shared(older)).toEqual(await shared(tablet));
  });

  it("is not suspected over a unit serial that 0.1.0 cleared", async () => {
    await start(phone, RUN);
    const id = value(await phone.repo.deviceId());
    const runEvents = value(await phone.repo.listEvents(RUN));
    const record = (unitSerial: string, seconds: number) => ({ id: RUN, header: { diver: "", unitSerial, location: "", buddy: "" }, updated: stampAt(seconds, id), deleted: false });
    const older = await world.device("older", "account-1", undefined, { deviceId: id, lastHlc: stampAt(20, id), runEvents, runRecords: [record("", 20)] });
    value(await tablet.repo.importAll({ ...(await fileOf(phone)), runRecords: [record("X", 10)] }));
    await settleAll([tablet, older]);
    expect(value(await older.repo.deviceId())).toBe(id);
  });

  it("is found by a field it added to a record of another device's, after a later edit here", async () => {
    const cell = await addCell(tablet, "S1");
    await tablet.settle();
    await phone.settle();
    const copy = await world.device("copy", "account-1", phone);
    await editCell(phone, cell, { doNotUseAfter: "2028-01-01" });
    await phone.settle();
    world.wait(5);
    await editCell(copy, cell, { notes: "copy" });
    await copy.settle();
    expect(value(await copy.repo.deviceId())).not.toBe(value(await phone.repo.deviceId()));
  });

  it("has nothing more recorded under the id it shares by a command made before that was known", async () => {
    await start(phone, RUN);
    await phone.settle();
    const copy = await world.device("copy", "account-1", phone);
    const c = value(await phone.repo.commandContext());
    const events = value(await phone.repo.listEvents(RUN));
    const state = foldRun(events);
    if (state === null) throw new Error("no run");
    const made = addNote(definition, state, { text: "late" }, c);
    if (!made.ok) throw new Error(made.error.code);
    const cell = await addCell(copy, "S1");
    await copy.settle();
    await phone.settle();
    expect(value(await phone.repo.deviceId())).not.toBe(value(await copy.repo.deviceId()));
    expect(value(await phone.repo.readCellRecord(cell))?.serial).toBe("S1");
    expect(await phone.repo.appendEvent(made.value, { lastHlc: state.lastHlc, eventCount: events.length })).toEqual({ ok: true, value: "stale" });
    expect(value(await phone.repo.listEvents(RUN))).toHaveLength(events.length);
  });

  it("is not suspected by a device that meets its own versions again", async () => {
    const cell = await addCell(phone, "S1");
    await phone.settle();
    await editCell(phone, cell, { notes: "n" });
    await settleAll([phone, tablet]);
    const id = value(await phone.repo.deviceId());
    await editCell(tablet, cell, { serial: "S2" });
    await settleAll([phone, tablet]);
    await switchTo(phone, "account-9");
    await switchTo(phone, "account-1");
    await phone.settle();
    expect(value(await phone.repo.deviceId())).toBe(id);
  });
});

describe("an entry with two versions", () => {
  it("keeps the one stored here from passing for sent when the other comes again", async () => {
    await start(phone, RUN);
    const event = await battery(phone, RUN);
    const twin = { ...event, hlc: stampAt(5, "elsewhere"), values: { volts: { kind: "number", raw: "1.4", unit: "V" } } };
    const pushed = { kind: "runEvent", id: twin.id, hlc: twin.hlc, deleted: false, parent: RUN, body: body(twin) };
    await pushRaw(world, "account-1", "elsewhere", [pushed]);
    await cutAfter(phone, 1);
    // The first sync begins again, so the same version comes a second time.
    for (const account of ["account-9", "account-1"]) value(await phone.repo.sync.beginAccount(account, true));
    await phone.settle();
    expect(world.server.rows().filter((row) => row.id === event.id).map((row) => row.hlc).sort()).toEqual([event.hlc, twin.hlc].sort());
    await tablet.settle();
    expect(await standing(tablet)).toBe(await standing(phone));
    expect((await overview(phone)).seconds).toHaveLength(1);
  });

  it("of a cell goes to another account as the one the cell stands by", async () => {
    const cell = await addCell(phone, "S1");
    const installed = await install(phone, cell, "1");
    await phone.settle();
    const twin = { ...installed, hlc: stampAt(-5, "elsewhere"), position: "2" };
    await pushRaw(world, "account-1", "elsewhere", [{ kind: "cellEvent", id: twin.id, hlc: twin.hlc, deleted: false, parent: cell, body: body(twin) }]);
    await phone.settle();
    expect((await cellsOf(phone))[cell]?.position).toBe("2");
    const file = await fileOf(phone);
    await switchTo(phone, "account-2");
    const fresh = await world.device("fresh", "account-2");
    await fresh.settle();
    expect((await cellsOf(fresh))[cell]?.position).toBe("2");
    // From a file too, on a device that syncs already.
    const third = await world.device("third", "account-3");
    await third.settle();
    value(await third.repo.importAll(file));
    await third.settle();
    const fourth = await world.device("fourth", "account-3");
    await fourth.settle();
    expect((await cellsOf(fourth))[cell]?.position).toBe("2");
  });
});

describe("what a deletion takes", () => {
  it("is told of when no cell comes back in service, and when the deletion was held until later", async () => {
    const [first, second] = [await addCell(phone, "S1"), await addCell(phone, "S2")];
    await settleAll([phone, tablet]);
    value(await phone.repo.deleteCell(first));
    await phone.settle();
    await install(tablet, first, "2");
    await tablet.settle();
    expect((await overview(tablet)).notices).toEqual([{ cellId: first, serial: "S1", returned: [], lost: 1 }]);
    // The server knows of the deletion, and keeps nothing more of the cell. This device cannot apply it yet.
    await pushRaw(world, "account-1", "elsewhere", [{ kind: "cellRecord", id: second, hlc: stampAt(DAY + 100, "elsewhere"), deleted: true, body: null }]);
    await install(tablet, second, "1");
    await tablet.settle();
    expect((await overview(tablet)).held).toHaveLength(1);
    world.wait(200);
    await tablet.settle();
    expect((await overview(tablet)).notices.find(({ cellId }) => cellId === second)).toEqual({ cellId: second, serial: "S2", returned: [], lost: 1 });
  });

  it("is told of when the deletion is applied after this device went on with another account", async () => {
    const cell = await addCell(phone, "S1");
    await settleAll([phone, tablet]);
    await pushRaw(world, "account-1", "elsewhere", [{ kind: "cellRecord", id: cell, hlc: stampAt(DAY + 100, "elsewhere"), deleted: true, body: null }]);
    await install(tablet, cell, "1");
    await tablet.settle();
    expect((await overview(tablet)).held).toHaveLength(1);
    await switchTo(tablet, "account-2");
    world.wait(200);
    await tablet.settle();
    expect((await overview(tablet)).notices).toEqual([{ cellId: cell, serial: "S1", returned: [], lost: 1 }]);
  });

  it("is told of after a return to the account it was in, too", async () => {
    const cell = await addCell(phone, "S1");
    await settleAll([phone, tablet]);
    await pushRaw(world, "account-1", "elsewhere", [{ kind: "cellRecord", id: cell, hlc: stampAt(DAY + 100, "elsewhere"), deleted: true, body: null }]);
    await install(tablet, cell, "1");
    await tablet.settle();
    await switchTo(tablet, "account-2");
    await switchTo(tablet, "account-1");
    world.wait(200);
    await tablet.settle();
    expect((await overview(tablet)).notices).toEqual([{ cellId: cell, serial: "S1", returned: [], lost: 1 }]);
  });
});
