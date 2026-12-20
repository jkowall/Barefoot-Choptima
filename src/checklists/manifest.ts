/**
 * The content manifest: for every checklist, the history of its structure versions and of its text
 * versions in each pack, each pinned by hash.
 *
 * The hash is SHA-256 over the canonical JSON form (src/checklists/canonical.ts) of the whole
 * `ChecklistDefinition`, or of the whole `ChecklistText`, version number included.
 *
 * Rules:
 *
 * - Append only. Never edit or remove an entry. A released run points at a version, and that
 *   version must keep meaning what it meant.
 * - Any change to a step, field, value, timer, range, source, or word changes a hash. The tests
 *   then fail until the version is raised by one and a new entry is appended here.
 * - Raising a version is a content change. It needs the owner's proofread before release.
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
    structure: [{ version: 1, hash: "0fb0fca2b28d6681c47a25457997cc4ef805199585b3e3b358558e9ca7d58709" }],
    text: { original: [{ version: 1, hash: "22572817e7bbe2979220e13cd2d6e295090360be58e34ce416d649d85589efbd" }] },
  },
  "assembly.gen2": {
    structure: [{ version: 1, hash: "cb1a84432d95640222d517c940572d9f33ce717eded3161f5b74bf86d97bdd8b" }],
    text: { original: [{ version: 1, hash: "705b095e23dfe52e875f19720ce0a0a1f99dd185fe1a1ac462e5d2cf42b0cb25" }] },
  },
  "survival.gen1": {
    structure: [{ version: 1, hash: "338c552e79bdb242d1d9e82322d3ab6f193499fd6ee343e0b48ead429a80629d" }],
    text: { original: [{ version: 1, hash: "872fb80af681cf52e488cde228241ca780613d996577eb42b71295b1e67aa039" }] },
  },
  "survival.gen2": {
    structure: [{ version: 1, hash: "f5ee96a15952953580648de8d799408a2c0915ddd3a2fe819096604bf6309955" }],
    text: { original: [{ version: 1, hash: "bd33d2a3b16ba23d0a2151f1bfb2c38b58f22be025e1552aa9cdb431fa60cf61" }] },
  },
  "preflight.gen1": {
    structure: [{ version: 1, hash: "469d8b31548f291ddd61f433080c310166c36808c10c6c56a3bac6e517ea42ff" }],
    text: { original: [{ version: 1, hash: "9a355f3d4f71f2ce6b2a6daf4539c687dee9f71425a87f20cbf8674f0f0e109e" }] },
  },
  "preflight.gen2": {
    structure: [{ version: 1, hash: "dd84a363a713e08ee3411925f4135babbde18ac1d9e4ef166e51acaca450f0b8" }],
    text: { original: [{ version: 1, hash: "1f7bdf9cd8c0dbe9e7b64c3617d1bad984b8b86fc63b486241c89149432094e9" }] },
  },
  "postDive.gen1": {
    structure: [{ version: 1, hash: "8de6a3394f56abba8bfc614abcdcf6c58f2dcafd68557dba5769ced705ab5051" }],
    text: { original: [{ version: 1, hash: "e65244d07eb181a97f03b81158dc0306bf42f18bf20d691ca2f87c9c4216f62b" }] },
  },
  "postDive.gen2": {
    structure: [{ version: 1, hash: "30323c375b7f5601407f4bd2b571e1b0220a02b26456216f995ced18ad7d651c" }],
    text: { original: [{ version: 1, hash: "efe65cfa71d2cc6dc3e7978d5c87b5ebf9ca24e7333ffcd97621add56cb88f93" }] },
  },
};
