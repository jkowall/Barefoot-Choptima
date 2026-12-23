/** Two and more devices through the real Worker: documentation/sync.md section 11.1. */
import { DELETION_SPARE_BYTES } from "../src/sync/transport";
import * as fc from "fast-check";
import { beforeEach, describe, expect, it } from "vitest";
import { addNote, completeStep, foldRun, reopenStep, resumeRun, runStanding, skipStep } from "../src/engine";
import type { RunEvent } from "../src/engine";
import { foldCells } from "../src/engine/cells/fold";
import { checklistText, definition } from "../src/engine/testing/fixtures";
import { BASE_MS, addCell, as010, battery, command, context, createServer, createWorld, editCell, install, offline, overview, pushRaw, settleAll, shared, stampAt, start, value } from "./testing/devices";
import type { Device, Server, World } from "./testing/devices";

const RUN = "0193e1a0-0000-7000-8000-0000000000f1";
const content = { definition, text: checklistText };

let world: World;
let phone: Device;
let tablet: Device;
beforeEach(async () => {
  world = createWorld();
  phone = await world.device("phone");
  tablet = await world.device("tablet");
});

async function standing(device: Device, runId = RUN) {
  const [hold] = value(await device.repo.listRunHolds()).filter((one) => one.runId === runId);
  return { kind: runStanding(value(await device.repo.listEvents(runId)), content).kind, hold };
}

describe("two devices", () => {
  it("end with the same records, each with what stays on it", async () => {
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "psi", diverName: "Ada", unitSerial: "OC-7", generation: "gen2" })));
    const cell = await addCell(phone, "S1");
    await install(phone, cell, "1");
    await start(phone, RUN);
    await battery(phone, RUN);
    value(await phone.repo.changeRunHeader(RUN, { buddy: "Bo", unitSerial: "OC-7", surfacePressure: "1013" }));
    world.wait(5);
    value(await tablet.repo.changeSettings(() => ({ pressureUnit: "psi", theme: "system", diverName: "Bea" })));

    await phone.settle();
    await tablet.settle();
    await phone.settle();
    // The phone took the newer name, and its copy of it in the record is one more version.
    await tablet.settle();
    expect(await shared(phone)).toEqual(await shared(tablet));
    expect(value(await phone.repo.readSettings())?.diverName).toBe("Bea");
    const settings = value(await tablet.repo.readSettings());
    expect(settings).toMatchObject({ pressureUnit: "psi", theme: "system", diverName: "Bea", unitSerial: "OC-7", generation: "gen2" });
    expect(value(await tablet.repo.readRunRecord(RUN))?.header).toEqual({ diver: "", unitSerial: "OC-7", location: "", buddy: "", surfacePressure: "1013" });
    expect(await standing(tablet)).toEqual({ kind: "clear", hold: undefined });
    // Nothing that stays on a device reached the server.
    expect(JSON.stringify(world.server.rows())).not.toMatch(/Ada|Bea|Bo\\"|deviceOnly/);
    // Everything was sent once, and the next sync of each sends nothing.
    for (const device of [phone, tablet]) {
      const before = device.sent.length;
      await device.settle();
      expect(device.sent.slice(before).flatMap((request) => request.changes)).toEqual([]);
    }
  });

  it("keep both edits of one cell", async () => {
    const cell = await addCell(phone, "S1");
    await settleAll([phone, tablet]);
    await editCell(phone, cell, { doNotUseAfter: "2027-01-01" });
    world.wait(1);
    await editCell(tablet, cell, { notes: "spare" });
    await settleAll([phone, tablet]);
    for (const device of [phone, tablet]) expect(value(await device.repo.readCellRecord(cell))).toMatchObject({ doNotUseAfter: "2027-01-01", notes: "spare" });
  });

  it("show a clash when both went on with one run, and none when one took it over", async () => {
    await start(phone, RUN);
    await settleAll([phone, tablet]);
    await battery(phone, RUN);
    world.wait(1);
    await command(tablet, RUN, (state, c) => resumeRun(definition, state, {}, c));
    await command(tablet, RUN, (state, c) => completeStep(definition, state, { stepId: "pressure", values: { o2: { kind: "number", raw: "200", unit: "bar" } }, cellsByPosition: {} }, c));
    await settleAll([phone, tablet]);
    for (const device of [phone, tablet]) expect((await standing(device)).kind).toBe("conflict");
    // A note needs to have seen nothing.
    const other = "0193e1a0-0000-7000-8000-0000000000f2";
    await start(phone, other);
    await settleAll([phone, tablet]);
    await battery(phone, other);
    await command(tablet, other, (state, c) => addNote(definition, state, { text: "wet" }, c));
    await settleAll([phone, tablet]);
    for (const device of [phone, tablet]) {
      expect(await standing(device, other)).toEqual({ kind: "clear", hold: undefined });
      expect(foldRun(value(await device.repo.listEvents(other)))?.notes).toHaveLength(1);
    }
  });
});

const reminderFields = { title: "Service", interval: { count: 12, unit: "months" }, noticeDays: 30, notes: "" } as const;
async function addReminder(device: Device): Promise<string> {
  const id = value(device.repo.newId());
  value(await device.repo.saveReminder(id, reminderFields));
  return id;
}
describe("pushing", () => {
  it("sends both versions of a record written twice before a push, byte for byte, though a pull replaced it meanwhile", async () => {
    const cell = await addCell(phone, "S1");
    await settleAll([phone, tablet]);
    await editCell(tablet, cell, { notes: "from the tablet" });
    await tablet.settle();
    await editCell(phone, cell, { serial: "S2" });
    const first = value(await phone.repo.readCellRecord(cell));
    await editCell(phone, cell, { serial: "S3" });
    const second = value(await phone.repo.readCellRecord(cell));
    // The page that answers the push merges with the record; what was sent is what each write stored.
    const from = phone.sent.length;
    await phone.settle();
    const bodies = phone.sent.slice(from).flatMap((request) => request.changes.map((change) => change.body));
    expect(bodies).toEqual([JSON.stringify({ v: 1, value: first }), JSON.stringify({ v: 1, value: second })]);
    await settleAll([tablet, phone]);
    expect(value(await tablet.repo.readCellRecord(cell))).toMatchObject({ serial: "S3", notes: "from the tablet" });
  });

  it.each([1, 2, 3, 4, 5, 6])("goes on after the network failed at call %i of a first sync, before or after the server stored it, and sends each record once", async (failing) => {
    const cells = [await addCell(tablet, "T1"), await addCell(tablet, "T2")];
    await tablet.settle();
    await addCell(phone, "P1");
    await start(phone, RUN);
    await battery(phone, RUN);
    world.server.setPage(1);
    for (const answered of [false, true]) {
      let calls = 0;
      phone.network = async (send) => {
        calls += 1;
        if (calls !== failing) return send();
        // Lost on the way there, or on the way back.
        if (answered) await send();
        return offline();
      };
      const result = await phone.sync();
      expect(["done", "offline"]).toContain(result.kind);
    }
    phone.network = (send) => send();
    await phone.settle();
    const pushed = phone.sent.flatMap((request) => request.changes);
    const versions = new Set(pushed.map((change) => `${change.kind}:${change.id}:${change.hlc}`));
    const records = new Set(pushed.map((change) => `${change.kind}:${change.id}`));
    expect(versions.size).toBe(records.size);
    expect(records.size).toBe(world.server.rows().filter((row) => row.device === value2(phone)).length);
    await settleAll([tablet, phone]);
    expect(await shared(phone)).toEqual(await shared(tablet));
    expect(value(await phone.repo.listCellRecords()).map((cell) => cell.id)).toEqual(expect.arrayContaining(cells));
  });

  it("never uses an answer that comes after the call was given up", async () => {
    const cell = await addCell(phone, "S1");
    let late: Promise<Response> | undefined;
    phone.network = (send, request) => {
      if (request.changes.length === 0) return send();
      late = send();
      return new Promise(() => undefined);
    };
    // The stand-in never answers, so the call ends by its own time limit.
    const [result] = await Promise.all([phone.sync({ timeoutMs: 30 }), new Promise((resolve) => setTimeout(resolve, 50))]);
    await late;
    expect(result.kind).toBe("offline");
    expect((await overview(phone)).waiting).toBe(1);
    phone.network = (send) => send();
    await phone.settle();
    expect(world.server.rows().map((row) => row.id)).toEqual([cell]);
  });

  it.each([
    ["not JSON", () => new Response("<html>")],
    ["a page for another batch", () => Response.json({ accepted: 9, cursor: 9, more: false, changes: [] })],
    ["a cursor that goes back", () => Response.json({ accepted: 0, cursor: -1, more: false, changes: [] })],
    ["a page that never moves", () => Response.json({ accepted: 0, cursor: 0, more: true, changes: [] })],
    ["a change without a stamp", () => Response.json({ accepted: 0, cursor: 5, more: false, changes: [{ seq: 1, kind: "settings", id: "settings", deviceId: "d", deleted: false, body: "{}" }] })],
    ["a refusal of an entry that was not sent", () => Response.json({ error: "entry-refused", entry: { kind: "cellRecord", id: "x", hlc: "1" }, reason: "invalid" }, { status: 422 })],
    ["an unknown refusal", () => Response.json({ error: "something" }, { status: 409 })],
  ])("changes nothing on an answer that is %s", async (_name, answer) => {
    await addCell(phone, "S1");
    phone.network = async () => answer();
    expect((await phone.sync()).kind).toBe("server");
    expect(await overview(phone)).toMatchObject({ state: { cursor: 0, step: "pull" }, waiting: 0 });
  });

  it("keeps what is written while a call is on its way, and sends it next", async () => {
    await phone.settle();
    const cell = await addCell(phone, "S1");
    phone.network = async (send, request) => {
      if (request.changes.length > 0) {
        phone.network = (next) => next();
        await editCell(phone, cell, { notes: "meanwhile" });
      }
      return send();
    };
    await phone.settle();
    await tablet.settle();
    expect(value(await tablet.repo.readCellRecord(cell))?.notes).toBe("meanwhile");
  });

  it("lists a record that is too large as not sent, sends what comes after it, and sends a later version that fits", async () => {
    await phone.settle();
    const cell = await addCell(phone, "S1");
    // Characters of three bytes each: under the limit in characters, over it in bytes. Only an import can bring one.
    const file = value(await phone.repo.exportAll());
    const long = { ...file.cellRecords[0], notes: "\u20ac".repeat(30_000), updated: stampAt(100, "elsewhere"), fieldStamps: undefined };
    const imported = await phone.repo.importAll(JSON.parse(JSON.stringify({ ...file, cellRecords: [long] })));
    if (!imported.ok) return expect(imported.error.code).toBe("invalid-import");
    const after = await addCell(phone, "S2");
    await phone.settle();
    expect((await overview(phone)).unsent).toEqual([expect.objectContaining({ kind: "cellRecord", id: cell, reason: "too-large" })]);
    expect(world.server.rows().map((row) => row.id)).toContain(after);
    await editCell(phone, cell, { notes: "short" });
    await phone.settle();
    expect((await overview(phone)).unsent).toEqual([]);
    await tablet.settle();
    expect(value(await tablet.repo.readCellRecord(cell))?.notes).toBe("short");
  });

  it("moves the one entry the server refuses to what is not sent, and sends the rest", async () => {
    await phone.settle();
    const [bad, good] = [await addCell(phone, "S1"), await addCell(phone, "S2")];
    phone.network = async (send, request) => {
      const entry = request.changes.find((change) => change.id === bad);
      if (entry === undefined) return send();
      return Response.json({ error: "entry-refused", entry: { kind: entry.kind, id: entry.id, hlc: entry.hlc }, reason: "invalid" }, { status: 422 });
    };
    await phone.settle();
    expect((await overview(phone)).unsent).toEqual([expect.objectContaining({ id: bad, reason: "invalid" })]);
    expect(world.server.rows().map((row) => row.id)).toEqual([good]);
  });
});

function value2(device: Device): string {
  return device.sent[0]?.deviceId ?? "";
}

describe("a full account", () => {
  const held = () => (world.server.db.raw.prepare("SELECT bytes FROM record_usage").get() as { readonly bytes: number }).bytes;

  it("keeps what is new on its device, still brings what others sent, and goes on once a deletion makes room", async () => {
    const [phone, tablet] = [await world.device("phone"), await world.device("tablet")];
    const large = await addCell(phone, "large");
    await editCell(phone, large, { notes: "n".repeat(20_000) });
    await phone.settle();
    await tablet.settle();
    await addCell(tablet, "from-tablet");
    await tablet.settle();
    world.server.setAccountBytes(held() + 100);

    const kept = await addCell(phone, "kept");
    expect(await phone.sync()).toEqual({ kind: "full" });
    // The other device's cell came, and what is new here waits.
    expect(value(await phone.repo.listCellRecords()).map((cell) => cell.serial).sort()).toEqual(["from-tablet", "kept", "large"]);
    expect((await overview(phone)).waiting).toBeGreaterThan(0);
    expect(world.server.rows().some((row) => row.id === kept)).toBe(false);
    // Nothing changed: it says the same again.
    expect(await phone.sync()).toEqual({ kind: "full" });

    value(await phone.repo.deleteCell(large));
    expect(await phone.sync()).toEqual({ kind: "done" });
    expect((await overview(phone)).waiting).toBe(0);
    await tablet.settle();
    expect(await shared(tablet)).toEqual(await shared(phone));
  });

  it("far past its limit still takes what makes it smaller, and brings what others sent when it takes nothing", async () => {
    const [phone, tablet] = [await world.device("phone"), await world.device("tablet")];
    const large = await addCell(phone, "large");
    await editCell(phone, large, { notes: "n".repeat(20_000) });
    await phone.settle();
    await addCell(tablet, "from-tablet");
    await tablet.settle();
    world.server.setAccountBytes(held() - DELETION_SPARE_BYTES - 1);

    // A deletion of what the server never had makes nothing smaller there.
    value(await phone.repo.deleteCell(await addCell(phone, "never sent")));
    expect(await phone.sync()).toEqual({ kind: "full" });
    expect(value(await phone.repo.listCellRecords()).map((cell) => cell.serial)).toContain("from-tablet");

    value(await phone.repo.deleteCell(large));
    await phone.sync();
    expect(world.server.rows().filter((row) => row.id === large).map((row) => row.deleted)).toEqual([1]);
  });

  it.each([5, 60])("far past its limit still takes a deletion that makes room when it waits behind %i that do not", async (useless) => {
    const phone = await world.device("phone");
    const large = await addCell(phone, "large");
    await editCell(phone, large, { notes: "n".repeat(1_000) });
    await phone.settle();
    for (let n = 0; n < useless; n += 1) value(await phone.repo.deleteCell(await addCell(phone, `never sent ${String(n)}`)));
    value(await phone.repo.deleteCell(large));
    world.server.setAccountBytes(held() - DELETION_SPARE_BYTES - 1);
    // All in one push would make the account larger. One at a time, each sync goes on where the last one stopped.
    for (let n = 0; n < 5; n += 1) {
      const before = phone.sent.length;
      expect(await phone.sync()).toEqual({ kind: "full" });
      expect(phone.sent.length - before).toBeLessThan(45);
    }
    expect(world.server.rows().filter((row) => row.id === large).map((row) => row.deleted)).toEqual([1]);
  });

  it("is not called full when another device's deletion took away all that waited", async () => {
    const [phone, tablet] = [await world.device("phone"), await world.device("tablet")];
    const cell = await addCell(phone, "S1");
    await phone.settle();
    await tablet.settle();
    value(await tablet.repo.deleteCell(cell));
    await tablet.settle();
    await editCell(phone, cell, { notes: "too late" });
    world.server.setAccountBytes(1);
    expect(await phone.sync()).toEqual({ kind: "done" });
    expect((await overview(phone)).waiting).toBe(0);
  });
});

describe("the account", () => {
  it("another tab signs in to another account between the look at the session and the call: nothing is stored, returned, or lost", async () => {
    const other = await world.device("other", "account-2");
    await addCell(other, "theirs");
    await other.settle();
    await phone.settle();
    const cell = await addCell(phone, "mine");
    const before = await overview(phone);
    const mine = phone.cookie;
    const rows = world.server.rows();
    phone.cookie = other.cookie;
    // A push, then an empty pull.
    expect((await phone.sync()).kind).toBe("account-changed");
    expect(await overview(phone)).toEqual(before);
    expect((await tablet.sync()).kind).toBe("done");
    tablet.cookie = other.cookie;
    expect((await tablet.sync()).kind).toBe("account-changed");
    expect(world.server.rows()).toEqual(rows);
    expect(value(await tablet.repo.listCellRecords())).toEqual([]);
    // The same calls go through once the first account is back.
    phone.cookie = mine;
    await phone.settle();
    expect(world.server.rows().map((row) => row.id)).toContain(cell);
  });

  it("asks before it adds this device's records to another account, and then sends that account everything it lacks", async () => {
    const cell = await addCell(phone, "S1");
    await phone.settle();
    const waiting = await addCell(phone, "S2");
    phone.account = "account-2";
    phone.cookie = await world.server.signIn("account-2");
    expect((await phone.sync()).kind).toBe("other-account");
    expect((await overview(phone)).waiting).toBe(1);
    expect((await phone.sync({ replace: true })).kind).toBe("done");
    const second = await world.device("second", "account-2");
    await second.settle();
    expect(value(await second.repo.listCellRecords()).map((record) => record.id).sort()).toEqual([cell, waiting].sort());
  });

  it("a return to an earlier account sends none of its events again", async () => {
    await start(phone, RUN);
    await battery(phone, RUN);
    await phone.settle();
    const signIn = async (account: string) => {
      phone.account = account;
      phone.cookie = await world.server.signIn(account);
      expect((await phone.sync({ replace: true })).kind).toBe("done");
    };
    await signIn("account-2");
    const from = phone.sent.length;
    await signIn("account-1");
    expect(phone.sent.slice(from).flatMap((request) => request.changes).filter((change) => change.kind === "runEvent")).toEqual([]);
  });

  it("leaves an account only from the state the diver's answer was said of, not after a move away and back", async () => {
    await phone.settle();
    const said = (await overview(phone)).state;
    if (said === undefined) throw new Error("no state");
    for (const account of ["account-2", "account-1"]) value(await phone.repo.sync.beginAccount(account, true));
    expect(value(await phone.repo.sync.beginAccount("account-2", said))).toBe("other-account");
    const now = (await overview(phone)).state;
    expect(now?.accountId).toBe("account-1");
    expect(value(await phone.repo.sync.beginAccount("account-2", now ?? false))).toBe("started");
  });

  it("drops an answer when this device came to sync with another account meanwhile", async () => {
    await phone.settle();
    await addCell(phone, "S1");
    phone.network = async (send) => {
      const answer = await send();
      value(await phone.repo.sync.beginAccount("account-2", true));
      return answer;
    };
    expect((await phone.sync()).kind).toBe("account-changed");
    expect(await overview(phone)).toMatchObject({ state: { accountId: "account-2", cursor: 0, step: "pull" } });
  });

  it("stops when signed out, and goes on after the next sign-in", async () => {
    await phone.settle();
    await addCell(phone, "S1");
    const cookie = phone.cookie;
    phone.cookie = "";
    expect((await phone.sync()).kind).toBe("signed-out");
    expect((await overview(phone)).waiting).toBe(1);
    phone.cookie = cookie;
    await phone.settle();
    expect(world.server.rows()).toHaveLength(1);
  });
});

describe("a server that starts again empty", () => {
  /** Points a device at the new server, signed in there to the account it was given. */
  async function moveTo(server: Server, device: Device, account: string): Promise<void> {
    const cookie = await server.signIn(account);
    device.account = account;
    device.cookie = cookie;
    device.network = async (_send, request) => server.fetch(cookie, "/api/sync", { method: "POST", headers: { "x-choptima-account": account }, body: JSON.stringify(request) });
  }

  it("gets everything back from the devices, deletions included, once each adds its records to the new account", async () => {
    const [kept, gone] = [await addCell(phone, "S1"), await addCell(phone, "S2")];
    await install(phone, kept, "1");
    await start(phone, RUN);
    await battery(phone, RUN);
    await settleAll([phone, tablet]);
    // The tablet has not heard of these two when the server changes.
    value(await phone.repo.deleteCell(gone));
    await phone.settle();
    world.wait(1);
    await editCell(tablet, kept, { notes: "spare" });

    const fresh = createServer();
    // The session from the old server is none here, so the devices stop and keep what they hold.
    const before = await shared(tablet);
    tablet.network = async (_send, request) => fresh.fetch(tablet.cookie, "/api/sync", { method: "POST", headers: { "x-choptima-account": tablet.account }, body: JSON.stringify(request) });
    expect((await tablet.sync()).kind).toBe("signed-out");
    expect(await shared(tablet)).toEqual(before);

    for (const device of [phone, tablet]) {
      await moveTo(fresh, device, "account-new");
      expect(await device.sync()).toEqual({ kind: "other-account" });
      expect(await device.sync({ replace: true })).toEqual({ kind: "done" });
    }
    await settleAll([phone, tablet]);
    expect(await shared(phone)).toEqual(await shared(tablet));
    for (const device of [phone, tablet]) {
      expect(value(await device.repo.readCellRecord(kept))).toMatchObject({ serial: "S1", notes: "spare" });
      expect(value(await device.repo.readCellRecord(gone))).toMatchObject({ deleted: true, serial: "" });
      expect((await standing(device)).kind).toBe("clear");
      expect(value(await device.repo.listEvents(RUN))).toHaveLength(2);
    }
    // A device that never synced before gets all of it from the new server.
    const laptop = await world.device("laptop");
    await moveTo(fresh, laptop, "account-new");
    await laptop.settle();
    await phone.settle();
    expect(await shared(laptop)).toEqual(await shared(phone));
  });

  it("would miss what was sent before if the accounts were copied without their records", async () => {
    // Why the new database starts empty, or with all of the old one, and never with the accounts alone.
    await addCell(phone, "S1");
    await phone.settle();
    const fresh = createServer();
    await moveTo(fresh, phone, phone.account);
    await phone.settle();
    expect(fresh.rows()).toEqual([]);
  });
});

describe("imports", () => {
  it("sends one version of its own for a record an import changed, and nothing for the same file again", async () => {
    const cell = await addCell(phone, "S1");
    const file = JSON.parse(JSON.stringify(value(await phone.repo.exportAll()))) as unknown;
    await settleAll([phone, tablet]);
    world.wait(10);
    await editCell(tablet, cell, { notes: "newer" });
    await settleAll([tablet, phone]);
    const other = await world.device("other");
    await editCell(other, await addCell(other, "S9"), { notes: "n" });
    const theirs = JSON.parse(JSON.stringify(value(await other.repo.exportAll()))) as unknown;

    for (const device of [phone, tablet]) {
      const from = device.sent.length;
      const report = value(await device.repo.importAll(file));
      expect(report.recordsWritten).toBe(0);
      value(await device.repo.importAll(theirs));
      value(await device.repo.importAll(theirs));
      await device.settle();
      const records = device.sent.slice(from).flatMap((request) => request.changes);
      expect(records.length).toBeLessThanOrEqual(1);
    }
    const keys = world.server.rows().map((row) => `${row.kind}:${row.id}:${row.hlc}`);
    expect(new Set(keys).size).toBe(keys.length);
    await settleAll([phone, tablet]);
    expect(await shared(phone)).toEqual(await shared(tablet));
    expect(value(await phone.repo.readCellRecord(cell))?.notes).toBe("newer");
  });

  it("forwards restored events once, under the stamps they have, and a deletion under one of its own", async () => {
    const old = await world.device("old");
    await start(old, RUN);
    const event = await battery(old, RUN);
    const gone = await addCell(old, "S1");
    value(await old.repo.deleteCell(gone));
    const file = JSON.parse(JSON.stringify(value(await old.repo.exportAll()))) as unknown;
    await settleAll([phone, tablet]);
    value(await phone.repo.importAll(file));
    await phone.settle();
    await tablet.settle();
    const from = tablet.sent.length;
    value(await tablet.repo.importAll(file));
    await tablet.settle();
    expect(tablet.sent.slice(from).flatMap((request) => request.changes)).toEqual([]);
    const rows = world.server.rows();
    expect(rows.filter((row) => row.id === event.id).map((row) => row.hlc)).toEqual([event.hlc]);
    expect(rows.filter((row) => row.id === gone)).toHaveLength(1);
    expect(await shared(phone)).toEqual(await shared(tablet));
  });
});

describe("a deletion", () => {
  it("made on two devices ends as the later one on every device, also when the first sync finds the earlier", async () => {
    const cell = await addCell(phone, "S1");
    value(await tablet.repo.importAll(JSON.parse(JSON.stringify(value(await phone.repo.exportAll())))));
    value(await tablet.repo.deleteCell(cell));
    world.wait(1);
    const later = value(await phone.repo.deleteCell(cell));
    await tablet.settle();
    await settleAll([phone, tablet]);
    for (const device of [phone, tablet]) expect(value(await device.repo.listCellRecords())).toMatchObject([{ id: cell, deleted: true }]);
    // The first sync sends a deletion under a stamp of its own, as it sends every record.
    const [ends] = [value(await phone.repo.listCellRecords())[0]?.updated ?? ""];
    expect(value(await tablet.repo.listCellRecords())[0]?.updated).toBe(ends);
    expect(ends >= later.updated).toBe(true);
    const sent = phone.sent.length;
    await phone.settle();
    expect(phone.sent.slice(sent).flatMap((request) => request.changes)).toEqual([]);
  });

  it("of a run, a cell, and a reminder reaches the other device and the server, whatever the other device did meanwhile", async () => {
    await start(phone, RUN);
    await battery(phone, RUN);
    const [cell, reminder] = [await addCell(phone, "S1"), await addReminder(phone)];
    await install(phone, cell, "1");
    await settleAll([phone, tablet]);
    value(await phone.repo.deleteRun(RUN));
    value(await phone.repo.deleteCell(cell));
    value(await phone.repo.deleteReminder(reminder));
    // Later by the clock, on a device that has not heard of it.
    world.wait(100);
    await command(tablet, RUN, (state, c) => resumeRun(definition, state, {}, c));
    await editCell(tablet, cell, { notes: "still here" });
    value(await tablet.repo.saveReminder(reminder, { ...reminderFields, notes: "still here" }, value(await tablet.repo.listReminders())[0]));
    await phone.settle();
    await tablet.settle();
    await phone.settle();
    for (const device of [phone, tablet]) {
      expect(await shared(device)).toMatchObject({ runEvents: [], cellEvents: [], cellRecords: [{ id: cell, deleted: true }], reminders: [{ id: reminder, deleted: true }] });
      expect(await overview(device)).toMatchObject({ waiting: 0, held: [], unsent: [] });
    }
    // Nothing of them is left on the server but the deletions.
    expect(world.server.rows().map(({ kind, deleted, body }) => [kind, deleted, body]).sort()).toEqual([["cellRecord", 1, null], ["reminder", 1, null], ["runRecord", 1, null]]);
  });

  it("of a cell notes on the other device which cell is back in service", async () => {
    const [first, second] = [await addCell(phone, "S1"), await addCell(phone, "S2")];
    await install(phone, first, "1");
    await settleAll([phone, tablet]);
    world.wait(1);
    await install(phone, second, "1");
    await settleAll([phone, tablet]);
    world.wait(1);
    await install(tablet, second, "2");
    value(await phone.repo.deleteCell(second));
    await phone.settle();
    await tablet.settle();
    expect((await overview(tablet)).notices).toEqual([{ cellId: second, serial: "S2", returned: [{ cellId: first, position: "1" }], lost: 1 }]);
    expect((await overview(phone)).notices).toEqual([]);
    value(await tablet.repo.sync.dismissCellNotice(second));
    expect((await overview(tablet)).notices).toEqual([]);
  });
});

describe("a deletion's notice", () => {
  /** Two cells that took position 1 in turn, on both devices. The first is out of service. */
  async function twoInTurn(): Promise<readonly [string, string]> {
    const cells = [await addCell(phone, "A"), await addCell(phone, "B")] as const;
    for (const cell of cells) {
      await install(phone, cell, "1");
      world.wait(1);
    }
    await settleAll([phone, tablet]);
    return cells;
  }

  it("comes too when the deletion was held first", async () => {
    const [a, b] = await twoInTurn();
    const ahead = stampAt(2 * 86_400, "elsewhere");
    await pushRaw(world, "account-1", "elsewhere", [{ kind: "cellRecord", id: b, hlc: ahead, deleted: true, body: null }]);
    await tablet.settle();
    expect((await overview(tablet)).notices).toEqual([]);
    value(await tablet.repo.sync.retryHeld(true));
    expect((await overview(tablet)).notices).toEqual([{ cellId: b, serial: "B", returned: [{ cellId: a, position: "1" }], lost: 0 }]);
  });

  it("counts what only this device had, also when the deletion comes pages after what it sent was taken", async () => {
    const [a, b] = await twoInTurn();
    for (const serial of ["C", "D", "E"]) await addCell(phone, serial);
    value(await phone.repo.deleteCell(b));
    await phone.settle();
    // The server keeps none of this, and does not say so.
    await install(tablet, b, "2");
    world.wait(1);
    await install(tablet, b, "1");
    world.server.setPage(1);
    await tablet.settle();
    expect((await overview(tablet)).notices).toEqual([{ cellId: b, serial: "B", returned: [{ cellId: a, position: "1" }], lost: 2 }]);
    expect((await overview(tablet)).state).not.toHaveProperty("sentCells");
  });

  it("names no cell that the same page deletes or takes out again", async () => {
    const [a, b] = await twoInTurn();
    value(await phone.repo.deleteCell(b));
    value(await phone.repo.deleteCell(a));
    await settleAll([phone, tablet]);
    expect((await overview(tablet)).notices).toEqual([]);
    const [c, d] = await twoInTurn();
    value(await phone.repo.deleteCell(d));
    await install(phone, await addCell(phone, "E"), "1");
    await settleAll([phone, tablet]);
    expect(c).not.toBe(d);
    expect((await overview(tablet)).notices).toEqual([]);
  });
});

describe("what cannot be applied", () => {
  const cellId = "0193e1a0-0000-7000-8000-00000000000a";
  const cell = (hlc: string, more: Record<string, unknown> = {}) => ({ id: cellId, serial: "S1", sensorType: "R22", notes: "", deleted: false, updated: hlc, ...more });
  const change = (record: unknown, hlc: string, v = 1) => ({ kind: "cellRecord", id: cellId, hlc, deleted: false, body: JSON.stringify({ v, value: record }) });

  it("is held with its reason and applied when it can be", async () => {
    const DAY = 86_400;
    const [ahead, far] = [stampAt(DAY + 100, "elsewhere"), stampAt(11 * 366 * DAY, "elsewhere")];
    const now = stampAt(0, "elsewhere");
    await pushRaw(world, "account-1", "elsewhere", [
      change(cell(ahead), ahead),
      change(cell(far), far),
      change(cell(now), now, 2),
      { ...change(cell(stampAt(1, "elsewhere")), stampAt(1, "elsewhere")), body: "not json" },
      change(cell(stampAt(3, "elsewhere")), stampAt(2, "elsewhere")),
    ]);
    // A kind of a newer build, which this server would refuse, put there by hand.
    world.server.db.raw.prepare("INSERT INTO record_versions (user_id, kind, record_id, hlc, device_id, deleted, body, received_at) VALUES ('account-1', 'cylinder', 'x', ?, 'elsewhere', 0, '{}', 0)").run(now);
    await phone.settle();
    const reasons = async () => (await overview(phone)).held.map((held) => held.reason).sort();
    expect(await reasons()).toEqual(["clock-ahead", "clock-far-ahead", "invalid", "invalid", "newer-format", "unknown-kind"]);
    expect(value(await phone.repo.listCellRecords())).toEqual([]);
    // Pulled again, nothing is held twice.
    value(await phone.repo.sync.beginAccount("account-9", true));
    value(await phone.repo.sync.beginAccount("account-1", true));
    await phone.settle();
    expect(await reasons()).toHaveLength(6);
    // The clock moves on: applied by itself.
    world.wait(200);
    await phone.settle();
    expect(await reasons()).toEqual(["clock-far-ahead", "invalid", "invalid", "newer-format", "unknown-kind"]);
    expect(value(await phone.repo.listCellRecords())).toMatchObject([{ serial: "S1" }]);
    // The deletion of its cell clears what was held for it, and only the kind with no parent stays.
    value(await phone.repo.deleteCell(cellId));
    expect(await reasons()).toEqual(["unknown-kind"]);
    // Nothing of it is held again by a replay.
    value(await phone.repo.sync.beginAccount("account-9", true));
    value(await phone.repo.sync.beginAccount("account-1", true));
    await phone.settle();
    expect(await reasons()).toEqual(["unknown-kind"]);
  });

  it("is applied at once when the diver accepts a clock that is ahead, and this device's clock follows", async () => {
    const ahead = stampAt(2 * 86_400, "elsewhere");
    await pushRaw(world, "account-1", "elsewhere", [change(cell(ahead), ahead)]);
    await phone.settle();
    expect(value(await phone.repo.sync.retryHeld())).toBe(0);
    expect(value(await phone.repo.sync.retryHeld(true))).toBe(1);
    expect(value(await phone.repo.listCellRecords())).toHaveLength(1);
    expect(value(await phone.repo.nextStamp()) > ahead).toBe(true);
  });

  it("keeps a run unresolved while an entry of it is held, whatever its other entries show, and takes only a note or an end", async () => {
    await start(phone, RUN);
    await settleAll([phone, tablet]);
    const held: RunEvent = { ...(await battery(tablet, RUN).catch(() => command(tablet, RUN, (state, c) => resumeRun(definition, state, {}, c)))) };
    await pushRaw(world, "account-1", "elsewhere", [{ kind: "runEvent", id: held.id, hlc: held.hlc, deleted: false, parent: RUN, body: JSON.stringify({ v: 2, value: held }) }]);
    await phone.settle();
    expect(await standing(phone)).toEqual({ kind: "clear", hold: { runId: RUN, held: [held.id], arriving: false, uncovered: [], headerless: false } });
    const events = value(await phone.repo.listEvents(RUN));
    const revision = { lastHlc: events[0]?.hlc ?? "", eventCount: events.length };
    const state = foldRun(events);
    if (state === null) throw new Error("run");
    const work = skipStep(definition, state, { stepId: "loop", reason: "Not fitted here" }, await context(phone));
    if (!work.ok) throw new Error(work.error.code);
    expect(value(await phone.repo.appendEvent(work.value, revision))).toBe("stale");
    expect(value(await phone.repo.changeRunHeader(RUN, { buddy: "Bo" }))).toBe("unresolved");
    const note = addNote(definition, state, { text: "n" }, await context(phone));
    if (!note.ok) throw new Error(note.error.code);
    expect(value(await phone.repo.appendEvent(note.value, revision))).toBe("added");
    // The real entry arrives from the device that made it, and the hold on the run stays only for the other one.
    await tablet.settle();
    await phone.settle();
    expect((await standing(phone)).hold?.held).toEqual([held.id]);
  });

  it("does not keep an entry of this device from being sent when the server holds another it cannot apply under its id", async () => {
    await start(tablet, RUN);
    const event = await battery(tablet, RUN);
    await pushRaw(world, "account-1", "elsewhere", [{ kind: "runEvent", id: event.id, hlc: stampAt(1, "elsewhere"), deleted: false, parent: RUN, body: JSON.stringify({ v: 2, value: event }) }]);
    await tablet.settle();
    expect((await overview(tablet)).held).toHaveLength(1);
    expect(world.server.rows().filter((row) => row.id === event.id)).toHaveLength(2);
    // One applied later is known to be there, and is not sent again.
    const ahead = { ...event, id: value(tablet.repo.newId()), hlc: stampAt(2 * 86_400, "elsewhere") };
    await pushRaw(world, "account-1", "elsewhere", [{ kind: "runEvent", id: ahead.id, hlc: ahead.hlc, deleted: false, parent: RUN, body: JSON.stringify({ v: 1, value: ahead }) }]);
    await tablet.settle();
    expect(value(await tablet.repo.sync.retryHeld(true))).toBe(1);
    value(await tablet.repo.sync.beginAccount("account-9", true));
    const from = tablet.sent.length;
    expect((await tablet.sync({ replace: true })).kind).toBe("done");
    expect(tablet.sent.slice(from).flatMap((request) => request.changes).filter(({ kind }) => kind === "runEvent")).toEqual([]);
  });

  it("keeps two versions of one event, and every device reads the run as a clash", async () => {
    await start(phone, RUN);
    const event = await battery(phone, RUN);
    const twin = { ...event, values: { volts: { kind: "number", raw: "1.4", unit: "V" } } };
    await pushRaw(world, "account-1", "elsewhere", [{ kind: "runEvent", id: twin.id, hlc: twin.hlc, deleted: false, parent: RUN, body: JSON.stringify({ v: 1, value: twin }) }]);
    await settleAll([phone, tablet]);
    await settleAll([phone, tablet]);
    const states = await Promise.all([phone, tablet].map(async (device) => foldRun(value(await device.repo.listEvents(RUN)))));
    expect(states[0]).toEqual(states[1]);
    expect(states[0]?.anomalies).toEqual([{ eventId: event.id, reason: "conflicting-id" }]);
    for (const device of [phone, tablet]) expect((await overview(device)).seconds).toHaveLength(1);
    // Even two versions of a note, which no step rests on.
    const other = "0193e1a0-0000-7000-8000-0000000000f2";
    await start(phone, other);
    const note = await command(phone, other, (state, c) => addNote(definition, state, { text: "n" }, c));
    await pushRaw(world, "account-1", "elsewhere", [{ kind: "runEvent", id: note.id, hlc: note.hlc, deleted: false, parent: other, body: JSON.stringify({ v: 1, value: { ...note, text: "m" } }) }]);
    await settleAll([phone, tablet]);
    for (const device of [phone, tablet]) expect((await standing(device, other)).kind).not.toBe("clear");
    value(await phone.repo.deleteRun(RUN));
    value(await phone.repo.deleteRun(other));
    expect((await overview(phone)).seconds).toEqual([]);
  });
});

describe("a run whose record has not come", () => {
  const header = { diver: "", unitSerial: "OC-7", location: "", buddy: "" };
  const eventsOf = async (device: Device) => value(await device.repo.listEvents(RUN)).map((event) => ({ kind: "runEvent", id: event.id, hlc: event.hlc, deleted: false, parent: RUN, body: JSON.stringify({ v: 1, value: event }) }));
  const recordAt = (hlc: string, v = 1, unitSerial = header.unitSerial) => ({ kind: "runRecord", id: RUN, hlc, deleted: false, body: JSON.stringify({ v, value: { id: RUN, header: { ...header, unitSerial }, updated: hlc, deleted: false } }) });

  it("is unresolved until it comes, on this device and wherever its file goes, since it can be another unit's", async () => {
    await start(tablet, RUN);
    await battery(tablet, RUN);
    await pushRaw(world, "account-1", "elsewhere", await eventsOf(tablet));
    await phone.settle();
    expect((await standing(phone)).hold).toMatchObject({ headerless: true, arriving: false, held: [] });
    const third = await world.device("third", "account-3");
    value(await third.repo.importAll(JSON.parse(JSON.stringify(value(await phone.repo.exportAll())))));
    expect((await standing(third)).hold).toMatchObject({ headerless: true });
    // One this app cannot read does not say it either.
    await pushRaw(world, "account-1", "elsewhere", [recordAt(stampAt(3, "elsewhere"), 2)]);
    await phone.settle();
    expect((await standing(phone)).hold).toMatchObject({ headerless: true, held: [] });
    await pushRaw(world, "account-1", "elsewhere", [recordAt(stampAt(2, "elsewhere"), 1, "")]);
    await phone.settle();
    // One that names no unit, and is older than the one that cannot be read, settles nothing.
    expect((await standing(phone)).hold).toMatchObject({ headerless: true });
    await pushRaw(world, "account-1", "elsewhere", [recordAt(stampAt(5, "elsewhere"))]);
    await phone.settle();
    expect(await standing(phone)).toEqual({ kind: "clear", hold: undefined });
    value(await third.repo.importAll(JSON.parse(JSON.stringify(value(await phone.repo.exportAll())))));
    expect(await standing(third)).toEqual({ kind: "clear", hold: undefined });
  });

  it("of one that never had a record is sent an empty one, so no other device waits for it", async () => {
    await start(tablet, RUN);
    const file = { ...value(await tablet.repo.exportAll()), runRecords: [] };
    value(await phone.repo.importAll(file));
    await phone.settle();
    const other = await world.device("other");
    await other.settle();
    expect(await standing(other)).toEqual({ kind: "clear", hold: undefined });
    // In an import after the first sync too, and what a file says of the unit later still counts.
    const second = "0193e1a0-0000-7000-8000-0000000000f3";
    await start(tablet, second);
    value(await phone.repo.importAll({ ...value(await tablet.repo.exportAll()), runRecords: [] }));
    await settleAll([phone, other]);
    expect((await standing(other, second)).hold).toBeUndefined();
    const stamp = value(await tablet.repo.listEvents(RUN))[0]?.hlc ?? "";
    value(await phone.repo.importAll({ ...file, runRecords: [{ id: RUN, header, updated: stamp, deleted: false }] }));
    expect(value(await phone.repo.readRunRecord(RUN))?.header.unitSerial).toBe("OC-7");
  });
});

describe("two installations with one device id", () => {
  it("get all of each other's work, take different ids, and clash where they went on with one run apart", async () => {
    await start(phone, RUN);
    const cell = await addCell(phone, "S1");
    await phone.settle();
    const copy = await world.device("copy", "account-1", phone);
    const id = value(await phone.repo.deviceId());
    expect(value(await copy.repo.deviceId())).toBe(id);
    await battery(phone, RUN);
    world.wait(1);
    await command(copy, RUN, (state, c) => skipStep(definition, state, { stepId: "loop", reason: "Not fitted here" }, c));
    await addCell(copy, "S2");
    await settleAll([phone, copy]);
    await settleAll([phone, copy]);
    const ids = [value(await phone.repo.deviceId()), value(await copy.repo.deviceId())];
    expect(new Set(ids).size).toBe(2);
    expect(await shared(phone)).toEqual(await shared(copy));
    for (const device of [phone, copy]) expect((await standing(device)).kind).toBe("conflict");
    expect(value(await phone.repo.listCellRecords()).map((record) => record.serial).sort()).toEqual(["S1", "S2"]);
    expect(value(await phone.repo.readCellRecord(cell))).toBeDefined();
  });

  it.each([1, 100])("settle one stamp that both gave to a record, whichever changed it again, in pages of %i", async (page) => {
    const cell = await addCell(phone, "S1");
    await phone.settle();
    world.server.setPage(page);
    const copy = await world.device("copy", "account-1", phone);
    // The same clock and the same last stamp: both edits get one stamp.
    await editCell(phone, cell, { notes: "phone" });
    await editCell(copy, cell, { doNotUseAfter: "2027-01-01" });
    expect(value(await phone.repo.readCellRecord(cell))?.updated).toBe(value(await copy.repo.readCellRecord(cell))?.updated);
    await addCell(phone, "S3");
    world.wait(1);
    await editCell(copy, cell, { serial: "S2" });
    await settleAll([phone, copy]);
    await settleAll([phone, copy]);
    expect(value(await phone.repo.deviceId())).not.toBe(value(await copy.repo.deviceId()));
    for (const device of [phone, copy]) expect(value(await device.repo.readCellRecord(cell))).toMatchObject({ notes: "phone", doNotUseAfter: "2027-01-01", serial: "S2" });
    expect(await shared(phone)).toEqual(await shared(copy));
  });

  it("settle a deletion and an edit that got one stamp: the record is deleted everywhere", async () => {
    const cell = await addCell(phone, "S1");
    await phone.settle();
    const copy = await world.device("copy", "account-1", phone);
    await editCell(phone, cell, { notes: "phone" });
    const gone = value(await copy.repo.deleteCell(cell));
    expect(gone.updated).toBe(value(await phone.repo.readCellRecord(cell))?.updated);
    await settleAll([phone, copy]);
    await settleAll([phone, copy]);
    for (const device of [phone, copy]) expect(value(await device.repo.readCellRecord(cell))).toMatchObject({ deleted: true });
    expect(world.server.rows().filter((row) => row.id === cell).map((row) => row.deleted)).toEqual([1]);
    expect(await shared(phone)).toEqual(await shared(copy));
  });

  it.each([true, false])("settle it also when the device that deleted it went to another account and back, whichever synced first (%s)", async (editFirst) => {
    const cell = await addCell(phone, "S1");
    await phone.settle();
    const copy = await world.device("copy", "account-1", phone);
    await editCell(phone, cell, { notes: "phone" });
    const gone = value(await copy.repo.deleteCell(cell));
    expect(gone.updated).toBe(value(await phone.repo.readCellRecord(cell))?.updated);
    if (editFirst) await phone.settle();
    // What waited for the account is dropped with it, so nothing there shows the stamp was used twice.
    for (const account of ["account-9", "account-1"]) {
      copy.cookie = await world.server.signIn(account);
      copy.account = account;
      expect((await copy.sync({ replace: true })).kind).toBe("done");
    }
    await settleAll([phone, copy]);
    for (const device of [phone, copy]) expect(value(await device.repo.readCellRecord(cell))).toMatchObject({ deleted: true });
    expect(await shared(phone)).toEqual(await shared(copy));
    if (editFirst) expect(value(await phone.repo.deviceId())).not.toBe(value(await copy.repo.deviceId()));
  });

  it("are told apart when one deletes a record and the other then changes it, whichever syncs first", async () => {
    for (const first of ["copy", "phone"]) {
      const cell = await addCell(phone, "S1");
      await phone.settle();
      const copy = await world.device(`${first}-first`, "account-1", phone);
      value(await copy.repo.deleteCell(cell));
      world.wait(5);
      await editCell(phone, cell, { notes: "phone" });
      const order = first === "copy" ? [copy, phone] : [phone, copy];
      await settleAll(order);
      await settleAll(order);
      expect(value(await phone.repo.deviceId())).not.toBe(value(await copy.repo.deviceId()));
      for (const device of order) expect(value(await device.repo.readCellRecord(cell))).toMatchObject({ deleted: true });
      expect(await shared(phone)).toEqual(await shared(copy));
    }
  });

  it("stop with an error when a reused stamp has no such explanation, and send nothing under a new one", async () => {
    await phone.settle();
    await addCell(phone, "S1");
    phone.network = async (send, request) => (request.changes.length === 0 ? send() : Response.json({ error: "conflicting-version", conflicts: request.changes.map(({ kind, id, hlc }) => ({ kind, id, hlc })) }, { status: 409 }));
    expect((await phone.sync()).kind).toBe("stamp-reused");
    expect((await overview(phone)).waiting).toBe(1);
  });
});

describe("runs of version 0.1.0 and runs in part", () => {
  /** A run another device recorded in 0.1.0, as its file, with the battery done again after a reopening. */
  async function old010() {
    const old = await world.device("old");
    await start(old, RUN);
    await battery(old, RUN);
    await command(old, RUN, (state, c) => reopenStep(definition, state, { stepId: "battery" }, c));
    await battery(old, RUN, "1.7");
    return JSON.parse(JSON.stringify(as010(value(await old.repo.exportAll())))) as { runEvents: RunEvent[]; partialRuns?: unknown };
  }

  it("are linked by the device that took them from a file, and read whole on the others only once all of it is there", async () => {
    const file = await old010();
    value(await phone.repo.importAll(file));
    await phone.settle();
    expect((await standing(phone)).kind).toBe("clear");
    expect(value(await phone.repo.listEvents(RUN)).filter((event) => event.type === "run.linked")).toHaveLength(1);
    world.server.setPage(1);
    const seen: unknown[] = [];
    tablet.network = async (send) => {
      const held = value(await tablet.repo.listEvents(RUN));
      if (held.length > 0) {
        const { kind, hold } = await standing(tablet);
        seen.push(kind === "clear" && hold === undefined);
      }
      return send();
    };
    await tablet.settle();
    expect(seen.length).toBeGreaterThan(3);
    // The last call may find it whole; no call before the pull ended does.
    expect(seen.slice(0, -1)).not.toContain(true);
    expect(await standing(tablet)).toEqual({ kind: "clear", hold: undefined });
  });

  it("stay unresolved where only part was pulled and nothing vouches for it, are never linked there, and end when the link comes", async () => {
    const file = await old010();
    const part = file.runEvents.slice(0, 2);
    await pushRaw(world, "account-1", "elsewhere", part.map((event) => ({ kind: "runEvent", id: event.id, hlc: event.hlc, deleted: false, parent: RUN, body: JSON.stringify({ v: 1, value: event }) })));
    await tablet.settle();
    const uncovered = part.map((event) => event.id);
    expect((await standing(tablet)).hold).toMatchObject({ uncovered, arriving: false });
    // Its own file says so, and a third device that takes it links nothing and says it on.
    const marked = JSON.parse(JSON.stringify(value(await tablet.repo.exportAll()))) as { partialRuns: unknown[] };
    expect(marked.partialRuns).toEqual([{ runId: RUN, uncovered, headerless: true }]);
    const third = await world.device("third", "account-3");
    await third.settle();
    value(await third.repo.importAll(marked));
    await third.settle();
    expect((await standing(third)).hold).toMatchObject({ uncovered });
    expect(value(await third.repo.listEvents(RUN)).some((event) => event.type === "run.linked")).toBe(false);
    expect(value(await third.repo.exportAll()).partialRuns).toEqual([{ runId: RUN, uncovered, headerless: true }]);
    // An unmarked file of the whole run frees it, whichever came first.
    value(await third.repo.importAll(file));
    expect(await standing(third)).toEqual({ kind: "clear", hold: undefined });
    value(await third.repo.importAll(marked));
    expect(await standing(third)).toEqual({ kind: "clear", hold: undefined });
    // The device that holds it whole links it, and the partial copy ends.
    value(await phone.repo.importAll(file));
    await settleAll([phone, tablet]);
    expect(await standing(tablet)).toEqual({ kind: "clear", hold: undefined });
  });

  it("are not linked when a later build's entry covers them, and are when only a note names them", async () => {
    const file = await old010();
    value(await phone.repo.importAll(file));
    await command(phone, RUN, (state, c) => addNote(definition, state, { text: "n" }, c));
    await phone.settle();
    expect(value(await phone.repo.listEvents(RUN)).filter((event) => event.type === "run.linked")).toHaveLength(1);
    const other = await world.device("later", "account-4");
    value(await other.repo.importAll(file));
    world.wait(4000);
    await command(other, RUN, (state, c) => resumeRun(definition, state, {}, c));
    await other.settle();
    expect(value(await other.repo.listEvents(RUN)).filter((event) => event.type === "run.linked")).toEqual([]);
  });

  it("a file made in the middle of a pull keeps the run unresolved elsewhere until that pull is known to have ended", async () => {
    await start(phone, RUN);
    await battery(phone, RUN);
    await phone.settle();
    world.server.setPage(1);
    let calls = 0;
    tablet.network = (send) => {
      calls += 1;
      return calls > 2 ? offline() : send();
    };
    await tablet.sync();
    const { hold } = await standing(tablet);
    expect(hold?.arriving).toBe(true);
    const midway = JSON.parse(JSON.stringify(value(await tablet.repo.exportAll()))) as unknown;
    const third = await world.device("third", "account-3");
    value(await third.repo.importAll(midway));
    expect((await standing(third)).hold?.arriving).toBe(true);
    // A file from the device that made the run knows nothing of the pull and does not end the mark.
    value(await third.repo.importAll(JSON.parse(JSON.stringify(value(await phone.repo.exportAll())))));
    expect((await standing(third)).hold?.arriving).toBe(true);
    tablet.network = (send) => send();
    await tablet.settle();
    expect(await standing(tablet)).toEqual({ kind: "clear", hold: undefined });
    const ended = JSON.parse(JSON.stringify(value(await tablet.repo.exportAll()))) as unknown;
    value(await third.repo.importAll(ended));
    expect(await standing(third)).toEqual({ kind: "clear", hold: undefined });
    // One of the same account needs no such file: its own pull brings all that the other was bringing.
    value(await phone.repo.importAll(midway));
    expect((await standing(phone)).hold?.arriving).toBe(true);
    await phone.settle();
    expect(await standing(phone)).toEqual({ kind: "clear", hold: undefined });
    // In the other order too.
    const fourth = await world.device("fourth", "account-4");
    value(await fourth.repo.importAll(ended));
    value(await fourth.repo.importAll(midway));
    expect(await standing(fourth)).toEqual({ kind: "clear", hold: undefined });
  });
});

describe("what one account sent, on a device that goes on with another", () => {
  const plain = (doc: unknown): unknown => JSON.parse(JSON.stringify(doc));
  async function switchTo(device: Device, account: string): Promise<void> {
    device.account = account;
    device.cookie = await world.server.signIn(account);
    const result = await device.sync({ replace: true });
    expect(result.kind).toBe("done");
  }
  /** The tablet with part of a run the phone recorded: the pull that brings it was cut off. */
  async function cutOff(): Promise<void> {
    await start(phone, RUN);
    await battery(phone, RUN);
    await phone.settle();
    world.server.setPage(1);
    let calls = 0;
    tablet.network = (send) => {
      calls += 1;
      return calls > 2 ? offline() : send();
    };
    await tablet.sync();
    tablet.network = (send) => send();
    world.server.setPage(undefined);
    expect((await standing(tablet)).hold?.arriving).toBe(true);
  }
  const sentTo = async (account: string) => {
    const fresh = await world.device(`fresh-${account}-${String(Math.random())}`, account);
    await fresh.settle();
    return fresh;
  };

  it("a part of a run is not sent there, and still reads as a part here, until the rest of it came", async () => {
    await cutOff();
    await switchTo(tablet, "account-2");
    expect((await standing(tablet)).hold?.arriving).toBe(true);
    expect((await overview(tablet)).unsent).toMatchObject([{ kind: "runEvent", reason: "partial", parent: `runRecord:${RUN}` }, { kind: "runRecord", reason: "partial" }]);
    // Nor is what is added to it meanwhile.
    await command(tablet, RUN, (state, c) => addNote(definition, state, { text: "n" }, c));
    await tablet.settle();
    expect((await overview(tablet)).unsent).toHaveLength(3);
    expect(value(await (await sentTo("account-2")).repo.listEvents(RUN))).toEqual([]);
    // A device of the first account that was told of the pull says that it ended.
    const midway = plain(value(await tablet.repo.exportAll()));
    value(await phone.repo.importAll(midway));
    await phone.settle();
    value(await tablet.repo.importAll(plain(value(await phone.repo.exportAll()))));
    expect(await standing(tablet)).toEqual({ kind: "clear", hold: undefined });
    expect((await overview(tablet)).unsent).toEqual([]);
    await tablet.settle();
    const fresh = await sentTo("account-2");
    expect(await standing(fresh)).toEqual({ kind: "clear", hold: undefined });
    expect(value(await fresh.repo.listEvents(RUN))).toHaveLength(3);
  });

  it("nor is the run's record, as it is by then, until the run is whole here", async () => {
    await start(phone, RUN);
    value(await phone.repo.changeRunHeader(RUN, { unitSerial: "A" }));
    await settleAll([phone, tablet]);
    await battery(phone, RUN);
    await command(phone, RUN, (state, c) => addNote(definition, state, { text: "n" }, c));
    await phone.settle();
    world.server.setPage(1);
    let calls = 0;
    tablet.network = (send) => {
      calls += 1;
      return calls > 1 ? offline() : send();
    };
    await tablet.sync();
    tablet.network = (send) => send();
    world.server.setPage(undefined);
    expect((await standing(tablet)).hold?.arriving).toBe(true);
    await switchTo(tablet, "account-2");
    const kinds = async () => (await overview(tablet)).unsent.map(({ kind, reason }) => `${kind} ${reason}`).sort();
    expect(await kinds()).toEqual(["runEvent partial", "runEvent partial", "runRecord partial"]);
    // Changed here meanwhile, it waits all the same, and only as it is now.
    value(await tablet.repo.changeRunHeader(RUN, { location: "Reef" }));
    await tablet.settle();
    expect(await kinds()).toEqual(["runEvent partial", "runEvent partial", "runRecord partial"]);
    expect(value(await (await sentTo("account-2")).repo.readRunRecord(RUN))).toBeUndefined();
    await switchTo(tablet, "account-1");
    expect(await standing(tablet)).toEqual({ kind: "clear", hold: undefined });
    await switchTo(tablet, "account-2");
    expect(await kinds()).toEqual([]);
    const fresh = await sentTo("account-2");
    expect(value(await fresh.repo.readRunRecord(RUN))?.header.unitSerial).toBe("A");
    expect(value(await fresh.repo.listEvents(RUN))).toHaveLength(3);
    expect(await standing(fresh)).toEqual({ kind: "clear", hold: undefined });
  });

  it("another account that brings the same part does not make it whole", async () => {
    await cutOff();
    const part = value(await tablet.repo.listEvents(RUN));
    await pushRaw(world, "account-2", "elsewhere", part.map((event) => ({ kind: "runEvent", id: event.id, hlc: event.hlc, deleted: false, parent: RUN, body: JSON.stringify({ v: 1, value: event }) })));
    await switchTo(tablet, "account-2");
    expect((await standing(tablet)).hold?.arriving).toBe(true);
    await switchTo(tablet, "account-1");
    expect(await standing(tablet)).toEqual({ kind: "clear", hold: undefined });
  });

  it("a held change that can be applied there is sent there too", async () => {
    const ahead = stampAt(86_400 + 100, "elsewhere");
    const [cellId, reminderId] = ["0193e1a0-0000-7000-8000-00000000000a", "0193e1a0-0000-7000-8000-00000000000b"];
    await start(phone, RUN);
    await settleAll([phone, tablet]);
    const [first] = value(await phone.repo.listEvents(RUN));
    const note = { ...first, id: "0193e1a0-0000-7000-8000-0000000000aa", hlc: ahead, at: new Date(BASE_MS + 86_500_000).toISOString(), type: "note.added", text: "n", after: [first?.id] };
    const { runId, id, hlc, at, type, text, after } = note;
    await pushRaw(world, "account-1", "elsewhere", [
      { kind: "cellRecord", id: cellId, hlc: ahead, deleted: false, body: JSON.stringify({ v: 1, value: { id: cellId, serial: "S1", sensorType: "R22", notes: "", deleted: false, updated: ahead } }) },
      { kind: "reminder", id: reminderId, hlc: ahead, deleted: true, body: null },
      { kind: "runEvent", id, hlc: ahead, deleted: false, parent: RUN, body: JSON.stringify({ v: 1, value: { runId, id, hlc, at, type, text, after } }) },
    ]);
    await tablet.settle();
    expect((await overview(tablet)).held.map((held) => held.reason)).toEqual(["clock-ahead", "clock-ahead", "clock-ahead"]);
    await switchTo(tablet, "account-2");
    // Another account has more of the run than this device can show.
    expect((await overview(tablet)).unsent).toMatchObject([{ kind: "runEvent", reason: "partial" }, { kind: "runRecord", reason: "partial" }]);
    world.wait(200);
    await tablet.settle();
    expect((await overview(tablet)).held).toEqual([]);
    expect((await overview(tablet)).unsent).toEqual([]);
    const fresh = await sentTo("account-2");
    expect(value(await fresh.repo.listCellRecords())).toMatchObject([{ serial: "S1" }]);
    expect(value(await fresh.repo.listReminders())).toMatchObject([{ id: reminderId, deleted: true }]);
    expect(value(await fresh.repo.listEvents(RUN))).toHaveLength(2);
    expect(await standing(fresh)).toEqual({ kind: "clear", hold: undefined });
  });
});

describe("an answer that comes late", () => {
  it("ends no pull that a later one says goes on, and is dropped when the first sync began again", async () => {
    // Where the browser has no lock, two tabs of the tablet sync at once.
    value(await tablet.repo.sync.beginAccount("account-1", false));
    const early = value(await tablet.repo.sync.nextBatch("account-1"));
    if (early === undefined) throw new Error("no batch");
    await start(phone, RUN);
    await battery(phone, RUN);
    await phone.settle();
    world.server.setPage(1);
    let calls = 0;
    tablet.network = (send) => {
      calls += 1;
      return calls > 2 ? offline() : send();
    };
    await tablet.sync();
    const { state } = await overview(tablet);
    // As the server answered before the phone's push, or right up to where the other tab has come.
    for (const cursor of [0, state?.cursor ?? 0]) {
      expect(value(await tablet.repo.sync.applyPage(early, { accepted: 0, cursor, more: false, changes: [] }))).toMatchObject({ ended: false });
      expect((await standing(tablet)).hold?.arriving).toBe(true);
    }
    expect(value(await tablet.repo.sync.applyPage({ ...early, cursor: 99 }, { accepted: 0, cursor: 99, more: false, changes: [] }))).toEqual({ kind: "dropped" });
    tablet.network = (send) => send();
    await tablet.settle();
    expect(await standing(tablet)).toEqual({ kind: "clear", hold: undefined });
  });

  it("does not end what a file taken meanwhile says of a pull that goes on", async () => {
    // Another device of the account is in the middle of bringing the run, and its file says so.
    await start(phone, RUN);
    await battery(phone, RUN);
    await phone.settle();
    world.server.setPage(1);
    const other = await world.device("other");
    let calls = 0;
    other.network = (send) => { calls += 1; return calls > 2 ? offline() : send(); };
    await other.sync();
    const midway: unknown = JSON.parse(JSON.stringify(value(await other.repo.exportAll())));
    world.server.setPage(100);
    const seen: (boolean | undefined)[] = [];
    phone.network = async (send) => {
      const response = await send();
      if (seen.length === 0) value(await phone.repo.importAll(midway));
      seen.push((await standing(phone)).hold?.arriving);
      return response;
    };
    await phone.settle();
    // The answer the file overtook ended nothing, so one more was asked for, and that one did.
    expect(seen).toEqual([true, true]);
    expect(await standing(phone)).toEqual({ kind: "clear", hold: undefined });
  });

  it("says when it last synced only once everything that waited was sent", async () => {
    await addCell(phone, "S1");
    phone.network = (send, request) => (request.changes.length === 0 ? send() : offline());
    expect((await phone.sync()).kind).toBe("offline");
    expect((await overview(phone)).state).toMatchObject({ step: "push" });
    expect((await overview(phone)).state).not.toHaveProperty("syncedAt");
    phone.network = (send) => send();
    await phone.settle();
    expect((await overview(phone)).state).toHaveProperty("syncedAt");
  });
});

describe("a file from a device that held changes", () => {
  const copyOf = async (device: Device) => JSON.parse(JSON.stringify(value(await device.repo.exportAll()))) as { runEvents: RunEvent[]; partialRuns?: unknown; held?: unknown };

  it.each(["another stamp", "the same stamp"])("tells of a held version of an entry it holds under %s, and of one with no proper id", async (which) => {
    await start(phone, RUN);
    const event = await battery(phone, RUN);
    await phone.settle();
    const hlc = which === "the same stamp" ? event.hlc : stampAt(5, "elsewhere");
    const other = { ...event, hlc, values: { volts: { kind: "number", raw: "1.4", unit: "V" } } };
    await pushRaw(world, "account-1", "elsewhere", [{ kind: "runEvent", id: event.id, hlc, deleted: false, parent: RUN, body: JSON.stringify({ v: 2, value: other }) }]);
    await phone.settle();
    expect((await standing(phone)).hold?.held).toEqual([event.id]);
    const third = await world.device("third", "account-3");
    value(await third.repo.importAll(await copyOf(phone)));
    expect((await standing(third)).hold).toBeDefined();
    expect((await copyOf(third)).held).toEqual((await copyOf(phone)).held);

    await pushRaw(world, "account-1", "elsewhere", [
      { kind: "runEvent", id: "no-proper-id", hlc: stampAt(6, "elsewhere"), deleted: false, parent: RUN, body: JSON.stringify({ v: 1, value: { ...event, id: "no-proper-id" } }) },
      { kind: "runEvent", id: "stray", hlc: stampAt(7, "elsewhere"), deleted: false, parent: "nowhere", body: JSON.stringify({ v: 1, value: { runId: "nowhere" } }) },
    ]);
    await phone.settle();
    const fourth = await world.device("fourth", "account-4");
    value(await fourth.repo.importAll(await copyOf(phone)));
    expect((await standing(fourth)).hold?.held).toContain("no-proper-id");
  });

  const imported = async (name: string, ...files: readonly unknown[]) => {
    const device = await world.device(name, `account-${name}`);
    for (const file of files) value(await device.repo.importAll(file, { allowFutureStamps: true }));
    return device;
  };

  it("keeps a run unresolved beside a whole file of it, whichever was imported first", async () => {
    await start(phone, RUN);
    await phone.settle();
    await tablet.settle();
    const event = await battery(phone, RUN);
    // The other device holds the last entry in a later format, under the id and stamp it has here.
    await pushRaw(world, "account-1", "elsewhere", [{ kind: "runEvent", id: event.id, hlc: event.hlc, deleted: false, parent: RUN, body: JSON.stringify({ v: 2, value: { ...event, more: 1 } }) }]);
    await tablet.settle();
    const [whole, part] = [await copyOf(phone), await copyOf(tablet)];
    for (const [index, files] of [[whole, part], [part, whole]].entries()) {
      const device = await imported(`x${String(index)}`, ...files);
      expect((await standing(device)).hold?.held).toEqual([event.id]);
      // And its own file says it on.
      expect((await standing(await imported(`y${String(index)}`, await copyOf(device)))).hold?.held).toEqual([event.id]);
    }
  });

  it("holds an entry no longer once a file brings the same one, there and wherever its own file goes", async () => {
    await start(phone, RUN);
    await settleAll([phone, tablet]);
    const note = await command(phone, RUN, (state, c) => addNote(definition, state, { text: "n" }, c));
    const event = { ...note, hlc: stampAt(2 * 86_400, "elsewhere") };
    const file = { ...(await copyOf(phone)), runEvents: [...value(await tablet.repo.listEvents(RUN)), event] };
    await pushRaw(world, "account-1", "elsewhere", [{ kind: "runEvent", id: event.id, hlc: event.hlc, deleted: false, parent: RUN, body: JSON.stringify({ v: 1, value: event }) }]);
    await tablet.settle();
    expect((await standing(tablet)).hold?.held).toEqual([event.id]);
    const before = await copyOf(tablet);
    value(await tablet.repo.importAll(file, { allowFutureStamps: true }));
    expect(await standing(tablet)).toEqual({ kind: "clear", hold: undefined });
    // Also where the file that says it is held comes last.
    for (const [index, files] of [[await copyOf(tablet)], [file, before], [before, file]].entries()) {
      expect(await standing(await imported(`x${String(index)}`, ...files))).toEqual({ kind: "clear", hold: undefined });
    }
  });

  it("carries both versions of an entry, so a run clashes and a cell stands there as it does here", async () => {
    await start(phone, RUN);
    const event = await battery(phone, RUN);
    const cell = await addCell(phone, "S1");
    const installed = await install(phone, cell, "1");
    const twins = [
      { kind: "runEvent", parent: RUN, value: { ...event, values: { volts: { kind: "number", raw: "1.4", unit: "V" } } } },
      { kind: "cellEvent", parent: cell, value: { ...installed, hlc: stampAt(-5, "elsewhere"), position: "2" } },
    ];
    await phone.settle();
    await pushRaw(world, "account-1", "elsewhere", twins.map(({ kind, parent, value: twin }) => ({ kind, id: twin.id, hlc: twin.hlc, deleted: false, parent, body: JSON.stringify({ v: 1, value: twin }) })));
    await phone.settle();
    const cells = async (device: Device) => foldCells(value(await device.repo.listCellEvents()));
    expect((await cells(phone))[cell]?.position).toBe("2");
    const file = await copyOf(phone);
    const restored = await imported("restored", file, file);
    expect(await cells(restored)).toEqual(await cells(phone));
    expect(await standing(restored)).toEqual(await standing(phone));
    expect((await standing(restored)).kind).not.toBe("clear");
    expect(await copyOf(restored)).toMatchObject({ secondVersions: (file as { secondVersions?: unknown[] }).secondVersions });
    // Deleted there, the other version goes too.
    value(await restored.repo.deleteRun(RUN));
    expect((await overview(restored)).seconds.map(({ kind }) => kind)).toEqual(["cellEvent"]);
    value(await restored.repo.importAll(file));
    expect((await overview(restored)).seconds.map(({ kind }) => kind)).toEqual(["cellEvent"]);
  });

  it("does not empty what stays on the device that takes it", async () => {
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "bar", diverName: "Ada" })));
    await start(phone, RUN);
    value(await phone.repo.changeRunHeader(RUN, { buddy: "Bo" }));
    await settleAll([phone, tablet]);
    world.wait(10);
    value(await tablet.repo.changeSettings(() => ({ idleGapThresholdSeconds: 1200 })));
    value(await tablet.repo.changeRunHeader(RUN, { surfacePressure: "1013" }));
    value(await phone.repo.importAll(await copyOf(tablet)));
    expect(value(await phone.repo.readSettings())).toMatchObject({ diverName: "Ada", idleGapThresholdSeconds: 1200 });
    expect(value(await phone.repo.readRunRecord(RUN))?.header).toMatchObject({ buddy: "Bo", surfacePressure: "1013" });
  });
});

describe("any devices, any order", () => {
  const op = fc.record({ device: fc.nat(2), action: fc.nat(9), pick: fc.nat(5), wait: fc.nat(3), calls: fc.nat(6) });
  it("hold the same records once everything is in, however the pulls and pushes were cut", async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(op, { minLength: 4, maxLength: 25 }), fc.constantFrom(1, 3, 100), async (ops, page) => {
        const all = createWorld();
        all.server.setPage(page);
        const devices = [await all.device("a"), await all.device("b"), await all.device("c")] as const;
        const ids = await Promise.all(devices.map(async (device) => value(await device.repo.deviceId())));
        const at = <T>(list: readonly T[], pick: number): T | undefined => list[pick % Math.max(1, list.length)];
        for (const { device: index, action, pick, wait, calls } of ops) {
          all.wait(wait);
          const device = devices[index as 0 | 1 | 2];
          const cells = value(await device.repo.listCellRecords()).filter((cell) => !cell.deleted);
          const cell = at(cells, pick)?.id;
          if (action === 0) await addCell(device, `S${String(pick)}`);
          else if (action === 1 && cell !== undefined) await editCell(device, cell, { notes: `note ${String(pick)}` });
          else if (action === 2 && cell !== undefined) await editCell(device, cell, pick % 2 === 0 ? { doNotUseAfter: `2027-01-0${String(pick + 1)}` } : { serial: `T${String(pick)}` });
          else if (action === 3 && cell !== undefined) await install(device, cell, pick % 2 === 0 ? "1" : "2");
          else if (action === 4 && cell !== undefined && pick === 0) value(await device.repo.deleteCell(cell));
          else if (action === 5) value(await device.repo.changeSettings(() => (pick % 2 === 0 ? { pressureUnit: "bar", signals: { sound: pick === 2 } } : { pressureUnit: "psi", linearityThresholds: { absolute: 0.1 } })));
          else if (action === 6) {
            const run = value(await device.repo.listRuns()).find((one) => one.started !== undefined);
            if (run === undefined) await start(device, value(device.repo.newId()));
            else if (pick === 2) value(await device.repo.changeRunHeader(run.runId, { unitSerial: `U${String(calls)}`, diver: `D${String(wait)}` }));
            else await battery(device, run.runId, `1.${String(pick)}`).catch(() => undefined);
          } else if (action === 7) value(await device.repo.importAll(JSON.parse(JSON.stringify(value(await (devices[(pick % 3) as 0 | 1 | 2]).repo.exportAll())))));
          else {
            let left = calls;
            device.network = (send) => {
              left -= 1;
              if (left < 0) return offline();
              // The last answer is lost on its way back.
              return left === 0 ? send().then(offline) : send();
            };
            await device.sync();
            device.network = (send) => send();
          }
        }
        await settleAll(devices);
        await settleAll(devices);
        // None of them is a copy of another, and none took itself for one.
        expect(await Promise.all(devices.map(async (device) => value(await device.repo.deviceId())))).toEqual(ids);
        const [first, ...others] = await Promise.all(devices.map(shared));
        for (const other of others) expect(other).toEqual(first);
        for (const device of devices) {
          expect(await overview(device)).toMatchObject({ waiting: 0, held: [], unsent: [], seconds: [] });
          expect(value(await device.repo.listRunHolds())).toEqual([]);
        }
        // One stamp never stands for two bodies.
        const bodies = new Map<string, string | null>();
        for (const row of all.server.rows()) {
          const key = `${row.kind}:${row.id}:${row.hlc}`;
          expect(bodies.get(key) ?? row.body).toBe(row.body);
          bodies.set(key, row.body);
        }
      }),
      { numRuns: 60 },
    );
  }, 120_000);
});
