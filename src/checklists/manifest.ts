/**
 * The content manifest: for every checklist, the history of its structure versions and of its text
 * versions in each pack, each pinned by hash.
 *
 * The hash is SHA-256 over the canonical JSON form (src/checklists/canonical.ts) of the whole
 * `ChecklistDefinition`, or of the whole `ChecklistText`, version number included.
 *
 * Rules:
 *
 * - Until the first public release, nothing points at a version, so version 1 may be pinned
 *   again: a content change replaces the version 1 hash and every version stays at 1. Nothing has
 *   been released yet.
 * - From the first public release on, the manifest is append-only. Never edit or remove an entry.
 *   A released run points at a version, and that version must keep meaning what it meant.
 * - Any change to a step, field, value, timer, range, source, or word changes a hash. The tests
 *   then fail until the hash here matches: before the first public release by pinning version 1
 *   again, and after it by raising the version by one and appending a new entry.
 * - Any content change needs the owner's proofread before release, whichever way it is pinned.
 */
import type { TextPackId } from "./types";

export interface ManifestEntry {
  readonly version: number;
  /** SHA-256, lowercase hexadecimal, 64 characters. */
  readonly hash: string;
}

export interface ChecklistManifest {
  readonly structure: readonly ManifestEntry[];
  readonly text: Readonly<Partial<Record<TextPackId, readonly ManifestEntry[]>>>;
}

export const CONTENT_MANIFEST: Readonly<Record<string, ChecklistManifest>> = {
  "assembly.gen1": {
    structure: [{ version: 1, hash: "4d067f476ecb435dbbcd3f389ac2072174461d39ff6066365583baaf28c4c635" }],
    text: { original: [{ version: 1, hash: "160ca7a1421943eb4eb9029a6bbd15951f96baf55581f955e1d76759b0e84f45" }] },
  },
  "assembly.gen2": {
    structure: [{ version: 1, hash: "9ce590fa587f35df188a434f33daad104852ec9b08e27f7b23b4438fd8557e19" }],
    text: { original: [{ version: 1, hash: "533cd213d8e0c411151cd2602f4cef7d25824596d8ffe00a5e6757089e87b4f6" }] },
  },
  "survival.gen1": {
    structure: [{ version: 1, hash: "338c552e79bdb242d1d9e82322d3ab6f193499fd6ee343e0b48ead429a80629d" }],
    text: { original: [{ version: 1, hash: "aa8237202bbae2f294600ac206483ff7445fc8d78109af6da1d942027c52d34e" }] },
  },
  "survival.gen2": {
    structure: [{ version: 1, hash: "0c2b185af073b82bcb29311131ae96fb5c9d5aaed29c3b8f5f44c96f681102ab" }],
    text: { original: [{ version: 1, hash: "e8b4fa5db95c2686e78be539fc39b31c487cbb1d736dd007aaf5776acfd77348" }] },
  },
  "preflight.gen1": {
    structure: [{ version: 1, hash: "469d8b31548f291ddd61f433080c310166c36808c10c6c56a3bac6e517ea42ff" }],
    text: { original: [{ version: 1, hash: "820ede6bf834cc1d066d558ce5435db34583ee30cbbe2762987a370caa7e1a0c" }] },
  },
  "preflight.gen2": {
    structure: [{ version: 1, hash: "0e248a736f33c45c631451f2c75152652996d883694232d978493a9f40e413cd" }],
    text: { original: [{ version: 1, hash: "ee630ec1fa5e5c3d2b78c0b8fde09d1be76955a55aa16af6b8f465de2617bbd4" }] },
  },
  "postDive.gen1": {
    structure: [{ version: 1, hash: "8de6a3394f56abba8bfc614abcdcf6c58f2dcafd68557dba5769ced705ab5051" }],
    text: { original: [{ version: 1, hash: "566278357f7b683c580b73403434afef6f7a50ac4cc8f747320ee40fdaedd94d" }] },
  },
  "postDive.gen2": {
    structure: [{ version: 1, hash: "242ee3bbd4bea3c89aa7cc283e250a28bfdda94278abd25863061fdddb6c9f77" }],
    text: { original: [{ version: 1, hash: "d97eba0d03855648c3648d02a2787946a7f61682968888bdb232d3564bf9e496" }] },
  },
};
