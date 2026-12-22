/**
 * The checklist registry: every definition and text pack, with the lookups the rest of the app
 * uses. Content is frozen on load so nothing can change a step, a value, or a word at run time.
 */
import { ASSEMBLY_GEN1, ASSEMBLY_GEN2 } from "./assembly";
import { CHECKLIST_NOTES } from "./notes";
import { POST_DIVE_GEN1, POST_DIVE_GEN2 } from "./postDive";
import { PREFLIGHT_GEN1, PREFLIGHT_GEN2 } from "./preflight";
import { REPLACED_CHECKLISTS, REPLACED_TEXTS } from "./released";
import { SURVIVAL_GEN1, SURVIVAL_GEN2 } from "./survival";
import { ORIGINAL_TEXT_PACK } from "./text/original";
import type {
  ChecklistDefinition,
  ChecklistKind,
  ChecklistNotes,
  ChecklistText,
  ContentRef,
  TextPack,
  TextPackId,
  UnitGeneration,
} from "./types";

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

export const CHECKLIST_KINDS: readonly ChecklistKind[] = ["assembly", "survival", "preflight", "postDive"];
export const UNIT_GENERATIONS: readonly UnitGeneration[] = ["gen1", "gen2"];

/** Every checklist, in dive-day order, first generation before second. */
export const CHECKLISTS: readonly ChecklistDefinition[] = deepFreeze([
  ASSEMBLY_GEN1,
  ASSEMBLY_GEN2,
  SURVIVAL_GEN1,
  SURVIVAL_GEN2,
  PREFLIGHT_GEN1,
  PREFLIGHT_GEN2,
  POST_DIVE_GEN1,
  POST_DIVE_GEN2,
]);

/**
 * The text packs that exist. "official" is absent until the owner says the manufacturer's text is
 * authorized.
 */
export const TEXT_PACKS: Readonly<Partial<Record<TextPackId, TextPack>>> = deepFreeze({
  original: ORIGINAL_TEXT_PACK,
});

const BY_ID: ReadonlyMap<string, ChecklistDefinition> = new Map(CHECKLISTS.map((checklist) => [checklist.id, checklist]));

/** The id a checklist of this kind and generation carries, for example "assembly.gen2". */
export function checklistId(kind: ChecklistKind, generation: UnitGeneration): string {
  return `${kind}.${generation}`;
}

export function getChecklistById(id: string): ChecklistDefinition | undefined {
  return BY_ID.get(id);
}

/** Every kind exists for every generation, so this lookup always returns a checklist. */
export function getChecklist(kind: ChecklistKind, generation: UnitGeneration): ChecklistDefinition {
  const checklist = BY_ID.get(checklistId(kind, generation));
  if (checklist === undefined) throw new Error(`No checklist for ${kind} and ${generation}`);
  return checklist;
}

export function getTextPack(packId: TextPackId): TextPack | undefined {
  return TEXT_PACKS[packId];
}

/** A checklist's wording in a pack, or undefined when the pack does not exist or lacks it. */
export function getChecklistText(id: string, packId: TextPackId): ChecklistText | undefined {
  return TEXT_PACKS[packId]?.checklists[id];
}

/**
 * The list and wording a run started with: the current ones, or the released ones they replaced
 * (`released.ts`). Undefined when this app holds neither, as for content that was never released.
 */
export function getContentVersion(ref: ContentRef): { readonly definition: ChecklistDefinition; readonly text: ChecklistText } | undefined {
  const text = getChecklistText(ref.checklistId, ref.textPackId);
  const definitions = [...CHECKLISTS, ...REPLACED_CHECKLISTS];
  const texts = [...(text === undefined ? [] : [text]), ...REPLACED_TEXTS.filter((replaced) => replaced.packId === ref.textPackId).map((replaced) => replaced.text)];
  const definition = definitions.find((held) => held.id === ref.checklistId && held.structureVersion === ref.structureVersion);
  const wording = texts.find((held) => held.checklistId === ref.checklistId && held.textVersion === ref.textVersion);
  return definition === undefined || wording === undefined ? undefined : { definition, text: wording };
}

/**
 * The content reference a run records when it starts: the checklist and the versions of its
 * structure and wording. Undefined when the checklist or its text in that pack does not exist.
 */
export function getContentRef(id: string, packId: TextPackId): ContentRef | undefined {
  const checklist = getChecklistById(id);
  const text = getChecklistText(id, packId);
  if (checklist === undefined || text === undefined) return undefined;
  return {
    checklistId: checklist.id,
    structureVersion: checklist.structureVersion,
    textPackId: packId,
    textVersion: text.textVersion,
  };
}

const NOTES_BY_ID: ReadonlyMap<string, ChecklistNotes> = new Map(CHECKLIST_NOTES.map((notes) => [notes.checklistId, notes]));

/**
 * A checklist's step notes, or undefined when there is no such checklist. A step with no sourced
 * reason has no entry in `steps`. Notes explain; no run records them and no step needs one.
 */
export function getChecklistNotes(id: string): ChecklistNotes | undefined {
  return NOTES_BY_ID.get(id);
}

export { STEP_NOTE_WORDS } from "./notes";
export {
  ADDED_FIELD_MARK,
  ADDED_FIELD_NOTE,
  ADDED_STEP_MARK,
  ALL_FIELDS_ADDED_NOTE,
  USED_SORB_ALERT,
} from "./text/sharedText";
export { allFieldsAdded, isAddedField } from "./fields";
export { CONTENT_MANIFEST } from "./manifest";
export { RELEASED_CONTENT } from "./released";
export type { ChecklistManifest, ManifestEntry } from "./manifest";
