/**
 * The notes manifest: for every checklist, the history of its notes versions, each pinned by hash.
 *
 * The hash is SHA-256 over the canonical JSON form (src/checklists/canonical.ts) of the whole
 * `ChecklistNotes`: the version number, every note, and every source with its place.
 *
 * Rules, the same as the content manifest's:
 *
 * - The manifest is append-only. A change to a note, a source, or a place raises `notesVersion`
 *   by one and appends an entry here in the same change (AGENTS.md, "Step notes and added
 *   steps"). An entry is never edited or removed.
 * - The tests fail until the newest entry matches the shipped notes, documentation/step-notes.md
 *   shows the new wording and the new hash, and the change goes to the owner for a proofread.
 * - Nothing has been released. Version 1 is what the independent wording review of 19 December
 *   2026 read, version 2 is the result of that review, version 3 is the result of the second
 *   wording pass on 20 December 2026, and version 4 is the result of the wording fix pass on 20
 *   December 2026. No released build has shown an earlier version, so replaced notes are not kept
 *   in the code: their hashes stay here as the record.
 */
import type { ManifestEntry } from "../manifest";

export const NOTES_MANIFEST: Readonly<Record<string, readonly ManifestEntry[]>> = {
  "assembly.gen1": [
    { version: 1, hash: "9ccb0324703dd0f7983c5df583d1d857bda285120c88e8e98821b47acbec3ad5" },
    { version: 2, hash: "77cc604cf22c000be054578a14d5f67d899c2394362bc615299c9cf848a7b4a6" },
    { version: 3, hash: "b69b5dbbae699230c759441ff5afdd2f578e3b56809333048c3070e28a7fca89" },
    { version: 4, hash: "301f516ea235cf3d91386715776b8f42a5d9440d8fd0459cbf9b04a80c296e45" },
  ],
  "assembly.gen2": [
    { version: 1, hash: "6a6119e2a3d634a39b857bc9fa28b588979dc747f3b464ab2fd80a92431b24bf" },
    { version: 2, hash: "ee24818b69a2f2af80a0b6cc521268de2d7a9d8b6a61ad2afe8c719b3c8b1007" },
    { version: 3, hash: "75de3394a782e6fcc68357d69a52feea443917340e529a4955c28b5b752b673d" },
    { version: 4, hash: "e720238e8024e95b5d2432800676c840d9fc162741f238ee4d776022d5214006" },
  ],
  "survival.gen1": [
    { version: 1, hash: "8d3a03956d69c349193efd1c8632707d34ec6bb75b76fed9c232ae40528a3ea1" },
    { version: 2, hash: "8efabdaba1f3c535592605ec71693007198a4d47add52f562753374e166442af" },
    { version: 3, hash: "e3770e6ee40f3f63694cb75780d6958d6d686a11a391a182bd8802bcd39826d9" },
    { version: 4, hash: "7ca2fca36c605926c2b0f888dd91f2d40a33bbaf35cb23e7ffa8d2e46cab44da" },
  ],
  "survival.gen2": [
    { version: 1, hash: "b884dfbf1e6972f8c63dde95278e5680b06458961a03750c0bb694206527beae" },
    { version: 2, hash: "ee1c10fb9e86a19f2f57c575bd11e63a9eeaa10bd175f9e01effe6b771ea16f6" },
    { version: 3, hash: "35767480a11dffcf1c7ae994dbf94a27fc5b1da6dcecc9a465165f93831cf8b3" },
    { version: 4, hash: "aa8891f31e77ca87fd843b835621f7e7f6329b7fd0dc7d102df570a55d54dfa1" },
  ],
  "preflight.gen1": [
    { version: 1, hash: "de503527cfcffc69154de1f6887a02e3acbeb264020047aea5e243500be9baed" },
    { version: 2, hash: "cd03e92fe0156382a26d100242194a749af3c1d025df984712d67361084fe342" },
    { version: 3, hash: "c284971f95afe9c631c0602ff7263287c4465cf55acb53bd19eb0b9082a8dcbc" },
    { version: 4, hash: "db2eadbabe5e9121d819dc20ef94624db7fc2b3377c6e7de2e66a1c7309460ef" },
  ],
  "preflight.gen2": [
    { version: 1, hash: "f7df5fbc179fb53ccc67dffb538139312d1357834ffb7f5994aaaef59b531e44" },
    { version: 2, hash: "fdf1d665b04e309369d41d2f6773a9b64f6ee3c8b87161b855afc78e10eb09ef" },
    { version: 3, hash: "4c3aac009870932059b954759f95fa74b630d4710d909ef0afce15a01d86b5fc" },
    { version: 4, hash: "c0c8966fff0b6ffa2c34d37735d5f695ccc6e1e4f4a520b05bcd334f2389d5d7" },
  ],
  "postDive.gen1": [
    { version: 1, hash: "668dfaf20d8f274752e38aebf94fc07083891db5eb7827c8c138ad3e774317a0" },
    { version: 2, hash: "b086d353309abb4ec8134b3de49842e178da976f72c680d66ac46e5e5f151015" },
    { version: 3, hash: "51a0c898dbeeba1b7dd0b918e5010ce029b22a5cda69d47320ebb89e1e9fb710" },
    { version: 4, hash: "b3671a7d679210083adeaa251f646f5d4f97126bf692d4bf438bcbb73159a357" },
  ],
  "postDive.gen2": [
    { version: 1, hash: "8d75f289a98a081ee5ced6b2b99bcea7765f49746964f7ac59169d557dad6528" },
    { version: 2, hash: "200e1ab81c4641d137db1f878a16a698cc91a8d0d14cd459455e01c66025b6d7" },
    { version: 3, hash: "41f582d766bfe5c5a7da492fe1cc256b6cc0e45fcc1e15b1657ea3adf2ed469c" },
    { version: 4, hash: "c556cdc51b4957f081da9af55250609fd44c0df91f43c83b46036ff2200eb7c2" },
  ],
};
