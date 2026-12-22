import { describe, expect, it } from "vitest";
import type { ChecklistKind } from "../checklists/types";
import { clockOrder, lastWork } from "../engine";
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

/** What these runs' last work says of the devices' clocks. */
const seenIn = (...runs: readonly RunState[]) => clockOrder(runs.map(lastWork), NOW);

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
    expect(suggestNext([closed, rebuilt], NOW, DAY, [between], seenIn(closed, rebuilt, between)).primary.kind).toBe("survival");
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
    expect(suggestNext([assembly, survival, dive], NOW, DAY, [], seenIn(assembly, survival, dive))).toEqual({ reason: "order-unknown", primary: { kind: "survival" }, alternatives: [{ kind: "assembly" }] });
    // A run in progress shows it as well.
    const active = run("preflight", undefined, { status: "active", stamp: stamp("14:00", 1, "device1") });
    expect(suggestNext([assembly, dive], NOW, DAY).reason).toBe("after-build");
    expect(suggestNext([assembly, dive], NOW, DAY, [], seenIn(assembly, dive, active)).reason).toBe("order-unknown");
    // An end-of-day run that does not count, and that a build and then a dive followed, closes nothing.
    const closed = run("postDive", at("14:00"), { stamp: stamp("14:00", 0, "device1") });
    const heard = run("postDive", at("11:00"), { sectionIds: [AFTER_DIVE_SECTION], stamp: stamp("14:00", 2, "device2") });
    const rebuilt = run("assembly", at("09:00"), { stamp: stamp("14:00", 1, "device1") });
    expect(suggestNext([rebuilt, heard], NOW, DAY, [closed], seenIn(rebuilt, heard, closed))).toEqual({ reason: "after-dive", primary: { kind: "survival" }, alternatives: [{ kind: "assembly" }, { kind: "postDive", sectionId: END_OF_DAY_SECTION }] });
  });

  it("takes the more careful list when a clock was changed later, whichever of its dates was wrong", () => {
    const at = (time: string) => `2026-12-19T${time}:00.000Z`;
    const stamp = (time: string, counter: number, device: string) => `${String(Date.parse(at(time)))}-000${String(counter)}-${device}`;
    const since = (time: string, stamped: string) => run("preflight", at(time), { status: "abandoned", stamp: stamped });
    // The other device's clock was set back for a while after its dive.
    const build = run("assembly", at("09:00"), { stamp: stamp("14:00", 1, "device1") });
    const dive = run("postDive", at("11:00"), { sectionIds: [AFTER_DIVE_SECTION], stamp: stamp("11:00", 0, "device2") });
    expect(suggestNext([build, dive], NOW, DAY, [], seenIn(build, dive, since("08:00", stamp("11:00", 1, "device2"))))).toEqual({ reason: "order-unknown", primary: { kind: "survival" }, alternatives: [{ kind: "assembly" }] });
    // Or it was set back before the dive, which is then dated before the build.
    const misdated = run("postDive", at("08:30"), { sectionIds: [AFTER_DIVE_SECTION], stamp: stamp("10:30", 1, "device2") });
    expect(suggestNext([build, misdated], NOW, DAY).reason).toBe("after-build");
    expect(suggestNext([build, misdated], NOW, DAY, [], seenIn(build, misdated, since("10:30", stamp("10:30", 0, "device2"))))).toMatchObject({ reason: "order-unknown", primary: { kind: "survival" } });
    // A date far ahead says nothing of what its device recorded later.
    expect(suggestNext([build, misdated], NOW, DAY, [], seenIn(build, misdated, { ...since("23:00", stamp("10:30", 0, "device2")), lastWorkAt: "2027-12-19T23:00:00.000Z" })).reason).toBe("after-build");
    // A Survival that does not count, and an end of day after it whose device's clock was then set back.
    const early = run("assembly", at("08:00"), { stamp: stamp("08:00", 0, "device1") });
    const survival = run("survival", at("11:00"), { stamp: stamp("11:00", 0, "device2") });
    const day = run("postDive", at("14:00"), { stamp: stamp("14:00", 0, "device1") });
    expect(suggestNext([early, day], NOW, DAY, [survival], seenIn(early, day, survival, since("09:00", stamp("14:00", 1, "device1"))))).toMatchObject({ reason: "after-day", primary: { kind: "assembly" } });
    // An end of day that does not count, before a build on its own device, closes nothing after it.
    const closed = run("postDive", at("08:00"), { stamp: stamp("08:00", 0, "device1") });
    const next = run("assembly", at("09:00"), { stamp: stamp("09:00", 0, "device1") });
    expect(suggestNext([next, dive], NOW, DAY, [closed], seenIn(next, dive, closed, since("07:00", stamp("11:00", 1, "device2"))))).toMatchObject({ reason: "after-dive", primary: { kind: "survival" } });
  });

  it("asks every run that may have come after a Preflight, and the Preflight itself", () => {
    const at = (time: string) => `2026-12-19T${time}:00.000Z`;
    const stamp = (time: string, counter: number, device: string) => `${String(Date.parse(at(time)))}-000${String(counter)}-${device}`;
    const build = run("assembly", at("08:00"), { stamp: stamp("08:00", 0, "device1") });
    const day = run("postDive", at("11:00"), { stamp: stamp("11:00", 0, "device1") });
    const preflight = run("preflight", at("09:00"), { stamp: stamp("14:00", 1, "device2") });
    const dive = run("postDive", at("10:00"), { sectionIds: [AFTER_DIVE_SECTION], stamp: stamp("14:00", 2, "device2") });
    expect(suggestNext([build, day, preflight], NOW, DAY, [dive])).toMatchObject({ reason: "after-day", primary: { kind: "assembly" } });
    expect(suggestNext([build, preflight], NOW, DAY, [dive])).toMatchObject({ reason: "after-dive", primary: { kind: "survival" } });
    expect(suggestNext([build, day, preflight], NOW, DAY)).toMatchObject({ reason: "after-day", primary: { kind: "assembly" } });
    // A build that may have come after it leads to no Preflight: a dive may have come after both.
    const rebuilt = run("survival", at("11:00"), { stamp: stamp("11:00", 0, "device1") });
    expect(suggestNext([build, rebuilt, preflight], NOW, DAY).reason).toBe("after-preflight");
    // Nor does one that a Preflight may have followed, though the stamps put the build last.
    const mine = run("survival", at("09:00"), { stamp: stamp("14:00", 1, "device2") });
    const theirs = run("preflight", at("11:00"), { stamp: stamp("11:00", 0, "device1") });
    expect(suggestNext([mine, theirs], NOW, DAY)).toMatchObject({ reason: "after-preflight", primary: { kind: "postDive" } });
    // The date of a run whose own place is in doubt shows of no other that it came first.
    const early = run("survival", at("07:00"), { stamp: stamp("07:00", 0, "device3") });
    const wrong = run("survival", at("08:00"), { stamp: stamp("08:00", 0, "device1") });
    const heard = run("assembly", at("06:00"), { stamp: stamp("08:00", 1, "device2") });
    expect(suggestNext([wrong, heard], NOW, DAY, [early])).toMatchObject({ reason: "build-unresolved", primary: { kind: "survival" } });
  });

  it("does not take two clocks' minute twice, over a run in between, for an order of the first and the last", () => {
    const at = (time: string) => `2026-12-19T${time}.000Z`;
    const stamp = (time: string, counter: number, device: string) => `${String(Date.parse(at(time)))}-000${String(counter)}-${device}`;
    const build = run("assembly", at("09:00:00"), { stamp: stamp("14:00:00", 1, "device1") });
    const dive = run("postDive", at("09:00:45"), { sectionIds: [AFTER_DIVE_SECTION], stamp: stamp("12:00:00", 1, "device2") });
    const day = run("postDive", at("09:01:30"), { stamp: stamp("09:01:30", 0, "device3") });
    expect(suggestNext([build, dive, day], NOW, DAY, [], seenIn(build, dive, day))).toMatchObject({ reason: "order-unknown", primary: { kind: "assembly" } });
  });

  it("lets no Preflight whose own place is in doubt show that a closed day came before it", () => {
    const at = (time: string) => `2026-12-19T${time}:00.000Z`;
    const stamp = (time: string, counter: number, device: string) => `${String(Date.parse(at(time)))}-000${String(counter)}-${device}`;
    const build = run("assembly", at("08:00"), { stamp: stamp("08:00", 0, "device1") });
    const day = run("postDive", at("11:00"), { stamp: stamp("11:00", 0, "device3") });
    const preflight = run("preflight", at("12:00"), { stamp: stamp("12:00", 0, "device1") });
    const dive = run("postDive", at("10:00"), { sectionIds: [AFTER_DIVE_SECTION], stamp: stamp("12:05", 1, "device2") });
    const right = run("preflight", at("11:15"), { status: "abandoned", stamp: stamp("12:05", 2, "device1") });
    const now = Date.parse(at("11:30"));
    expect(suggestNext([build, day, preflight], now, DAY, [dive], clockOrder([build, day, preflight, dive, right].map(lastWork), now))).toMatchObject({ reason: "after-day", primary: { kind: "assembly" } });
  });

  it("does not suggest Preflight while a later dive is dated before the build, by a clock that had run ahead", () => {
    const at = (time: string) => `2026-12-19T${time}:00.000Z`;
    const stamp = (time: string, counter: number, device: string) => `${String(Date.parse(at(time)))}-000${String(counter)}-${device}`;
    const first = run("postDive", at("12:00"), { sectionIds: [AFTER_DIVE_SECTION], stamp: stamp("12:00", 0, "device1") });
    const build = run("assembly", at("09:00"), { stamp: stamp("12:00", 5, "device2") });
    const second = run("postDive", at("08:30"), { sectionIds: [AFTER_DIVE_SECTION], stamp: stamp("12:00", 1, "device1") });
    for (const time of ["11:00", "12:05"]) {
      const now = Date.parse(at(time));
      const clocks = clockOrder([first, build, second].map(lastWork), now);
      expect(suggestNext([first, build, second], now, DAY, [], clocks)).toMatchObject({ reason: "order-unknown", primary: { kind: "survival" } });
      expect(clocks.orderUnknown(lastWork(second), lastWork(build))).toBe(true);
    }
    // The first dive alone shows the doubt when that clock was a year ahead.
    const farAhead = { ...first, endedAt: "2027-12-19T12:00:00.000Z", lastWorkAt: "2027-12-19T12:00:00.000Z" };
    const now = Date.parse(at("11:00"));
    expect(suggestNext([farAhead, build, second], now, DAY, [], clockOrder([farAhead, build, second].map(lastWork), now)).primary.kind).toBe("survival");
  });

  it("asks a closed day that may have followed a dive in doubt, whatever a settings change did to its stamp", () => {
    const at = (time: string) => `2026-12-19T${time}:00.000Z`;
    const stamp = (time: string, counter: number, device: string) => `${String(Date.parse(at(time)))}-000${String(counter)}-${device}`;
    const build = run("assembly", at("08:00"), { stamp: stamp("08:00", 0, "device4") });
    const preflight = run("preflight", at("10:00"), { stamp: stamp("14:00", 9, "device1") });
    const dive = run("postDive", at("11:00"), { sectionIds: [AFTER_DIVE_SECTION], stamp: stamp("11:00", 0, "device2") });
    // Its clock was set ahead for a settings change alone, which no run shows, and then back too far.
    const day = run("postDive", at("09:00"), { stamp: stamp("14:00", 2, "device3") });
    expect(suggestNext([build, preflight, day], NOW, DAY, [dive], seenIn(build, preflight, dive, day)).primary.kind).toBe("assembly");
  });

  it("asks the end-of-day items that may have followed a dive in doubt, and not only a run that may be the last", () => {
    const at = (time: string) => `2026-12-19T${time}:00.000Z`;
    const stamp = (time: string, counter: number, device: string) => `${String(Date.parse(at(time)))}-000${String(counter)}-${device}`;
    const build = run("assembly", at("08:00"), { stamp: stamp("08:00", 0, "device4") });
    const preflight = run("preflight", at("10:00"), { stamp: stamp("14:00", 9, "device1") });
    // The second device's later run hides the earlier one, which does not count.
    const earlier = run("postDive", at("11:00"), { sectionIds: [AFTER_DIVE_SECTION], stamp: stamp("11:00", 0, "device2") });
    const later = run("postDive", at("11:30"), { sectionIds: [AFTER_DIVE_SECTION], stamp: stamp("14:00", 6, "device2") });
    const day = run("postDive", at("09:00"), { sectionIds: [END_OF_DAY_SECTION], stamp: stamp("14:00", 4, "device3") });
    expect(suggestNext([build, preflight, later, day], NOW, DAY, [earlier], seenIn(build, preflight, earlier, later, day)).primary.kind).toBe("assembly");
  });

  it("asks the end-of-day items that may have followed a dive in doubt, also when a build came between", () => {
    const at = (time: string, day = 19) => `2026-12-${String(day)}T${time}:00.000Z`;
    const stamp = (time: string, counter: number, device: string, day = 19) => `${String(Date.parse(at(time, day)))}-000${String(counter)}-${device}`;
    const build = run("assembly", at("08:00"), { stamp: stamp("08:00", 0, "device4") });
    const preflight = run("preflight", at("10:00"), { stamp: stamp("14:00", 9, "device1") });
    const earlier = run("postDive", at("11:00"), { sectionIds: [AFTER_DIVE_SECTION], stamp: stamp("11:00", 0, "device2") });
    const between = run("survival", at("11:15"), { stamp: stamp("11:15", 0, "device2") });
    const later = run("postDive", at("11:30"), { sectionIds: [AFTER_DIVE_SECTION], stamp: stamp("14:00", 6, "device2") });
    const day = run("postDive", at("09:00"), { sectionIds: [END_OF_DAY_SECTION], stamp: stamp("14:00", 4, "device3") });
    expect(suggestNext([build, preflight, between, later, day], NOW, DAY, [earlier], seenIn(build, preflight, earlier, between, later, day)).primary.kind).toBe("assembly");
    // Two devices: one stamps three days ahead, and the other's clock was two days ahead for the first dive alone.
    const first = run("assembly", at("08:00"), { stamp: stamp("08:00", 0, "device1") });
    const ahead = run("preflight", at("10:00"), { stamp: stamp("10:00", 1, "device1", 22) });
    const misdated = run("postDive", at("11:00", 21), { sectionIds: [AFTER_DIVE_SECTION], stamp: stamp("11:00", 0, "device2", 21) });
    const again = run("survival", at("09:00"), { stamp: stamp("11:00", 1, "device2", 21) });
    const closing = run("postDive", at("09:30"), { sectionIds: [END_OF_DAY_SECTION], stamp: stamp("11:00", 2, "device2", 21) });
    expect(suggestNext([first, ahead, again, closing], NOW, DAY, [misdated], seenIn(first, ahead, misdated, again, closing)).primary.kind).toBe("assembly");
  });

  it("does not close a day that went on with a Preflight on the same device", () => {
    const at = (time: string) => `2026-12-19T${time}:00.000Z`;
    const stamp = (time: string, counter: number, device: string) => `${String(Date.parse(at(time)))}-000${String(counter)}-${device}`;
    const dive = run("postDive", at("09:00"), { sectionIds: [AFTER_DIVE_SECTION], stamp: stamp("09:00", 0, "device2") });
    const closing = run("postDive", at("11:00"), { sectionIds: [END_OF_DAY_SECTION], stamp: stamp("11:00", 0, "device1") });
    const build = run("survival", at("10:00"), { stamp: stamp("10:00", 0, "device2") });
    const there = run("preflight", at("12:00"), { stamp: stamp("12:00", 0, "device2") });
    const here = run("preflight", at("08:00"), { stamp: stamp("14:00", 1, "device1") });
    const all = [dive, closing, build, there, here];
    expect(suggestNext(all, NOW, DAY, [], seenIn(...all))).toMatchObject({ reason: "after-preflight", primary: { kind: "postDive" } });
    // Nor once the after-dive items that followed that Preflight are done.
    const done = [...all, run("postDive", at("08:30"), { sectionIds: [AFTER_DIVE_SECTION], stamp: stamp("14:00", 2, "device1") })];
    expect(suggestNext(done, NOW, DAY, [], seenIn(...done))).toMatchObject({ reason: "after-dive", primary: { kind: "survival" } });
  });

  it("keeps the doubt that a misdated dive shows when the Preflight after it is taken to be earlier", () => {
    const at = (time: string, day = 19) => `2026-12-${String(day)}T${time}:00.000Z`;
    const stamp = (time: string, counter: number, device: string, day: number) => `${String(Date.parse(at(time, day)))}-000${String(counter)}-${device}`;
    const build = run("assembly", at("10:00"), { stamp: stamp("10:00", 1, "device1", 22) });
    const preflight = run("preflight", at("09:00"), { stamp: stamp("11:00", 1, "device2", 21) });
    for (const [sectionIds, kind] of [[[AFTER_DIVE_SECTION], "survival"], [[END_OF_DAY_SECTION], "assembly"]] as const) {
      const dive = run("postDive", at("11:00", 21), { sectionIds, stamp: stamp("11:00", 0, "device2", 21) });
      expect(suggestNext([build, dive, preflight], NOW, DAY, [], seenIn(build, dive, preflight))).toMatchObject({ reason: "order-unknown", primary: { kind } });
    }
  });

  it("speaks of the clocks only when they leave open whether the dive followed a build", () => {
    const at = (time: string) => `2026-12-19T${time}:00.000Z`;
    const stamp = (time: string, counter: number, device: string) => `${String(Date.parse(at(time)))}-000${String(counter)}-${device}`;
    const build = run("assembly", at("08:00"), { stamp: stamp("08:00", 0, "device2") });
    const preflight = run("preflight", at("10:00"), { stamp: stamp("14:00", 0, "device1") });
    const dive = run("postDive", at("11:00"), { sectionIds: [AFTER_DIVE_SECTION], stamp: stamp("11:00", 0, "device2") });
    expect(suggestNext([build, preflight], NOW, DAY, [dive], seenIn(build, preflight, dive)))
      .toEqual({ reason: "after-dive", primary: { kind: "survival" }, alternatives: [{ kind: "assembly" }, { kind: "postDive", sectionId: END_OF_DAY_SECTION }] });
  });

  it("does not speak of a dive after the last build when there is no build", () => {
    const at = (time: string) => `2026-12-19T${time}:00.000Z`;
    const stamp = (time: string, counter: number, device: string) => `${String(Date.parse(at(time)))}-000${String(counter)}-${device}`;
    const preflight = run("preflight", at("14:00"), { stamp: stamp("14:00", 0, "device1") });
    const right = run("preflight", at("09:15"), { status: "abandoned", stamp: stamp("14:00", 1, "device1") });
    const dive = run("postDive", at("11:00"), { sectionIds: [AFTER_DIVE_SECTION], stamp: stamp("11:00", 0, "device2") });
    expect(suggestNext([preflight], NOW, DAY, [dive], seenIn(preflight, right, dive))).toMatchObject({ reason: "after-dive-no-build", primary: { kind: "assembly" } });
  });

  it("does not say that a run which does not count was finished when it may not be the last", () => {
    const at = (time: string) => `2026-12-19T${time}:00.000Z`;
    const stamp = (time: string, counter: number, device: string) => `${String(Date.parse(at(time)))}-000${String(counter)}-${device}`;
    const build = run("assembly", at("14:00"), { stamp: stamp("14:00", 0, "device1") });
    const right = run("preflight", at("09:15"), { status: "abandoned", stamp: stamp("14:00", 1, "device1") });
    const day = run("postDive", at("11:00"), { stamp: stamp("11:00", 0, "device2") });
    expect(suggestNext([build], NOW, DAY, [day], seenIn(build, right, day))).toEqual({ reason: "order-unknown", primary: { kind: "assembly" }, alternatives: [{ kind: "survival" }] });
    // As the last one it is said to be, and Today says beside it that it does not count.
    expect(suggestNext([], NOW, DAY, [day]).reason).toBe("after-day");
  });

  it("goes by what was done last, on any of three devices with right clocks, whatever they have heard of each other", () => {
    let seed = 1;
    const draw = (below: number) => (seed = (seed * 48271) % 2147483647) % below;
    for (let round = 0; round < 2000; round += 1) {
      const heard = [0, 0, 0];
      const runs = Array.from({ length: 1 + draw(6) }, (_, index) => {
        const device = draw(3);
        const ms = NOW - (12 - index) * 3600_000;
        // It may have taken over the stamps of another device first.
        if (draw(4) === 0) heard[device] = Math.max(heard[device] ?? 0, heard[draw(3)] ?? 0);
        heard[device] = Math.max(heard[device] ?? 0, ms);
        const kind = (["assembly", "survival", "preflight", "postDive"] as const)[draw(4)] ?? "assembly";
        return { counts: draw(5) > 0, state: run(kind, new Date(ms).toISOString(), { stamp: `${String(heard[device])}-0000-device${String(device + 1)}`, ...(draw(2) === 0 ? {} : { sectionIds: [AFTER_DIVE_SECTION] }) }) };
      });
      const [states, unresolved] = [runs.filter((item) => item.counts), runs.filter((item) => !item.counts)].map((list) => list.map((item) => item.state)) as [RunState[], RunState[]];
      const last = runs.filter((item) => item.counts || item.state.kind !== "preflight").at(-1);
      const built = states.some((state) => state.kind === "assembly" || state.kind === "survival");
      const expected = last === undefined ? "assembly"
        : last.state.kind === "postDive" ? (last.state.sectionIds !== undefined && built ? "survival" : "assembly")
        : last.state.kind === "preflight" ? "postDive"
        : last.counts ? "preflight" : last.state.kind === "survival" && built ? "survival" : "assembly";
      expect(suggestNext(states, NOW, DAY, unresolved, seenIn(...states, ...unresolved)).primary.kind).toBe(expected);
    }
  });

  it("goes by the oldest of the builds that may be the last one", () => {
    const at = (time: string) => `2026-12-19T${time}:00.000Z`;
    const stamp = (time: string, counter: number, device: string) => `${String(Date.parse(at(time)))}-000${String(counter)}-${device}`;
    // The first device's clock ran ahead when it built, and was then set right.
    const ahead = run("assembly", at("14:30"), { stamp: stamp("14:30", 0, "device1") });
    const right = run("preflight", at("12:05"), { status: "abandoned", stamp: stamp("14:30", 1, "device1") });
    const other = run("survival", at("13:00"), { stamp: stamp("13:00", 0, "device2") });
    const clocks = seenIn(ahead, right, other);
    expect(buildFacts([ahead, other], NOW, 3600)).toMatchObject({ latest: { runId: ahead.runId }, stale: false });
    expect(buildFacts([ahead, other], NOW, 3600, clocks)).toMatchObject({ latest: { runId: other.runId, ageSeconds: 7200 }, stale: true });
    expect(buildFacts([ahead, other], NOW, 3600, clocks).others).toEqual([ahead.runId]);
    expect(buildFacts([ahead, other], NOW, 3600).others).toBeUndefined();
    expect(suggestNext([ahead, other], NOW, 3600, [], clocks)).toMatchObject({ reason: "build-stale", primary: { kind: "assembly" } });
    // One dated later than now is not in doubt with a build that another device made after hearing of it.
    const wrong = run("assembly", "2027-12-19T09:00:00.000Z", { stamp: `${String(Date.parse("2027-12-19T09:00:00.000Z"))}-0000-device1` });
    const heard = run("assembly", at("14:00"), { stamp: `${String(Date.parse("2027-12-19T09:00:00.000Z"))}-0001-device2` });
    expect(buildFacts([wrong, heard], NOW, DAY, seenIn(wrong, heard))).toMatchObject({ latest: { runId: heard.runId }, stale: false });
  });

  it("keeps a build where it was when a note is added to it later", () => {
    const at = (seconds: number) => new Date(NOW + seconds * 1000).toISOString();
    const [noted, ahead] = [run("assembly", at(-600), { stamp: "1" }), run("assembly", at(3 * 3600), { stamp: "2" })];
    expect(suggestNext([{ ...noted, lastHlc: "3", lastEventAt: at(0) }, ahead], NOW, DAY).reason).toBe("build-ahead");
  });
});
