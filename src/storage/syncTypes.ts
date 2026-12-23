/** What this device keeps for sync, beside the diver's records (documentation/sync.md sections 6, 8.6, and 9). None of it is synced. */
import type { CellPosition } from "../checklists/types";
import type { CellEvent } from "../engine/cells/types";
import type { Hlc, Instant, PressureUnit, RunEvent } from "../engine";
import type { PulledChange, PushedChange, SyncKind, TombstoneKind } from "../sync/transport";

/** The record a version belongs to, by its kind and id. */
export type ParentKey = `${TombstoneKind}:${string}`;

/** One version waiting to be sent, exactly as it will be sent. Keyed by kind, id, and stamp. */
export interface OutboxEntry extends Omit<PushedChange, "parent"> {
  readonly parent?: ParentKey;
}

/** One version that is not sent and stays on this device: too large, refused by the server, or a second event under a sent one's stamp. */
export interface UnsentEntry {
  readonly kind: SyncKind;
  readonly id: string;
  readonly hlc: Hlc;
  readonly bytes: number;
  readonly reason: UnsentReason;
  readonly parent?: ParentKey;
}
/** `partial`: an entry of a run that another account holds more of than this device, which waits until this device has it (section 9.1). */
export type UnsentReason = "too-large" | "invalid" | "conflicting" | "partial";

/** Why a pulled change is held instead of applied (section 6). */
export type HeldReason = "unknown-kind" | "newer-format" | "invalid" | "clock-ahead" | "clock-far-ahead" | "merge-failed";

/** A pulled change this device cannot apply, as pulled. Keyed by kind, id, stamp, pushing device, and `nth`. */
export interface HeldChange extends Omit<PulledChange, "seq"> {
  /** The accounts it came from. Another account may never have been sent it. */
  readonly accounts: readonly string[];
  readonly reason: HeldReason;
  readonly heldAt: Instant;
  readonly parent?: ParentKey;
  /** Counts from 0 the changes held here with different content under one kind, id, stamp, and device. */
  readonly nth: number;
}

/** Another event under an id this device holds. The folds read both (section 3.2). */
export type SecondVersion = { readonly id: string; readonly hlc: Hlc; readonly deviceId: string; readonly parent: ParentKey; readonly accounts: readonly string[]; readonly nth: number } & (
  | { readonly kind: "runEvent"; readonly event: RunEvent }
  | { readonly kind: "cellEvent"; readonly event: CellEvent }
);

/**
 * The account this device last synced with and how far it got: `pull` until everything the server
 * held has arrived and the outbox is filled, then `push`, from which on every write is queued (section 9.4).
 */
export interface SyncState {
  readonly accountId: string;
  readonly cursor: number;
  readonly step: "pull" | "push";
  /** How many answers this device has taken in. One asked for before the latest cannot end the pull (section 9.2). */
  readonly answers: number;
  /**
   * Cell entries sent since the pull was last at its end. The server keeps none of a cell that is
   * deleted there, so until the rest is here nothing says that it took them (section 5.4). By the
   * account they were sent to, and kept when this device goes on with another.
   */
  readonly sentCells?: Readonly<Record<string, readonly string[]>>;
  /** When everything the server had was last here, and everything that waited was there. */
  readonly syncedAt?: Instant;
}

/** An event the server of an account has, or the latest tombstone of a record it has. */
export interface Exchanged {
  readonly accountId: string;
  readonly kind: SyncKind;
  readonly id: string;
  /** Two devices can each delete one record, under stamps of their own. */
  readonly hlc: string;
}

/** A pull that goes on, by a random id of its own, and the random id of the account it pulls from. */
export interface ArrivingPull {
  readonly id: string;
  readonly accountId: string;
}

/** Entries of a run that a version of its record named, by the account it came from (section 9.2). */
export interface AwaitedEntries {
  readonly accountId: string;
  readonly ids: readonly string[];
}

/** Why a run can read as whole here and not be (section 8.6). Kept beside the run, one for each. */
export interface RunMarks {
  readonly runId: string;
  /** Pulls that brought part of the run and have not reached their end: this device's own, or one a file told of. */
  readonly arriving: readonly (ArrivingPull & {
    /** The ids it had in earlier files, before it brought more of the run: they end with it, and word that one of them ended says nothing of it. */
    readonly was?: readonly string[];
  })[];
  /**
   * The last entries of the run on a device whose record of it went out before all of them. Until
   * they are here, the record can say more of the run than its entries do.
   */
  readonly awaited?: readonly AwaitedEntries[];
  /** Pulls known to have reached their end, passed on so that a file made during one stops counting. */
  readonly arrived: readonly string[];
  /** Entries of version 0.1.0 that only a pull, or a file that marked them, brought: this device must not link them. */
  readonly foreign: readonly string[];
  /** Entries came here before the run's record did, so which unit it is of is not known. Ends once a record is here. */
  readonly headerless?: true;
  /**
   * A file says so of the device that made it. Ends only once the record here says which unit the
   * run is of, or that it names none: one that a device made for a run without a record says neither.
   */
  readonly headerTold?: true;
}

/** What a file says of a run its own device did not show as whole (section 8.6). */
export interface PartialRun {
  readonly runId: string;
  readonly arriving?: readonly ArrivingPull[];
  readonly awaited?: readonly AwaitedEntries[];
  readonly arrived?: readonly string[];
  readonly uncovered?: readonly string[];
  readonly headerless?: true;
}

/** What keeps a run unresolved that its entries do not show. A run with none of it has no hold. */
export interface RunHold {
  readonly runId: string;
  /** Entries of the run that are not applied here. */
  readonly held: readonly string[];
  /** The pull that brings the run has not reached its end, or entries that its record named have not come. */
  readonly arriving: boolean;
  /** Entries of version 0.1.0 that nothing vouches for. */
  readonly uncovered: readonly string[];
  /** Its record, which names its unit, has not come here, or a version is held that can name another than the one here. */
  readonly headerless: boolean;
}

/** A cell deleted on another device, and the cells that put back in service here (section 5.4). Shown until dismissed. */
export interface CellNotice {
  readonly cellId: string;
  readonly serial: string;
  readonly returned: readonly { readonly cellId: string; readonly position?: CellPosition }[];
  /** How many entries of the deleted cell only this device had. */
  readonly lost: number;
}

/** The settings this device shares with the other Barefoot apps (section 13), as setup and Settings need them. */
export interface SharedOverview {
  /** The theme is this device's own. */
  readonly themeApart: boolean;
  readonly diverName?: string;
  readonly pressureUnit?: PressureUnit;
}

/** Everything sync has to show (section 7.1). */
export interface SyncOverview {
  readonly state?: SyncState;
  /** Present once this device shares settings with the account it syncs with. */
  readonly shared?: SharedOverview;
  /** Record versions and shared settings that the server does not have yet. */
  readonly waiting: number;
  readonly held: readonly HeldChange[];
  readonly seconds: readonly SecondVersion[];
  readonly unsent: readonly UnsentEntry[];
  readonly notices: readonly CellNotice[];
}
