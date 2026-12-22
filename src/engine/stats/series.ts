/**
 * Values recorded under a field role across runs, oldest first, for the Status charts. Every point
 * keeps the value exactly as typed with its unit; the parsed number only places it on a chart.
 */
import type { CellPosition, ChecklistKind, FieldRole, ReadingGas, UnitGeneration } from "../../checklists/types";
import { allSteps } from "../content";
import type { Hlc, Instant, NumberUnit, PressureUnit, RunStatus } from "../types";
import { parseDecimal } from "../values";
import { byStamp, liveRuns } from "./types";
import type { StatsRun } from "./types";

/** 1 bar in psi. */
export const PSI_PER_BAR = 14.5037738;

export interface SeriesPoint {
  /** When the step holding the value was completed. */
  readonly at: Instant;
  /** That completion's stamp. */
  readonly hlc: Hlc;
  readonly runId: string;
  /** The run's status, so a point from an abandoned or active run can be marked. */
  readonly runStatus: RunStatus;
  readonly kind: ChecklistKind;
  readonly generation: UnitGeneration;
  readonly stepId: string;
  readonly fieldId: string;
  /** Exactly as typed. */
  readonly raw: string;
  readonly unit: NumberUnit;
  /** The parsed number, for the chart position only. Absent when the stored text does not parse. */
  readonly value?: number;
  readonly cellId?: string;
  readonly position?: CellPosition;
  readonly gas?: ReadingGas;
}

export interface PressurePoint extends SeriesPoint {
  /** The value in the chart's unit, for the chart position only. Absent when it cannot be placed. */
  readonly chartValue?: number;
}

/**
 * Every number value recorded under `role` in the standing completions of the runs, oldest first
 * (by the completion's stamp, then run id, step id, field id). Deleted runs are left out; abandoned
 * and active runs are included, and each point names its run and that run's status.
 */
export function roleSeries(runs: readonly StatsRun[], role: FieldRole): readonly SeriesPoint[] {
  const points: SeriesPoint[] = [];
  for (const { definition, state } of liveRuns(runs)) {
    for (const { step } of allSteps(definition)) {
      const stepState = state.steps[step.id];
      if (stepState === undefined || stepState.status !== "completed" || stepState.completedAt === undefined) continue;
      for (const field of step.fields) {
        if (field.kind !== "number" || field.role !== role) continue;
        const recorded = stepState.values[field.id];
        if (recorded === undefined || recorded.kind !== "number") continue;
        const parsed = parseDecimal(recorded.raw);
        points.push({
          at: stepState.completedAt,
          hlc: stepState.completedHlc ?? "",
          runId: state.runId,
          runStatus: state.status,
          kind: state.kind,
          generation: state.generation,
          stepId: step.id,
          fieldId: field.id,
          raw: recorded.raw,
          unit: recorded.unit,
          ...(parsed.ok ? { value: parsed.value } : {}),
          ...(recorded.cellId === undefined ? {} : { cellId: recorded.cellId }),
          ...(field.cell === undefined ? {} : { position: field.cell.position, gas: field.cell.gas }),
        });
      }
    }
  }
  return points.sort((a, b) => byStamp([a.hlc, a.runId, a.stepId, a.fieldId], [b.hlc, b.runId, b.stepId, b.fieldId]));
}

/** A pressure in one unit, from a value in bar or psi. Undefined for any other unit. */
export function convertPressure(value: number, from: NumberUnit, to: PressureUnit): number | undefined {
  if (from !== "bar" && from !== "psi") return undefined;
  if (from === to) return value;
  return from === "bar" ? value * PSI_PER_BAR : value / PSI_PER_BAR;
}

/**
 * `roleSeries` for a pressure role, with a chart position in one unit. The typed value and its
 * unit stay on each point; the stored value is never converted.
 */
export function pressureSeries(runs: readonly StatsRun[], role: FieldRole, unit: PressureUnit): readonly PressurePoint[] {
  return roleSeries(runs, role).map((point) => {
    const chartValue = point.value === undefined ? undefined : convertPressure(point.value, point.unit, unit);
    return chartValue === undefined ? point : { ...point, chartValue };
  });
}
