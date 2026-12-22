/**
 * The cell readings in a folded run, and the input to the linearity check for that run
 * (documentation/cells.md 3.2). Readings come from the standing completions of steps that hold
 * `cell-mv` fields; the cell id is the one recorded with the value, when a cell was registered.
 */
import type { ChecklistDefinition, FieldRole } from "../../checklists/types";
import { allSteps } from "../content";
import type { RecordedValue, RunState } from "../types";
import { parseDecimal } from "../values";
import { checkLinearity } from "./linearity";
import type { LinearityInput } from "./linearity";
import type { CellReading, LinearityResult, LinearityThresholds } from "./types";

/**
 * Every `cell-mv` reading in the run's standing completions, in official step order. A value that
 * does not parse, or is not in millivolts, keeps its raw text and gets `NaN`, so the check lists
 * its position as not measured rather than dropping it.
 */
export function runCellReadings(definition: ChecklistDefinition, state: RunState): readonly CellReading[] {
  const readings: CellReading[] = [];
  for (const { step } of allSteps(definition)) {
    const stepState = state.steps[step.id];
    if (stepState === undefined || stepState.status !== "completed" || stepState.completedAt === undefined) continue;
    for (const field of step.fields) {
      if (field.kind !== "number" || field.role !== "cell-mv" || field.cell === undefined) continue;
      const value = stepState.values[field.id];
      if (value === undefined || value.kind !== "number") continue;
      const parsed = parseDecimal(value.raw);
      readings.push({
        ...(value.cellId === undefined ? {} : { cellId: value.cellId }),
        position: field.cell.position,
        gas: field.cell.gas,
        raw: value.raw,
        millivolts: parsed.ok && value.unit === "mV" ? parsed.value : Number.NaN,
        at: stepState.completedAt,
        hlc: stepState.completedHlc ?? "",
        runId: state.runId,
      });
    }
  }
  return readings;
}

/** The first standing value recorded under a role, in official step order. */
export function valueByRole(definition: ChecklistDefinition, state: RunState, role: FieldRole): RecordedValue | undefined {
  for (const { step } of allSteps(definition)) {
    const stepState = state.steps[step.id];
    if (stepState === undefined || stepState.status !== "completed") continue;
    for (const field of step.fields) {
      const value = stepState.values[field.id];
      if (field.role === role && value !== undefined) return value;
    }
  }
  return undefined;
}

/**
 * Rule 6.8: the thresholds a run's check uses. An ended run that recorded thresholds uses them,
 * whatever the caller passes, so a later setting never changes a finished record. An active run,
 * and an ended run that recorded none, uses the caller's, which are the diver's current setting.
 */
export function runThresholds(state: RunState, current: LinearityThresholds): LinearityThresholds {
  return state.status !== "active" && state.linearityThresholds !== undefined ? state.linearityThresholds : current;
}

/**
 * The linearity input for one run: its cell readings, its analyzed oxygen percentage as typed, and
 * the thresholds rule 6.8 picks. `currentThresholds` is the diver's setting.
 */
export function runLinearityInput(definition: ChecklistDefinition, state: RunState, currentThresholds: LinearityThresholds): LinearityInput {
  const oxygen = valueByRole(definition, state, "oxygen-o2-percent");
  return {
    readings: runCellReadings(definition, state),
    ...(oxygen === undefined ? {} : { oxygenPercent: oxygen.kind === "number" && oxygen.unit === "%" ? oxygen.raw : "" }),
    thresholds: runThresholds(state, currentThresholds),
  };
}

/** The linearity check for one run, with the thresholds rule 6.8 picks. */
export function runLinearity(definition: ChecklistDefinition, state: RunState, currentThresholds: LinearityThresholds): LinearityResult {
  return checkLinearity(runLinearityInput(definition, state, currentThresholds));
}
