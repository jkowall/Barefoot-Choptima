import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import type { RunEvent } from "./types";
import { abandonRun, completeRun, completeStep, resumeRun, reverifyStep, skipStep, startRun, startTimer } from "./commands";
import { runConflicts } from "./conflicts";
import type { RunConflict } from "./conflicts";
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

describe("rule 5.17: the clashes a merge can make", () => {
  it("work on one device after another resumed the run and before it rechecked is refused there", () => {
    const { union, madeBy } = simulateDevices([0, 0], [op(0, 0, 0), send(0, 1), op(0, 5, 0, { advance: 60 }), op(1, 0, 1, { advance: 60 })]);
    const pressure = made(union, madeBy, 1, "step.completed", "pressure");
    expect(runConflicts(union, middleContent)).toEqual([{ eventId: pressure.id, kind: "refused", code: "reverification-outstanding" }]);
  });

  it("a confirmation of a step that another device had meanwhile done again confirmed something else", () => {
    const { union, madeBy } = simulateDevices(
      [0, 0],
      [op(0, 0, 0), send(0, 1), op(1, 2, 0, { advance: 10 }), op(1, 0, 0, { advance: 10 }), op(0, 5, 0, { advance: 10 }), op(0, 4, 0, { advance: 10 })],
    );
    const confirmation = made(union, madeBy, 0, "step.reverified", "cells");
    expect(confirmation).toMatchObject({ confirmedHlc: made(union, madeBy, 0, "step.completed", "cells").hlc });
    // The fold applies it; only this view can tell.
    expect(foldRun(union)?.anomalies).toEqual([]);
    expect(runConflicts(union, middleContent)).toEqual([{ eventId: confirmation.id, kind: "differs" }]);
  });

  it("a confirmation of version 0.1.0, which has no `confirmedHlc`, is trusted only for its own device's completion", () => {
    const { union, madeBy } = simulateDevices([0, 0], [op(0, 0, 0), send(0, 1), op(1, 5, 0, { advance: 10 }), op(1, 4, 0, { advance: 10 })]);
    const confirmation = made(union, madeBy, 1, "step.reverified", "cells");
    const older = union.map((event) => (event.id === confirmation.id ? as010(event) : event));
    expect(runConflicts(union, middleContent)).toEqual([]);
    expect(runConflicts(older, middleContent)).toEqual([{ eventId: confirmation.id, kind: "differs" }]);
    const own = simulateDevices([0], [op(0, 0, 0), op(0, 5, 0, { advance: 10 }), op(0, 4, 0, { advance: 10 })]);
    const ownOlder = own.union.map(as010);
    expect(ownOlder.filter((event) => "confirmedHlc" in event)).toEqual([]);
    expect(runConflicts(ownOlder, middleContent)).toEqual([]);
  });

  it("a reset on one device after the other completed the run is an event after the end", () => {
    const { union, madeBy } = simulateDevices([0, 0], [...preludeOps(2), op(0, 6), op(1, 2, 1)]);
    const reset = made(union, madeBy, 1, "step.reopened", "pressure");
    expect(foldRun(union)?.status).toBe("completed");
    expect(runConflicts(union, middleContent)).toEqual([{ eventId: reset.id, kind: "anomaly", reason: "after-run-ended" }]);
    // Without the content the commands cannot be asked; the fold's anomaly is still listed.
    expect(runConflicts(union)).toEqual([{ eventId: reset.id, kind: "anomaly", reason: "after-run-ended" }]);
  });

  it("a reset stamped before the other device completed the run makes that completion one its command refuses", () => {
    // Device B's clock is a minute behind, so its reset sorts before device A's completion.
    const { union, madeBy } = simulateDevices([0, -60_000], [...preludeOps(2), op(1, 2, 1, { advance: 1 }), op(0, 6, 0, { advance: 1 })]);
    const reset = made(union, madeBy, 1, "step.reopened", "pressure");
    const end = made(union, madeBy, 0, "run.completed");
    expect(reset.hlc < end.hlc).toBe(true);
    const state = foldRun(union);
    expect(state?.status).toBe("completed");
    expect(state && runOutcome(middleDefinition, checklistText, state).kind).toBe("completed-with-open-steps");
    expect(runConflicts(union, middleContent)).toEqual([{ eventId: end.id, kind: "refused", code: "steps-outstanding" }]);
  });

  it("a completion on one device of a timer the other restarted meanwhile is refused (rule 7.5)", () => {
    const { union, madeBy } = simulateDevices(
      [0, 0],
      [op(0, 0, 0), op(0, 0, 1), op(0, 0, 2), op(0, 3, 4), send(0, 1), op(1, 3, 4, { advance: 10 }), op(0, 8, 4, { advance: 200 })],
    );
    const done = made(union, madeBy, 0, "step.completed", "prebreathe");
    expect(done.type === "step.completed" ? done.timer?.override : "missing").toBeUndefined();
    expect(runConflicts(union, middleContent)).toEqual([{ eventId: done.id, kind: "refused", code: "timer-started-elsewhere" }]);
  });

  it("a completion with a logged override of a timer another device started stands", () => {
    const { union, madeBy } = simulateDevices([0, 0], [op(0, 0, 0), op(0, 0, 1), op(0, 0, 2), op(0, 3, 4), send(0, 1), op(1, 8, 4, { advance: 200 }), op(1, 0, 4)]);
    const done = made(union, madeBy, 1, "step.completed", "prebreathe");
    expect(done.type === "step.completed" ? done.timer?.override?.reason : undefined).toBe("test run");
    expect(runConflicts(union, middleContent)).toEqual([]);
    // Rule 7.6: the record keeps the start another device's clock gave, and is no measurement.
    expect(foldRun(union)?.steps["prebreathe"]).toMatchObject({ status: "completed", timerUnmeasured: true, timer: { override: { reason: "test run" } } });
  });

  it("the same step completed on two devices that did not see each other is a clash", () => {
    const { union, madeBy } = simulateDevices([0, 0], [send(0, 1), op(0, 0, 0), op(1, 0, 0)]);
    const second = made(union, madeBy, 1, "step.completed", "cells");
    expect(runConflicts(union, middleContent)).toEqual([{ eventId: second.id, kind: "refused", code: "already-completed" }]);
  });

  it("a reset that the other device's entry did not see is the fold's anomaly", () => {
    const { union, madeBy } = simulateDevices([0, 0], [op(0, 0, 0), op(0, 0, 1), send(0, 1), op(0, 2, 1), op(1, 0, 2)]);
    const entry = made(union, madeBy, 1, "step.completed", "scrubber");
    expect(runConflicts(union, middleContent)).toEqual([{ eventId: entry.id, kind: "anomaly", reason: "reset-not-seen" }]);
  });

  it("both devices completing a run they both held whole is no clash", () => {
    const { union } = simulateDevices([0, 0], [...preludeOps(2), op(0, 6), op(1, 6)]);
    expect(foldRun(union)?.anomalies.map((anomaly) => anomaly.reason)).toEqual(["after-run-ended"]);
    expect(runConflicts(union, middleContent)).toEqual([]);
  });

  it("two completions that recorded other cell check thresholds are a clash, because the kept one settles the flags", () => {
    const { union, madeBy } = simulateDevices([0, 0], [...preludeOps(2), op(0, 6), op(1, 6)]);
    const second = made(union, madeBy, 1, "run.completed");
    const wider = union.map((event) => (event.id === second.id && event.type === "run.completed" ? { ...event, linearityThresholds: { ...THRESHOLDS, absolute: 0.1 } } : event));
    expect(runConflicts(wider, middleContent)).toEqual([{ eventId: second.id, kind: "anomaly", reason: "after-run-ended" }]);
    expect(runConflicts(wider)).toEqual([{ eventId: second.id, kind: "anomaly", reason: "after-run-ended" }]);
    // One that recorded none is read with the current setting, so it does not agree with one that did.
    const none = union.map((event) => {
      if (event.id !== second.id || event.type !== "run.completed") return event;
      const rest = { ...event };
      delete (rest as { linearityThresholds?: unknown }).linearityThresholds;
      return rest;
    });
    expect(runConflicts(none, middleContent)).toHaveLength(1);
    // A list with no cell readings has no flag for them to settle.
    const noCells = { ...middleContent, definition: { ...middleDefinition, sections: middleDefinition.sections.map((section) => ({ ...section, steps: section.steps.map((step) => ({ ...step, fields: step.fields.map((field) => (field.role === "cell-mv" ? { ...field, role: "cell-slow-response" as const } : field)) })) })) } } as unknown as typeof middleContent;
    expect(runConflicts(wider, noCells).filter((conflict) => conflict.eventId === second.id)).toEqual([]);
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

  it("content that is not the version the run started with lists only the fold's anomalies", () => {
    const { union, madeBy } = simulateDevices([0, 0], [send(0, 1), op(0, 0, 0), op(1, 0, 0)]);
    made(union, madeBy, 1, "step.completed", "cells");
    expect(runConflicts(union, { definition: { ...middleDefinition, structureVersion: middleDefinition.structureVersion + 1 }, text: checklistText })).toEqual([]);
    expect(runConflicts(union, { definition: middleDefinition, text: { ...checklistText, textVersion: checklistText.textVersion + 1 } })).toEqual([]);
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
        const all = prelude ? [...preludeOps(1), ...ops] : ops;
        const older = simulateDevices([0], all, as010).union;
        const state = foldRun(older);
        expect(state).toEqual(foldRun(simulateDevices([0], all).union));
        expect(state?.anomalies).toEqual([]);
        // With the content and without, as the app asks for one device's log (standing.ts).
        expect(runConflicts(older, middleContent)).toEqual([]);
        expect(runConflicts(older)).toEqual([]);
        for (const step of Object.values(state?.steps ?? {})) {
          if (step.resetIds !== undefined && step.status !== "pending") redone += 1;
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

  it("an event whose device held every event stamped before it never clashes; the clashes depend on the event set alone", () => {
    let clashes = 0;
    let informed = 0;
    fc.assert(
      fc.property(scenario, ({ offsets: clocks, ops, keys }) => {
        const { logs, union, known } = simulateDevices(clocks, ops);
        const key = (index: number) => keys[index % Math.max(1, keys.length)] ?? index;
        // An arbitrary part of the union, shuffled, with some events twice.
        const part = union.filter((_, index) => key(index) % 3 !== 0);
        const shuffled = [...part, ...part.filter((_, index) => key(index) % 5 === 0)]
          .map((event, index) => ({ event, sort: key(index + 7) }))
          .sort((a, b) => a.sort - b.sort)
          .map((entry) => entry.event);
        expect(runConflicts(shuffled, middleContent)).toEqual(runConflicts(part, middleContent));
        for (const log of [...logs, union, part]) {
          const conflicts = runConflicts(log, middleContent);
          clashes += conflicts.length;
          const clashing = new Set(conflicts.map((conflict: RunConflict) => conflict.eventId));
          const ids = new Set(log.map((event) => event.id));
          for (const event of log) {
            if (event.type === "run.started") continue;
            const held = known.get(event.id) ?? new Set<string>();
            // Every event of this copy stamped before it, its device held, and no more.
            const earlier = log.filter((other) => other.hlc < event.hlc);
            const fully = earlier.every((other) => held.has(other.id)) && [...held].every((id) => ids.has(id));
            if (!fully) continue;
            informed += 1;
            expect(clashing.has(event.id)).toBe(false);
          }
        }
      }),
      { numRuns: 300 },
    );
    expect(clashes).toBeGreaterThan(0);
    expect(informed).toBeGreaterThan(0);
  });

  it("with no clash, a completed run has no open step and every timed completion without an override ran on its own device's clock", () => {
    let clean = 0;
    let timed = 0;
    fc.assert(
      fc.property(scenario, ({ offsets: clocks, ops, keys }) => {
        const { logs, union } = simulateDevices(clocks, ops);
        const part = union.filter((_, index) => (keys[index % Math.max(1, keys.length)] ?? 1) % 4 !== 0);
        for (const log of [...logs, union, part]) {
          if (runConflicts(log, middleContent).length > 0) continue;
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
