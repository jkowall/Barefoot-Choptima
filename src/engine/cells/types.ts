/**
 * Cell contracts: inventory records, the cell event log, and the results of expiry and linearity
 * checks. The math and the wording rules are specified in documentation/cells.md.
 *
 * A cell is a thing with its own identity (its serial number), not a slot. Where it sits, and
 * whether it is suspect or retired, is folded from immutable events, so its history survives moves
 * and merges cleanly across devices. Nothing here imports React or storage.
 */
import type { CellPosition, ReadingGas } from "../../checklists/types";
import type { FieldStamps, Hlc, Instant, LinearityThresholds } from "../types";

/** A calendar month, "YYYY-MM". */
export type YearMonth = string;
/** A calendar date, "YYYY-MM-DD". Dates are calendar dates, not instants: no time zone applies. */
export type CalendarDate = string;

/** The mutable facts about a cell. Last write wins, field by field (documentation/sync.md section 4). */
export interface CellRecord {
  /** UUIDv7. */
  readonly id: string;
  readonly serial: string;
  /** Sensor make and model as the diver records it. */
  readonly sensorType: string;
  readonly manufactureMonth?: YearMonth;
  /** The do-not-use-after date exactly as the label prints it: a month or a full date. */
  readonly doNotUseAfter?: YearMonth | CalendarDate;
  /** The day the cell left its sealed packaging. */
  readonly unpackagedOn?: CalendarDate;
  readonly notes: string;
  readonly updated: Hlc;
  readonly deleted: boolean;
  readonly fieldStamps?: FieldStamps;
}

interface CellEventBase {
  /** UUIDv7. */
  readonly id: string;
  readonly cellId: string;
  readonly hlc: Hlc;
  readonly at: Instant;
}

export type CellEvent = CellEventBase &
  (
    | { readonly type: "cell.installed"; readonly position: CellPosition }
    | { readonly type: "cell.removed" }
    | { readonly type: "cell.marked-suspect"; readonly reason?: string }
    | { readonly type: "cell.cleared-suspect" }
    | { readonly type: "cell.retired"; readonly reason: string }
  );

export type CellStatus = "spare" | "in-service" | "retired";

/** A cell's situation, folded from its events. */
export interface CellState {
  readonly cellId: string;
  readonly status: CellStatus;
  /** Set while in service. */
  readonly position?: CellPosition;
  readonly suspect: boolean;
  readonly suspectReason?: string;
  readonly retiredReason?: string;
  readonly history: readonly CellHistoryEntry[];
}

export interface CellHistoryEntry {
  readonly at: Instant;
  readonly type: CellEvent["type"];
  readonly position?: CellPosition;
  readonly reason?: string;
  /**
   * On a `cell.removed` entry that no event recorded: the cell that was installed in this cell's
   * position, which took it out of service. The history then shows why the cell became a spare.
   */
  readonly displacedBy?: string;
}

/** One cell's millivolt reading in one gas, taken from a completed checklist step. */
export interface CellReading {
  /** The cell registered in this position when the step was completed. Absent when none was. */
  readonly cellId?: string;
  readonly position: CellPosition;
  readonly gas: ReadingGas;
  /** Exactly as typed. */
  readonly raw: string;
  /** The parsed value in millivolts. */
  readonly millivolts: number;
  readonly at: Instant;
  /** The stamp of the completion that holds it: which of two readings came later, whatever the clock said. */
  readonly hlc: Hlc;
  readonly runId: string;
}

/** Which clock produced a cell's expiry date. */
export type ExpiryClock = "unpackaged-12-months" | "label-do-not-use-after" | "manufacture-16-months";

export interface CellExpiry {
  /** The first day the cell counts as expired, or undefined when no date is known. */
  readonly expiresOn?: CalendarDate;
  readonly clock?: ExpiryClock;
  /** True when the date was estimated from the manufacture month and the label was not entered. */
  readonly estimated: boolean;
  /** Dates the diver has not entered, which would make the result firmer. */
  readonly missing: readonly ("unpackagedOn" | "doNotUseAfter" | "manufactureMonth")[];
}

export type ExpiryLevel = "none" | "within-60-days" | "within-30-days" | "within-7-days" | "expired" | "unknown";

/** Adjustable thresholds. Every flag shows the threshold that produced it. */
export type { LinearityThresholds } from "../types";

export type LinearityFlagKind =
  /** One cell's oxygen-to-air ratio differs from the other cells'. */
  | "ratio-outlier"
  /** A cell's ratio differs from the expected ratio while the others do not. */
  | "ratio-off-expected"
  /** Every measured cell is off the expected ratio in the same direction. */
  | "all-cells-off-expected"
  /** Two cells disagree and there is no third to say which. */
  | "cells-disagree";

export interface LinearityFlag {
  readonly kind: LinearityFlagKind;
  /**
   * The positions the flag concerns, in position order. Empty for flags about the whole set. The
   * cell in a position, when one is registered, is found through `LinearityResult.ratios`.
   */
  readonly positions: readonly CellPosition[];
  readonly direction?: "low" | "high";
  /** The measured deviation, as a fraction. */
  readonly deviation: number;
  /** The threshold it was compared with, as a fraction. */
  readonly threshold: number;
}

export interface CellRatio {
  /** The cell registered in this position when both readings were taken. Absent when none was. */
  readonly cellId?: string;
  readonly position: CellPosition;
  /** Millivolts in oxygen divided by millivolts in air. */
  readonly ratio: number;
}

export interface LinearityResult {
  /** The measured cells, in position order. */
  readonly ratios: readonly CellRatio[];
  /** Positions that have a reading in the run and could not be measured, in position order. */
  readonly notMeasured: readonly CellPosition[];
  /** The thresholds the check ran with. */
  readonly thresholds: LinearityThresholds;
  /**
   * How far rounding of the readings as typed can move a ratio, as a fraction: the largest value
   * among the measured cells. Infinity when it has no bound. Undefined when no cell was measured.
   */
  readonly resolution?: number;
  /** The median of the measured ratios. Undefined with fewer than two cells. */
  readonly medianRatio?: number;
  /** Absent for an invalid analysis. A comparison between cells is still possible. */
  readonly expectedRatio: number | undefined;
  /** The oxygen fraction the expected ratio was computed from, and where it came from. */
  readonly oxygenFraction:
    | { readonly value: number; readonly origin: "analyzed" | "default" }
    | { readonly value: undefined; readonly origin: "invalid" };
  readonly flags: readonly LinearityFlag[];
  /** True when at least three cells had both readings, so the between-cell check could run. */
  readonly betweenCellsChecked: boolean;
}
