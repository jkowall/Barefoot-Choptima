/**
 * What the sync client and the Worker agree on (documentation/backend.md, Sync transport): the
 * kinds, the limits, and the shape of a call. It imports nothing but types, so both sides can take it.
 */
import type { SharedSetting } from "./settings";

/** The record kinds that sync (documentation/sync.md section 2). */
export const SYNC_KINDS = ["runRecord", "runEvent", "cellRecord", "cellEvent", "settings", "reminder"] as const;
export type SyncKind = (typeof SYNC_KINDS)[number];
/** The kinds whose records are deleted by a tombstone. */
export const TOMBSTONE_KINDS = ["runRecord", "cellRecord", "reminder"] as const;
export type TombstoneKind = (typeof TOMBSTONE_KINDS)[number];

export const MAX_REQUEST_BYTES = 1_048_576;
export const MAX_CHANGES_PER_PUSH = 200;
export const PULL_PAGE = 100;
/**
 * What one account may hold on the server, in bytes: each version's body, and VERSION_BYTES for the
 * rest of its row. A day of all four lists, each recorded once in full,
 * was measured at about 58,000 (assembly 28,000, end of day 17,000, survival 7,000, preflight 6,000), so
 * this holds some 800 of them.
 */
export const MAX_ACCOUNT_BYTES = 50_000_000;
/** Counted for each version besides its body. The migration that began the count uses the same number. */
export const VERSION_BYTES = 512;
/** A push of deletions alone may pass the limit by this much, since it is what makes room. */
export const DELETION_SPARE_BYTES = 1_000_000;
/** A run's entry can name every entry of a long run of version 0.1.0 (documentation/sync.md section 8.4). */
const MAX_RUN_EVENT_BYTES = 262_144;
const MAX_BODY_BYTES = 65_536;

/** The largest body of a kind, in UTF-8 bytes. */
export function maxBodyBytes(kind: SyncKind): number {
  return kind === "runEvent" ? MAX_RUN_EVENT_BYTES : MAX_BODY_BYTES;
}

/** The header that names the account a call is for (documentation/sync.md section 9.2). */
export const ACCOUNT_HEADER = "X-Choptima-Account";

/** One record version as it is sent: the body is the text of its envelope, and a tombstone has none. */
export interface PushedChange {
  readonly kind: SyncKind;
  readonly id: string;
  readonly hlc: string;
  readonly deleted: boolean;
  readonly body: string | null;
  /** The id of the run or cell an event belongs to. Absent for every other kind. */
  readonly parent?: string;
}

/** One record version of a page. A newer build can have pushed a kind this one does not know. */
export interface PulledChange {
  readonly seq: number;
  readonly kind: string;
  readonly id: string;
  readonly hlc: string;
  /** The device that pushed it, which need not be the one that made it. */
  readonly deviceId: string;
  readonly deleted: boolean;
  readonly body: string | null;
}

export interface SyncRequest {
  readonly deviceId: string;
  readonly cursor: number;
  readonly changes: readonly PushedChange[];
  /** The shared settings changed here (settings.ts). Absent from a build before them, which is then sent none. */
  readonly settings?: readonly SharedSetting[];
  /** The device's own time as it makes the call, by which the server corrects the settings' times. */
  readonly sentAt?: number;
}

/** Every answer to a call, a push's included. */
export interface SyncPage {
  readonly accepted: number;
  readonly cursor: number;
  readonly more: boolean;
  readonly changes: readonly PulledChange[];
  /** The shared settings the account holds, when the call named any or an empty list. */
  readonly settings?: readonly SharedSetting[];
}

/** Names one version of a record in an answer that refuses it. */
export interface VersionKey {
  readonly kind: string;
  readonly id: string;
  readonly hlc: string;
}
