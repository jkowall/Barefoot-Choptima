/** Two and more devices through the real Worker: documentation/sync.md section 11.1. */
import { beforeEach, describe, expect, it } from "vitest";
import { addNote, completeStep, foldRun, resumeRun, runStanding } from "../src/engine";
import { checklistText, definition } from "../src/engine/testing/fixtures";
import { addCell, battery, command, createWorld, editCell, install, settleAll, shared, start, value } from "./testing/devices";
import type { Device, World } from "./testing/devices";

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
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "psi", diverName: "Ada", generation: "gen2" })));
    const cell = await addCell(phone, "S1");
    await install(phone, cell, "1");
    await start(phone, RUN);
    await battery(phone, RUN);
    value(await phone.repo.changeRunHeader(RUN, { buddy: "Bo", surfacePressure: "1013" }));
    world.wait(5);
    value(await tablet.repo.changeSettings(() => ({ pressureUnit: "psi", theme: "system", diverName: "Bea" })));

    await phone.settle();
    await tablet.settle();
    await phone.settle();
    expect(await shared(phone)).toEqual(await shared(tablet));
    const settings = value(await tablet.repo.readSettings());
    expect(settings).toMatchObject({ pressureUnit: "psi", theme: "system", diverName: "Bea", generation: "gen2" });
    expect(value(await tablet.repo.readRunRecord(RUN))?.header).toEqual({ diver: "", unitSerial: "", location: "", buddy: "", surfacePressure: "1013" });
    expect(await standing(tablet)).toEqual({ kind: "clear", hold: undefined });
    // Nothing that stays on a device reached the server.
    expect(JSON.stringify(world.server.rows())).not.toMatch(/Ada|Bea|"Bo"|\\"Bo\\"/);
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
