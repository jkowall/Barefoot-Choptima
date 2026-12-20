/**
 * The notes manifest: for every checklist, the history of its notes versions, each pinned by hash.
 *
 * The hash is SHA-256 over the canonical JSON form (src/checklists/canonical.ts) of the whole
 * `ChecklistNotes`: the version number, every note, and every source with its place.
 *
 * Rules, the same as the content manifest's:
 *
 * - Until the first public release, nothing points at a version, so version 1 may be pinned
 *   again: a change replaces the version 1 hash and every version stays at 1. Nothing has been
 *   released yet.
 * - From the first public release on, the manifest is append-only. A change to a note, a source,
 *   or a place raises `notesVersion` by one and appends a new entry.
 * - Either way the tests fail until the hash here matches, documentation/step-notes.md shows the
 *   new wording and the new hash, and the change goes to the owner for a proofread.
 */
import type { ManifestEntry } from "../manifest";

export const NOTES_MANIFEST: Readonly<Record<string, readonly ManifestEntry[]>> = {
  "assembly.gen1": [{ version: 1, hash: "9ccb0324703dd0f7983c5df583d1d857bda285120c88e8e98821b47acbec3ad5" }],
  "assembly.gen2": [{ version: 1, hash: "6a6119e2a3d634a39b857bc9fa28b588979dc747f3b464ab2fd80a92431b24bf" }],
  "survival.gen1": [{ version: 1, hash: "8d3a03956d69c349193efd1c8632707d34ec6bb75b76fed9c232ae40528a3ea1" }],
  "survival.gen2": [{ version: 1, hash: "b884dfbf1e6972f8c63dde95278e5680b06458961a03750c0bb694206527beae" }],
  "preflight.gen1": [{ version: 1, hash: "de503527cfcffc69154de1f6887a02e3acbeb264020047aea5e243500be9baed" }],
  "preflight.gen2": [{ version: 1, hash: "f7df5fbc179fb53ccc67dffb538139312d1357834ffb7f5994aaaef59b531e44" }],
  "postDive.gen1": [{ version: 1, hash: "668dfaf20d8f274752e38aebf94fc07083891db5eb7827c8c138ad3e774317a0" }],
  "postDive.gen2": [{ version: 1, hash: "8d75f289a98a081ee5ced6b2b99bcea7765f49746964f7ac59169d557dad6528" }],
};
