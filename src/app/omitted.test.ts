import { describe, expect, it } from "vitest";
import { foldRun, type RunEvent } from "../engine";
import { as010, finish, handOf } from "../engine/testing/release010";
import { driveRun, type DrivenRun } from "../engine/testing/realRuns";
import { contentFor } from "./content";
import { newerUnresolvedDiveTime } from "./omitted";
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
  const builtAt = assembly.state.endedAt ?? "";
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
    expect(newerUnresolvedDiveTime([assembly, postDive], builtAt)).toBe(true);
    // Without the content version a number in minutes may be one, and no other number is.
    const { content, ...unknown } = postDive;
    expect(content).toBeDefined();
    expect(newerUnresolvedDiveTime([unknown], builtAt)).toBe(true);
    const inVolts = unknown.events.map((event) => (event.type !== "step.completed" ? event : {
      ...event,
      values: Object.fromEntries(Object.entries(event.values).map(([id, value]) => [id, value.kind === "number" ? { ...value, unit: "V" as const } : value])),
    }));
    expect(newerUnresolvedDiveTime([{ ...unknown, events: inVolts }], builtAt)).toBe(false);
    // The total leaves out a dive time of the build's own instant, however either is written.
    const diveAt = postDive.events.find((event) => event.type === "step.completed" && Object.values(event.values).some((value) => value.kind === "number" && value.unit === "min"))?.at ?? "";
    expect(newerUnresolvedDiveTime([postDive], new Date(Date.parse(diveAt) - 1).toISOString())).toBe(true);
    expect(newerUnresolvedDiveTime([postDive], diveAt)).toBe(false);
    expect(diveAt).toMatch(/\.000Z$/);
    const short = postDive.events.map((event) => ({ ...event, at: event.at.replace(".000Z", "Z") }));
    expect(newerUnresolvedDiveTime([{ ...postDive, events: short }], diveAt)).toBe(false);
    expect(newerUnresolvedDiveTime([assembly, postDive], postDive.state.endedAt ?? "")).toBe(false);
    expect(newerUnresolvedDiveTime([loaded(driveRun({ kind: "postDive", generation, seed: 202, startSeconds: 20_000 }).events)], builtAt)).toBe(false);
  });
});
