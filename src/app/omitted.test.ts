import { describe, expect, it } from "vitest";
import { foldRun, type RunEvent, lastWork } from "../engine";
import { as010, finish, handOf } from "../engine/testing/release010";
import { driveRun, type DrivenRun } from "../engine/testing/realRuns";
import type { ChecklistDefinition } from "../checklists/types";
import { contentFor, findStep } from "./content";
import { latestShownUnknown, latestUnknown, newerUnresolvedDiveTime } from "./omitted";
import { isUnresolved } from "./standing";
import { nextList } from "./startBasis";
import type { LoadedRun } from "./store";

function loaded(events: readonly RunEvent[]): LoadedRun {
  const state = foldRun(events);
  if (state === null) throw new Error("no run");
  const content = contentFor(state.content);
  return { runId: state.runId, state, events, ...(content === undefined ? {} : { content }) };
}

/** A Post Dive that 0.1.0 recorded on one device but for its finish, which another device recorded. */
function handedOver(driven: DrivenRun): LoadedRun {
  const other = handOf(driven, driven.events.map(as010), "device2", 9, as010);
  finish(other);
  return loaded(other.events());
}

describe.each(["gen1", "gen2"] as const)("a Post Dive whose records do not count, %s", (generation) => {
  const assembly = loaded(driveRun({ kind: "assembly", generation, seed: 201, startSeconds: 0 }).events);
  const postDive = handedOver(driveRun({ kind: "postDive", generation, seed: 202, startSeconds: 20_000, end: "none" }));
  const built = lastWork(assembly.state);
  const settings = { generation, pressureUnit: "bar", idleGapThresholdSeconds: 1800, updated: "" } as const;

  it("still says that a dive came after the build, so Preflight is not suggested on it", () => {
    expect(postDive.state.status).toBe("completed");
    expect(isUnresolved(postDive)).toBe(true);
    const nowMs = Date.parse(postDive.state.endedAt ?? "") + 60_000;
    expect(nextList({ runs: [assembly], settings }, nowMs).primary.kind).toBe("preflight");
    expect(nextList({ runs: [assembly, postDive], settings }, nowMs)).toMatchObject({ reason: "after-day", primary: { kind: "assembly" } });
    // Another unit's says nothing about this one.
    const other = { ...postDive, header: { diver: "", unitSerial: "B", location: "", buddy: "" } };
    expect(nextList({ runs: [assembly, other], settings: { ...settings, unitSerial: "A" } }, nowMs).primary.kind).toBe("preflight");
  });

  it("holds a dive time that a total since the build leaves out", () => {
    expect(newerUnresolvedDiveTime([assembly, postDive], built)).toBe(true);
    // Without the content version a number in minutes may be one, and no other number is.
    const { content, ...unknown } = postDive;
    expect(content).toBeDefined();
    expect(newerUnresolvedDiveTime([unknown], built)).toBe(true);
    const inVolts = unknown.events.map((event) => (event.type !== "step.completed" ? event : {
      ...event,
      values: Object.fromEntries(Object.entries(event.values).map(([id, value]) => [id, value.kind === "number" ? { ...value, unit: "V" as const } : value])),
    }));
    expect(newerUnresolvedDiveTime([{ ...unknown, events: inVolts }], built)).toBe(false);
    const diveAt = postDive.events.find((event) => event.type === "step.completed" && Object.values(event.values).some((value) => value.kind === "number" && value.unit === "min"))?.hlc ?? "";
    expect(newerUnresolvedDiveTime([postDive], { at: postDive.state.lastWorkAt, hlc: diveAt })).toBe(false);
    // By the stamps, whatever the clock said.
    expect(newerUnresolvedDiveTime([{ ...postDive, events: postDive.events.map((event) => ({ ...event, at: "2020-01-01T00:00:00.000Z" })) }], built)).toBe(true);
    expect(newerUnresolvedDiveTime([assembly, postDive], lastWork(postDive.state))).toBe(false);
    expect(newerUnresolvedDiveTime([loaded(driveRun({ kind: "postDive", generation, seed: 202, startSeconds: 20_000 }).events)], built)).toBe(false);
  });
});

describe("whether the latest run or value may not be the latest", () => {
  const moment = (at: string, stamped: string, device: string) => ({ at: `2026-12-19T${at}:00.000Z`, hlc: `${String(Date.parse(`2026-12-19T${stamped}:00.000Z`))}-0000-${device}` });
  /** A run with one number recorded at `read`, last worked on at `worked`. */
  const of = (kind: string, read: ReturnType<typeof moment>, worked: ReturnType<typeof moment>, value: object = { kind: "number", raw: "10", unit: "mV" }) =>
    ({ runId: `${kind}-${read.hlc}`, state: { kind, status: "completed", lastWorkAt: worked.at, lastWorkHlc: worked.hlc }, events: [{ type: "step.completed", stepId: "s", ...read, values: { f: value } }] }) as unknown as LoadedRun;
  // One device's clock ran five hours ahead at 08:00 and was then set right, so it stamps late.
  const [late, later] = [moment("09:00", "14:00", "device1"), moment("09:18", "14:05", "device1")];
  const [other, otherEnd] = [moment("09:05", "09:05", "device2"), moment("09:12", "09:12", "device2")];

  it("is so when two devices' clocks disagree on the runs", () => {
    expect(latestUnknown([of("assembly", late, late), of("survival", other, other)])).toBe(true);
    expect(latestUnknown([of("assembly", late, late), of("preflight", other, other)])).toBe(false);
    expect(latestUnknown([of("assembly", late, later)])).toBe(false);
    expect(latestUnknown([])).toBe(false);
  });

  it("is so when two of one kind of build disagree and the other kind came last", () => {
    const mark = { kind: "toggle", on: true };
    const [here, there] = [of("assembly", late, late, mark), of("assembly", moment("10:00", "10:00", "device2"), moment("10:00", "10:00", "device2"), mark)];
    const after = moment("11:00", "14:05", "device1");
    expect(latestUnknown([here, there, of("survival", after, after, mark)])).toBe(true);
    expect(latestUnknown([here, of("survival", after, after, mark)])).toBe(false);
    // Nor does one of the same kind that was abandoned hide it.
    const abandoned = of("assembly", after, after, mark);
    expect(latestUnknown([here, there, { ...abandoned, state: { ...abandoned.state, status: "abandoned" } }])).toBe(true);
  });

  it("is so when they agree on the runs, and not on what was read last in them", () => {
    expect(latestUnknown([of("assembly", late, later), of("assembly", other, otherEnd)])).toBe(true);
    // Only a number is shown as the latest of its kind.
    const mark = { kind: "toggle", on: true };
    expect(latestUnknown([of("assembly", late, later, mark), of("assembly", other, otherEnd, mark)])).toBe(false);
  });

  it("goes by what stands in a run that counts, not by a reading that was reopened and then skipped", () => {
    const counts = (device: string, base: number, end: number, skipped: boolean, hlcShift = 0): LoadedRun => {
      const driven = driveRun({ kind: "survival", generation: "gen1", seed: base, startSeconds: base });
      const events = driven.events.map((event) => ({ ...event, hlc: `${String(Date.parse(event.at) + hlcShift * 1000).padStart(13, "0")}-0000-${device}` })) as readonly RunEvent[];
      const run = loaded(events);
      const steps = Object.fromEntries(Object.entries(run.state.steps).map(([id, step]) => [id, skipped ? { ...step, status: "skipped" as const } : step]));
      return { ...run, state: { ...run.state, steps, lastWorkAt: new Date(Date.parse(run.state.startedAt) + end * 1000).toISOString(), lastWorkHlc: `${String(Date.parse(run.state.startedAt) + (end + hlcShift) * 1000)}-0000-${device}` } };
    };
    // The readings disagree and the ends do not: the first device was finished after the second.
    const [first, second] = [counts("device1", 1000, 90_000, false, 50_000), counts("device2", 3000, 80_000, false)];
    expect(isUnresolved(first)).toBe(false);
    expect(latestUnknown([first, second])).toBe(true);
    // A later run in which nothing stands hides that no more than it raises it alone.
    expect(latestUnknown([first, second, counts("device1", 100_000, 90_000, true, 50_000)])).toBe(true);
    expect(latestUnknown([first, counts("device2", 3000, 80_000, true)])).toBe(false);
  });

  /** A finished run holding one reading of a gas, read then, and last worked on then. */
  const base = loaded(driveRun({ kind: "survival", generation: "gen1", seed: 1, startSeconds: 0 }).events);
  const gasOf = (stepId: string) => findStep(base.content?.definition as ChecklistDefinition, stepId)?.step.fields.flatMap((field) => (field.kind === "number" && field.cell !== undefined ? [field.cell.gas] : []))[0];
  const read = (runId: string, times: { readonly air?: ReturnType<typeof moment>; readonly oxygen?: ReturnType<typeof moment> }, worked: ReturnType<typeof moment>): LoadedRun => {
    const steps = Object.fromEntries(Object.entries(base.state.steps).flatMap(([id, step]) => {
      const gas = gasOf(id);
      if (gas === undefined) return [];
      const time = times[gas];
      // The voltages of the same step are left out: they would tell of the clocks too.
      const values = Object.fromEntries(Object.entries(step.values).filter(([, value]) => value.kind === "number" && value.unit === "mV"));
      return [[id, time === undefined ? { ...step, status: "skipped" as const } : { ...step, values, completedAt: time.at, completedHlc: time.hlc }]];
    }));
    return { ...base, runId, state: { ...base.state, runId, steps, lastWorkAt: worked.at, lastWorkHlc: worked.hlc } };
  };

  it("looks at each gas by itself, as the charts do", () => {
    const here = read("a", { air: moment("09:00", "14:00", "device1"), oxygen: moment("09:10", "14:01", "device1") }, moment("09:25", "14:02", "device1"));
    const there = read("b", { air: other }, moment("09:20", "09:20", "device2"));
    expect(Object.keys(here.state.steps).length).toBeGreaterThan(1);
    expect(latestUnknown([here, there])).toBe(true);
    expect(latestUnknown([here, read("b", { air: moment("08:55", "08:55", "device2") }, moment("09:20", "09:20", "device2"))])).toBe(false);
  });

  it("looks at the readings that make a ratio by themselves, as the ratio chart does", () => {
    const [morning, noon] = [moment("09:00", "14:00", "device1"), moment("10:00", "10:00", "device2")];
    const [air, oxygen] = [moment("11:00", "14:05", "device1"), moment("11:30", "14:06", "device1")];
    const pairs = [read("a", { air: morning, oxygen: morning }, morning), read("b", { air: noon, oxygen: noon }, noon)];
    const halves = [read("c", { air }, air), read("d", { oxygen }, oxygen)];
    expect(latestUnknown([...pairs, ...halves])).toBe(true);
    expect(latestUnknown([...pairs.slice(0, 1), ...halves])).toBe(false);
    // Air read as zero makes no ratio, so a later pair with it hides nothing.
    const both = read("e", { air: oxygen, oxygen }, oxygen);
    const zeroed = { ...both, state: { ...both.state, steps: Object.fromEntries(Object.entries(both.state.steps).map(([id, step]) => [id, gasOf(id) === "air" ? { ...step, values: Object.fromEntries(Object.entries(step.values).map(([field, value]) => [field, value.kind === "number" ? { ...value, raw: "0" } : value])) } : step])) } };
    expect(latestUnknown([...pairs, both])).toBe(false);
    expect(latestUnknown([...pairs, zeroed])).toBe(true);
  });

  it("puts the readings of a deleted cell with those of no cell, as the position's chart does", () => {
    const of = (run: LoadedRun, cellId: string | undefined): LoadedRun => ({ ...run, state: { ...run.state, steps: Object.fromEntries(Object.entries(run.state.steps).map(([id, step]) => [id, { ...step, values: Object.fromEntries(Object.entries(step.values).flatMap(([field, value]) => (value.kind !== "number" ? [] : [[field, { kind: value.kind, raw: value.raw, unit: value.unit, ...(cellId === undefined ? {} : { cellId }) }]]))) }])) } });
    const both = (runId: string, time: ReturnType<typeof moment>) => read(runId, { air: time, oxygen: time }, time);
    const runs = [
      of(both("a", moment("09:00", "14:00", "device1")), undefined),
      of(both("b", moment("10:00", "10:00", "device2")), "deleted"),
      of(both("c", moment("11:00", "14:05", "device1")), "kept"),
    ];
    expect(latestUnknown(runs, undefined, new Set(["kept"]))).toBe(true);
    expect(latestUnknown(runs, undefined, new Set(["kept", "deleted"]))).toBe(false);
  });

  it("is so on Status when the charts' own readings are in doubt, whatever a run outside the range says", () => {
    const now = Date.parse("2027-01-18T08:50:00.000Z");
    const start = (run: LoadedRun, at: string): LoadedRun => ({ ...run, state: { ...run.state, startedAt: `2026-12-19T${at}:00.000Z` } });
    // The readings disagree and the ends do not. Of the run before the range, neither is in doubt.
    const mine = start(read("a", { air: late }, moment("09:15", "14:02", "device1")), "08:51");
    const theirs = start(read("b", { air: other }, moment("09:10", "09:10", "device2")), "08:51");
    const before = start(read("c", { air: moment("09:30", "14:05", "device1") }, moment("09:30", "14:05", "device1")), "08:45");
    expect(latestShownUnknown([mine, theirs, before], "30d", now)).toBe(true);
    expect(latestShownUnknown([mine, theirs, before], "all", now)).toBe(false);
    expect(latestShownUnknown([mine, before], "30d", now)).toBe(false);
  });
});
