import type { ChecklistKind } from "../checklists/types";
import { MANUAL_NAMES } from "./words";

/** The manual's name for a list, in small print, where the app calls it something else. */
export function ManualName({ kind }: { readonly kind: ChecklistKind }) {
  const name = MANUAL_NAMES[kind];
  return name === undefined ? null : <span className="bf-manual-name">{name}</span>;
}
