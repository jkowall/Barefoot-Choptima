import { describe, expect, it } from "vitest";
import { foldRun, lastWork, scrubberFacts, type RunEvent } from "../engine";
import { driveRun, type DrivenRun } from "../engine/testing/realRuns";
import { clocksOf } from "./clocks";
import { contentFor } from "./content";
import { statsRuns } from "./stats";
import { lastBuild, nextList, startBasis } from "./startBasis";
import type { LoadedRun } from "./store";

const HOUR = 3600_000;

function loaded(events: readonly RunEvent[]): LoadedRun {
  const state = foldRun(events);
  if (state === null) throw new Error("no run");
  const content = contentFor(state.content);
  return { runId: state.runId, state, events, ...(content === undefined ? {} : { content }) };
}

/** The run as another device records it, under stamps this many hours later than its dates. */
function on(device: string, driven: DrivenRun, stampedHours: number): LoadedRun {
  const stamped = JSON.stringify(driven.events).replace(/(\d{13})-(\d{4})-device1/g, (_, ms: string, count: string) => `${String(Number(ms) + stampedHours * HOUR)}-${count}-${device}`);
  return loaded(JSON.parse(stamped) as readonly RunEvent[]);
}

describe("what the entries of every run say of the devices' clocks", () => {
  const drive = (kind: "assembly" | "survival" | "preflight" | "postDive", seed: number, startHours: number) => driveRun({ kind, generation: "gen1", seed, startSeconds: startHours * 3600 });
  // The first device's clock ran ten hours ahead when it built, and was then set right.
  const build = on("device1", drive("assembly", 1, 10), 0);
  const dive = on("device2", drive("postDive", 2, 6), 0);
  const after = drive("preflight", 3, 4);
  const now = Date.parse(dive.state.lastWorkAt) + 24 * HOUR;

  it("puts a dive that may be from after the last build in the scrubber total, with the caution", () => {
    const right = on("device1", after, 10);
    const without = [build, dive];
    expect(scrubberFacts(statsRuns(without), clocksOf(without, now))).toMatchObject({ diveTimesSince: [], orderUnknown: false });
    const runs = [build, dive, right];
    const facts = scrubberFacts(statsRuns(runs), clocksOf(runs, now));
    expect(facts.build?.runId).toBe(build.runId);
    expect(facts.diveTimesSince).toHaveLength(1);
    expect(facts.orderUnknown).toBe(true);
  });

  it("still holds once the run that shows a clock was set right is worked on again later", () => {
    const right = on("device1", after, 10);
    const last = right.events.at(-1) as RunEvent;
    const later = { ...right, state: { ...right.state, lastWorkAt: new Date(now).toISOString() }, events: [...right.events.slice(0, -1), { ...last, at: new Date(now - HOUR).toISOString() }] };
    const runs = [build, dive, later];
    expect(clocksOf(runs, now).orderUnknown(lastWork(build.state), lastWork(dive.state))).toBe(true);
  });

  it("gives Today and the start of a Preflight the same last build when a build that does not count came between", () => {
    const first = on("device1", drive("assembly", 11, 8), 0);
    const unresolved: LoadedRun = { ...on("device1", drive("survival", 12, 14), 0), hold: { reason: "missing" } as unknown as NonNullable<LoadedRun["hold"]> };
    const second = on("device2", drive("assembly", 13, 11), 4);
    const back = on("device2", drive("preflight", 14, 5), 14);
    const runs = [first, unresolved, second, back];
    const settings = { generation: "gen1", pressureUnit: "bar", idleGapThresholdSeconds: 1800, staleBuildThresholdSeconds: 3600, updated: "" } as const;
    const at = Date.parse(second.state.endedAt ?? "") + HOUR / 6;
    expect(lastBuild({ runs, settings }, at)).toMatchObject({ stale: true });
    expect(nextList({ runs, settings }, at)).toMatchObject({ primary: { kind: "assembly" } });
    expect(lastBuild({ runs: [first, second], settings }, at)).toMatchObject({ latest: { runId: second.runId }, stale: false });
  });

  it("asks again before a Preflight when a build that may be the last one came in, though the older one is still gone by", () => {
    const wrong = on("device1", drive("preflight", 21, 1), 9);
    const older = on("device1", drive("survival", 22, 4), 6);
    const came = on("device2", drive("assembly", 23, 7), 4);
    const settings = { generation: "gen1", pressureUnit: "bar", idleGapThresholdSeconds: 1800, staleBuildThresholdSeconds: 3600, updated: "" } as const;
    const at = Date.parse(came.state.endedAt ?? "") + HOUR / 2;
    // An entry of the first device under its clock when it was wrong.
    const first = wrong.events[0] as RunEvent;
    const seen = { ...wrong, events: [{ ...first, at: new Date(Date.parse(first.at) + 9 * HOUR).toISOString() }, ...wrong.events.slice(1)] };
    const basis = (runs: readonly LoadedRun[]) => startBasis({ kind: "preflight" }, { runs, settings, cells: [], cellEvents: [], cellsHeld: [] }, at);
    const [before, after] = [basis([seen, older]), basis([seen, older, came])];
    expect(after.build).toMatchObject({ latest: { runId: older.runId }, stale: true, others: [came.runId] });
    expect(before.build).toMatchObject({ latest: { runId: older.runId }, stale: true });
    expect(after.key).not.toBe(before.key);
  });

  it("is worked out again only for other runs, or once a date that was more than a day to come no longer is", () => {
    const runs = [build, dive];
    const early = Date.parse(dive.state.startedAt) - 25 * HOUR;
    const first = clocksOf(runs, early);
    expect(clocksOf(runs, early + 1)).toBe(first);
    expect(clocksOf(runs, now)).not.toBe(first);
    expect(clocksOf(runs, early)).not.toBe(clocksOf(runs, now));
    expect(clocksOf([...runs], now)).not.toBe(clocksOf(runs, now));
  });
});
