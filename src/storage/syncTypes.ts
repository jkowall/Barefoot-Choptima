/** What this device keeps for sync, beside the diver's records (documentation/sync.md sections 6, 8.6, and 9). None of it is synced. */
import type { CellPosition } from "../checklists/types";
import type { CellEvent } from "../engine/cells/types";
import type { Hlc, Instant, RunEvent } from "../engine";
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

/** A pulled change this device cannot apply, as pulled. Keyed by kind, id, stamp, and pushing device. */
export interface HeldChange extends Omit<PulledChange, "seq"> {
  /** The accounts it came from. Another account may never have been sent it. */
  readonly accounts: readonly string[];
  readonly reason: HeldReason;
  readonly heldAt: Instant;
  readonly parent?: ParentKey;
}

/** Another event under an id this device holds. The folds read both (section 3.2). */
export type SecondVersion = { readonly id: string; readonly hlc: Hlc; readonly deviceId: string; readonly parent: ParentKey; readonly accounts: readonly string[] } & (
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

/** An entry of a run that a device held and could not apply, by its own id and stamp, whatever they are, and the accounts it came from. */
export interface HeldEntry {
  readonly id: string;
  readonly hlc: string;
  readonly accounts: readonly string[];
}
/** An entry of which a device held two versions, and the accounts the one not in the file came from. */
export interface ConflictingEntry {
  readonly id: string;
  readonly accounts: readonly string[];
}

/** Why a run can read as whole here and not be (section 8.6). Kept beside the run, one for each. */
export interface RunMarks {
  readonly runId: string;
  /** Pulls that brought part of the run and have not reached their end: this device's own, or one a file told of. */
  readonly arriving: readonly (ArrivingPull & { readonly exported?: true })[];
  /** Pulls known to have reached their end, passed on so that a file made during one stops counting. */
  readonly arrived: readonly string[];
  /** Entries a file's device held and could not apply. */
  readonly held: readonly HeldEntry[];
  /** Entries of version 0.1.0 that only a pull, or a file that marked them, brought: this device must not link them. */
  readonly foreign: readonly string[];
  /** Entries a file's device held two versions of. */
  readonly conflicting: readonly ConflictingEntry[];
}

/** What a file says of a run its own device did not show as whole (section 8.6). */
export interface PartialRun {
  readonly runId: string;
  readonly arriving?: readonly ArrivingPull[];
  readonly arrived?: readonly string[];
  readonly held?: readonly HeldEntry[];
  readonly uncovered?: readonly string[];
  readonly conflicting?: readonly ConflictingEntry[];
}

/** What keeps a run unresolved that its entries do not show. A run with none of it has no hold. */
export interface RunHold {
  readonly runId: string;
  /** Entries of the run that are not applied here. */
  readonly held: readonly string[];
  /** The pull that brings the run has not reached its end. */
  readonly arriving: boolean;
  /** Entries of version 0.1.0 that nothing vouches for. */
  readonly uncovered: readonly string[];
  /** Entries with two versions. */
  readonly conflicting: readonly string[];
}

/** A cell deleted on another device, and the cells that put back in service here (section 5.4). Shown until dismissed. */
export interface CellNotice {
  readonly cellId: string;
  readonly serial: string;
  readonly returned: readonly { readonly cellId: string; readonly position?: CellPosition }[];
  /** How many entries of the deleted cell only this device had. */
  readonly lost: number;
}

/** Everything sync has to show (section 7.1). */
export interface SyncOverview {
  readonly state?: SyncState;
  readonly waiting: number;
  readonly held: readonly HeldChange[];
  readonly seconds: readonly SecondVersion[];
  readonly unsent: readonly UnsentEntry[];
  readonly notices: readonly CellNotice[];
}
