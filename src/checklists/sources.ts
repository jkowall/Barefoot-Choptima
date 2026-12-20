/**
 * The manufacturer documents the checklists track. Each checklist names the newest document that
 * holds its list; documentation/checklist-content.md records how the documents differ.
 *
 * These are references only. No text from them is stored in this repository.
 */
import type { SourceDocument } from "./types";

/** The standalone Assembly list. It prints no date; the revision is its publication month. */
export const ASSEMBLY_CHECKLIST_2024: SourceDocument = {
  title: "O2ptima CMCL Assembly Guide Checklist",
  revision: "August 2024",
  url: "https://diverite.com/wp-content/uploads/2024/08/O2ptima-CM-Assembly-Checklist.pdf",
};

/** The first-generation user manual. Appendix I holds all four lists. */
export const GEN1_MANUAL_REV_D: SourceDocument = {
  title: "O2ptima CM User Manual",
  revision: "Rev D, August 2022",
  url: "https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf",
};

/**
 * The second-generation user manual. Its revision table ends at Rev E, dated November 2026, and
 * its back page prints November 2026. Its copyright page prints April 2026. The revision table is
 * the manufacturer's own record of the document's history, so it names the revision.
 */
export const GEN2_MANUAL: SourceDocument = {
  title: "O2ptima CM User Manual, 2nd Gen",
  revision: "Rev E, November 2026",
  url: "https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf",
};
