import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import type { RunEvent } from "./types";
import { abandonRun, addNote, completeRun, completeStep, reopenStep, resumeRun, reverifyStep, skipStep, startRun, startTimer } from "./commands";
import type { CommandContext } from "./commands";
import { runConflicts, runStanding } from "./conflicts";
import { foldRun, foldRunVisiting } from "./fold";
import { nextHlc, parseHlc } from "./hlc";
import { runOutcome } from "./views";
import { THRESHOLDS, checklistText, createDriver, definition, testId, textPack } from "./testing/fixtures";
import { DEVICE_IDS, middleContent, middleDefinition, preludeOps, simulateDevices } from "./testing/devices";
import type { DeviceOp } from "./testing/devices";
import { as010 } from "./testing/release010";

const plain = { definition, text: checklistText } as const;

/** One operation for `simulateDevices`; a send passes every event unless `mask` says otherwise. */
function op(device: number, action: number, step = 0, more: Partial<DeviceOp> = {}): DeviceOp {
  return { device, action, step, radial: false, to: 0, mask: -1, reverse: false, advance: 5, ...more };
}
const send = (from: number, to: number, more: Partial<DeviceOp> = {}): DeviceOp => op(from, 9, 0, { to, ...more });

/** The event of `type` (and step) a device made, the last one if it made several. */
function made(union: readonly RunEvent[], madeBy: ReadonlyMap<string, number>, device: number, type: RunEvent["type"], stepId?: string): RunEvent {
  const found = union.filter((event) => madeBy.get(event.id) === device && event.type === type && (stepId === undefined || ("stepId" in event && event.stepId === stepId)));
  const last = found.at(-1);
  if (last === undefined) throw new Error(`no ${type} from device ${device}`);
  return last;
}

function deviceOf(hlc: string): string | undefined {
  const parsed = parseHlc(hlc);
  return parsed.ok ? parsed.value.deviceId : undefined;
}

describe("rule 5.17: a log one device recorded holds no clash", () => {
  it("a whole list with a gap, its confirmations, a redo, a skip, a timer, and the end", () => {
    const run = createDriver();
    const must = (result: ReturnType<typeof completeStep>) => {
      if (!result.ok) throw new Error(result.error.code);
      return result.value;
    };
    const cells = { "1": "cell-A", "2": "cell-B" } as const;
    must(run.run((c) => startRun(definition, null, { runId: testId(9000), textPack }, c)));
    must(run.run((c) => completeStep(definition, run.state(), { stepId: "cells", values: { c1: { kind: "number", raw: "10.5", unit: "mV" }, c2: { kind: "number", raw: "11", unit: "mV" } }, cellsByPosition: cells }, c)));
    must(run.run((c) => completeStep(definition, run.state(), { stepId: "pressure", values: { o2: { kind: "number", raw: "200", unit: "bar" } }, cellsByPosition: {} }, c)));
    run.wait(7200);
    must(run.run((c) => resumeRun(definition, run.state(), {}, c)));
    must(run.run((c) => reverifyStep(definition, run.state(), { stepId: "pressure" }, c)));
    must(run.run((c) => reverifyStep(definition, run.state(), { stepId: "cells" }, c)));
    must(run.run((c) => completeStep(definition, run.state(), { stepId: "scrubber", values: { kind: { kind: "choice", option: "axial" }, sorb: { kind: "choice", option: "granular" } }, cellsByPosition: {} }, c)));
    must(run.run((c) => startTimer(definition, run.state(), { stepId: "prebreathe" }, c)));
    run.wait(60);
    must(run.run((c) => completeStep(definition, run.state(), { stepId: "prebreathe", values: {}, cellsByPosition: {}, overrideReason: "checked by hand" }, c)));
    must(run.run((c) => completeStep(definition, run.state(), { stepId: "battery", values: { volts: { kind: "number", raw: "1.6", unit: "V" } }, cellsByPosition: {} }, c)));
    must(run.run((c) => skipStep(definition, run.state(), { stepId: "loop", reason: "not today" }, c)));
    must(run.run((c) => completeRun(definition, run.state(), { text: checklistText, linearityThresholds: THRESHOLDS }, c)));
    expect(run.state().status).toBe("completed");
    expect(runConflicts(run.events(), plain)).toEqual([]);
    expect(runConflicts([...run.events()].reverse(), plain)).toEqual([]);
  });

  it("no events, or none that start a run, list nothing", () => {
    expect(runConflicts([], plain)).toEqual([]);
  });
});

/** What each listed clash names, by kind: the ids of the entries it was made without, or that are not here. */
const listed = (events: readonly RunEvent[], content: typeof middleContent | undefined = middleContent) =>
  runConflicts(events, content).map((conflict) => [conflict.eventId, conflict.kind, ...(conflict.kind === "unseen" ? conflict.unseenIds : conflict.kind === "missing" ? conflict.missingIds : conflict.kind === "anomaly" ? [conflict.reason] : [])]);

describe("rule 5.17: entries made on a device that did not hold the ones before them", () => {
  it("clash whatever they did: other steps, the same step, a return after a gap, a reopening, a timer, or a finish", () => {
    const cases: readonly (readonly [string, readonly DeviceOp[], readonly DeviceOp[], readonly DeviceOp[]])[] = [
      ["steps that do not touch", [op(0, 0, 1)], [op(0, 0, 0)], [op(1, 0, 2)]],
      ["the same step", [], [op(0, 0, 0)], [op(1, 0, 0)]],
      ["a return, and work done without its recheck", [op(0, 0, 0)], [op(0, 5)], [op(1, 0, 1)]],
      ["two returns", [op(0, 0, 0)], [op(0, 5), op(0, 4, 0)], [op(1, 5), op(1, 4, 0)]],
      ["two reopenings of one step", [op(0, 0, 0)], [op(0, 2, 0)], [op(1, 2, 0), op(1, 0, 0)]],
      ["a timer started twice", [op(0, 0, 0), op(0, 0, 1), op(0, 0, 2)], [op(0, 3, 4)], [op(1, 3, 4), op(1, 0, 4)]],
    ];
    for (const [name, shared, first, second] of cases) {
      const { union, madeBy } = simulateDevices([0, 0], [...shared, send(0, 1), ...first, ...second]);
      const [a, b] = [0, 1].map((device) => union.filter((event) => madeBy.get(event.id) === device).map((event) => event.id));
      const before = (a ?? []).slice(-first.length);
      expect([name, listed(union)]).toEqual([name, (b ?? []).map((id) => [id, "unseen", ...before])]);
      // The entries say it themselves, so it reads the same without the content.
      expect(listed(union, undefined)).toEqual(listed(union));
      expect(runStanding(union, middleContent).kind).toBe("conflict");
      expect(runStanding(union).kind).toBe("conflict");
    }
  });

  it("clash whichever device's stamps sort first", () => {
    // Device B's clock is a minute behind, so its reopening sorts before device A's finish.
    const { union, madeBy } = simulateDevices([0, -60_000], [...preludeOps(2), op(1, 2, 1, { advance: 1 }), op(0, 6, 0, { advance: 1 })]);
    const reset = made(union, madeBy, 1, "step.reopened", "pressure");
    const end = made(union, madeBy, 0, "run.completed");
    expect(reset.hlc < end.hlc).toBe(true);
    const elsewhere = union.filter((event) => madeBy.get(event.id) === 1).map((event) => event.id);
    expect(elsewhere).toContain(reset.id);
    expect(listed(union)).toEqual([[end.id, "unseen", ...elsewhere]]);
  });

  it("do not clash when they are notes or acknowledgements, or were made without one", () => {
    const { union, madeBy, logs } = simulateDevices([0, 0], [op(0, 0, 0), send(0, 1)]);
    expect(new Set(madeBy.values())).toEqual(new Set([0]));
    const other = foldRun(logs[1] ?? []);
    if (other === null) throw new Error("no copy");
    const at = (ms: number, n: number): CommandContext => ({ now: new Date(ms).toISOString(), hlc: `${String(ms)}-0000-${DEVICE_IDS[1]}`, newId: testId(8000 + n), idleGapThresholdSeconds: 1e9 });
    const early = addNote(middleDefinition, other, { text: "windy" }, at(Date.UTC(2026, 11, 19, 12, 1, 0), 1));
    if (!early.ok) throw new Error(early.error.code);
    const own = foldRun(union);
    if (own === null) throw new Error("no run");
    const late = completeStep(middleDefinition, own, { stepId: "pressure", values: { o2: { kind: "number", raw: "200", unit: "bar" } }, cellsByPosition: {} }, { ...at(Date.UTC(2026, 11, 19, 12, 2, 0), 2), hlc: `${String(Date.UTC(2026, 11, 19, 12, 2, 0))}-0000-${DEVICE_IDS[0]}` });
    if (!late.ok) throw new Error(late.error.code);
    expect(runStanding([...union, early.value, late.value], middleContent)).toEqual({ kind: "clear" });
  });

  it("a reset after the other device completed the run is an entry after the end", () => {
    const { union, madeBy } = simulateDevices([0, 0], [...preludeOps(2), op(0, 6), op(1, 2, 1)]);
    const reset = made(union, madeBy, 1, "step.reopened", "pressure");
    expect(foldRun(union)?.status).toBe("completed");
    // The return before it is one too.
    expect(listed(union)).toContainEqual([reset.id, "anomaly", "after-run-ended"]);
    expect(listed(union)).toEqual(union.filter((event) => madeBy.get(event.id) === 1).map((event) => [event.id, "anomaly", "after-run-ended"]));
    expect(runStanding(union, middleContent).kind).toBe("conflict");
    expect(runStanding(union).kind).toBe("conflict");
  });

  it("stay a clash once a device that holds both goes on", () => {
    const { union, logs, madeBy } = simulateDevices([0, 0], [op(0, 0, 1), send(0, 1), op(0, 0, 0), op(1, 0, 2), send(1, 0), op(0, 0, 5)]);
    expect(logs[0]).toHaveLength(union.length);
    const fork = union.find((event) => madeBy.get(event.id) === 1);
    // Only what the other device did apart is listed, not what came after both met.
    expect(runConflicts(union, middleContent).every((conflict) => madeBy.get(conflict.eventId) === 1)).toBe(true);
    expect(runConflicts(union, middleContent)).toContainEqual(expect.objectContaining({ eventId: fork?.id, kind: "unseen" }));
    expect(runStanding(union, middleContent).kind).toBe("conflict");
    expect(union.some((event) => event.after?.length === 2)).toBe(true);
  });
});

describe("rule 5.17: entries that others name and the log does not hold", () => {
  it("make it incomplete, whichever is missing and whatever else it holds, with the content or without", () => {
    const { union } = simulateDevices([0], [...preludeOps(1), op(0, 5), op(0, 4, 0), op(0, 4, 1), op(0, 4, 2), op(0, 6)]);
    expect(runStanding(union, middleContent)).toEqual({ kind: "clear" });
    union.slice(0, -1).forEach((missing, index) => {
      const part = union.filter((event) => event !== missing);
      expect(runStanding(part, middleContent).kind).toBe("incomplete");
      expect(runStanding(part).kind).toBe("incomplete");
      if (index > 0) expect(runConflicts(part)).toContainEqual({ eventId: union[index + 1]?.id, kind: "missing", missingIds: [missing.id] });
    });
  });

  it("come before a clash, because the entry it lacks may tie the others together", () => {
    const { union, madeBy } = simulateDevices([0, 0], [op(0, 0, 1), send(0, 1), op(0, 0, 0), op(1, 0, 2)]);
    expect(runStanding(union, middleContent).kind).toBe("conflict");
    expect(runStanding(union.filter((event) => event.type !== "step.completed" || event.stepId !== "pressure"), middleContent).kind).toBe("incomplete");
    expect(new Set(madeBy.values()).size).toBe(2);
  });

  it("5.18 let nothing be added to it but a note and an abandonment, so no entry names more than its device held", () => {
    const { union } = simulateDevices([0], preludeOps(1));
    const part = foldRun(union.filter((_, index) => index !== 2));
    if (part === null) throw new Error("no run");
    expect(part.missing).toEqual([union[2]?.id]);
    const c: CommandContext = { now: "2026-12-19T13:00:00.000Z", hlc: `${String(Date.UTC(2026, 11, 19, 13, 0, 0))}-0000-${DEVICE_IDS[1]}`, newId: testId(8000), idleGapThresholdSeconds: 1e9 };
    const refused = { ok: false, error: { code: "records-missing", eventIds: part.missing } };
    expect(reopenStep(middleDefinition, part, { stepId: "cells" }, c)).toEqual(refused);
    expect(completeRun(middleDefinition, part, { text: checklistText, linearityThresholds: THRESHOLDS }, c)).toEqual(refused);
    expect(resumeRun(middleDefinition, part, {}, c)).toEqual(refused);
    expect(addNote(middleDefinition, part, { text: "n" }, c).ok).toBe(true);
    expect(abandonRun(middleDefinition, part, { linearityThresholds: THRESHOLDS }, c).ok).toBe(true);
  });

  it("an entry that names nothing, after one of the same device that does, has lost that part and is not read as one of 0.1.0", () => {
    const { union } = simulateDevices([0], [...preludeOps(1), op(0, 2, 1), op(0, 0, 1), op(0, 0, 2), op(0, 3, 4), op(0, 0, 4, { advance: 200 }), op(0, 0, 5), op(0, 0, 6), op(0, 6)]);
    expect(runStanding(union, middleContent)).toEqual({ kind: "clear" });
    union.slice(1).forEach((event) => {
      const damaged = union.map((other) => (other === event ? as010(other) : other));
      expect(runConflicts(damaged, middleContent)).toContainEqual({ eventId: event.id, kind: "unstated" });
      expect(runStanding(damaged, middleContent).kind).toBe("incomplete");
      expect(runStanding(damaged).kind).toBe("incomplete");
    });
    // The recalibration and what was redone taken out, and the finish stripped of what would show it.
    const from = union.findIndex((event) => event.type === "step.reopened");
    const cut = [...union.slice(0, from), as010(union.at(-1) as RunEvent)];
    expect(foldRun(cut)?.status).toBe("completed");
    expect(runStanding(cut, middleContent).kind).toBe("incomplete");
  });

  it("5.18 an abandonment made on part of a run counts as having seen what its entries name, and the run stays abandoned", () => {
    const { union } = simulateDevices([0], preludeOps(1));
    const lacking = union.filter((_, index) => index !== 2);
    const part = foldRun(lacking);
    if (part === null) throw new Error("no run");
    const abandoned = abandonRun(middleDefinition, part, { linearityThresholds: THRESHOLDS }, { now: "2026-12-19T13:00:00.000Z", hlc: `${String(Date.UTC(2026, 11, 19, 13, 0, 0))}-0000-${DEVICE_IDS[1]}`, newId: testId(8000), idleGapThresholdSeconds: 1e9 });
    if (!abandoned.ok) throw new Error(abandoned.error.code);
    expect(runStanding([...lacking, abandoned.value], middleContent).kind).toBe("incomplete");
    expect(runStanding([...union, abandoned.value], middleContent)).toEqual({ kind: "clear" });
    expect(foldRun([...union, abandoned.value])?.status).toBe("abandoned");
  });

  it("a log with no start is no run, and never clear", () => {
    const { union } = simulateDevices([0], preludeOps(1));
    expect(runStanding(union.slice(1), middleContent)).toEqual({ kind: "incomplete", conflicts: [] });
    expect(runStanding([], middleContent)).toEqual({ kind: "incomplete", conflicts: [] });
  });
});

describe("rule 5.17: entries that say what came before them and still do not fit", () => {
  const clean = () => simulateDevices([0], [...preludeOps(1), op(0, 6)]).union;
  const changed = (match: (event: RunEvent) => boolean, change: Record<string, unknown>) => clean().map((event) => (match(event) ? ({ ...event, ...change } as RunEvent) : event));

  it("a start that names another kind or generation, or part of a list that is done whole", () => {
    expect(runStanding(clean(), middleContent)).toEqual({ kind: "clear" });
    const start = clean()[0]?.id;
    for (const change of [{ kind: "survival" }, { generation: middleDefinition.generation === "gen1" ? "gen2" : "gen1" }, { sectionIds: [] }, { sectionIds: ["prep"] }, { sectionIds: ["prep", "checks"] }, { sectionIds: ["nope"] }]) {
      const log = changed((event) => event.type === "run.started", change);
      expect(runConflicts(log, middleContent)[0]).toEqual({ eventId: start, kind: "start-differs" });
      expect(runStanding(log, middleContent).kind).toBe("incomplete");
    }
    // The Post Dive list's sections are separate jobs.
    const postDive = { ...middleContent, definition: { ...middleDefinition, kind: "postDive" as const } };
    const scoped = changed((event) => event.type === "run.started", { kind: "postDive", sectionIds: ["prep", "checks"] });
    expect(runConflicts(scoped, postDive)).toEqual([]);
    expect(runConflicts(changed((event) => event.type === "run.started", { kind: "postDive", sectionIds: ["prep", "prep"] }), postDive)[0]).toMatchObject({ kind: "start-differs" });
  });

  it("a completion with other values than its command records, or a timer other than the one that ran", () => {
    const values = changed((event) => event.type === "step.completed" && event.stepId === "cells", { values: {} });
    expect(runConflicts(values, middleContent)[0]).toMatchObject({ kind: "refused", code: "missing-value" });
    const timer = clean().map((event): RunEvent => (event.type === "step.completed" && event.timer !== undefined ? { ...event, timer: { ...event.timer, minimumSeconds: 1 } } : event));
    expect(runConflicts(timer, middleContent)).toMatchObject([{ kind: "differs" }]);
    expect(runStanding(timer, middleContent).kind).toBe("incomplete");
  });

  it("a reopening that leaves out a step it must take along, a pending one with its timer running included", () => {
    const { union } = simulateDevices([0], [op(0, 0, 0), op(0, 0, 1), op(0, 0, 2), op(0, 3, 4), op(0, 2, 1), op(0, 0, 1), op(0, 0, 2), op(0, 8, 4, { advance: 400 })]);
    // The reopening ended the timer, so the last completion was refused and is not there.
    expect(union.at(-1)).toMatchObject({ type: "step.completed", stepId: "scrubber" });
    expect(runConflicts(union, middleContent)).toEqual([]);
    const reset = union.find((event) => event.type === "step.reopened");
    const short = union.map((event): RunEvent => (event.type === "step.reopened" ? { ...event, alsoReopened: (event.alsoReopened ?? []).filter((stepId) => stepId !== "prebreathe") } : event));
    expect(foldRun(short)?.steps["prebreathe"]?.timerStartedAt).toBeDefined();
    expect(runConflicts(short, middleContent)).toEqual([{ eventId: reset?.id, kind: "reset-incomplete", stepIds: ["prebreathe"] }]);
  });

  it("a completion with a logged override of a timer another device started stands", () => {
    const { union, madeBy } = simulateDevices([0, 0], [op(0, 0, 0), op(0, 0, 1), op(0, 0, 2), op(0, 3, 4), send(0, 1), op(1, 8, 4, { advance: 200 }), op(1, 0, 4)]);
    const done = made(union, madeBy, 1, "step.completed", "prebreathe");
    expect(done.type === "step.completed" ? done.timer?.override?.reason : undefined).toBe("test run");
    expect(runConflicts(union, middleContent)).toEqual([]);
    // Rule 7.6: the record keeps the start another device's clock gave, and is no measurement.
    expect(foldRun(union)?.steps["prebreathe"]).toMatchObject({ status: "completed", timerUnmeasured: true, timer: { override: { reason: "test run" } } });
  });
});

describe("rule 5.17: two ends of one run, and content this build does not hold", () => {
  it("both devices finishing the run apart is a clash like any other, even when both held it whole and say the same", () => {
    const { union, madeBy } = simulateDevices([0, 0], [...preludeOps(2), op(0, 6), op(1, 6)]);
    const second = made(union, madeBy, 1, "run.completed");
    expect(listed(union)).toContainEqual([second.id, "anomaly", "after-run-ended"]);
    expect(runStanding(union, middleContent).kind).toBe("conflict");
    expect(runStanding(union).kind).toBe("conflict");
  });

  it("a run completed on one device and abandoned on the other is a clash", () => {
    const { logs, union } = simulateDevices([0, 0], [...preludeOps(2), op(0, 6)]);
    const other = foldRun(logs[1] ?? []);
    if (other === null) throw new Error("no copy");
    const hlc = nextHlc(other.lastHlc, Date.UTC(2026, 11, 19, 13, 0, 0), DEVICE_IDS[1]);
    if (!hlc.ok) throw new Error("hlc");
    const abandoned = abandonRun(middleDefinition, other, { linearityThresholds: THRESHOLDS }, { now: "2026-12-19T13:00:00.000Z", hlc: hlc.value, newId: testId(8000), idleGapThresholdSeconds: 1e9 });
    if (!abandoned.ok) throw new Error(abandoned.error.code);
    expect(runConflicts([...union, abandoned.value], middleContent)).toEqual([{ eventId: abandoned.value.id, kind: "anomaly", reason: "after-run-ended" }]);
  });

  it("without the version the run started with, a log whose entries say what came before them is judged by that alone, and one of 0.1.0 is unchecked", () => {
    const alone = simulateDevices([0], [...preludeOps(1), op(0, 6)]).union;
    const others = [
      undefined,
      { definition: { ...middleDefinition, structureVersion: middleDefinition.structureVersion + 1 }, text: checklistText },
      { definition: middleDefinition, text: { ...checklistText, textVersion: checklistText.textVersion + 1 } },
    ];
    for (const content of others) {
      expect(runStanding(alone, content)).toEqual({ kind: "clear" });
      expect(runStanding(alone.map(as010), content)).toEqual({ kind: "unchecked", conflicts: [] });
      // Entries of 0.1.0 first, then this build's on the same device: nothing says what the first ones followed.
      let count = 0;
      const older = simulateDevices([0], [...preludeOps(1), op(0, 6)], (event) => ((count += 1) <= 4 ? as010(event) : event)).union;
      expect(older.filter((event) => event.after === undefined)).toHaveLength(4);
      expect(runStanding(older, content)).toEqual({ kind: "unchecked", conflicts: [] });
      expect(runStanding(older, middleContent)).toEqual({ kind: "clear" });
      const [start, end] = [alone[0], alone.at(-1)].flatMap((event) => (event === undefined ? [] : [as010(event)]));
      expect(runStanding(start === undefined || end === undefined ? [] : [start, end], content).kind).toBe("unchecked");
    }
    expect(runStanding(alone.map(as010), middleContent)).toEqual({ kind: "clear" });
  });
});

describe("rule 5.17: properties over devices that send each other any part of their copy", () => {
  const device = fc.nat(2);
  const anyStep = fc.nat(6);
  const record = (action: fc.Arbitrary<number>, step: fc.Arbitrary<number>, who: fc.Arbitrary<number> = device): fc.Arbitrary<DeviceOp> =>
    fc.record({ device: who, action, step, radial: fc.boolean(), to: fc.nat(2), mask: fc.oneof(fc.constant(-1), fc.integer()), reverse: fc.boolean(), advance: fc.nat(240) });
  const work = (who: fc.Arbitrary<number> = device): fc.Arbitrary<DeviceOp> =>
    fc.oneof(
      { weight: 6, arbitrary: record(fc.constant(0), anyStep, who) },
      { weight: 1, arbitrary: record(fc.constant(1), anyStep, who) },
      { weight: 3, arbitrary: record(fc.constantFrom(2), fc.constantFrom(0, 1, 1, 2, 4, 5), who) },
      { weight: 2, arbitrary: record(fc.constant(3), fc.constant(4), who) },
      { weight: 2, arbitrary: record(fc.constant(4), anyStep, who) },
      { weight: 1, arbitrary: record(fc.constant(5), anyStep, who) },
      { weight: 2, arbitrary: record(fc.constant(6), anyStep, who) },
      { weight: 1, arbitrary: record(fc.constant(7), fc.constant(4), who) },
      { weight: 1, arbitrary: record(fc.constant(8), fc.constant(4), who) },
    );
  const operation = fc.oneof({ weight: 3, arbitrary: work() }, { weight: 2, arbitrary: record(fc.constant(9), anyStep) });
  const offsets = fc.array(fc.integer({ min: -600_000, max: 600_000 }), { minLength: 3, maxLength: 3 });
  const scenario = fc
    .tuple(offsets, fc.boolean(), fc.array(operation, { minLength: 10, maxLength: 80 }), fc.array(fc.nat(), { maxLength: 200 }))
    .map(([clocks, prelude, ops, keys]) => ({ offsets: clocks, ops: prelude ? [...preludeOps(3), ...ops] : ops, keys }));

  it("one device alone never records a clash, whatever it does", () => {
    let ended = 0;
    fc.assert(
      fc.property(fc.boolean(), fc.array(work(fc.constant(0)), { minLength: 5, maxLength: 60 }), (prelude, ops) => {
        const { logs } = simulateDevices([0], prelude ? [...preludeOps(1), ...ops] : ops);
        const log = logs[0] ?? [];
        if (foldRun(log)?.status === "completed") ended += 1;
        expect(runConflicts(log, middleContent)).toEqual([]);
      }),
      { numRuns: 300 },
    );
    expect(ended).toBeGreaterThan(0);
  });

  it("one device alone that recorded with version 0.1.0 folds as it would have in this build, with no clash", () => {
    let redone = 0;
    let confirmed = 0;
    fc.assert(
      fc.property(fc.boolean(), fc.array(work(fc.constant(0)), { minLength: 5, maxLength: 60 }), (prelude, ops) => {
        // The whole list with a return after it, confirmed in part, then anything.
        const all = prelude ? [...preludeOps(1), op(0, 5), op(0, 4, 0), op(0, 4, 1), ...ops] : ops;
        const older = simulateDevices([0], all, as010).union;
        const state = foldRun(older);
        const now = foldRun(simulateDevices([0], all).union);
        expect({ ...state, heads: [] }).toEqual({ ...now, heads: [] });
        expect(state?.anomalies).toEqual([]);
        // With the content and without.
        expect(runStanding(older, middleContent)).toEqual({ kind: "clear" });
        expect(runConflicts(older)).toEqual([]);
        for (const step of Object.values(state?.steps ?? {})) {
          if (step.completions > 1 && step.status !== "pending") redone += 1;
          if (step.reverifiedHlc !== undefined) confirmed += 1;
          expect(step.timerUnmeasured).toBeUndefined();
        }
      }),
      { numRuns: 300 },
    );
    expect(redone).toBeGreaterThan(0);
    expect(confirmed).toBeGreaterThan(0);
  });

  it("devices that each held the whole run before they took a turn record no clash", () => {
    let turns = 0;
    fc.assert(
      fc.property(offsets, fc.boolean(), fc.array(fc.tuple(fc.nat(2), fc.array(work(fc.constant(0)), { minLength: 1, maxLength: 8 })), { minLength: 1, maxLength: 8 }), (clocks, prelude, plan) => {
        const ops: DeviceOp[] = prelude ? [...preludeOps(1)] : [];
        let current = 0;
        for (const [next, steps] of plan) {
          if (next !== current) ops.push(send(current, next));
          current = next;
          ops.push(...steps.map((step) => ({ ...step, device: next })));
        }
        const { union, madeBy } = simulateDevices(clocks, ops);
        if (new Set(madeBy.values()).size > 1) turns += 1;
        expect(runConflicts(union, middleContent)).toEqual([]);
      }),
      { numRuns: 300 },
    );
    expect(turns).toBeGreaterThan(0);
  });

  it("the run is clear exactly when every entry that changes it was made holding all such entries before it, and nothing but what the copy holds", () => {
    const seen = { clear: 0, conflict: 0, incomplete: 0, unchecked: 0 };
    let turns = 0;
    fc.assert(
      fc.property(scenario, ({ offsets: clocks, ops, keys }) => {
        const { logs, union, known, madeBy } = simulateDevices(clocks, ops);
        const key = (index: number) => keys[index % Math.max(1, keys.length)] ?? index;
        // An arbitrary part of the union, shuffled, with some events twice.
        const part = union.filter((_, index) => key(index) % 3 !== 0);
        const shuffled = [...part, ...part.filter((_, index) => key(index) % 5 === 0)]
          .map((event, index) => ({ event, sort: key(index + 7) }))
          .sort((a, b) => a.sort - b.sort)
          .map((entry) => entry.event);
        expect(runStanding(shuffled, middleContent)).toEqual(runStanding(part, middleContent));
        for (const log of [...logs, union, part]) {
          const { kind } = runStanding(log, middleContent);
          seen[kind] += 1;
          if (!log.some((event) => event.type === "run.started")) {
            expect(kind).toBe("incomplete");
            continue;
          }
          const ids = new Set(log.map((event) => event.id));
          // The simulation has no note or acknowledgement: every entry changes the run.
          const inOrder = log.every((event) => log.every((other) => !(other.hlc < event.hlc) || known.get(event.id)?.has(other.id) === true));
          const whole = log.every((event) => [...(known.get(event.id) ?? [])].every((id) => ids.has(id)));
          expect(kind).toBe(!whole ? "incomplete" : inOrder ? "clear" : "conflict");
          if (kind === "clear" && new Set(log.map((event) => madeBy.get(event.id))).size > 1) turns += 1;
        }
      }),
      { numRuns: 300 },
    );
    expect(Math.min(seen.clear, seen.conflict, seen.incomplete, turns)).toBeGreaterThan(0);
  });

  it("with devices on version 0.1.0 among them, a clear run still had every entry made holding all before it", () => {
    let clear = 0;
    let mixed = 0;
    fc.assert(
      fc.property(scenario, fc.integer({ min: 1, max: 7 }), ({ offsets: clocks, ops }, older) => {
        const is010 = (device: number) => ((older >>> device) & 1) === 1;
        const { logs, union, known } = simulateDevices(clocks, ops, (event, device) => (is010(device) ? as010(event) : event), is010);
        for (const log of [...logs, union]) {
          if (runStanding(log, middleContent).kind !== "clear") continue;
          clear += 1;
          if (log.some((event) => event.after === undefined) && log.some((event) => event.after !== undefined)) mixed += 1;
          for (const event of log) {
            const without = log.filter((other) => other.hlc < event.hlc && known.get(event.id)?.has(other.id) !== true);
            expect(without).toEqual([]);
          }
        }
      }),
      { numRuns: 300 },
    );
    expect(clear).toBeGreaterThan(0);
    expect(mixed).toBeGreaterThan(0);
  });

  it("with no clash, a completed run has no open step and every timed completion without an override ran on its own device's clock", () => {
    let clean = 0;
    let timed = 0;
    fc.assert(
      fc.property(scenario, ({ offsets: clocks, ops, keys }) => {
        const { logs, union } = simulateDevices(clocks, ops);
        const part = union.filter((_, index) => (keys[index % Math.max(1, keys.length)] ?? 1) % 4 !== 0);
        for (const log of [...logs, union, part]) {
          if (runStanding(log, middleContent).kind !== "clear") continue;
          const state = foldRunVisiting(log, (before, event) => {
            if (event.type !== "step.completed" || event.timer === undefined || event.timer.override !== undefined) return;
            timed += 1;
            const started = before.steps[event.stepId]?.timerStartedHlc;
            expect(started === undefined ? undefined : deviceOf(started)).toBe(deviceOf(event.hlc));
          });
          if (state === null) continue;
          // Rule 7.6: only a completion with an override can hold a timer that is no measurement.
          for (const step of Object.values(state.steps)) {
            if (step.timerUnmeasured === true) expect(step.timer?.override).toBeDefined();
          }
          if (state.status === "completed") {
            clean += 1;
            expect(runOutcome(middleDefinition, checklistText, state).kind).toBe("completed");
          }
        }
      }),
      { numRuns: 300 },
    );
    expect(clean).toBeGreaterThan(0);
    expect(timed).toBeGreaterThan(0);
  });
});
