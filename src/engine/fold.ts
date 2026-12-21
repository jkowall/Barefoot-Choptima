/**
 * The run fold (documentation/engine.md, sections 3 and 4). `foldRun` is a pure function of the
 * event set: it de-duplicates by id, sorts by `hlc` then `id`, and applies the rules in order. It
 * never reads content (rule 1.5) and accepts step ids it does not know (rule 4.11). Rule 4.13 is
 * read from the events too: a reset is a `step.reopened` that carries `alsoReopened`, and an event
 * carrying `knownResets` names the resets of its step its device had seen. An event of version
 * 0.1.0 carries none; the device id in its stamp says which resets that device had made itself.
 */
import { sameDevice } from "./hlc";
import type { FoldAnomaly, Hlc, RunEvent, RunState, StepState, TimerRecord } from "./types";

type StepEvent = Extract<RunEvent, { readonly stepId: string }>;

/** JSON with object keys sorted, so equal events give equal strings whatever their key order. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export interface CanonicalEvents {
  /** One event per id, in ascending `hlc` then `id`. */
  readonly ordered: readonly RunEvent[];
  /** Ids held by two or more different events, sorted. */
  readonly conflictingIds: readonly string[];
}

/**
 * Rules 3.1 and 3.2: one event per id, in ascending `hlc` then `id`. Two different events that share
 * an id should not exist; if they do, the one with the lower stamp, then the lower canonical JSON,
 * is kept, so the choice never depends on array order, and the id is reported.
 */
export function canonicalOrder(events: readonly RunEvent[]): CanonicalEvents {
  const byId = new Map<string, { readonly event: RunEvent; readonly json: string }>();
  const conflicting = new Set<string>();
  for (const event of events) {
    const json = canonicalJson(event);
    const kept = byId.get(event.id);
    if (kept === undefined) {
      byId.set(event.id, { event, json });
      continue;
    }
    if (json !== kept.json) conflicting.add(event.id);
    const order = compareStrings(event.hlc, kept.event.hlc) || compareStrings(json, kept.json);
    if (order < 0) byId.set(event.id, { event, json });
  }
  const ordered = [...byId.values()]
    .map((entry) => entry.event)
    .sort((a, b) => compareStrings(a.hlc, b.hlc) || compareStrings(a.id, b.id));
  return { ordered, conflictingIds: [...conflicting].sort() };
}

const EMPTY_STEP: StepState = { status: "pending", values: {}, completions: 0 };

/** Rule 4.13: the resets that named the step, which every change of the step keeps. */
function resetsOf(step: StepState): { readonly resetIds?: readonly string[] } {
  return step.resetIds === undefined ? {} : { resetIds: step.resetIds };
}

/** The sorted list with `id` in it once. */
function withResetId(ids: readonly string[] | undefined, id: string): readonly string[] {
  const list = ids ?? [];
  return list.includes(id) ? list : [...list, id].sort(compareStrings);
}

/** Rule 7.6: every timer start in the log, by its step and instant, as the stamps that gave it. */
type TimerStarts = ReadonlyMap<string, readonly Hlc[]>;

function startKey(stepId: string, at: string): string {
  return JSON.stringify([stepId, at]);
}

function timerStarts(ordered: readonly RunEvent[]): TimerStarts {
  const starts = new Map<string, readonly Hlc[]>();
  for (const event of ordered) {
    if (event.type !== "timer.started") continue;
    const key = startKey(event.stepId, event.at);
    starts.set(key, [...(starts.get(key) ?? []), event.hlc]);
  }
  return starts;
}

/**
 * Rule 7.6: whether one clock gave a completion's timer both its ends. The completion ends it on
 * its own device's clock, so the start must be one that device made too: the start the completion
 * names by stamp, held in this log at the instant the record gives. A completion of version 0.1.0
 * names only the instant, so it is taken for its own device's start only while no other device
 * started the step's timer at that same instant.
 */
function timerMeasured(event: Extract<RunEvent, { readonly type: "step.completed" }>, timer: TimerRecord, starts: TimerStarts): boolean {
  const held = starts.get(startKey(event.stepId, timer.startedAt)) ?? [];
  if (event.timerStartedHlc !== undefined) return held.includes(event.timerStartedHlc) && sameDevice(event.timerStartedHlc, event.hlc);
  return held.length > 0 && held.every((hlc) => sameDevice(hlc, event.hlc));
}

/** Cleared fields are left out of the new object rather than set to undefined. */
function applyStepEvent(step: StepState, event: StepEvent, starts: TimerStarts): StepState {
  switch (event.type) {
    case "step.completed": {
      const unmeasured = event.timer !== undefined && !timerMeasured(event, event.timer, starts);
      // Rules 4.4 and 4.12.
      return {
        status: "completed",
        values: event.values,
        ...(event.timer === undefined ? {} : { timer: event.timer }),
        ...(unmeasured ? { timerUnmeasured: true } : {}),
        completedAt: event.at,
        completedHlc: event.hlc,
        changedHlc: event.hlc,
        completions: step.completions + 1,
        ...resetsOf(step),
      };
    }
    case "step.reopened":
      // Rules 4.5 and 4.12.
      return { status: "pending", values: {}, changedHlc: event.hlc, completions: step.completions, ...resetsOf(step) };
    case "step.skipped":
      // Rules 4.6 and 4.12.
      return { status: "skipped", values: {}, skippedReason: event.reason, changedHlc: event.hlc, completions: step.completions, ...resetsOf(step) };
    case "timer.started":
      // Rule 4.7: only while pending. Rule 7.5: the start's stamp names the device it was read on.
      return step.status === "pending" ? { ...step, timerStartedAt: event.at, timerStartedHlc: event.hlc } : step;
    case "timer.cancelled": {
      // Rule 4.7. A timer runs only on a pending step, which holds no completion or re-verification.
      if (step.timerStartedAt === undefined) return step;
      return {
        status: step.status,
        values: step.values,
        ...(step.changedHlc === undefined ? {} : { changedHlc: step.changedHlc }),
        ...(step.skippedReason === undefined ? {} : { skippedReason: step.skippedReason }),
        completions: step.completions,
        ...resetsOf(step),
      };
    }
    case "step.reverified":
      // Rule 4.8: only while completed; `status` and `changedHlc` are untouched.
      return step.status === "completed" ? { ...step, reverifiedAt: event.at, reverifiedHlc: event.hlc } : step;
  }
}

/**
 * Rule 1.2: run state from the event set alone. Returns null when the set holds no `run.started`
 * (rule 4.2).
 */
export function foldRun(events: readonly RunEvent[]): RunState | null {
  return foldRunVisiting(events);
}

/** Called with the state just before an event the fold applies, and the event. */
export type FoldVisitor = (before: RunState, event: RunEvent) => void;

/**
 * `foldRun`, calling `visit` just before each event it applies after the run's start, in canonical
 * order. In the state it passes, `lastHlc` is the highest stamp of the events ordered before that
 * event, as a command issued at that point of the log would have seen it, so rule 5.17 can ask
 * the commands about each applied event. The result is `foldRun`'s.
 */
export function foldRunVisiting(events: readonly RunEvent[], visit?: FoldVisitor): RunState | null {
  const { ordered, conflictingIds } = canonicalOrder(events);
  const startIndex = ordered.findIndex((event) => event.type === "run.started");
  const start = ordered[startIndex];
  if (start === undefined || start.type !== "run.started") return null;

  // Rule 3.2: conflicting ids first, sorted by id; then anomalies in canonical order.
  const anomalies: FoldAnomaly[] = [
    ...conflictingIds.map((eventId): FoldAnomaly => ({ eventId, reason: "conflicting-id" })),
    ...ordered.slice(0, startIndex).map((event): FoldAnomaly => ({ eventId: event.id, reason: "before-run-started" })),
  ];

  let state: RunState = {
    runId: start.runId,
    content: start.content,
    kind: start.kind,
    generation: start.generation,
    ...(start.sectionIds === undefined ? {} : { sectionIds: start.sectionIds }),
    startedAt: start.at,
    status: "active",
    steps: {},
    acknowledgements: [],
    notes: [],
    lastEventAt: start.at,
    // Rule 4.10: the highest stamp of all, applied or not. `ordered` is sorted by stamp.
    lastHlc: ordered[ordered.length - 1]?.hlc ?? start.hlc,
    anomalies: [],
  };

  const starts = timerStarts(ordered);
  // Rule 4.13: the stamp of each reset applied so far, by id. The device that made it is in the stamp.
  const resetStamps = new Map<string, Hlc>();
  for (let index = startIndex + 1; index < ordered.length; index += 1) {
    const event = ordered[index];
    if (event === undefined) continue;
    if (state.status !== "active" && event.type !== "note.added") {
      // Rule 4.3: after the run ends, only notes still apply.
      anomalies.push({ eventId: event.id, reason: "after-run-ended" });
      continue;
    }
    if (event.type === "run.started") {
      anomalies.push({ eventId: event.id, reason: "duplicate-start" });
      continue;
    }
    const unseen = resetCheck(state, event, resetStamps);
    if (unseen !== undefined) {
      // Rule 4.13: recorded against a state whose resets of its step are not the ones applied here.
      anomalies.push({ eventId: event.id, reason: unseen });
      continue;
    }
    // `ordered` is sorted by stamp, so the event before this one holds the highest stamp so far.
    visit?.({ ...state, lastHlc: ordered[index - 1]?.hlc ?? start.hlc, anomalies: [] }, event);
    state = { ...applyEvent(state, event, starts), lastEventAt: event.at };
    if (event.type === "step.reopened" && event.alsoReopened !== undefined) resetStamps.set(event.id, event.hlc);
  }
  return { ...state, anomalies };
}

/**
 * Rule 4.13: why the fold does not apply this event, if it does not. Only a completion, skip,
 * timer start, or confirmation is checked. Its `knownResets` must be exactly the resets of its step
 * applied so far: a reset applied here that the event does not name had not reached its device
 * (`reset-not-seen`), whichever of them carries the later stamp, since every reset a device held
 * sorts before what it records next (rule 5.13); a reset it names that is not applied here has not
 * reached this copy, or is held back (`reset-missing`), and the event waits for it. Sets, not
 * counts: two devices that each saw a different reset hold as many, and a copy that has one reset
 * and an entry made after the other must not apply that entry.
 *
 * An event without the field, which version 0.1.0 wrote, cannot say which resets its device held.
 * Its stamp says one thing: that device made every reset stamped earlier under the same device id,
 * and a device holds every event it made. So it applies while every reset of its step applied so
 * far is its own device's, and otherwise it is `reset-unknown`, because another device's reset may
 * not have reached it. A run 0.1.0 recorded on one device therefore folds as 0.1.0 folded it.
 */
function resetCheck(state: RunState, event: RunEvent, resetStamps: ReadonlyMap<string, Hlc>): FoldAnomaly["reason"] | undefined {
  switch (event.type) {
    case "step.completed":
    case "step.skipped":
    case "timer.started":
    case "step.reverified":
      break;
    default:
      return undefined;
  }
  const applied = state.steps[event.stepId]?.resetIds ?? [];
  const known = event.knownResets;
  if (known === undefined) return applied.every((id) => madeEarlierBy(resetStamps.get(id), event.hlc)) ? undefined : "reset-unknown";
  const knownSet = new Set(known);
  if (applied.some((id) => !knownSet.has(id))) return "reset-not-seen";
  const appliedSet = new Set(applied);
  if (known.some((id) => !appliedSet.has(id))) return "reset-missing";
  return undefined;
}

/**
 * True when the device that stamped `event` stamped `reset` before it. A device's stamps only rise
 * (rule 2.4), so an equal stamp is not one it issued earlier, and a malformed one names no device.
 */
function madeEarlierBy(reset: Hlc | undefined, event: Hlc): boolean {
  return reset !== undefined && reset < event && sameDevice(reset, event);
}

function applyEvent(state: RunState, event: Exclude<RunEvent, { readonly type: "run.started" }>, starts: TimerStarts): RunState {
  switch (event.type) {
    case "run.completed":
      // Rules 4.3 and 6.8: the ending event's thresholds go onto the state.
      return { ...state, status: "completed", endedAt: event.at, ...(event.linearityThresholds === undefined ? {} : { linearityThresholds: event.linearityThresholds }) };
    case "run.abandoned":
      return {
        ...state,
        status: "abandoned",
        endedAt: event.at,
        ...(event.reason === undefined ? {} : { abandonedReason: event.reason }),
        ...(event.linearityThresholds === undefined ? {} : { linearityThresholds: event.linearityThresholds }),
      };
    case "acknowledgement.recorded":
      return { ...state, acknowledgements: [...state.acknowledgements, { at: event.at, kind: event.kind, detail: event.detail }] };
    case "note.added": {
      const note = event.stepId === undefined ? { at: event.at, text: event.text } : { at: event.at, text: event.text, stepId: event.stepId };
      return { ...state, notes: [...state.notes, note] };
    }
    case "run.resumed":
      // Rule 4.9.
      return { ...state, resumedHlc: event.hlc };
    case "step.reopened": {
      // Rules 4.5 and 4.12: the named step and every step in `alsoReopened`, each by the same rule.
      // An id named twice is reopened once. Rule 4.13: a reopening that carries `alsoReopened` is a
      // reset, and its id joins the resets of every step it names, its own included.
      const reset = event.alsoReopened !== undefined;
      const steps: Record<string, StepState> = { ...state.steps };
      for (const stepId of new Set([event.stepId, ...(event.alsoReopened ?? [])])) {
        const next = applyStepEvent(steps[stepId] ?? EMPTY_STEP, { ...event, stepId }, starts);
        steps[stepId] = reset ? { ...next, resetIds: withResetId(next.resetIds, event.id) } : next;
      }
      return { ...state, steps };
    }
    default: {
      const step = state.steps[event.stepId] ?? EMPTY_STEP;
      const next = applyStepEvent(step, event, starts);
      return next === step ? state : { ...state, steps: { ...state.steps, [event.stepId]: next } };
    }
  }
}
