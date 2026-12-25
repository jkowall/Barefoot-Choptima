/**
 * The content manifest: for every checklist, the history of its structure versions and of its text
 * versions in each pack, each pinned by hash.
 *
 * The hash is SHA-256 over the canonical JSON form (src/checklists/canonical.ts) of the whole
 * `ChecklistDefinition`, or of the whole `ChecklistText`, version number included.
 *
 * Rules:
 *
 * - The manifest is append-only. Any change to a step, field, value, timer, range, source, mark
 *   of origin, or word changes a hash, and the change raises the version by one
 *   (`structureVersion` in the definition, or `textVersion` in the text pack) and appends an
 *   entry here in the same change (AGENTS.md, "Authority and wording"). An entry is never edited
 *   or removed.
 * - The tests fail until the newest entry matches the shipped content, hash for hash.
 * - Any content change needs the owner's proofread before release.
 * - Version 0.1.0 released the newest entries as of 21 December 2026. Version 1 is what the independent wording review of 19 December
 *   2026 read. The lists that review changed moved to version 2, and Assembly moved to version 3
 *   on 20 December 2026 when the owner limited the recheck of the two pressure tests to the time
 *   before step 26 and dropped the recheck of the prebreathe. A second wording pass on 20
 *   December 2026 moved Assembly to structure/text version 4, Survival to structure/text version
 *   3, and Preflight and Post Dive text to version 2. Later on 20 December 2026 the calibration
 *   rules (engine rule 8.7: Assembly's flush, calibration, and oxygen readings as one sequence, and
 *   Survival's flush and calibration redone after a gap, never confirmed) moved Assembly to
 *   structure version 5 and Survival to structure version 4, with no change to the text. A
 *   wording fix pass on 20 December 2026 moved Assembly text to version 5 and Preflight and Post
 *   Dive text to version 3, with no change to structure or Survival text. The owner's decision of
 *   20 December 2026 that reopening Assembly's flush or calibration also returns every finished
 *   later step moved Assembly to structure version 6, and the fixes for the third wording review
 *   moved Assembly text to version 6 and Survival text to version 4. No
 *   released build has shown an earlier version, so replaced content is not kept in the code: its
 *   hashes stay here as the record. A released version is different: its content is kept beside
 *   the new one (`released.ts`), so a run made with it can still be shown as it was run.
 * - The owner's decision of 22 December 2026 to remove the four "slow to respond" marks from the
 *   oxygen step moved Assembly to structure and text version 7 and Survival to version 5 of each.
 * - The owner's decision of 24 December 2026 to say each thing once in a Build step moved Assembly
 *   to text version 8, with no change to its structure.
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
    structure: [
      { version: 1, hash: "4d067f476ecb435dbbcd3f389ac2072174461d39ff6066365583baaf28c4c635" },
      { version: 2, hash: "25c181f6a361832f6c6e49a1dee01763f0157283ae5ec9b88fd2dfc5050a42fd" },
      { version: 3, hash: "cefc68ce65652e57074b3b825b7453ae6e8843db8e370823b79334cc8b71a419" },
      { version: 4, hash: "d7238d7c7b36e27bc6e89ab40c26810daedb5af3215f9423a931212bbf946733" },
      { version: 5, hash: "f82b149e4f698f8da44a9d69bff77f3b2fb4b8d97acb5430daf76cfca6fa96d3" },
      { version: 6, hash: "fa9ef03ec3b0b1a8ca06dca750e9af0a8ae76e95386efcd574a94971c8a919dd" },
      { version: 7, hash: "04af7b3ad0e15e35dd1a23b61091c2b7444c137e1c1e74738fefdb06813930b7" },
    ],
    text: {
      original: [
        { version: 1, hash: "160ca7a1421943eb4eb9029a6bbd15951f96baf55581f955e1d76759b0e84f45" },
        { version: 2, hash: "3ac276f553beb9a33c62cc9dc73cf1c44601b736dcbe8d7bff89eab95f9bebff" },
        { version: 3, hash: "8b2066cc733db460a6ec911b42bebf50257a3b59f82ce278779a1194cbd82147" },
        { version: 4, hash: "deb820dd744e9a446393888d84bef1f70f1a82842697ca31c158159910cd4617" },
        { version: 5, hash: "6dec771cf563b97f44eaf556ab0dcb412677c52519e4b16514ecf9ebf8ec5555" },
        { version: 6, hash: "a374b2885e72f236eb78facb808ccaae7a2571033e5d72042406e881cb644211" },
        { version: 7, hash: "a23fba9105ac002c45c8e21f1438149c1e74cb77facabe6ffd514e960b744fa5" },
        { version: 8, hash: "16d0bda1d736b40edf93237fee7f45a4aa7f9178e262e1b4eede231ca29910a7" },
      ],
    },
  },
  "assembly.gen2": {
    structure: [
      { version: 1, hash: "9ce590fa587f35df188a434f33daad104852ec9b08e27f7b23b4438fd8557e19" },
      { version: 2, hash: "1c7b08ebf7da1b7290cae6817e96c3a4af13ce82ca46da7381ea91593c33a7ec" },
      { version: 3, hash: "ff6caa9c85ac43f14f557cf1c6b1d2559221c572482a0991388bbd3615a8d89b" },
      { version: 4, hash: "c7390a5361a4a1fccbed8739e4132a8f8108fe2fe9d854714def8be4bce4822a" },
      { version: 5, hash: "2627dca93f7c77fc9546a358861696ba7185e7e34c216c11beb4bcd428c99fa3" },
      { version: 6, hash: "7c4dd2d7fce884f14c9eb71199dc629b15e3679588ddc7bbee2a9de4a94016da" },
      { version: 7, hash: "a3d37787eac448456f6a5a7746eb7ac32b67e043fa3197eca0acfd1d1c47bb4a" },
    ],
    text: {
      original: [
        { version: 1, hash: "533cd213d8e0c411151cd2602f4cef7d25824596d8ffe00a5e6757089e87b4f6" },
        { version: 2, hash: "3630916f8f765686c104e0d771b5943786529968cbc113d843bb39e5770ce2ac" },
        { version: 3, hash: "fc46b5a587ab93c397da692a475983c7c0755f87ce6b3c7fb20be74147a53774" },
        { version: 4, hash: "4921754379f35074361a72c99f0c1a14284a8cf41e6e998f212943023ffe87b7" },
        { version: 5, hash: "85ff9778c221e1ac13a8331afaa25c555cb3a11aefbef0cd9b5789957a195301" },
        { version: 6, hash: "454568f387a1d2bafd9cb752a30a06890a9034c9665bbeb4e170061f601f471b" },
        { version: 7, hash: "e7d53c5dad9d35775473315469b6b99c4cbcac858d33e4cb3f93c59a81c82347" },
        { version: 8, hash: "265a20a0dbc60ba62c98a5601d8bf652792df385611e0c443518238685e182dd" },
      ],
    },
  },
  "survival.gen1": {
    structure: [
      { version: 1, hash: "338c552e79bdb242d1d9e82322d3ab6f193499fd6ee343e0b48ead429a80629d" },
      { version: 2, hash: "e284cc7b0309e3bbe967851608b81f3006d643541112bf83e3d0b49a22cfb294" },
      { version: 3, hash: "2709989473ff930b87baedb29ecc9b0d712e60d9ddd29f8f90b0685790d57d45" },
      { version: 4, hash: "c1e914b445110da4391c867e6d56e5dbad091ec9cc81e2d8415981a00465f441" },
      { version: 5, hash: "110b39e89257b34e30b5d89a52cd9db93d7f48b9ac306e08482679e96345b5ae" },
    ],
    text: {
      original: [
        { version: 1, hash: "aa8237202bbae2f294600ac206483ff7445fc8d78109af6da1d942027c52d34e" },
        { version: 2, hash: "1a00acbbb6ce9ad20a1c5f571627c5f46c3a50278201ab46720e63f8fe0a8f5b" },
        { version: 3, hash: "751bb6328983f3e01b07036c9417568091e43ce43388b9ee04add45190e0f4da" },
        { version: 4, hash: "7874103e44430844a5bc44aadfde31703cbaa71811d1c69fc72b21a1791c5d41" },
        { version: 5, hash: "9e324941e03d99cf94348752667876ea70c8b428585d0d9733aa40293d7fe5b9" },
      ],
    },
  },
  "survival.gen2": {
    structure: [
      { version: 1, hash: "0c2b185af073b82bcb29311131ae96fb5c9d5aaed29c3b8f5f44c96f681102ab" },
      { version: 2, hash: "f373ec6acd2a725a061d5f136c2bc2499c9bbf023b434b75e442c03206e884d0" },
      { version: 3, hash: "8e7dc95d3b510d832fb4b2fc078dc3a899f634c18dce4ac7a9977f650e126e31" },
      { version: 4, hash: "5c0875650be8dcdc8b5dbef0814166fc3a8c7581fb31e8f79eb669fe0f1303e2" },
      { version: 5, hash: "532e117e347e8dfafc71ee3ec9432f7e4777d222008e4bb85b07e69e524a9d51" },
    ],
    text: {
      original: [
        { version: 1, hash: "e8b4fa5db95c2686e78be539fc39b31c487cbb1d736dd007aaf5776acfd77348" },
        { version: 2, hash: "005c14f6a2a6ae94909d9987cb881709a69b42759f2c2b9432a2b11d51d702b9" },
        { version: 3, hash: "e112e4b5b1d59996e96afecf337edaf8f1e3a2f37380ca10d58f90473bf76317" },
        { version: 4, hash: "151e489faa5bd9a8b72777290f84601cc205fda623a86c0fc24e3c79da6f20f7" },
        { version: 5, hash: "ddcf38a0a46351966b37fffd404d997e54601678931d734965e10e2c8ca46471" },
      ],
    },
  },
  "preflight.gen1": {
    structure: [{ version: 1, hash: "469d8b31548f291ddd61f433080c310166c36808c10c6c56a3bac6e517ea42ff" }],
    text: {
      original: [
        { version: 1, hash: "820ede6bf834cc1d066d558ce5435db34583ee30cbbe2762987a370caa7e1a0c" },
        { version: 2, hash: "6973a1d7adb267b40ac130855105e976dc9c9b477c1049b7a776b70667f9b010" },
        { version: 3, hash: "0a5a37da76346e877ca7a12ad28470adefa3c075cd18389b9144b5e36795caff" },
      ],
    },
  },
  "preflight.gen2": {
    structure: [{ version: 1, hash: "0e248a736f33c45c631451f2c75152652996d883694232d978493a9f40e413cd" }],
    text: {
      original: [
        { version: 1, hash: "ee630ec1fa5e5c3d2b78c0b8fde09d1be76955a55aa16af6b8f465de2617bbd4" },
        { version: 2, hash: "8ce88beb480bbfe9c3a81762c382ef7206db4c0a85862e0236c7981de79bea85" },
        { version: 3, hash: "04137249fd0ceb6e5649cd8e26d38876d4952d9315cda955f218f206b2d7356f" },
      ],
    },
  },
  "postDive.gen1": {
    structure: [
      { version: 1, hash: "8de6a3394f56abba8bfc614abcdcf6c58f2dcafd68557dba5769ced705ab5051" },
      { version: 2, hash: "cc88d02666d3aefa4152d12ac0c742665f2fba9f42b5205382768d087c4e9a37" },
    ],
    text: {
      original: [
        { version: 1, hash: "566278357f7b683c580b73403434afef6f7a50ac4cc8f747320ee40fdaedd94d" },
        { version: 2, hash: "64357be78b4d69169895047bf0f72b17a65cd4100bd9b8ca5aa28a40bbfd1a24" },
        { version: 3, hash: "107ef56b444497389d1b07eed46af6275824d780e76708a79daa8b4406ba85b6" },
      ],
    },
  },
  "postDive.gen2": {
    structure: [
      { version: 1, hash: "242ee3bbd4bea3c89aa7cc283e250a28bfdda94278abd25863061fdddb6c9f77" },
      { version: 2, hash: "3a7a3ba030ce9bba4c4e9944e8bbfe92286aaf6678ca1a5c9196c3da9a018b62" },
    ],
    text: {
      original: [
        { version: 1, hash: "d97eba0d03855648c3648d02a2787946a7f61682968888bdb232d3564bf9e496" },
        { version: 2, hash: "e1e876dcf6f5e56bd3d4191c9063f2954d24227d412b9637dd612e27629ac7c9" },
        { version: 3, hash: "2ae8f637ee61152efc6dbfbdaf43ac2461d4e0ebb64de68c95755ef13f954ff1" },
      ],
    },
  },
};
