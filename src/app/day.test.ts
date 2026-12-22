import { describe, expect, it } from "vitest";
import type { ChecklistKind } from "../checklists/types";
import { clockOrder, lastWork } from "../engine";
import type { RunState, RunStatus } from "../engine";
import { dayLists } from "./day";
import { AFTER_DIVE_SECTION, buildFacts, END_OF_DAY_SECTION, suggestNext } from "./suggest";

const NOW = Date.parse("2026-12-19T15:00:00.000Z");
const DAY = 24 * 60 * 60;
let seed = 0;

function run(kind: ChecklistKind, endedAt: string | undefined, options: { status?: RunStatus; sectionIds?: readonly string[]; stamp?: string } = {}): RunState {
  seed += 1;
  const at = endedAt ?? "2026-12-19T08:00:00.000Z";
  return {
    runId: `run-${String(seed)}`,
    content: { checklistId: `${kind}.gen2`, structureVersion: 1, textPackId: "original", textVersion: 1 },
    kind,
    generation: "gen2",
    ...(options.sectionIds === undefined ? {} : { sectionIds: options.sectionIds }),
    startedAt: "2026-12-19T08:00:00.000Z",
    status: options.status ?? (endedAt === undefined ? "active" : "completed"),
    ...(endedAt === undefined ? {} : { endedAt }),
    steps: {},
    acknowledgements: [],
    notes: [],
    lastEventAt: at,
    lastHlc: "",
    lastWorkAt: at,
    lastWorkHlc: options.stamp ?? String(Date.parse(at)),
    heads: [],
    missing: [],
    anomalies: [],
  };
}

/** The four lists as "kind: standing", from the records alone. */
function day(finished: readonly RunState[], active: readonly RunState[] = []): readonly string[] {
  const lists = dayLists(finished, active, suggestNext(finished, NOW, DAY));
  return lists.map(({ choice, standing }) => `${choice.sectionId ?? choice.kind}: ${standing}`);
}

const built = "2026-12-19T09:00:00.000Z";
const flown = "2026-12-19T10:00:00.000Z";

describe("the diving day on Today", () => {
  it("starts at the build, with nothing done", () => {
    expect(day([])).toEqual(["assembly: next", "preflight: not-yet", `${AFTER_DIVE_SECTION}: not-yet`, `${END_OF_DAY_SECTION}: not-yet`]);
  });

  it("marks a finished build done with its time, and Preflight next", () => {
    const states = [run("survival", built)];
    expect(day(states)).toEqual(["survival: done", "preflight: next", `${AFTER_DIVE_SECTION}: not-yet`, `${END_OF_DAY_SECTION}: not-yet`]);
    expect(dayLists(states, [], suggestNext(states, NOW, DAY))[0]?.endedAt).toBe(built);
  });

  it("follows the day through the after-dive items to the end of the day", () => {
    const morning = [run("assembly", built), run("preflight", flown)];
    expect(day(morning)).toEqual(["assembly: done", "preflight: done", `${AFTER_DIVE_SECTION}: next`, `${END_OF_DAY_SECTION}: not-yet`]);
  });

  it("shows a list in progress as in progress, never as done", () => {
    const states = [run("assembly", built)];
    expect(day(states, [run("preflight", undefined)])).toEqual(["assembly: done", "preflight: in-progress", `${AFTER_DIVE_SECTION}: not-yet`, `${END_OF_DAY_SECTION}: not-yet`]);
    // The build in progress is the one the first row names, whatever the last build was.
    expect(day(states, [run("survival", undefined)])[0]).toBe("survival: in-progress");
  });

  it("shows nothing as done once the next list is a new build", () => {
    // The build is older than the stale-build setting, so its cycle is over.
    const states = [run("assembly", "2026-12-17T09:00:00.000Z"), run("preflight", "2026-12-17T10:00:00.000Z"), run("postDive", "2026-12-17T12:00:00.000Z")];
    expect(day(states)).toEqual(["assembly: next", "preflight: not-yet", `${AFTER_DIVE_SECTION}: not-yet`, `${END_OF_DAY_SECTION}: not-yet`]);
  });

  it("does not count a Preflight finished before the build, or an abandoned one", () => {
    expect(day([run("preflight", "2026-12-19T08:30:00.000Z"), run("assembly", built)])[1]).toBe("preflight: next");
    expect(day([run("assembly", built), run("preflight", flown, { status: "abandoned" })])[1]).toBe("preflight: next");
  });

  it("leaves the end of the day before out when an earlier build of another device may be the last one", () => {
    const stamp = (counter: number, device: string) => `${String(Date.parse("2026-12-19T14:00:00.000Z"))}-000${String(counter)}-${device}`;
    const [other, closed, build] = [run("survival", "2026-12-19T08:00:00.000Z", { stamp: stamp(1, "device2") }), run("postDive", built, { stamp: stamp(2, "device1") }), run("assembly", flown, { stamp: stamp(3, "device1") })];
    const finished = [other, closed, build];
    const wrong = { at: "2026-12-19T14:00:00.000Z", hlc: stamp(0, "device2") };
    const clocks = clockOrder([wrong, ...finished.map(lastWork)], NOW);
    expect(buildFacts(finished, NOW, DAY, clocks).latest?.runId).toBe(other.runId);
    expect(dayLists(finished, [], suggestNext(finished, NOW, DAY, [], clocks)).map(({ standing }) => standing)).toEqual(["done", "next", "not-yet", "not-yet"]);
  });

  it("goes by the order the lists were finished in when a clock ran ahead at the build", () => {
    const later = "2026-12-19T18:00:00.000Z";
    const finished = [run("preflight", built, { stamp: "0" }), run("assembly", later, { stamp: "1" }), run("preflight", flown, { stamp: "2" })];
    expect(day(finished)).toEqual(["assembly: done", "preflight: done", `${AFTER_DIVE_SECTION}: next`, `${END_OF_DAY_SECTION}: not-yet`]);
    expect(dayLists(finished, [], suggestNext(finished, NOW, DAY))[1]?.endedAt).toBe(flown);
  });
});
