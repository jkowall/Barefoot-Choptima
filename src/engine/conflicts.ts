/**
 * Rule 5.17: whether a run's entries fit together (documentation/engine.md). A run counts as what
 * one diver did, in order, only when every entry that changes the run was made on a device that
 * held every such entry before it. Each entry says which ones its device held (`after`, rule 4.13),
 * so this is read from the entries, not guessed from what they did: two devices that each went on
 * with a run without the other's entries clash, whatever steps they did, and a log that lacks an
 * entry another one names is incomplete. A run with either is never a finished list: it does not
 * count anywhere a completed run counts, and the diver starts the list again.
 *
 * On top of that, every entry is put to its own command against the state just before it. A log
 * that was recorded in order passes, since every command was checked the same way when it was
 * issued, so an entry that fails shows a missing or damaged record that nothing names, as in a part
 * of a log of version 0.1.0, whose entries name nothing.
 *
 * Pure, and a function of the event set alone, like the fold (rule 3.3).
 */
import type { CellPosition, ChecklistDefinition, ChecklistText } from "../checklists/types";
import { DEFAULT_LINEARITY_THRESHOLDS } from "./cells/linearity";
import { alsoReopenedBy, cancelTimer, completeRun, completeStep, reopenStep, reverifyStep, scopeIsValid, skipStep, startTimer } from "./commands";
import type { CommandContext, CommandError, CommandResult } from "./commands";
import { findStep } from "./content";
import { canonicalJson, canonicalOrder, foldRun, foldRunVisiting } from "./fold";
import { sameDevice } from "./hlc";
import type { FoldAnomaly, LinearityThresholds, RecordedValue, RunEvent, RunState, TimerRecord } from "./types";
import type { FieldInput } from "./values";
import { runOutcome } from "./views";

export type RunConflict =
  /**
   * An entry the fold did not apply (section 4), other than a second end that agrees with the
   * first; or an id two different entries share, of which the fold kept one (`conflicting-id`).
   */
  | { readonly eventId: string; readonly kind: "anomaly"; readonly reason: FoldAnomaly["reason"] }
  /** An entry made on a device that did not hold these earlier entries of the run. */
  | { readonly eventId: string; readonly kind: "unseen"; readonly unseenIds: readonly string[] }
  /** An entry whose device held these entries, which this log does not hold before it. */
  | { readonly eventId: string; readonly kind: "missing"; readonly missingIds: readonly string[] }
  /** The run's start does not say what its list says: another kind or generation, or part of a list that is done whole. */
  | { readonly eventId: string; readonly kind: "start-differs" }
  /** An applied entry that its command refuses against the log just before it. */
  | { readonly eventId: string; readonly kind: "refused"; readonly code: CommandError["code"] }
  /** An applied completion that its command, against that log, records with other values or another timer. */
  | { readonly eventId: string; readonly kind: "differs" }
  /** A reopening that should have taken these steps along (rule 8.7) and does not name them. */
  | { readonly eventId: string; readonly kind: "reset-incomplete"; readonly stepIds: readonly string[] };

/**
 * Whether a run's records can be taken as what one diver did, in order (rule 5.17). Everything but
 * `clear` is unresolved: the run counts as no finished list.
 */
export type RunStanding =
  | { readonly kind: "clear" }
  /** Some entries were made on a device that did not hold the ones before them. */
  | { readonly kind: "conflict"; readonly conflicts: readonly RunConflict[] }
  /** Nothing shows a clash, but the entries do not say what came before them, and no content is held to put them to. */
  | { readonly kind: "unchecked"; readonly conflicts: readonly RunConflict[] }
  /** Entries are missing or damaged: one names an entry not held, or does not follow from the ones before it. */
  | { readonly kind: "incomplete"; readonly conflicts: readonly RunConflict[] };

/** The content a run started with: the definition and text its `ContentRef` names. */
export interface ConflictContent {
  readonly definition: ChecklistDefinition;
  readonly text: ChecklistText;
}

/** The value a completion's command takes for a value it recorded. */
function inputOf(value: RecordedValue): FieldInput {
  switch (value.kind) {
    case "number":
      return { kind: "number", raw: value.raw, unit: value.unit };
    case "choice":
      return { kind: "choice", option: value.option };
    case "text":
      return { kind: "text", text: value.text };
    case "toggle":
      return { kind: "toggle", on: value.on };
  }
}

/** Only what a value means, so a key a later build adds does not count as a difference. */
function valueKey(value: RecordedValue): unknown {
  switch (value.kind) {
    case "number":
      return [value.kind, value.raw, value.unit, value.cellId ?? null];
    case "choice":
      return [value.kind, value.option];
    case "text":
      return [value.kind, value.text];
    case "toggle":
      return [value.kind, value.on, value.cellId ?? null];
  }
}

function valuesKey(values: Readonly<Record<string, RecordedValue>>): string {
  return canonicalJson(Object.fromEntries(Object.entries(values).map(([fieldId, value]) => [fieldId, valueKey(value)])));
}

function timerKey(timer: TimerRecord | undefined): string {
  if (timer === undefined) return "none";
  return canonicalJson([timer.startedAt, timer.endedAt, timer.minimumSeconds, timer.override?.reason ?? null]);
}

/** An end that recorded no thresholds is read with the current setting, so it agrees only with another such end. */
function thresholdsKey(thresholds: LinearityThresholds | undefined): string {
  return thresholds === undefined ? "none" : canonicalJson([thresholds.betweenCells, thresholds.absolute]);
}

/** Rule 5.17: notes and acknowledgements add words and change nothing of the run, so no entry needs to have seen them. */
function changesRun(event: RunEvent): boolean {
  return event.type !== "note.added" && event.type !== "acknowledgement.recorded";
}

type RunEnd = Extract<RunEvent, { readonly type: "run.completed" | "run.abandoned" }>;

function isEnd(event: RunEvent | undefined): event is RunEnd {
  return event?.type === "run.completed" || event?.type === "run.abandoned";
}

/**
 * Two ends that say the same: both finished the run, or both abandoned it, with the same cell check
 * thresholds. With other thresholds they differ, because a run's flags are worked out with the pair
 * its end recorded (rule 6.8), and the end that stands would settle them without a word. Thresholds
 * decide nothing in a list with no cell readings, so there they are not compared.
 */
function sameEnd(a: RunEnd, b: RunEnd, readsCells: boolean): boolean {
  return a.type === b.type && (!readsCells || thresholdsKey(a.linearityThresholds) === thresholdsKey(b.linearityThresholds));
}

interface Lineage {
  /** For each entry with any, by id: the earlier entries its device did not hold, notes and acknowledgements left out. */
  readonly unseen: ReadonlyMap<string, readonly RunEvent[]>;
  /** For each entry with any, by id: the entries it names that the log does not hold before it. */
  readonly missing: ReadonlyMap<string, readonly string[]>;
}

/**
 * Rule 4.13 read back: which of the earlier entries each entry's device held. An entry that names
 * some held those and all that they in turn say were held. One of version 0.1.0 names none; its
 * stamp says one thing, that its device made every earlier entry stamped under the same device id,
 * and a device holds every entry it made. That is said of its own device only: an entry that names
 * it had to name each older one of 0.1.0 as well.
 */
function lineageOf(ordered: readonly RunEvent[]): Lineage {
  const unseen = new Map<string, readonly RunEvent[]>();
  const missing = new Map<string, readonly string[]>();
  const indexOf = new Map<string, number>();
  // What each entry's device held: every earlier entry, as in any log recorded in order, or these.
  const held: ("every" | ReadonlySet<number>)[] = [];
  /** The entries so far that no entry so far names. Naming all of them is holding every entry so far. */
  const loose = new Set<string>();
  ordered.forEach((event, index) => {
    if (event.after === undefined) {
      const own = ordered.slice(0, index).flatMap((earlier, at) => (sameDevice(earlier.hlc, event.hlc) ? [at] : []));
      held.push(own.length === index ? "every" : new Set(own));
    } else {
      const named = new Set(event.after);
      const lacking = event.after.filter((id) => !indexOf.has(id));
      if (lacking.length > 0) missing.set(event.id, lacking);
      if ([...loose].every((id) => named.has(id))) held.push("every");
      else {
        const reached = new Set<number>();
        for (const id of named) {
          const at = indexOf.get(id);
          if (at === undefined) continue;
          reached.add(at);
          if (ordered[at]?.after === undefined) continue;
          const before = held[at] ?? new Set<number>();
          for (const earlier of before === "every" ? Array(at).keys() : before) reached.add(earlier);
        }
        held.push(reached);
      }
      for (const id of named) loose.delete(id);
    }
    const own = held[index];
    if (own !== undefined && own !== "every" && changesRun(event)) {
      const without = ordered.slice(0, index).filter((earlier, at) => changesRun(earlier) && !own.has(at));
      if (without.length > 0) unseen.set(event.id, without);
    }
    indexOf.set(event.id, index);
    loose.add(event.id);
  });
  return { unseen, missing };
}

/**
 * The command context an event was issued with, as far as the event records it. The idle gap is
 * not judged again: its threshold was the diver's setting on that device, which the event does not
 * record. A return after a gap is recorded (`run.resumed`), and the recheck it calls for is judged
 * from the events.
 */
function contextOf(event: RunEvent): CommandContext {
  return { now: event.at, hlc: event.hlc, newId: event.id, idleGapThresholdSeconds: Number.MAX_SAFE_INTEGER };
}

/**
 * What the command behind an applied event says about it against `before`: undefined when it issues
 * the same event, or the clash. An abandonment, a return after a gap, an acknowledgement, and a
 * note are accepted at any point of an active run, so there is nothing to ask of them.
 */
function replay(content: ConflictContent, before: RunState, event: RunEvent): RunConflict | undefined {
  const { definition, text } = content;
  const context = contextOf(event);
  let result: CommandResult;
  switch (event.type) {
    case "step.completed": {
      const fields = findStep(definition, event.stepId)?.step.fields ?? [];
      const values: Record<string, FieldInput> = {};
      const cells: Partial<Record<CellPosition, string>> = {};
      for (const [fieldId, value] of Object.entries(event.values)) {
        values[fieldId] = inputOf(value);
        const field = fields.find((candidate) => candidate.id === fieldId);
        const position = field !== undefined && (field.kind === "number" || field.kind === "toggle") ? field.cell?.position : undefined;
        if (position !== undefined && (value.kind === "number" || value.kind === "toggle") && value.cellId !== undefined) cells[position] = value.cellId;
      }
      const overrideReason = event.timer?.override?.reason;
      result = completeStep(definition, before, { stepId: event.stepId, values, cellsByPosition: cells, ...(overrideReason === undefined ? {} : { overrideReason }) }, context);
      if (result.ok && result.value.type === "step.completed" && (valuesKey(result.value.values) !== valuesKey(event.values) || timerKey(result.value.timer) !== timerKey(event.timer))) {
        return { eventId: event.id, kind: "differs" };
      }
      break;
    }
    case "step.skipped":
      result = skipStep(definition, before, { stepId: event.stepId, reason: event.reason }, context);
      break;
    case "timer.started":
      result = startTimer(definition, before, { stepId: event.stepId }, context);
      break;
    case "timer.cancelled":
      result = cancelTimer(definition, before, { stepId: event.stepId }, context);
      break;
    case "step.reverified":
      result = reverifyStep(definition, before, { stepId: event.stepId }, context);
      break;
    case "run.completed":
      result = completeRun(definition, before, { text, linearityThresholds: event.linearityThresholds ?? DEFAULT_LINEARITY_THRESHOLDS }, context);
      break;
    case "step.reopened": {
      result = reopenStep(definition, before, { stepId: event.stepId }, context);
      // Rule 8.7: a pending step counts too, because the reopening ends its timer and spends its draft.
      const named = new Set(event.alsoReopened ?? []);
      const stepIds = result.ok ? alsoReopenedBy(definition, before, event.stepId).filter((stepId) => !named.has(stepId)) : [];
      if (stepIds.length > 0) return { eventId: event.id, kind: "reset-incomplete", stepIds };
      break;
    }
    default:
      return undefined;
  }
  return result.ok ? undefined : { eventId: event.id, kind: "refused", code: result.error.code };
}

/** The content only when it is the version the run started with, or every command refuses it. */
function usableContent(start: Extract<RunEvent, { readonly type: "run.started" }>, content: ConflictContent | undefined): ConflictContent | undefined {
  if (content === undefined) return undefined;
  const { definition, text } = content;
  const same = definition.id === start.content.checklistId && definition.structureVersion === start.content.structureVersion && text.checklistId === definition.id && text.textVersion === start.content.textVersion;
  return same ? content : undefined;
}

/** Rule 5.17: whether the start says what its list says. A run of part of a list that is done whole is no run of it. */
function startFits(start: Extract<RunEvent, { readonly type: "run.started" }>, definition: ChecklistDefinition): boolean {
  return start.kind === definition.kind && start.generation === definition.generation && (start.sectionIds === undefined || scopeIsValid(definition, start.sectionIds));
}

interface Judgement {
  readonly conflicts: readonly RunConflict[];
  /** Some entry was made on a device that did not hold an earlier one, and none is known to be missing. */
  readonly clash: boolean;
  /** The content, when it is the version the run started with. */
  readonly usable: ConflictContent | undefined;
}

/**
 * Rule 5.17: everything in the run's entries that does not fit: the fold's anomalies first, in the
 * fold's order, then the other entries in canonical order, each for the first reason that holds: it
 * names an entry the log lacks, its device did not hold an earlier one, or its command refuses it
 * or records it differently. Empty for a log recorded in order. Without `content`, or with content
 * that is not the version the run started with, the commands cannot be asked, and the rest is
 * listed all the same. A second end of the run whose device held everything but the first, and that
 * agrees with it (`sameEnd`), is no clash: both devices ended the same run the same way.
 */
export function runConflicts(events: readonly RunEvent[], content?: ConflictContent): readonly RunConflict[] {
  return judge(events, content).conflicts;
}

function judge(events: readonly RunEvent[], content: ConflictContent | undefined): Judgement {
  const { ordered } = canonicalOrder(events);
  const start = ordered.find((event) => event.type === "run.started");
  if (start === undefined || start.type !== "run.started") return { conflicts: [], clash: false, usable: undefined };
  const usable = usableContent(start, content);
  const replayed = new Map<string, RunConflict>();
  const anomalous = foldRunVisiting(events, (before, event) => {
    if (usable === undefined) return;
    const clash = replay(usable, before, event);
    if (clash !== undefined) replayed.set(event.id, clash);
  })?.anomalies ?? [];

  const { unseen, missing } = lineageOf(ordered);
  const byId = new Map(ordered.map((event) => [event.id, event]));
  const readsCells = usable === undefined || usable.definition.sections.some((section) => section.steps.some((step) => step.fields.some((field) => field.role === "cell-mv")));
  const setAside = new Set(anomalous.map((anomaly) => anomaly.eventId));
  // The end that stands is the first the fold applied: only notes apply after it.
  const standingEnd = ordered.find((event): event is RunEnd => isEnd(event) && !setAside.has(event.id));
  const agrees = (event: RunEvent | undefined) => isEnd(event) && standingEnd !== undefined && sameEnd(event, standingEnd, readsCells);

  const anomalies = anomalous
    .filter((anomaly) => anomaly.reason !== "after-run-ended" || !agrees(byId.get(anomaly.eventId)))
    .map((anomaly): RunConflict => ({ eventId: anomaly.eventId, kind: "anomaly", reason: anomaly.reason }));
  /** The earlier entries this one's device did not hold, but for an end that agrees with this one. */
  const unseenBy = (event: RunEvent) => (unseen.get(event.id) ?? []).filter((earlier) => !(agrees(event) && agrees(earlier))).map((earlier) => earlier.id);
  const listed = new Set(anomalies.map((conflict) => conflict.eventId));
  const others = ordered.flatMap((event): readonly RunConflict[] => {
    if (listed.has(event.id)) return [];
    const missingIds = missing.get(event.id);
    if (missingIds !== undefined) return [{ eventId: event.id, kind: "missing", missingIds }];
    const unseenIds = unseenBy(event);
    if (unseenIds.length > 0) return [{ eventId: event.id, kind: "unseen", unseenIds }];
    if (event.id === start.id && usable !== undefined && !startFits(start, usable.definition)) return [{ eventId: event.id, kind: "start-differs" }];
    const clash = replayed.get(event.id);
    return clash === undefined ? [] : [clash];
  });
  return { conflicts: [...anomalies, ...others], clash: missing.size === 0 && ordered.some((event) => unseenBy(event).length > 0), usable };
}

/**
 * Rule 5.17: whether the run's records can count. A log that lacks an entry is `incomplete` before
 * it is a clash, since the entry it lacks may be the one that ties the others together. A completed
 * run with open steps (rule 5.12) never counts either, whatever left it so, and a log with no start
 * is no run. Without the run's content the commands cannot be asked: a log whose every entry says
 * what came before it is taken as recorded, in order and whole, and any other is `unchecked`.
 */
export function runStanding(events: readonly RunEvent[], content?: ConflictContent): RunStanding {
  const state = foldRun(events);
  if (state === null) return { kind: "incomplete", conflicts: [] };
  const { conflicts, clash, usable } = judge(events, content);
  if (conflicts.length > 0) return { kind: clash ? "conflict" : "incomplete", conflicts };
  if (usable === undefined) return events.every((event) => event.after !== undefined) ? { kind: "clear" } : { kind: "unchecked", conflicts };
  const open = runOutcome(usable.definition, usable.text, state).kind === "completed-with-open-steps";
  return open ? { kind: "incomplete", conflicts } : { kind: "clear" };
}
