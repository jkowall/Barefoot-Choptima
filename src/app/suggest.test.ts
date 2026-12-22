import { describe, expect, it } from "vitest";
import type { ChecklistKind } from "../checklists/types";
import type { RunState, RunStatus } from "../engine";
import { buildFacts, END_OF_DAY_SECTION, AFTER_DIVE_SECTION, suggestNext } from "./suggest";

const NOW = Date.parse("2026-12-19T15:00:00.000Z");
const DAY = 24 * 60 * 60;
let seed = 0;

function run(kind: ChecklistKind, endedAt: string | undefined, options: { status?: RunStatus; sectionIds?: readonly string[]; stamp?: string } = {}): RunState {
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
    lastWorkAt: endedAt ?? "2026-12-19T08:00:00.000Z",
    // By default a device with a right clock: its stamps go up with its dates.
    lastWorkHlc: options.stamp ?? String(Date.parse(endedAt ?? "2026-12-19T08:00:00.000Z")),
    heads: [],
    missing: [],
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

  it("suggests a build when the latest run is a build older than the stale-build setting", () => {
    const states = [run("assembly", "2026-12-17T09:00:00.000Z")];
    expect(suggestNext(states, NOW, DAY)).toEqual({ reason: "build-stale", primary: { kind: "assembly" }, alternatives: [{ kind: "survival" }] });
  });

  it("follows a Preflight with the after-dive items whatever the age of the build, and offers both builds", () => {
    const expected = {
      reason: "after-preflight",
      primary: { kind: "postDive", sectionId: AFTER_DIVE_SECTION },
      alternatives: [{ kind: "assembly" }, { kind: "survival" }],
    };
    // Build within the setting.
    expect(suggestNext([run("assembly", "2026-12-19T09:00:00.000Z"), run("preflight", "2026-12-19T09:30:00.000Z")], NOW, DAY)).toEqual(expected);
    // Build older than the setting: the Preflight was started with the acknowledgement, and the dive that follows still needs its after-dive items.
    expect(suggestNext([run("assembly", "2026-12-17T09:00:00.000Z"), run("preflight", "2026-12-19T14:00:00.000Z")], NOW, DAY)).toEqual(expected);
    // No build recorded at all: the latest run still decides where the diver is.
    expect(suggestNext([run("preflight", "2026-12-19T14:00:00.000Z")], NOW, DAY)).toEqual(expected);
  });

  it("closes the day after a Post Dive run that includes the end-of-day items", () => {
    const build = run("assembly", "2026-12-19T09:00:00.000Z");
    const closed = { reason: "after-day", primary: { kind: "assembly" }, alternatives: [{ kind: "survival" }] };
    expect(suggestNext([build, run("postDive", "2026-12-19T14:00:00.000Z", { sectionIds: [END_OF_DAY_SECTION] })], NOW, DAY)).toEqual(closed);
    expect(suggestNext([build, run("postDive", "2026-12-19T14:00:00.000Z", { sectionIds: [AFTER_DIVE_SECTION, END_OF_DAY_SECTION] })], NOW, DAY)).toEqual(closed);
    expect(suggestNext([build, run("postDive", "2026-12-19T14:00:00.000Z")], NOW, DAY)).toEqual(closed);
    // A stale build changes nothing once the day is closed.
    expect(suggestNext([run("assembly", "2026-12-17T09:00:00.000Z"), run("postDive", "2026-12-19T14:00:00.000Z", { sectionIds: [END_OF_DAY_SECTION] })], NOW, DAY)).toEqual(closed);
  });

  it("after the after-dive items with a stale build, suggests a build and still offers the end-of-day items", () => {
    const states = [run("assembly", "2026-12-17T09:00:00.000Z"), run("preflight", "2026-12-19T13:00:00.000Z"), run("postDive", "2026-12-19T14:30:00.000Z", { sectionIds: [AFTER_DIVE_SECTION] })];
    expect(suggestNext(states, NOW, DAY)).toEqual({
      reason: "after-dive-stale",
      primary: { kind: "assembly" },
      alternatives: [{ kind: "survival" }, { kind: "postDive", sectionId: END_OF_DAY_SECTION }],
    });
  });

  it("follows a build with Preflight, a Preflight with the after-dive items, and those with Survival, Assembly, or the end of the day, never Preflight", () => {
    const build = run("assembly", "2026-12-19T09:00:00.000Z");
    expect(suggestNext([build], NOW, DAY)).toMatchObject({ reason: "after-build", primary: { kind: "preflight" } });
    const preflight = run("preflight", "2026-12-19T09:30:00.000Z");
    expect(suggestNext([build, preflight], NOW, DAY)).toMatchObject({ reason: "after-preflight", primary: { kind: "postDive", sectionId: AFTER_DIVE_SECTION } });
    const afterDive = run("postDive", "2026-12-19T11:00:00.000Z", { sectionIds: [AFTER_DIVE_SECTION] });
    expect(suggestNext([build, preflight, afterDive], NOW, DAY)).toEqual({
      reason: "after-dive",
      primary: { kind: "survival" },
      alternatives: [{ kind: "assembly" }, { kind: "postDive", sectionId: END_OF_DAY_SECTION }],
    });
  });

  it("suggests Survival before the next dive whichever list did the build", () => {
    for (const buildKind of ["assembly", "survival"] as const) {
      const states = [run(buildKind, "2026-12-19T09:00:00.000Z"), run("preflight", "2026-12-19T09:30:00.000Z"), run("postDive", "2026-12-19T11:00:00.000Z", { sectionIds: [AFTER_DIVE_SECTION] })];
      expect(suggestNext(states, NOW, DAY)).toEqual({
        reason: "after-dive",
        primary: { kind: "survival" },
        alternatives: [{ kind: "assembly" }, { kind: "postDive", sectionId: END_OF_DAY_SECTION }],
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

describe("a finished run that does not count, later than every one that does", () => {
  const assembly = run("assembly", "2026-12-19T09:00:00.000Z");
  const afterDive = run("postDive", "2026-12-19T11:00:00.000Z", { sectionIds: [AFTER_DIVE_SECTION] });
  const both = [{ kind: "assembly" }, { kind: "postDive", sectionId: END_OF_DAY_SECTION }];

  it("never leaves Preflight suggested on the build before a dive", () => {
    expect(suggestNext([assembly], NOW, DAY, [afterDive])).toEqual({ reason: "after-dive", primary: { kind: "survival" }, alternatives: both });
    expect(suggestNext([assembly], NOW, 60, [afterDive])).toMatchObject({ reason: "after-dive-stale", primary: { kind: "assembly" } });
    expect(suggestNext([assembly], NOW, DAY, [run("postDive", "2026-12-19T11:00:00.000Z")])).toMatchObject({ reason: "after-day", primary: { kind: "assembly" } });
    // With no build that counts, it never says that one is stale.
    expect(suggestNext([], NOW, DAY, [afterDive])).toMatchObject({ reason: "after-dive-no-build", primary: { kind: "assembly" } });
    // Nor when a Preflight that does not count was finished after it.
    expect(suggestNext([assembly], NOW, DAY, [afterDive, run("preflight", "2026-12-19T12:00:00.000Z")])).toMatchObject({ primary: { kind: "survival" } });
  });

  it("asks for a build again when it was a build", () => {
    expect(suggestNext([assembly], NOW, DAY, [run("survival", "2026-12-19T11:00:00.000Z")])).toEqual({ reason: "build-unresolved", primary: { kind: "survival" }, alternatives: [{ kind: "assembly" }] });
    expect(suggestNext([], NOW, DAY, [run("survival", "2026-12-19T11:00:00.000Z")])).toEqual({ reason: "build-unresolved", primary: { kind: "assembly" }, alternatives: [{ kind: "survival" }] });
    expect(suggestNext([assembly], NOW, DAY, [run("assembly", "2026-12-19T11:00:00.000Z")])).toMatchObject({ reason: "build-unresolved", primary: { kind: "assembly" } });
  });

  it("says nothing once a run that counts is later, or when it is a Preflight or never finished", () => {
    const survival = run("survival", "2026-12-19T12:00:00.000Z");
    expect(suggestNext([assembly, survival], NOW, DAY, [afterDive])).toMatchObject({ reason: "after-build", primary: { kind: "preflight" } });
    expect(suggestNext([assembly], NOW, DAY, [run("preflight", "2026-12-19T10:00:00.000Z")])).toMatchObject({ reason: "after-build" });
    expect(suggestNext([assembly], NOW, DAY, [run("postDive", undefined, { status: "active" })])).toMatchObject({ reason: "after-build" });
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

  it("never counts a build dated later than now as recent: its age cannot be told", () => {
    const at = (seconds: number) => new Date(NOW + seconds * 1000).toISOString();
    const ahead = run("assembly", at(61));
    expect(buildFacts([ahead], NOW, DAY)).toEqual({ latest: { runId: ahead.runId, kind: "assembly", endedAt: at(61) }, stale: true });
    expect(suggestNext([ahead], NOW, DAY)).toEqual({ reason: "build-ahead", primary: { kind: "assembly" }, alternatives: [{ kind: "survival" }] });
    expect(suggestNext([ahead, run("postDive", at(90), { sectionIds: [AFTER_DIVE_SECTION] })], NOW, DAY)).toMatchObject({ reason: "after-dive-ahead", primary: { kind: "assembly" } });
    // A clock set by the network steps back by a little, which says nothing of the build.
    expect(buildFacts([run("assembly", at(60))], NOW, DAY)).toMatchObject({ latest: { ageSeconds: 0 }, stale: false });
  });

  it("goes by the order the builds were recorded in, whatever their dates", () => {
    const at = (seconds: number) => new Date(NOW + seconds * 1000).toISOString();
    const [recent, ahead] = [run("survival", at(-600), { stamp: "2" }), run("assembly", at(7200), { stamp: "1" })];
    // Built again after the clock was set right: that build is the last one, and it is recent.
    expect(buildFacts([ahead, recent], NOW, DAY)).toMatchObject({ latest: { runId: recent.runId, ageSeconds: 600 }, stale: false });
    expect(suggestNext([ahead, recent], NOW, DAY).reason).toBe("after-build");
    // The clock was set back after a later build: the one before it only looks recent.
    const [before, later] = [run("survival", at(-600), { stamp: "3" }), run("assembly", at(7200), { stamp: "4" })];
    expect(buildFacts([before, later], NOW, DAY)).toMatchObject({ latest: { runId: later.runId }, stale: true });
  });

  it("goes on through a day begun with a clock that ran ahead and was then set right", () => {
    const at = (seconds: number) => new Date(NOW + seconds * 1000).toISOString();
    const states = [run("assembly", at(3 * 3600), { stamp: "1" }), run("survival", at(-900), { stamp: "2" }), run("preflight", at(-600), { stamp: "3" })];
    expect(suggestNext(states.slice(0, 2), NOW, DAY).reason).toBe("after-build");
    expect(suggestNext(states, NOW, DAY).reason).toBe("after-preflight");
    states.push(run("postDive", at(-300), { stamp: "4", sectionIds: [AFTER_DIVE_SECTION] }));
    expect(suggestNext(states, NOW, DAY).reason).toBe("after-dive");
    // A later unresolved build is still the last thing done, though the first one is dated after it.
    expect(suggestNext(states, NOW, DAY, [run("assembly", at(-60), { stamp: "5" })]).reason).toBe("build-unresolved");
    expect(suggestNext(states, NOW, DAY, [run("assembly", at(7200), { stamp: "0" })]).reason).toBe("after-dive");
  });

  it("does not suggest Preflight while a dive on another device may have come after the build", () => {
    // This device's clock ran six hours ahead at 08:00 and was then set right, so it stamps late.
    const stamp = (at: string, device: string) => `${String(Date.parse(at))}-0000-${device}`;
    const build = run("assembly", "2026-12-19T09:00:00.000Z", { stamp: stamp("2026-12-19T14:00:00.000Z", "device1") });
    const dive = run("postDive", "2026-12-19T11:00:00.000Z", { sectionIds: [AFTER_DIVE_SECTION], stamp: stamp("2026-12-19T11:00:00.000Z", "device2") });
    expect(suggestNext([build, dive], NOW, DAY)).toEqual({ reason: "order-unknown", primary: { kind: "survival" }, alternatives: [{ kind: "assembly" }] });
    // Nor when the run of that dive does not count.
    expect(suggestNext([build], NOW, DAY, [dive]).primary.kind).toBe("survival");
    // One that closed the day leads to a full build, as it does when the order is known.
    const day = run("postDive", "2026-12-19T11:00:00.000Z", { stamp: stamp("2026-12-19T11:00:00.000Z", "device2") });
    expect(suggestNext([build, day], NOW, DAY)).toEqual({ reason: "order-unknown", primary: { kind: "assembly" }, alternatives: [{ kind: "survival" }] });
    // Also when a run that does not count, of after-dive items alone, came between.
    const between = run("postDive", "2026-12-19T10:00:00.000Z", { sectionIds: [AFTER_DIVE_SECTION], stamp: stamp("2026-12-19T10:00:00.000Z", "device2") });
    expect(suggestNext([build, day], NOW, DAY, [between]).primary.kind).toBe("assembly");
    expect(suggestNext([build], NOW, DAY, [between]).primary.kind).toBe("survival");
    // One that a later build on its own device followed closes nothing, whatever its date says.
    const closed = run("postDive", "2026-12-19T14:00:00.000Z", { stamp: stamp("2026-12-19T14:00:00.000Z", "device1") });
    const rebuilt = run("assembly", "2026-12-19T09:00:00.000Z", { stamp: stamp("2026-12-19T14:00:01.000Z", "device1") });
    const heard = run("postDive", "2026-12-19T11:00:00.000Z", { sectionIds: [AFTER_DIVE_SECTION], stamp: stamp("2026-12-19T14:00:02.000Z", "device2") });
    expect(suggestNext([closed, rebuilt, heard], NOW, DAY)).toMatchObject({ reason: "after-dive", primary: { kind: "survival" } });
    expect(suggestNext([{ ...closed, endedAt: "2026-12-19T08:00:00.000Z" }, rebuilt], NOW, DAY, [between]).primary.kind).toBe("survival");
    // Of two runs under one stamp, the order of their ids decides, here as everywhere.
    expect(suggestNext([{ ...build, runId: "1" }], NOW, DAY, [{ ...dive, runId: "2", lastWorkHlc: build.lastWorkHlc }]).primary.kind).toBe("survival");
    // The same device cannot be in doubt, and neither are two whose clocks say what the stamps do.
    const own = run("postDive", "2026-12-19T11:00:00.000Z", { stamp: stamp("2026-12-19T11:00:00.000Z", "device1") });
    expect(suggestNext([build, own], NOW, DAY).reason).toBe("after-build");
    const before = run("postDive", "2026-12-19T08:30:00.000Z", { stamp: stamp("2026-12-19T08:30:00.000Z", "device2") });
    expect(suggestNext([build, before], NOW, DAY).reason).toBe("after-build");
    // A few seconds between two clocks say nothing.
    const close = run("postDive", "2026-12-19T09:00:30.000Z", { stamp: stamp("2026-12-19T09:00:30.000Z", "device2") });
    expect(suggestNext([build, close], NOW, DAY).reason).toBe("after-build");
  });

  it("takes no date for an order that work done later on the same device shows to be from a clock that ran ahead", () => {
    const at = (time: string) => `2026-12-19T${time}:00.000Z`;
    const stamp = (time: string, counter: number, device: string) => `${String(Date.parse(at(time)))}-000${String(counter)}-${device}`;
    // An Assembly under the wrong clock, then a Survival. The dive on another device came after both, or before them.
    const [assembly, survival] = [run("assembly", at("14:00"), { stamp: stamp("14:00", 0, "device1") }), run("survival", at("09:00"), { stamp: stamp("14:00", 1, "device1") })];
    const dive = run("postDive", at("11:00"), { sectionIds: [AFTER_DIVE_SECTION], stamp: stamp("11:00", 0, "device2") });
    expect(suggestNext([assembly, survival, dive], NOW, DAY)).toEqual({ reason: "order-unknown", primary: { kind: "survival" }, alternatives: [{ kind: "assembly" }] });
    // A run in progress shows it as well.
    const active = run("preflight", undefined, { status: "active", stamp: stamp("14:00", 1, "device1") });
    expect(suggestNext([assembly, dive], NOW, DAY).reason).toBe("after-build");
    expect(suggestNext([assembly, dive], NOW, DAY, [], [active]).reason).toBe("order-unknown");
    // An end-of-day run that does not count, and that a build and then a dive followed, closes nothing.
    const closed = run("postDive", at("14:00"), { stamp: stamp("14:00", 0, "device1") });
    const heard = run("postDive", at("11:00"), { sectionIds: [AFTER_DIVE_SECTION], stamp: stamp("14:00", 2, "device2") });
    const rebuilt = run("assembly", at("09:00"), { stamp: stamp("14:00", 1, "device1") });
    expect(suggestNext([rebuilt, heard], NOW, DAY, [closed])).toEqual({ reason: "after-dive", primary: { kind: "survival" }, alternatives: [{ kind: "assembly" }, { kind: "postDive", sectionId: END_OF_DAY_SECTION }] });
  });

  it("takes the more careful list when a clock was changed later, whichever of its dates was wrong", () => {
    const at = (time: string) => `2026-12-19T${time}:00.000Z`;
    const stamp = (time: string, counter: number, device: string) => `${String(Date.parse(at(time)))}-000${String(counter)}-${device}`;
    const since = (time: string, stamped: string) => run("preflight", at(time), { status: "abandoned", stamp: stamped });
    // The other device's clock was set back for a while after its dive.
    const build = run("assembly", at("09:00"), { stamp: stamp("14:00", 1, "device1") });
    const dive = run("postDive", at("11:00"), { sectionIds: [AFTER_DIVE_SECTION], stamp: stamp("11:00", 0, "device2") });
    expect(suggestNext([build, dive], NOW, DAY, [], [since("08:00", stamp("11:00", 1, "device2"))])).toEqual({ reason: "order-unknown", primary: { kind: "survival" }, alternatives: [{ kind: "assembly" }] });
    // Or it was set back before the dive, which is then dated before the build.
    const misdated = run("postDive", at("08:30"), { sectionIds: [AFTER_DIVE_SECTION], stamp: stamp("10:30", 1, "device2") });
    expect(suggestNext([build, misdated], NOW, DAY).reason).toBe("after-build");
    expect(suggestNext([build, misdated], NOW, DAY, [], [since("10:30", stamp("10:30", 0, "device2"))])).toMatchObject({ reason: "order-unknown", primary: { kind: "survival" } });
    // A date still to come says only that the clock was wrong then.
    expect(suggestNext([build, misdated], NOW, DAY, [], [since("23:00", stamp("10:30", 0, "device2"))]).reason).toBe("after-build");
    // A Survival that does not count, and an end of day after it whose device's clock was then set back.
    const early = run("assembly", at("08:00"), { stamp: stamp("08:00", 0, "device1") });
    const survival = run("survival", at("11:00"), { stamp: stamp("11:00", 0, "device2") });
    const day = run("postDive", at("14:00"), { stamp: stamp("14:00", 0, "device1") });
    expect(suggestNext([early, day], NOW, DAY, [survival], [since("09:00", stamp("14:00", 1, "device1"))])).toMatchObject({ reason: "after-day", primary: { kind: "assembly" } });
    // An end of day that does not count, before a build on its own device, closes nothing after it.
    const closed = run("postDive", at("08:00"), { stamp: stamp("08:00", 0, "device1") });
    const next = run("assembly", at("09:00"), { stamp: stamp("09:00", 0, "device1") });
    expect(suggestNext([next, dive], NOW, DAY, [closed], [since("07:00", stamp("11:00", 1, "device2"))])).toMatchObject({ reason: "after-dive", primary: { kind: "survival" } });
  });

  it("keeps a build where it was when a note is added to it later", () => {
    const at = (seconds: number) => new Date(NOW + seconds * 1000).toISOString();
    const [noted, ahead] = [run("assembly", at(-600), { stamp: "1" }), run("assembly", at(3 * 3600), { stamp: "2" })];
    expect(suggestNext([{ ...noted, lastHlc: "3", lastEventAt: at(0) }, ahead], NOW, DAY).reason).toBe("build-ahead");
  });
});
