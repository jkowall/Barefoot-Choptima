import { describe, expect, it } from "vitest";
import type { Settings } from "../../storage";
import type { LoadedRun } from "../store";
import { driveRun } from "../../engine/testing/realRuns";
import { getChecklistText } from "../../checklists";
import { runCellReadings } from "../../engine";
import { byReadingTime, cellReadingStamp, newerUnreadableReading, otherUnitBuildCount, recentBuilds, REPORT_BUILD_COUNT, unitBuilds } from "./builds";

/** One entry that says nothing came before it: whole and in order, with no list needed to tell (engine.md 5.17). */
const RECORDED = [{ id: "e1", runId: "r", hlc: "1797000000000-0000-device1", at: "2026-12-01T09:00:00.000Z", after: [], type: "run.started", content: {}, kind: "assembly", generation: "gen1" }];

/** A run with one completed step holding one value recorded for `cellId`. */
function run(cellId: string, completedAt: string, readable: boolean, completedHlc = completedAt): LoadedRun {
  return {
    runId: `run-${cellId}-${completedAt}`,
    events: RECORDED,
    state: { lastWorkHlc: completedHlc, steps: { s1: { status: "completed", completedAt, completedHlc, values: { c1: { kind: "number", raw: "10.1", unit: "mV", cellId } } } } },
    ...(readable ? { content: {} } : {}),
  } as unknown as LoadedRun;
}

const moment = (hlc: string) => ({ at: hlc, hlc });

describe("newerUnreadableReading", () => {
  it("finds a newer reading of the cell only in a run whose content version is not held", () => {
    expect(newerUnreadableReading([run("A", "2026-12-02T10:00:00Z", false)], "A", moment("2026-12-01T10:00:00Z"))).toBe(true);
    expect(newerUnreadableReading([run("A", "2026-11-30T10:00:00Z", false)], "A", moment("2026-12-01T10:00:00Z"))).toBe(false);
    expect(newerUnreadableReading([run("A", "2026-12-02T10:00:00Z", true)], "A", moment("2026-12-01T10:00:00Z"))).toBe(false);
    expect(newerUnreadableReading([run("B", "2026-12-02T10:00:00Z", false)], "A", moment("2026-12-01T10:00:00Z"))).toBe(false);
    // With no readable reading at all, any unreadable one counts.
    expect(newerUnreadableReading([run("A", "2026-11-30T10:00:00Z", false)], "A")).toBe(true);
  });
});

describe("byReadingTime", () => {
  it("orders runs by when their cell readings were taken, not when they were finished", () => {
    // Runs whose content version is not held, so their step completions stand for the readings.
    const older = { ...run("A", "2026-12-01T10:00:00Z", false), runId: "older", state: { ...run("A", "2026-12-01T10:00:00Z", false).state, endedAt: "2026-12-05T10:00:00Z" } } as LoadedRun;
    const newer = { ...run("A", "2026-12-03T10:00:00Z", false), runId: "newer", state: { ...run("A", "2026-12-03T10:00:00Z", false).state, endedAt: "2026-12-03T11:00:00Z" } } as LoadedRun;
    expect(byReadingTime([older, newer]).map((item) => item.runId)).toEqual(["newer", "older"]);
  });
});

describe("cellReadingStamp", () => {
  it("takes a readable run's cell readings, registered cell or not, over when the run ended", () => {
    const driven = driveRun({ kind: "survival", generation: "gen1", seed: 11, startSeconds: 0 });
    const readings = runCellReadings(driven.definition, driven.state);
    expect(readings.length).toBeGreaterThan(0);
    expect(readings.every((reading) => reading.cellId === undefined)).toBe(true);
    const latest = [...readings.map((reading) => reading.hlc)].sort().at(-1);
    const loaded = { runId: driven.state.runId, events: driven.events, state: { ...driven.state, endedAt: "2030-01-01T00:00:00.000Z" }, content: { definition: driven.definition, text: getChecklistText(driven.definition.id, "original") } } as unknown as LoadedRun;
    expect(cellReadingStamp(loaded)).toBe(latest);
  });
});

/** Settings that name the unit's serial, and its generation when one is given. */
const unit = (unitSerial: string | undefined, generation?: "gen1" | "gen2"): Settings => ({ pressureUnit: "bar", updated: "1", ...(unitSerial === undefined ? {} : { unitSerial }), ...(generation === undefined ? {} : { generation }) });

/** A completed build, optionally recorded for a unit serial. */
function build(runId: string, endedAt: string, unitSerial?: string, kind = "assembly", lastWorkHlc = endedAt): LoadedRun {
  return {
    runId,
    events: RECORDED,
    state: { runId, kind, status: "completed", startedAt: endedAt, endedAt, lastWorkHlc, steps: {} },
    ...(unitSerial === undefined ? {} : { header: { unitSerial } }),
  } as unknown as LoadedRun;
}

describe("the builds a unit report lists", () => {
  const runs = [
    build("a", "2026-12-01T10:00:00Z", "SN-1"),
    build("b", "2026-12-03T10:00:00Z", "SN-2"),
    build("c", "2026-12-02T10:00:00Z"),
    build("d", "2026-12-04T10:00:00Z", " SN-1 "),
    build("e", "2026-12-05T10:00:00Z", "SN-1", "preflight"),
  ];

  it("keeps this serial's builds and builds with no recorded serial, newest first, and counts the others", () => {
    expect(unitBuilds(runs, unit("SN-1")).map((run) => run.runId)).toEqual(["d", "c", "a"]);
    expect(otherUnitBuildCount(runs, unit("SN-1"))).toBe(1);
  });

  it("keeps every build when Settings holds no serial or a blank one", () => {
    expect(unitBuilds(runs).map((run) => run.runId)).toEqual(["d", "b", "c", "a"]);
    expect(unitBuilds(runs, unit("  ")).map((run) => run.runId)).toEqual(["d", "b", "c", "a"]);
    expect(otherUnitBuildCount(runs, unit("  "))).toBe(0);
  });

  it("leaves out the other generation's builds, and a serial entered for a unit of that one", () => {
    const of = (item: LoadedRun, generation: "gen1" | "gen2") => ({ ...item, state: { ...item.state, generation } });
    const both = [of(build("a", "2026-12-01T10:00:00Z"), "gen1"), of(build("b", "2026-12-03T10:00:00Z", "SN-2"), "gen2")];
    expect(unitBuilds(both, unit("SN-1", "gen2"))).toEqual([]);
    expect(otherUnitBuildCount(both, unit("SN-1", "gen2"))).toBe(2);
    expect(unitBuilds(both, unit(undefined, "gen2")).map((item) => item.runId)).toEqual(["b"]);
    expect(unitBuilds(both, { ...unit("SN-1", "gen2"), unitSerialGeneration: "gen1" }).map((item) => item.runId)).toEqual(["b"]);
  });

  it("puts a build made after the clock was set right before one dated ahead", () => {
    const later = [build("ahead", "2027-12-01T10:00:00Z", undefined, "assembly", "1"), build("right", "2026-12-01T10:00:00Z", undefined, "assembly", "2")];
    expect(unitBuilds(later).map((item) => item.runId)).toEqual(["right", "ahead"]);
    const [ahead, right] = [run("A", "2027-12-01T10:00:00Z", false, "1"), run("A", "2026-12-01T10:00:00Z", false, "2")];
    expect(byReadingTime([ahead, right])).toEqual([right, ahead]);
    expect(newerUnreadableReading([right], "A", moment("1"))).toBe(true);
    expect(newerUnreadableReading([ahead], "A", moment("2"))).toBe(false);
  });

  it("counts an unreadable reading that another device's clock puts after the one shown", () => {
    const stamp = (at: string, device: string) => `${String(Date.parse(at))}-0000-${device}`;
    const unreadable = run("A", "2026-12-01T11:00:00Z", false, stamp("2026-12-01T11:00:00Z", "device2"));
    const shown = (at: string) => ({ at, hlc: stamp("2026-12-01T14:00:00Z", "device1") });
    expect(newerUnreadableReading([unreadable], "A", shown("2026-12-01T09:00:00Z"))).toBe(true);
    expect(newerUnreadableReading([unreadable], "A", shown("2026-12-01T12:00:00Z"))).toBe(false);
  });

  it("lists at most ten builds", () => {
    const many = Array.from({ length: 12 }, (_, i) => build(`r${String(i).padStart(2, "0")}`, `2026-11-${String(i + 1).padStart(2, "0")}T10:00:00Z`));
    const listed = recentBuilds(many, { betweenCells: 0.03, absolute: 0.05 }).map((item) => item.run.runId);
    expect(listed).toHaveLength(REPORT_BUILD_COUNT);
    expect(listed[0]).toBe("r11");
  });
});
