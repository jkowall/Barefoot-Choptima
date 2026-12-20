import { describe, expect, it } from "vitest";
import type { ChecklistKind } from "../checklists/types";
import type { RunState, RunStatus } from "../engine";
import { buildFacts, END_OF_DAY_SECTION, AFTER_DIVE_SECTION, suggestNext } from "./suggest";

const NOW = Date.parse("2026-12-19T15:00:00.000Z");
const DAY = 24 * 60 * 60;
let seed = 0;

function run(kind: ChecklistKind, endedAt: string | undefined, options: { status?: RunStatus; sectionIds?: readonly string[] } = {}): RunState {
  seed += 1;
  const status = options.status ?? "completed";
  return {
    runId: `run-${String(seed)}`,
    content: { checklistId: `${kind}.gen2`, structureVersion: 1, textPackId: "original", textVersion: 1 },
    kind,
    generation: "gen2",
    ...(options.sectionIds === undefined ? {} : { sectionIds: options.sectionIds }),
    startedAt: "2026-12-19T08:00:00.000Z",
    status,
    ...(endedAt === undefined ? {} : { endedAt }),
    steps: {},
    acknowledgements: [],
    notes: [],
    lastEventAt: endedAt ?? "2026-12-19T08:00:00.000Z",
    lastHlc: "",
    anomalies: [],
  };
}

describe("the suggestion on Today", () => {
  it("suggests a build when nothing is recorded", () => {
    expect(suggestNext([], NOW, DAY)).toEqual({ reason: "no-build", primary: { kind: "assembly" }, alternatives: [{ kind: "survival" }] });
  });

  it("ignores abandoned and active runs", () => {
    const states = [run("assembly", "2026-12-19T09:00:00.000Z", { status: "abandoned" }), run("survival", undefined, { status: "active" })];
    expect(suggestNext(states, NOW, DAY).reason).toBe("no-build");
  });

  it("suggests a build when the last build is older than the stale-build setting", () => {
    const states = [run("assembly", "2026-12-17T09:00:00.000Z"), run("preflight", "2026-12-17T10:00:00.000Z")];
    const suggestion = suggestNext(states, NOW, DAY);
    expect(suggestion.reason).toBe("build-stale");
    expect(suggestion.primary.kind).toBe("assembly");
  });

  it("follows a build with Preflight, a Preflight with the after-dive items, and those with Survival, Preflight, or the end of the day", () => {
    const build = run("assembly", "2026-12-19T09:00:00.000Z");
    expect(suggestNext([build], NOW, DAY)).toMatchObject({ reason: "after-build", primary: { kind: "preflight" } });
    const preflight = run("preflight", "2026-12-19T09:30:00.000Z");
    expect(suggestNext([build, preflight], NOW, DAY)).toMatchObject({ reason: "after-preflight", primary: { kind: "postDive", sectionId: AFTER_DIVE_SECTION } });
    const afterDive = run("postDive", "2026-12-19T11:00:00.000Z", { sectionIds: [AFTER_DIVE_SECTION] });
    expect(suggestNext([build, preflight, afterDive], NOW, DAY)).toEqual({
      reason: "after-dive",
      primary: { kind: "survival" },
      alternatives: [{ kind: "preflight" }, { kind: "postDive", sectionId: END_OF_DAY_SECTION }],
    });
  });

  it("suggests Survival before the next dive whichever list did the build", () => {
    for (const buildKind of ["assembly", "survival"] as const) {
      const states = [run(buildKind, "2026-12-19T09:00:00.000Z"), run("preflight", "2026-12-19T09:30:00.000Z"), run("postDive", "2026-12-19T11:00:00.000Z", { sectionIds: [AFTER_DIVE_SECTION] })];
      expect(suggestNext(states, NOW, DAY)).toEqual({
        reason: "after-dive",
        primary: { kind: "survival" },
        alternatives: [{ kind: "preflight" }, { kind: "postDive", sectionId: END_OF_DAY_SECTION }],
      });
    }
  });

  it("follows a Survival run after a dive with Preflight", () => {
    const states = [run("assembly", "2026-12-19T09:00:00.000Z"), run("preflight", "2026-12-19T09:30:00.000Z"), run("postDive", "2026-12-19T11:00:00.000Z", { sectionIds: [AFTER_DIVE_SECTION] }), run("survival", "2026-12-19T12:00:00.000Z")];
    expect(suggestNext(states, NOW, DAY)).toMatchObject({ reason: "after-build", primary: { kind: "preflight" } });
  });

  it("starts the next day with a build once the end-of-day items are done", () => {
    const states = [run("assembly", "2026-12-19T09:00:00.000Z"), run("postDive", "2026-12-19T14:00:00.000Z", { sectionIds: [END_OF_DAY_SECTION] })];
    expect(suggestNext(states, NOW, DAY)).toMatchObject({ reason: "after-day", primary: { kind: "assembly" } });
  });
});

describe("build facts", () => {
  it("reports the latest completed build and its age", () => {
    const facts = buildFacts([run("assembly", "2026-12-19T09:00:00.000Z"), run("survival", "2026-12-19T12:00:00.000Z")], NOW, DAY);
    expect(facts.latest?.kind).toBe("survival");
    expect(facts.latest?.ageSeconds).toBe(3 * 3600);
    expect(facts.stale).toBe(false);
  });

  it("counts a build exactly at the threshold as within it", () => {
    expect(buildFacts([run("assembly", new Date(NOW - DAY * 1000).toISOString())], NOW, DAY).stale).toBe(false);
    expect(buildFacts([run("assembly", new Date(NOW - DAY * 1000 - 1000).toISOString())], NOW, DAY).stale).toBe(true);
  });
});
