/**
 * The run fold (documentation/engine.md, sections 3 and 4). `foldRun` is a pure function of the
 * event set: it de-duplicates by id, sorts by `hlc` then `id`, and applies the rules in order. It
 * never reads content (rule 1.5) and accepts step ids it does not know (rule 4.11). It applies
 * entries by stamp alone and does not judge whether they fit together: rule 5.17 does
 * (`runStanding` in conflicts.ts), and a run whose entries do not fit counts as no finished list.
 */
import { sameDevice } from "./hlc";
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

/**
 * Rule 4.13: the ids of the entries no other entry names in `after`, in canonical order. What the
 * next entry names, so that it says exactly which entries its device held. Every entry of version
 * 0.1.0 is one until an entry of this build names it, because nothing in it says what came before.
 */
export function headsOf(ordered: readonly RunEvent[]): readonly string[] {
  const named = new Set(ordered.flatMap((event) => event.after ?? []));
  return ordered.filter((event) => !named.has(event.id)).map((event) => event.id);
}

/** Rule 4.13: the ids that entries name in `after` and the log does not hold, sorted. A log with any is part of a run. */
function missingOf(ordered: readonly RunEvent[]): readonly string[] {
  const held = new Set(ordered.map((event) => event.id));
  return [...new Set(ordered.flatMap((event) => event.after ?? []))].filter((id) => !held.has(id)).sort(compareStrings);
}

/**
 * Whether an entry is work on the run. Notes, acknowledgements, and links change nothing of it, so no entry needs to have seen them (rule 5.17), and they do not end an idle gap (rule 8.1).
 */
export function changesRun(event: RunEvent): boolean {
  return event.type !== "note.added" && event.type !== "acknowledgement.recorded" && event.type !== "run.linked";
}

const EMPTY_STEP: StepState = { status: "pending", values: {}, completions: 0 };

/**
 * Rule 7.6: whether one clock gave a completion's timer both its ends: the start that stood when
 * the completion was applied is the one its record gives, and the completion's own device made it.
 * `trusted` is false when the log cannot vouch for that start.
 */
function timerMeasured(step: StepState, event: Extract<RunEvent, { readonly type: "step.completed" }>, trusted: boolean): boolean {
  return trusted && step.timerStartedAt === event.timer?.startedAt && sameDevice(step.timerStartedHlc, event.hlc);
}

/** Cleared fields are left out of the new object rather than set to undefined. */
function applyStepEvent(step: StepState, event: StepEvent, trusted: boolean): StepState {
  switch (event.type) {
    case "step.completed": {
      const unmeasured = event.timer !== undefined && !timerMeasured(step, event, trusted);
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
      };
    }
    case "step.reopened":
      // Rules 4.5 and 4.12.
      return { status: "pending", values: {}, changedHlc: event.hlc, completions: step.completions };
    case "step.skipped":
      // Rules 4.6 and 4.12.
      return { status: "skipped", values: {}, skippedReason: event.reason, changedHlc: event.hlc, completions: step.completions };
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
 * the commands about each applied event; what the log as a whole lacks is not told there. The
 * result is `foldRun`'s.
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

  const missing = missingOf(ordered);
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
    lastWorkAt: start.at,
    lastWorkHlc: start.hlc,
    // Rule 4.10: the highest stamp of all, applied or not. `ordered` is sorted by stamp.
    lastHlc: ordered[ordered.length - 1]?.hlc ?? start.hlc,
    heads: headsOf(ordered),
    missing,
    anomalies: [],
  };

  for (let index = startIndex + 1; index < ordered.length; index += 1) {
    const event = ordered[index];
    // A link names entries and changes no state, before or after the run's end.
    if (event === undefined || event.type === "run.linked") continue;
    if (state.status !== "active" && event.type !== "note.added") {
      // Rule 4.3: after the run ends, only notes still apply.
      anomalies.push({ eventId: event.id, reason: "after-run-ended" });
      continue;
    }
    if (event.type === "run.started") {
      anomalies.push({ eventId: event.id, reason: "duplicate-start" });
      continue;
    }
    // `ordered` is sorted by stamp, so the event before this one holds the highest stamp so far.
    visit?.({ ...state, lastHlc: ordered[index - 1]?.hlc ?? start.hlc, heads: [], missing: [], anomalies: [] }, event);
    // Rule 7.6: a log that lacks an entry another one names may lack a later start of the timer.
    // An entry of version 0.1.0 names none, so its timer is trusted only while no other device has
    // recorded anything before it.
    const trusted = missing.length === 0 && (event.type !== "step.completed" || event.after !== undefined || ordered.slice(0, index).every((earlier) => sameDevice(earlier.hlc, event.hlc)));
    state = { ...applyEvent(state, event, trusted), lastEventAt: event.at, ...(changesRun(event) ? { lastWorkAt: event.at, lastWorkHlc: event.hlc } : {}) };
  }
  return { ...state, anomalies };
}

function applyEvent(state: RunState, event: Exclude<RunEvent, { readonly type: "run.started" | "run.linked" }>, trusted: boolean): RunState {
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
      const steps: Record<string, StepState> = { ...state.steps };
      for (const stepId of new Set([event.stepId, ...(event.alsoReopened ?? [])])) {
        steps[stepId] = applyStepEvent(steps[stepId] ?? EMPTY_STEP, { ...event, stepId }, trusted);
      }
      return { ...state, steps };
    }
    default: {
      const step = state.steps[event.stepId] ?? EMPTY_STEP;
      const next = applyStepEvent(step, event, trusted);
      return next === step ? state : { ...state, steps: { ...state.steps, [event.stepId]: next } };
    }
  }
}
