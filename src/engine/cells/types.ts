/**
 * Cell contracts: inventory records, the cell event log, and the results of expiry and linearity
 * checks. The math and the wording rules are specified in documentation/cells.md.
 *
 * A cell is a thing with its own identity (its serial number), not a slot. Where it sits, and
 * whether it is suspect or retired, is folded from immutable events, so its history survives moves
 * and merges cleanly across devices. Nothing here imports React or storage.
 */
import type { CellPosition, ReadingGas } from "../../checklists/types";
import type { Hlc, Instant } from "../types";

/** A calendar month, "YYYY-MM". */
export type YearMonth = string;
/** A calendar date, "YYYY-MM-DD". Dates are calendar dates, not instants: no time zone applies. */
export type CalendarDate = string;

/** The mutable facts about a cell. Last write wins by `updated`. */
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
}

/** One cell's millivolt reading in one gas, taken from a completed checklist step. */
export interface CellReading {
  readonly cellId: string;
  readonly position: CellPosition;
  readonly gas: ReadingGas;
  /** Exactly as typed. */
  readonly raw: string;
  /** The parsed value in millivolts. */
  readonly millivolts: number;
  readonly at: Instant;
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
export interface LinearityThresholds {
  /** Between-cell check: allowed deviation of a cell's ratio from the median ratio, as a fraction. */
  readonly betweenCells: number;
  /** Absolute check: allowed deviation of a cell's ratio from the expected ratio, as a fraction. */
  readonly absolute: number;
}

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
  /** The cells the flag concerns. Empty for flags about the whole set. */
  readonly cellIds: readonly string[];
  readonly direction?: "low" | "high";
  /** The measured deviation, as a fraction. */
  readonly deviation: number;
  /** The threshold it was compared with, as a fraction. */
  readonly threshold: number;
}

export interface CellRatio {
  readonly cellId: string;
  readonly position: CellPosition;
  /** Millivolts in oxygen divided by millivolts in air. */
  readonly ratio: number;
}

export interface LinearityResult {
  readonly ratios: readonly CellRatio[];
  /** The median of the measured ratios. Undefined with fewer than two cells. */
  readonly medianRatio?: number;
  /** The ratio expected from the analyzed oxygen fraction. */
  readonly expectedRatio: number;
  /** The oxygen fraction the expected ratio was computed from, and where it came from. */
  readonly oxygenFraction: { readonly value: number; readonly origin: "analyzed" | "default" };
  readonly flags: readonly LinearityFlag[];
  /** True when at least three cells had both readings, so the between-cell check could run. */
  readonly betweenCellsChecked: boolean;
}
