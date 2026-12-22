import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { canonicalJson, formatHlc } from "../engine";
import type { CellRecord } from "../engine/cells/types";
import type { ReminderRecord } from "../engine/reminders/types";
import { initialRig } from "../rig/config";
import { cellRecordProblems, reminderProblems, runRecordProblems, settingsProblems } from "./codec";
import { applyChange, changeBetween, fieldStampsOf, forSending, formChange, fromPull, isDeleted, mergeRecords, recordId, republished, sameFields, sameWrites, tombstoneOf, type MutableKind, type MutableRecords } from "./merge";
import type { Settings } from "./types";

const ID = "019b7909-8268-7933-81af-a92223d2d0f2";
const DEVICES = ["device1", "device2", "device3"] as const;

function stamp(at: number, device: string = "device1"): string {
  const made = formatHlc({ ms: Date.UTC(2026, 11, 19) + at * 1000, counter: 0, deviceId: device });
  if (!made.ok) throw new Error("stamp");
  return made.value;
}

const problemsOf: Readonly<Record<MutableKind, (value: unknown) => readonly string[]>> = {
  runRecord: runRecordProblems,
  cellRecord: cellRecordProblems,
  reminder: reminderProblems,
  settings: settingsProblems,
};

/** For each kind: a record any device can start from, and changes a write can make to it. */
const FIRST: { readonly [K in MutableKind]: Omit<MutableRecords[K], "updated"> } = {
  runRecord: { id: ID, header: { diver: "", buddy: "", location: "", unitSerial: "" }, deleted: false },
  cellRecord: { id: ID, serial: "A-1", sensorType: "R22D", notes: "", deleted: false },
  reminder: { id: ID, title: "Service", interval: { count: 12, unit: "months" }, noticeDays: 30, notes: "", deleted: false },
  settings: { pressureUnit: "bar", generation: "gen1" },
};
const CHANGES: { readonly [K in MutableKind]: readonly (readonly [string, readonly unknown[]])[] } = {
  runRecord: [["header.surfacePressure", ["1013", "1020", undefined]], ["header.depth", ["30", undefined]], ["mood", [1, 2, undefined]], ["header.diver", ["Ana", ""]], ["header.unitSerial", ["OC-7", "", "OC-8"]]],
  cellRecord: [["serial", ["A-1", "A-2"]], ["notes", ["", "spare"]], ["doNotUseAfter", ["2027-06", "2027-01", undefined]], ["manufactureMonth", ["2025-11", undefined]], ["a\\.key", ["x", { y: 1 }, undefined]]],
  reminder: [["title", ["Service", "O-rings"]], ["interval", [{ count: 90, unit: "days" }, { count: 6, unit: "months" }]], ["lastDoneOn", ["2026-12-19", "2026-12-20", undefined]], ["noticeDays", [7, 30]]],
  settings: [
    ["pressureUnit", ["bar", "psi"]],
    ["idleGapThresholdSeconds", [900, 1800, undefined]],
    ["linearityThresholds.betweenCells", [0.04, 0.05, undefined]],
    ["linearityThresholds.absolute", [0.06, undefined]],
    ["signals.sound", [true, false, undefined]],
    ["signals.haptics", ["soft", undefined]],
    ["signals\\.sound", [3, undefined]],
    ["rig", [initialRig, undefined]],
    ["diverName", ["Ana", undefined]],
    ["unitSerial", ["OC-7", undefined, "OC-8"]],
    ["generation", ["gen1", "gen2"]],
    ["id", ["x", undefined]],
    ["deleted", [true, undefined]],
  ],
};

interface Write {
  readonly device: number;
  readonly change: number;
  readonly value: number;
  /** Which device's copy this one had taken in just before it wrote, if any. */
  readonly heard: number | undefined;
  /** How the write stored its field stamps: as this build does, not at all, or an older map left as it was. */
  readonly stamps: "kept" | "none" | "older";
}

const writes = fc.array(
  fc.record({
    device: fc.nat(2),
    change: fc.nat(20),
    value: fc.nat(5),
    heard: fc.option(fc.nat(2), { nil: undefined }),
    stamps: fc.constantFrom("kept" as const, "kept" as const, "none" as const, "older" as const),
  }),
  { maxLength: 14 },
);

/** Every version three devices store as they write, each from the copy it held. */
function versions<K extends MutableKind>(kind: K, list: readonly Write[]): MutableRecords[K][] {
  const first = { ...FIRST[kind], updated: stamp(0) } as MutableRecords[K];
  const copies: MutableRecords[K][] = DEVICES.map(() => first);
  const made = [first];
  list.forEach((write, index) => {
    const at = stamp(index + 1, DEVICES[write.device]);
    let copy = copies[write.device] ?? first;
    const other = write.heard === undefined ? undefined : copies[write.heard];
    if (other !== undefined) copy = mergeRecords(kind, copy, other, "pull");
    const [name = "", values = []] = CHANGES[kind][write.change % CHANGES[kind].length] ?? [];
    const next = applyChange(kind, copy, new Map([[name, values[write.value % values.length]]]), at);
    const { fieldStamps, ...rest } = next;
    const kept = write.stamps === "kept" ? { fieldStamps } : write.stamps === "older" && copy.fieldStamps !== undefined ? { fieldStamps: copy.fieldStamps } : {};
    const stored = { ...rest, ...kept } as unknown as MutableRecords[K];
    copies[write.device] = stored;
    made.push(stored);
  });
  return made;
}

/** What syncs of a record: its values and stamps, without the fields that stay on a device. */
function synced<K extends MutableKind>(kind: K, record: MutableRecords[K]): string {
  const sent = forSending(kind, record);
  return canonicalJson([sent, Object.fromEntries(fieldStampsOf(kind, sent))]);
}

describe("whether a version of this device's own is of this installation", () => {
  const cell = (updated: string, more: Partial<CellRecord> = {}): CellRecord => ({ id: "c", serial: "S1", sensorType: "R22", notes: "", updated, deleted: false, ...more });
  const same = (stored: CellRecord, came: CellRecord, wholeUntil?: string) => sameWrites("cellRecord", stored, came, () => true, wholeUntil);

  it("is not judged by a field that a build without field stamps wrote and removed, or that came back since", () => {
    const dated = cell("1", { doNotUseAfter: "2027-01-01" });
    expect(same(cell("3"), dated, "3")).toBe(true);
    expect(same(mergeRecords("cellRecord", cell("3"), dated, "pull"), cell("2", { doNotUseAfter: "2028-01-01" }), "3")).toBe(true);
    // Nothing here is as late as what came, which this installation would have kept in its other fields.
    expect(same(cell("2"), cell("3", { doNotUseAfter: "2027-01-01" }), "3")).toBe(false);
    // What it writes since goes by its fields.
    expect(same(cell("3"), applyChange("cellRecord", cell("1"), new Map([["doNotUseAfter", "2027-01-01"]]), "4"), "3")).toBe(false);
    // Written whole after it, without the date: it was removed here.
    expect(same(cell("3"), dated)).toBe(true);
  });

  it("is refused when it holds a field that was set alone while this one still wrote records whole", () => {
    // The copy set the date, and another device sent it on. This one wrote the record whole, before or after.
    const set = applyChange("cellRecord", cell("1"), new Map([["doNotUseAfter", "2027-01-01"]]), "3");
    expect(same(applyChange("cellRecord", cell("1"), new Map([["notes", "n"]]), "6"), set, "5")).toBe(false);
    expect(same(cell("4"), set, "5")).toBe(false);
    expect(same(cell("6"), cell("3", { doNotUseAfter: "2027-01-01" }), "6")).toBe(true);
  });

  it("is judged by the fields, not by who passed the record on last", () => {
    // The copy wrote the record whole at 2. Another device sends each version on under a stamp of its own.
    const came = republished("cellRecord", cell("2", { doNotUseAfter: "2027-01-01" }), "7");
    expect(same(cell("1"), came, "3")).toBe(false);
    expect(same(republished("cellRecord", cell("1"), "6"), came, "3")).toBe(false);
    expect(same(republished("cellRecord", cell("3"), "6"), came, "3")).toBe(true);
    // Nor by a field that was changed since.
    const noted = applyChange("cellRecord", cell("1"), new Map([["notes", "n"]]), "6");
    expect(same(noted, came, "3")).toBe(false);
    expect(same(applyChange("cellRecord", cell("3"), new Map([["notes", "n"]]), "6"), came, "3")).toBe(true);
  });

  it("is judged by a run's record as a whole, though its serial may be left out of one", () => {
    const run = (updated: string, unitSerial: string): MutableRecords["runRecord"] => ({ id: "r", header: { diver: "", buddy: "", location: "", unitSerial }, updated, deleted: false });
    const sameRun = (stored: MutableRecords["runRecord"], came: MutableRecords["runRecord"]) => sameWrites("runRecord", stored, came, (stamp) => stamp !== "5", "3");
    // The copy changed the serial at 2, and another device then the pressure.
    const came = applyChange("runRecord", run("2", "Y"), new Map<string, unknown>([["header.surfacePressure", 1000]]), "5");
    expect(sameRun(run("1", "X"), came)).toBe(false);
    expect(sameRun(run("2", "Y"), came)).toBe(true);
    expect(sameRun(run("3", "Z"), came)).toBe(true);
    // Nor does a pressure changed here since, by itself, make it this installation's.
    const pressure = (record: MutableRecords["runRecord"]) => applyChange("runRecord", record, new Map<string, unknown>([["header.surfacePressure", 1010]]), "6");
    expect(sameRun(pressure(run("1", "X")), came)).toBe(false);
    expect(sameRun(pressure(run("1", "X")), applyChange("runRecord", run("2", ""), new Map<string, unknown>([["header.surfacePressure", 1000]]), "5"))).toBe(false);
    expect(sameRun(pressure(run("2", "Y")), came)).toBe(true);
    expect(sameRun(pressure(run("3", "")), came)).toBe(true);
  });

  it("is refused when it holds a field set after something that is still here", () => {
    const stored = applyChange("cellRecord", cell("1"), new Map([["notes", "n"]]), "3");
    expect(same(stored, applyChange("cellRecord", cell("1"), new Map([["doNotUseAfter", "2027-01-01"]]), "2"))).toBe(false);
  });
});

const KINDS: readonly MutableKind[] = ["runRecord", "cellRecord", "reminder", "settings"];

describe.each(KINDS)("merging versions of a %s, whichever way they arrive", (kind) => {
  it("gives every device the same valid record, whatever the order, the grouping, or repeats", () => {
    fc.assert(
      fc.property(writes, fc.array(fc.nat(1000), { minLength: 40, maxLength: 40 }), fc.constantFrom("pull" as const, "import" as const), (list, picks, source) => {
        const all = versions(kind, list);
        for (const version of all) expect(problemsOf[kind](version)).toEqual([]);
        const fold = (records: readonly MutableRecords[typeof kind][]) => records.slice(1).reduce((held, next) => mergeRecords(kind, held, next, source), records[0] as MutableRecords[typeof kind]);
        let used = 0;
        const next = () => picks[used++ % picks.length] ?? 0;
        // Merges any two of what is left until one is left, some of them put back to be merged again.
        const pool = [...all];
        for (let extra = 0; extra < 3; extra += 1) pool.push(all[next() % all.length] as MutableRecords[typeof kind]);
        while (pool.length > 1) {
          const [a] = pool.splice(next() % pool.length, 1);
          const [b] = pool.splice(next() % pool.length, 1);
          if (a === undefined || b === undefined) throw new Error("pool");
          const merged = mergeRecords(kind, a, b, source);
          expect(problemsOf[kind](merged)).toEqual([]);
          pool.push(merged);
        }
        const one = fold([all[0] as MutableRecords[typeof kind], ...all]);
        expect(synced(kind, pool[0] as MutableRecords[typeof kind])).toBe(synced(kind, one));
        // Sent and taken in elsewhere, it is the same record, and a second copy of it changes nothing.
        const sent = fromPull(kind, forSending(kind, one));
        expect(problemsOf[kind](sent)).toEqual([]);
        expect(synced(kind, sent)).toBe(synced(kind, one));
        expect(sameFields(kind, one, mergeRecords(kind, one, sent, "pull"))).toBe(true);
      }),
      { numRuns: 300 },
    );
  });

  it("is not changed by a version made only to be sent again", () => {
    fc.assert(
      fc.property(writes, fc.nat(14), (list, which) => {
        const all = versions(kind, list);
        const fold = (records: readonly MutableRecords[typeof kind][]) => records.reduce((held, next) => mergeRecords(kind, held, next, "pull"));
        const again = republished(kind, all[which % all.length] as MutableRecords[typeof kind], stamp(500, "device3"));
        const [plain, withAgain] = [fold(all), fold([...all, again])];
        expect(problemsOf[kind](again)).toEqual([]);
        expect(sameFields(kind, plain, withAgain)).toBe(true);
      }),
      { numRuns: 200 },
    );
  });
});

describe("the unit that merged settings name", () => {
  it("is only ever one that a version named", () => {
    fc.assert(
      fc.property(writes, (list) => {
        const all = versions("settings", list.map((write) => ({ ...write, stamps: write.stamps === "older" ? "kept" : write.stamps })));
        const unitOf = ({ generation, unitSerial, unitSerialGeneration = generation }: Settings) => (unitSerial === undefined || unitSerialGeneration !== generation ? undefined : `${String(generation)} ${unitSerial}`);
        const unit = unitOf(all.reduce((held, next) => mergeRecords("settings", held, next, "pull")));
        if (unit !== undefined) expect(all.map(unitOf)).toContain(unit);
      }),
      { numRuns: 1500 },
    );
  });
});

const cell = (at: number, fields: Partial<CellRecord> = {}): CellRecord => ({ id: ID, serial: "A-1", sensorType: "R22D", notes: "", deleted: false, ...fields, updated: stamp(at) });
const edit = <K extends MutableKind>(kind: K, record: MutableRecords[K], fields: Partial<MutableRecords[K]>, at: number, device?: string) =>
  applyChange(kind, record, changeBetween(kind, record, { ...record, ...fields }), stamp(at, device));

describe("what two devices each changed", () => {
  it("keeps an expiry date another device set, when an edit made without it is later", () => {
    const start = cell(1);
    const dated = edit("cellRecord", start, { doNotUseAfter: "2027-06" }, 2, "device2");
    const noted = edit("cellRecord", start, { notes: "spare" }, 3);
    expect(mergeRecords("cellRecord", noted, dated, "pull")).toMatchObject({ doNotUseAfter: "2027-06", notes: "spare", updated: noted.updated });
  });

  it("takes a version from before field stamps whole, as the app that wrote it did", () => {
    const dated = cell(2, { doNotUseAfter: "2027-06", manufactureMonth: "2025-01" });
    const cleared = cell(3, { manufactureMonth: "2025-01" });
    for (const [a, b] of [[dated, cleared], [cleared, dated]] as const) {
      expect(mergeRecords("cellRecord", a, b, "import")).toMatchObject({ manufactureMonth: "2025-01", updated: stamp(3) });
      expect(mergeRecords("cellRecord", a, b, "import")).not.toHaveProperty("doNotUseAfter");
    }
    // Also once this build has written the record again, and for one that was edited without the date.
    expect(mergeRecords("cellRecord", edit("cellRecord", cleared, { notes: "spare" }, 4), dated, "import")).not.toHaveProperty("doNotUseAfter");
    // A date that is set later stands.
    expect(mergeRecords("cellRecord", cleared, edit("cellRecord", dated, { doNotUseAfter: "2028-01" }, 4, "device2"), "pull").doNotUseAfter).toBe("2028-01");
    const reminder: ReminderRecord = { ...FIRST.reminder, updated: stamp(3) };
    expect(mergeRecords("reminder", reminder, { ...reminder, lastDoneOn: "2026-12-01", updated: stamp(2) }, "import")).not.toHaveProperty("lastDoneOn");
    const settings: Settings = { pressureUnit: "bar", idleGapThresholdSeconds: 900, updated: stamp(3) };
    expect(mergeRecords("settings", settings, { ...settings, diverName: "Ana", theme: "system", linearityThresholds: { betweenCells: 0.04, absolute: 0.06 }, updated: stamp(2) }, "import")).toMatchObject({ idleGapThresholdSeconds: 900 });
    for (const name of ["diverName", "theme", "linearityThresholds"]) expect(mergeRecords("settings", settings, { ...settings, diverName: "Ana", theme: "system", linearityThresholds: { betweenCells: 0.04, absolute: 0.06 }, updated: stamp(2) }, "import")).not.toHaveProperty(name);
    const run = { ...FIRST.runRecord, updated: stamp(3) };
    expect(mergeRecords("runRecord", run, { ...run, header: { diver: "Ana", buddy: "Sam", location: "Reef", unitSerial: "OC-7", surfacePressure: "1013" }, updated: stamp(2) }, "import").header).toEqual(run.header);
  });

  it("never pairs one device's generation with a serial that another entered for the other", () => {
    const start: Settings = { pressureUnit: "bar", generation: "gen1", unitSerial: "A", updated: stamp(1) };
    const moved = edit("settings", edit("settings", start, { generation: "gen2" }, 2), { unitSerial: "B" }, 3);
    const other = edit("settings", start, { unitSerial: "C" }, 4, "device2");
    for (const [a, b] of [[moved, other], [other, moved]] as const) expect(mergeRecords("settings", a, b, "import")).toMatchObject({ generation: "gen1", unitSerial: "C", unitSerialGeneration: "gen1" });
    // A serial goes along when its own device changes the generation.
    expect(edit("settings", start, { generation: "gen2" }, 2)).toMatchObject({ generation: "gen2", unitSerial: "A", unitSerialGeneration: "gen2" });
    // A device that has no serial takes one, for the generation it was entered for only.
    const fresh = (generation: "gen1" | "gen2") => applyChange("settings", undefined, new Map([["pressureUnit", "bar"], ["generation", generation]]), stamp(5, "device3"));
    expect(mergeRecords("settings", fresh("gen1"), other, "pull")).toMatchObject({ generation: "gen1", unitSerial: "C", unitSerialGeneration: "gen1" });
    expect(mergeRecords("settings", fresh("gen2"), other, "pull")).toMatchObject({ generation: "gen2", unitSerial: "C", unitSerialGeneration: "gen1" });
  });

  it("keeps a removal against the value removed, and a value set after it", () => {
    const dated = edit("cellRecord", cell(1), { doNotUseAfter: "2027-06" }, 2);
    const removed = edit("cellRecord", dated, { doNotUseAfter: undefined } as never, 3);
    expect(mergeRecords("cellRecord", dated, removed, "pull")).not.toHaveProperty("doNotUseAfter");
    // An older build that left the map behind still carries the removal.
    const carried = { ...cell(4, { notes: "x" }), fieldStamps: removed.fieldStamps } as CellRecord;
    expect(cellRecordProblems(carried)).toEqual([]);
    expect(mergeRecords("cellRecord", carried, dated, "pull")).not.toHaveProperty("doNotUseAfter");
    const again = edit("cellRecord", dated, { doNotUseAfter: "2028-01" }, 5, "device2");
    expect(mergeRecords("cellRecord", carried, again, "pull").doNotUseAfter).toBe("2028-01");
  });

  it("under one stamp keeps a value over a removal, and the same one of two values, whichever is stored", () => {
    const dated = edit("cellRecord", cell(1), { doNotUseAfter: "2027-06" }, 2);
    // A build without field stamps dropped the date and left the map that still names it.
    const { doNotUseAfter, ...rest } = { ...dated, notes: "x", updated: stamp(4) };
    expect(doNotUseAfter).toBe("2027-06");
    // Two copies of one installation gave one stamp to two edits.
    const other = edit("cellRecord", cell(1), { doNotUseAfter: "2027-01" }, 2);
    for (const [a, b, kept] of [[dated, rest, "2027-06"], [dated, other, "2027-01"]] as const) {
      expect(mergeRecords("cellRecord", a, b, "pull").doNotUseAfter).toBe(kept);
      expect(mergeRecords("cellRecord", b, a, "pull").doNotUseAfter).toBe(kept);
    }
  });

  it("keeps each threshold, and the default for one that was put back to it", () => {
    const start: Settings = { pressureUnit: "bar", updated: stamp(0) };
    const [a, b] = [edit("settings", start, { linearityThresholds: { betweenCells: 0.04 } }, 1), edit("settings", start, { linearityThresholds: { absolute: 0.06 } }, 2, "device2")];
    const both = mergeRecords("settings", a, b, "pull");
    expect(both.linearityThresholds).toEqual({ betweenCells: 0.04, absolute: 0.06 });
    const defaults = edit("settings", both, { linearityThresholds: undefined } as never, 3);
    expect(defaults).not.toHaveProperty("linearityThresholds");
    const later = edit("settings", both, { linearityThresholds: { ...both.linearityThresholds, absolute: 0.08 } }, 4, "device2");
    expect(mergeRecords("settings", defaults, later, "pull").linearityThresholds).toEqual({ absolute: 0.08 });
  });

  it("keeps a reminder's last-done date when its interval is changed elsewhere", () => {
    const start: ReminderRecord = { ...FIRST.reminder, updated: stamp(1) };
    const done = edit("reminder", start, { lastDoneOn: "2026-12-19" }, 2);
    const shorter = edit("reminder", start, { interval: { count: 6, unit: "months" } }, 3, "device2");
    expect(mergeRecords("reminder", done, shorter, "pull")).toMatchObject({ lastDoneOn: "2026-12-19", interval: { count: 6, unit: "months" } });
  });
});

describe("a tombstone", () => {
  it("is final whatever the stamps, and is the same record whoever deleted it", () => {
    const later = cell(9, { notes: "spare" });
    const gone = tombstoneOf("cellRecord", ID, stamp(2));
    for (const pair of [[later, gone], [gone, later]] as const) expect(mergeRecords("cellRecord", pair[0], pair[1], "pull")).toEqual(gone);
    expect(mergeRecords("cellRecord", gone, tombstoneOf("cellRecord", ID, stamp(4)), "pull").updated).toBe(stamp(4));
    // 0.1.0 kept a deleted reminder's interval.
    const old: ReminderRecord = { id: ID, title: "", interval: { count: 6, unit: "months" }, noticeDays: 0, notes: "", updated: stamp(2), deleted: true };
    expect(mergeRecords("reminder", old, old, "import")).toEqual(tombstoneOf("reminder", ID, stamp(2)));
  });

  it("carries no field stamps", () => {
    expect(cellRecordProblems({ ...tombstoneOf("cellRecord", ID, stamp(2)), fieldStamps: { at: stamp(2), stamps: {} } })).not.toEqual([]);
  });
});

describe("the fields that stay on the device", () => {
  const mine: Settings = { pressureUnit: "bar", diverName: "Ana", unitSerial: "OC-7", updated: stamp(1) };

  it("are never sent, and a pull never changes them", () => {
    const theirs = edit("settings", { ...mine, diverName: "Ben" }, { pressureUnit: "psi" }, 5, "device2");
    expect(forSending("settings", theirs)).not.toHaveProperty("diverName");
    expect(forSending("settings", theirs)).toHaveProperty("unitSerial", "OC-7");
    expect(JSON.stringify(forSending("settings", theirs))).not.toMatch(/diverName|deviceOnly/);
    expect(mergeRecords("settings", mine, theirs, "pull")).toMatchObject({ pressureUnit: "psi", diverName: "Ana", unitSerial: "OC-7" });
    expect(fromPull("settings", theirs)).not.toHaveProperty("diverName");
    const run = applyChange("runRecord", undefined, changeBetween("runRecord", undefined, { ...FIRST.runRecord, header: { diver: "Ana", buddy: "Sam", location: "Reef", unitSerial: "OC-7", surfacePressure: "1013" } }), stamp(1), ID);
    expect(forSending("runRecord", run).header).toEqual({ diver: "", buddy: "", location: "", unitSerial: "OC-7", surfacePressure: "1013" });
    expect(forSending("runRecord", run).fieldStamps).toEqual({ at: stamp(1), stamps: { "header.surfacePressure": stamp(1), "header.unitSerial": stamp(1) } });
    // Nor does a pull take one that a page holds all the same.
    expect(mergeRecords("runRecord", { ...FIRST.runRecord, updated: stamp(0) }, run, "pull").header).toMatchObject({ diver: "", buddy: "", unitSerial: "OC-7" });
  });

  it("merge by stamps of their own in an import, so an export restores them", () => {
    const newer = edit("settings", mine, { diverName: "Ana B" }, 5);
    expect(mergeRecords("settings", mine, newer, "import").diverName).toBe("Ana B");
    expect(mergeRecords("settings", newer, mine, "import").diverName).toBe("Ana B");
    // The same version without them, as another device was sent it, does not empty them.
    const bare = fromPull("settings", forSending("settings", newer));
    for (const [a, b] of [[bare, newer], [newer, bare]] as const) expect(mergeRecords("settings", a, b, "import").diverName).toBe("Ana B");
    // Nor does a version another device made of that one since, whatever its stamp.
    const again = edit("settings", republished("settings", bare, stamp(8, "device2")), { theme: "system" }, 9, "device2");
    for (const [a, b] of [[again, newer], [newer, again]] as const) expect(mergeRecords("settings", a, b, "import")).toMatchObject({ diverName: "Ana B", theme: "system" });
    // One that was cleared stays cleared when an older export comes back.
    const cleared = edit("settings", newer, { diverName: undefined } as never, 10);
    expect(mergeRecords("settings", cleared, newer, "import")).not.toHaveProperty("diverName");
  });

  it("include one that only a newer build knows, by its record's word", () => {
    const newer = { ...mine, fieldStamps: { at: stamp(1), stamps: { pressureUnit: stamp(1), unitSerial: stamp(1) }, deviceOnly: { diverName: stamp(1), nickname: stamp(1) } }, nickname: "An" } as Settings;
    expect(settingsProblems(newer)).toEqual([]);
    const taken = mergeRecords("settings", { pressureUnit: "psi", updated: stamp(0) }, newer, "import");
    expect(taken).toMatchObject({ nickname: "An", diverName: "Ana" });
    expect(JSON.stringify(forSending("settings", edit("settings", taken, { theme: "system" }, 2)))).not.toMatch(/nickname|Ana/);
  });

  it("read as the live app stored them, without a stamp, and so does the unit serial that syncs now", () => {
    const live = { pressureUnit: "bar", diverName: "Ana", unitSerial: "OC-7", updated: stamp(3), fieldStamps: { at: stamp(3), stamps: { pressureUnit: stamp(1) } } } as Settings;
    expect(settingsProblems(live)).toEqual([]);
    const next = edit("settings", live, { theme: "system" }, 4);
    expect(next.fieldStamps).toEqual({ at: stamp(4), stamps: { pressureUnit: stamp(1), theme: stamp(4), unitSerial: stamp(3) }, deviceOnly: { diverName: stamp(3) } });
    expect(settingsProblems(next)).toEqual([]);
  });
});

describe("settings that hold keys named like a record's own", () => {
  it("are still the settings", () => {
    const odd = { pressureUnit: "psi", id: "extra", deleted: true, updated: stamp(2) } as unknown as Settings;
    expect(settingsProblems(odd)).toEqual([]);
    expect(recordId("settings", odd)).toBe("settings");
    expect(isDeleted("settings", odd)).toBe(false);
    const merged = mergeRecords("settings", { pressureUnit: "bar", theme: "system", updated: stamp(1) }, odd, "pull");
    expect(merged).toMatchObject({ pressureUnit: "psi", id: "extra", deleted: true });
    expect(forSending("settings", merged)).toMatchObject({ id: "extra", deleted: true });
  });
});

describe("a write", () => {
  it("stamps only what it changes, and a form never removes a key it does not know", () => {
    const start = { ...cell(1), colour: "red" } as CellRecord;
    const form = { id: ID, serial: "A-1", sensorType: "R22D", notes: "spare", deleted: false };
    const saved = applyChange("cellRecord", start, formChange("cellRecord", start, form), stamp(2));
    expect(saved).toMatchObject({ notes: "spare", colour: "red", fieldStamps: { at: stamp(2), stamps: { notes: stamp(2), serial: stamp(1), colour: stamp(1) } } });
    expect(republished("cellRecord", saved, stamp(3)).fieldStamps?.stamps).toEqual(saved.fieldStamps?.stamps);
  });

  it("does not mix up a key that holds a dot with a member of that name", () => {
    const start = { pressureUnit: "bar", "signals.sound": "own", signals: { sound: false }, updated: stamp(1) } as Settings;
    const quiet = edit("settings", start, { signals: undefined } as never, 2);
    expect(quiet).toMatchObject({ "signals.sound": "own" });
    expect(quiet).not.toHaveProperty(["signals"]);
    expect(quiet.fieldStamps?.stamps).toMatchObject({ "signals.sound": stamp(2), "signals\\.sound": stamp(1) });
  });
});

describe("field stamps the codec refuses", () => {
  const good = edit("cellRecord", cell(1), { notes: "spare" }, 2);
  const withMap = (stamps: Record<string, unknown>, at: unknown = good.updated) => cellRecordProblems({ ...good, fieldStamps: { at, stamps } });
  const all = { ...good.fieldStamps?.stamps };

  it("are ones that leave out a value, name no field, or are later than the version", () => {
    expect(cellRecordProblems(good)).toEqual([]);
    const { notes: left, ...without } = all;
    expect(left).toBe(good.updated);
    expect(withMap(without)).toHaveLength(1);
    for (const name of ["id", "updated", "fieldStamps", "a.b", "a\\", "a\\b"]) expect(withMap({ ...all, [name]: stamp(1) })).toHaveLength(1);
    expect(withMap({ ...all, notes: stamp(3) })).toHaveLength(1);
    expect(withMap({ ...all, notes: "soon" })).toHaveLength(1);
    expect(withMap(all, stamp(3))).not.toEqual([]);
    expect(withMap(all, "soon")).toHaveLength(1);
    // A key this build does not know may lack one, and a removed field has one with no value.
    expect(cellRecordProblems({ ...good, colour: "red" })).toEqual([]);
    expect(withMap({ ...all, doNotUseAfter: stamp(1) })).toEqual([]);
    const settings = edit("settings", { pressureUnit: "bar", diverName: "Ana", updated: stamp(1) }, { pressureUnit: "psi" }, 2);
    expect(settingsProblems(settings)).toEqual([]);
    for (const name of ["diverName", "signals", "linearityThresholds"]) expect(settingsProblems({ ...settings, fieldStamps: { at: settings.updated, stamps: { ...settings.fieldStamps?.stamps, [name]: stamp(1) } } })).toHaveLength(1);
  });
});

describe("keys this build does not know, in imports", () => {
  it("merge the same in any order, with a null, an empty text, a value, or none", () => {
    const at = "1797681600000-0000-aaaaaaaaaaaaaaaa";
    const versions = [undefined, null, "", "x", "y"].map((later) => ({ pressureUnit: "psi", updated: at, ...(later === undefined ? {} : { later }) }) as unknown as Settings);
    const merge = (a: Settings, b: Settings) => mergeRecords("settings", a, b, "import");
    const laterOf = (record: Settings) => (record as unknown as { later?: unknown }).later;
    for (const a of versions) for (const b of versions) for (const c of versions) {
      expect(laterOf(merge(merge(a, b), c))).toBe(laterOf(merge(a, merge(b, c))));
      expect(laterOf(merge(a, b))).toBe(laterOf(merge(b, a)));
    }
  });
});
