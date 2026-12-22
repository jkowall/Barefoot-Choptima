/**
 * What a command would do, worked out by the engine itself and never stored: the command is run on
 * the run's current state with a context stamped just after its last event, with a fixed id, so
 * the answer depends on the run's events alone, with no clock and no random draw. Nothing is
 * written until the diver confirms. Also the step labels a screen uses to name a step.
 */
import { deviceOf, nextHlc, orderedSteps, reopenStep, UUID_RANDOM_BYTES, uuidv7 } from "../../engine";
import type { CommandContext, RunState } from "../../engine";
import type { ChecklistDefinition } from "../../checklists/types";
import { findStep } from "../content";
import { RUNNER } from "../words";

/** A context for a command that is worked out and never stored; undefined when the run's stamps cannot be followed. */
export function previewContext(state: RunState): CommandContext | undefined {
  // On the clock of the run's last work, so nothing here reads as a gap (rule 8.1).
  const atMs = Date.parse(state.lastWorkAt) + 1000;
  const hlc = nextHlc(state.lastHlc, atMs, deviceOf(state.lastWorkHlc) ?? "preview");
  const id = uuidv7(atMs, new Uint8Array(UUID_RANDOM_BYTES));
  if (!hlc.ok || !id.ok) return undefined;
  return { now: new Date(atMs).toISOString(), hlc: hlc.value, newId: id.value, idleGapThresholdSeconds: Number.MAX_SAFE_INTEGER };
}

/**
 * The other steps the engine would return to pending if this step were reopened now, in the
 * content's order: for Assembly's oxygen flush or calibration, the other steps of that sequence
 * that are completed or skipped, then every later step that is (documentation/engine.md, rule
 * 8.7). The engine also names the pending steps of that range, to stop their timers and spend
 * what was typed for them; they are already pending, so they are left out here. Empty for any
 * other step.
 */
export function reopenedWith(definition: ChecklistDefinition, state: RunState, stepId: string): readonly string[] {
  const context = previewContext(state);
  if (context === undefined) return [];
  const event = reopenStep(definition, state, { stepId }, context);
  if (!event.ok || event.value.type !== "step.reopened") return [];
  return (event.value.alsoReopened ?? []).filter((otherId) => (state.steps[otherId]?.status ?? "pending") !== "pending");
}

/** How a screen names a step of this run: "step 13", or "item 4" for an unnumbered list. */
export function stepLabelFor(definition: ChecklistDefinition, state: RunState, stepId: string): string {
  const located = findStep(definition, stepId);
  if (located === undefined) return stepId;
  const index = orderedSteps(definition, state).findIndex((view) => view.stepId === stepId) + 1;
  return RUNNER.stepLabel(located.step.officialNumber, index);
}

/** Labels joined for a sentence: "step 13", "step 13 and step 15", "step 13, step 14, and step 15". */
export function joinLabels(labels: readonly string[]): string {
  if (labels.length <= 2) return labels.join(" and ");
  return `${labels.slice(0, -1).join(", ")}, and ${labels.at(-1) ?? ""}`;
}

/**
 * The reopen dialog's description: the standing words, then the other steps the reopening takes
 * with it. The other steps of the content's `redoSequence` are named one by one; steps after it
 * are counted, from the first of them on, since a late recalibration can bring back most of the list.
 */
export function reopenDescription(definition: ChecklistDefinition, state: RunState, stepId: string): string {
  const others = reopenedWith(definition, state, stepId);
  if (others.length === 0) return RUNNER.reopenDescription;
  const sequence = new Set(definition.redoSequence ?? []);
  const named = others.filter((id) => sequence.has(id));
  const later = others.filter((id) => !sequence.has(id));
  const labels = joinLabels(named.map((id) => stepLabelFor(definition, state, id)));
  const first = later[0];
  const from = first === undefined ? "" : stepLabelFor(definition, state, first);
  return `${RUNNER.reopenDescription} ${RUNNER.reopenAlso(labels, later.length, from)}`;
}
