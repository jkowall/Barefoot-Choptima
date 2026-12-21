/**
 * The run fold (documentation/engine.md, sections 3 and 4). `foldRun` is a pure function of the
 * event set: it de-duplicates by id, sorts by `hlc` then `id`, and applies the rules in order. It
 * never reads content (rule 1.5) and accepts step ids it does not know (rule 4.11). Rule 4.13 is
 * read from the events too: a reset is a `step.reopened` that carries `alsoReopened`, and an event
 * carrying `resetsSeen` names how many resets of its step its device had seen.
 */
import type { FoldAnomaly, RunEvent, RunState, StepState } from "./types";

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

/** Rule 4.13: the step's count of resets, which every change of the step keeps. */
function resetsOf(step: StepState): { readonly resets?: number } {
  return step.resets === undefined ? {} : { resets: step.resets };
}

/** Cleared fields are left out of the new object rather than set to undefined. */
function applyStepEvent(step: StepState, event: StepEvent): StepState {
  switch (event.type) {
    case "step.completed":
      // Rules 4.4 and 4.12.
      return {
        status: "completed",
        values: event.values,
        ...(event.timer === undefined ? {} : { timer: event.timer }),
        completedAt: event.at,
        completedHlc: event.hlc,
        changedHlc: event.hlc,
        completions: step.completions + 1,
        ...resetsOf(step),
      };
    case "step.reopened":
      // Rules 4.5 and 4.12.
      return { status: "pending", values: {}, changedHlc: event.hlc, completions: step.completions, ...resetsOf(step) };
    case "step.skipped":
      // Rules 4.6 and 4.12.
      return { status: "skipped", values: {}, skippedReason: event.reason, changedHlc: event.hlc, completions: step.completions, ...resetsOf(step) };
    case "timer.started":
      // Rule 4.7: only while pending.
      return step.status === "pending" ? { ...step, timerStartedAt: event.at } : step;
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

  for (const event of ordered.slice(startIndex + 1)) {
    if (state.status !== "active" && event.type !== "note.added") {
      // Rule 4.3: after the run ends, only notes still apply.
      anomalies.push({ eventId: event.id, reason: "after-run-ended" });
      continue;
    }
    if (event.type === "run.started") {
      anomalies.push({ eventId: event.id, reason: "duplicate-start" });
      continue;
    }
    if (resetNotSeen(state, event)) {
      // Rule 4.13: recorded against a state that had not seen every reset of its step.
      anomalies.push({ eventId: event.id, reason: "reset-not-seen" });
      continue;
    }
    state = { ...applyEvent(state, event), lastEventAt: event.at };
  }
  return { ...state, anomalies };
}

/**
 * Rule 4.13: true when the event names how many resets of its step its device had seen, and that
 * is not the number of resets of the step applied so far. The resets a device had seen all sort
 * before its event (rule 5.13), so the two counts are equal only when the device had seen every
 * reset of the step that comes before the event. An event without the field is never refused.
 */
function resetNotSeen(state: RunState, event: RunEvent): boolean {
  switch (event.type) {
    case "step.completed":
    case "step.skipped":
    case "timer.started":
    case "step.reverified":
      return event.resetsSeen !== undefined && event.resetsSeen !== (state.steps[event.stepId]?.resets ?? 0);
    default:
      return false;
  }
}

function applyEvent(state: RunState, event: Exclude<RunEvent, { readonly type: "run.started" }>): RunState {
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
      // reset, and counts once on every step it names, its own included.
      const reset = event.alsoReopened !== undefined;
      const steps: Record<string, StepState> = { ...state.steps };
      for (const stepId of new Set([event.stepId, ...(event.alsoReopened ?? [])])) {
        const next = applyStepEvent(steps[stepId] ?? EMPTY_STEP, { ...event, stepId });
        steps[stepId] = reset ? { ...next, resets: (next.resets ?? 0) + 1 } : next;
      }
      return { ...state, steps };
    }
    default: {
      const step = state.steps[event.stepId] ?? EMPTY_STEP;
      const next = applyStepEvent(step, event);
      return next === step ? state : { ...state, steps: { ...state.steps, [event.stepId]: next } };
    }
  }
}
