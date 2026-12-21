/**
 * The public documents the step notes cite. Each helper names one document and takes the place in
 * it that carries the claim. No text from any of these documents is stored in this repository.
 *
 * A source is listed only if it was opened and the claim was found in it. The date each was read,
 * and the claim each place carries, are in documentation/step-notes.md.
 */
import { GEN1_MANUAL_REV_D, GEN2_MANUAL } from "../sources";
import type { NoteSource, SourceDocument, UnitGeneration } from "../types";

const MANUALS: Readonly<Record<UnitGeneration, SourceDocument>> = { gen1: GEN1_MANUAL_REV_D, gen2: GEN2_MANUAL };

/** One value for each generation's manual: a page as the page's footer numbers it, or a heading. */
export type PerManual = Readonly<Record<UnitGeneration, string>>;

/**
 * A section of the user manual and the page that carries the claim in each generation's manual.
 * The two manuals print most headings alike; where they differ, the heading is given for each.
 */
export type ManualPlace = readonly [section: string | PerManual, pages: PerManual];

/** The same page, or the same heading, in both manuals. */
export const both = (value: string): PerManual => ({ gen1: value, gen2: value });

const pageWord = (pages: string): string => (/^\d+$/.test(pages) ? "page" : "pages");

/**
 * The unit's own user manual, for the generation the checklist is for: one source, with every
 * section that carries a claim of the note and the page each claim is on in that manual.
 */
export function manual(generation: UnitGeneration, ...places: readonly ManualPlace[]): NoteSource {
  const document = MANUALS[generation];
  return {
    title: `Dive Rite, ${document.title}, ${document.revision}`,
    url: document.url,
    where: places
      .map(([section, pages]) => {
        const heading = typeof section === "string" ? section : section[generation];
        return `"${heading}", ${pageWord(pages[generation])} ${pages[generation]}`;
      })
      .join("; "),
  };
}

/**
 * The oxygen sensor maker's paper, which both manuals print as Appendix II: "Galvanic Oxygen
 * Sensors Applied to Closed Circuit Rebreathers", Analytical Industries Inc., Rev 12/10. Its pages
 * carry no numbers of their own, so a place in it is one or more of its paragraph headings.
 */
export function sensorMaker(generation: UnitGeneration, ...headings: readonly string[]): NoteSource {
  const document = MANUALS[generation];
  return {
    title: `Analytical Industries, Galvanic Oxygen Sensors Applied to Closed Circuit Rebreathers, Rev 12/10 (Appendix II of the Dive Rite ${document.title}, ${document.revision})`,
    url: document.url,
    where: `Appendix II: ${headings.map((heading) => `"${heading}"`).join(", ")}`,
  };
}

const cited =
  (title: string, url: string) =>
  (where: string): NoteSource => ({ title, url, where });

/** The controller's manual, as Dive Rite publishes it. */
export const controllerManual = cited(
  "Shearwater, Petrel 3 DiveCAN Controller Manual, DOC. 11302-DiveCAN-REV B (2022-06-29)",
  "https://diverite.com/wp-content/uploads/2025/01/Petrel-3-Manual.pdf",
);

export const calibrationArticle = cited(
  "Shearwater, Rebreather Troubleshooting Tip #3: Calibration, 30 July 2025",
  "https://shearwater.com/blogs/community/rebreather-calibration",
);

export const calibrationGasArticle = cited(
  "Shearwater, Why do you calibrate a CCR with pure Oxygen?, 15 September 2015",
  "https://shearwater.com/blogs/community/why-do-you-calibrate-a-ccr-with-pure-oxygen",
);

export const turningOnArticle = cited(
  "Shearwater, Rebreather Troubleshooting Tip #2: Unit Keeps Turning ON, 24 July 2025",
  "https://shearwater.com/blogs/community/rebreather-troubleshooting-tip-unit-keeps-turning-on",
);

export const prebreatheStudy = cited(
  "Deng C, Pollock NW, Gant N, Hannam JA, Dooley A, Mesley P, Mitchell SJ. The five-minute prebreathe in evaluating carbon dioxide absorption in a closed-circuit rebreather: a randomized single-blind study. Diving and Hyperbaric Medicine. 2015;45(1):16-24",
  "https://www.dhmjournal.com/images/IndividArticles/45March/Deng_dhm.45.1.16-24.pdf",
);

export const forumFour = cited(
  "Mitchell SJ, Pollock NW. Rebreather Forum Four consensus statements. Diving and Hyperbaric Medicine. 2023;53(2):142-146",
  "https://www.dhmjournal.com/images/IndividArticles/53June/Mitchell_RF4-Statements.pdf",
);

export const sensorValidationPaper = cited(
  "Sieber A, L'Abbate A, Bedini R. Oxygen sensor signal validation for the safety of the rebreather diver. Diving and Hyperbaric Medicine. 2009;39(1):38-45",
  "https://www.dhmjournal.com/images/IndividArticles/39March/Sieber_dhm.39.1.38-45.pdf",
);

/** The full text as PubMed Central serves it. Its sections carry headings and no page numbers. */
export const hypoxiaStudy = cited(
  "Popa D, Kutz C, Carlile M, Brett K, Moya EA, Powell F, Witucki P, Sadler R, Sadler C. Hypoxia signatures in closed-circuit rebreather divers. Diving and Hyperbaric Medicine. 2022;52(4):237-244",
  "https://pmc.ncbi.nlm.nih.gov/articles/PMC9767826/",
);

/**
 * Places in the user manual, each with the page that carries the claim in each manual. A section
 * that runs over several pages has one entry for each page that is cited.
 */
export const SAFETY: ManualPlace = ["General Safety Statements and Warnings", both("3")];
export const DESIGN: ManualPlace = ["Design Philosophy", both("6")];
export const BREATHING_LOOP: ManualPlace = ["The Breathing Loop", both("8")];
export const COUNTERLUNGS: ManualPlace = ["Counterlungs", both("9")];
export const HOSE_FITTINGS: ManualPlace = [{ gen1: "Breathing Hoses & Fittings", gen2: "Breathing Hoses and Fittings" }, both("9")];
export const DSV: ManualPlace = ["Dive/Surface Valve (DSV)", both("10")];
export const ADV: ManualPlace = ["Automatic Diluent Addition Valve (ADV) / Manual Addition Valve (MAV)", both("10")];
export const OPV: ManualPlace = ["Overpressure/Dump Valve (OPV)", both("11")];
export const SCRUBBER_CANISTER: ManualPlace = ["Scrubber Canister", both("11")];
export const END_CAP: ManualPlace = ["Scrubber End Cap & Water Trap", both("12")];
export const ELECTRONICS_HEAD: ManualPlace = ["Electronics Head", both("12")];
export const OXYGEN_SENSORS: ManualPlace = ["Oxygen Sensors", both("13")];
export const BATTERY_CANISTERS: ManualPlace = ["Electronics/Battery Canisters", both("13")];
export const CANISTER_CONNECTORS: ManualPlace = ["Electronics/Battery Canisters", both("14")];
export const HUD: ManualPlace = ["HUD", both("14")];
export const OXYGEN_REGULATOR: ManualPlace = ["Regulator, Hoses, & Gauge", both("14")];
export const OXYGEN_SHUTOFF: ManualPlace = ["Regulator, Hoses, & Gauge", both("15")];
export const OXYGEN_SUPPLY: ManualPlace = ["Regulator, Hoses, & Gauge", both("14 to 15")];
export const CARTRIDGE_OVERVIEW: ManualPlace = ["Micropore ExtendAir Cartridge Overview", both("17")];
export const GAS_ANALYSIS: ManualPlace = ["Gas Analyzation", { gen1: "18", gen2: "17" }];
export const WATER_TRAP_TUBES: ManualPlace = ["Installing the Water Trap Tubes", both("18")];
export const CARTRIDGE_INSTALL: ManualPlace = ["How to Install a Micropore ExtendAir Cartridge", { gen1: "19", gen2: "18" }];
export const CARTRIDGE_BORE_PLUG: ManualPlace = ["How to Install a Micropore ExtendAir Cartridge", { gen1: "20", gen2: "19" }];
export const PACKING_START: ManualPlace = ["How to Pack the Scrubber", { gen1: "20", gen2: "19" }];
export const PACKING_END: ManualPlace = ["How to Pack the Scrubber", { gen1: "22", gen2: "21" }];
export const HEAD_INSTALL: ManualPlace = ["Installing the Electronics Head", { gen1: "24", gen2: "23" }];
export const CANISTER_PRESSURE_TEST: ManualPlace = ["Installing the Electronics Head", { gen1: "26", gen2: "25" }];
export const CABLE_ROUTING: ManualPlace = ["Mounting the Electronics/Battery Canisters", { gen1: "27", gen2: "26" }];
export const DSV_VALVES: ManualPlace = ["Installing the DSV", { gen1: "28", gen2: "27" }];
export const DSV_DIRECTION: ManualPlace = ["Installing the DSV", { gen1: "29", gen2: "28" }];
export const CALIBRATION: ManualPlace = ["Oxygen Sensor Calibration", { gen1: "31", gen2: "30" }];
export const CALIBRATION_GAS: ManualPlace = ["Oxygen Sensor Calibration", { gen1: "32", gen2: "30" }];
export const DSV_OPERATION: ManualPlace = ["DSV Operation", { gen1: "32", gen2: "31" }];
export const ON_THE_LOOP: ManualPlace = ["Breathing on the Loop", { gen1: "32", gen2: "31" }];
export const ELECTRONIC_MANUAL: ManualPlace = ["Electronic vs Manual Operation", { gen1: "33", gen2: "32" }];
export const DILUENT_INJECTION: ManualPlace = ["Diluent Injection", { gen1: "34", gen2: "33" }];
export const POST_DIVE: ManualPlace = ["Post Dive Procedures and Cleaning", { gen1: "34", gen2: "33" }];
export const LOOP_CLEANING: ManualPlace = ["Post Dive Procedures and Cleaning", { gen1: "35", gen2: "33 to 34" }];
export const HEAD_CLEANING: ManualPlace = ["Post Dive Procedures and Cleaning", { gen1: "35", gen2: "33" }];
export const DISINFECTING: ManualPlace = ["Post Dive Procedures and Cleaning", { gen1: "35", gen2: "34" }];
export const SENSOR_CARE: ManualPlace = ["Oxygen Sensor Care", { gen1: "35 to 36", gen2: "34" }];
export const BATTERY_REPLACEMENT: ManualPlace = ["Battery Replacement", { gen1: "39", gen2: "37" }];
export const STORAGE: ManualPlace = ["Storage", { gen1: "40 to 41", gen2: "39" }];
export const CHECKLISTS_INTRO: ManualPlace = [{ gen1: "Checklists", gen2: "Checklist" }, { gen1: "43", gen2: "41" }];
