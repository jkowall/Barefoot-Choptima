/**
 * Cell readings over time for the Status charts: per registered cell, followed by id through every
 * position it held, and per position for readings recorded with no registered cell. Each point
 * carries what that run's own check used and raised (documentation/engine.md 6.8), so a screen
 * marks points without recomputing anything.
 */
import type { CellPosition, ChecklistKind, UnitGeneration } from "../../checklists/types";
import { runCellReadings, runLinearity } from "../cells/readings";
import type { CellReading, LinearityFlagKind, LinearityResult, LinearityThresholds } from "../cells/types";
import type { Hlc, Instant, RunStatus } from "../types";
import { byStamp, liveRuns } from "./types";
import type { StatsRun } from "./types";

export interface ReadingPoint {
  /** Exactly as typed. */
  readonly raw: string;
  readonly millivolts: number;
  readonly at: Instant;
  readonly hlc: Hlc;
}

export interface CellPoint {
  readonly runId: string;
  readonly runStatus: RunStatus;
  readonly kind: ChecklistKind;
  readonly generation: UnitGeneration;
  /** When the later of the point's two readings was recorded: where the point sits in time. */
  readonly at: Instant;
  /** Its stamp. The points stand in the order of these, so a clock set right changes nothing. */
  readonly hlc: Hlc;
  /** The position the cell sat in for these readings. */
  readonly position: CellPosition;
  /** Absent for a per-position series point. */
  readonly cellId?: string;
  readonly air?: ReadingPoint;
  readonly oxygen?: ReadingPoint;
  /** Present when the two readings paired under documentation/cells.md 3.3. */
  readonly ratio?: number;
  /** The oxygen fraction that run's check used. */
  readonly oxygenFraction: LinearityResult["oxygenFraction"];
  /** The thresholds that run's check used (rule 6.8). */
  readonly thresholds: LinearityThresholds;
  /** The kinds of flag that run's check raised for this cell, in the check's order, including a whole-set flag. */
  readonly flags: readonly LinearityFlagKind[];
}

function reading(value: CellReading | undefined): ReadingPoint | undefined {
  return value === undefined ? undefined : { raw: value.raw, millivolts: value.millivolts, at: value.at, hlc: value.hlc };
}

/** The flag kinds that concern a measured position: its own flags and any whole-set flag. */
function flagsFor(result: LinearityResult, position: CellPosition): readonly LinearityFlagKind[] {
  return result.flags.filter((flag) => flag.positions.length === 0 || flag.positions.includes(position)).map((flag) => flag.kind);
}

/**
 * One point per run and position for the readings `select` keeps. A cell that moved during a run
 * gives one point per position it was read in.
 */
function points(
  runs: readonly StatsRun[],
  currentThresholds: LinearityThresholds,
  select: (reading: CellReading) => boolean,
  byPosition: boolean,
): readonly CellPoint[] {
  const result: CellPoint[] = [];
  for (const { definition, state } of liveRuns(runs)) {
    const selected = runCellReadings(definition, state).filter(select);
    if (selected.length === 0) continue;
    const check = runLinearity(definition, state, currentThresholds);
    const positions = [...new Set(selected.map((r) => r.position))];
    for (const position of positions) {
      const here = selected.filter((r) => r.position === position);
      const air = here.find((r) => r.gas === "air");
      const oxygen = here.find((r) => r.gas === "oxygen");
      // Pairing goes by the ids the run recorded; a position point carries no cell id.
      const cellId = here[0]?.cellId;
      const paired = check.ratios.find((ratio) => ratio.position === position && ratio.cellId === cellId);
      const shownId = byPosition ? undefined : cellId;
      const last = here.reduce((later, r) => (r.hlc > later.hlc ? r : later));
      result.push({
        runId: state.runId,
        runStatus: state.status,
        kind: state.kind,
        generation: state.generation,
        at: last.at,
        hlc: last.hlc,
        position,
        ...(shownId === undefined ? {} : { cellId: shownId }),
        ...(air === undefined ? {} : { air: reading(air) }),
        ...(oxygen === undefined ? {} : { oxygen: reading(oxygen) }),
        ...(paired === undefined ? {} : { ratio: paired.ratio }),
        oxygenFraction: check.oxygenFraction,
        thresholds: check.thresholds,
        flags: paired === undefined ? [] : flagsFor(check, position),
      });
    }
  }
  return result.sort((a, b) => byStamp([a.hlc, a.runId, a.position], [b.hlc, b.runId, b.position]));
}

/** One cell's readings across runs, oldest first, wherever it sat. `currentThresholds` is the diver's setting. */
export function cellSeries(runs: readonly StatsRun[], cellId: string, currentThresholds: LinearityThresholds): readonly CellPoint[] {
  return points(runs, currentThresholds, (r) => r.cellId === cellId, false);
}

/**
 * One series per position, oldest first, of the readings no cell series shows: those recorded with
 * no registered cell, and those whose cell no longer exists (a deleted cell's readings stay in their
 * runs with its id). `existingCellIds` is the set of cell ids that exist now. A point carries no cell
 * id; pairing inside a run still goes by the ids the run recorded.
 */
export function positionSeries(
  runs: readonly StatsRun[],
  currentThresholds: LinearityThresholds,
  existingCellIds: ReadonlySet<string>,
): Readonly<Partial<Record<CellPosition, readonly CellPoint[]>>> {
  const all = points(runs, currentThresholds, (r) => r.cellId === undefined || !existingCellIds.has(r.cellId), true);
  const series: Partial<Record<CellPosition, CellPoint[]>> = {};
  for (const point of all) series[point.position] = [...(series[point.position] ?? []), point];
  return series;
}

/** Every cell id that has a recorded reading, sorted. An id it returns can belong to a deleted cell. */
export function recordedCellIds(runs: readonly StatsRun[]): readonly string[] {
  const ids = new Set<string>();
  for (const { definition, state } of liveRuns(runs)) {
    for (const r of runCellReadings(definition, state)) if (r.cellId !== undefined) ids.add(r.cellId);
  }
  return [...ids].sort();
}
