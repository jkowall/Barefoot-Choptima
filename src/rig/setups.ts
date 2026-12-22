import { DEFAULT_SETUP_NAME, SETUP_NAME_MAX, type Rig, type SavedRig } from "./config";

/** The name a setup goes by. It is also what tells one setup from another, so no two share one. */
export function setupName(rig: Pick<Rig, "name">): string {
  return rig.name ?? DEFAULT_SETUP_NAME;
}

/** A setup on its own, under its name. */
function alone(rig: Rig, name = setupName(rig)): SavedRig {
  const own: Rig = { ...rig, name };
  delete (own as { others?: unknown }).others;
  return own as SavedRig;
}

function withOthers(rig: Rig, others: readonly SavedRig[]): Rig {
  return others.length === 0 ? rig : { ...rig, others };
}

/** Every setup's name, in alphabetical order, so the list keeps its order when another is chosen. */
export function setupNames(rig: Rig): string[] {
  return [setupName(rig), ...(rig.others ?? []).map(setupName)].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

const same = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase();

/** A typed name as it is stored, or why it is refused. `current` is the name being changed, which it may keep. */
export function checkName(rig: Rig, raw: string, current?: string): { readonly name: string } | { readonly refused: "empty" | "taken" } {
  const name = raw.trim().slice(0, SETUP_NAME_MAX).trim();
  if (name === "") return { refused: "empty" };
  return setupNames(rig).some(other => other !== current && same(other, name)) ? { refused: "taken" } : { name };
}

/** Puts the named setup in use and keeps the one that was. */
export function switchSetup(rig: Rig, name: string): Rig {
  const next = rig.others?.find(other => other.name === name);
  if (next === undefined || rig.others === undefined) return rig;
  return withOthers(next, rig.others.map(other => (other === next ? alone(rig) : other)));
}

/** A copy of the setup in use, under a new name, put in use. */
export function addSetup(rig: Rig, name: string): Rig {
  return withOthers(alone(rig, name), [...(rig.others ?? []), alone(rig)]);
}

/** Gives the setup named `from` another name, also when another one is in use by now. */
export function renameSetup(rig: Rig, name: string, from = setupName(rig)): Rig {
  if (setupName(rig) === from) return { ...rig, name };
  return withOthers(rig, (rig.others ?? []).map(other => (other.name === from ? { ...other, name } : other)));
}

/** Deletes the named setup when it is the one in use, and puts the first of the others in use. The last one stays. */
export function deleteSetup(rig: Rig, name: string): Rig {
  if (setupName(rig) !== name || rig.others === undefined) return rig;
  const first = setupNames(rig).find(other => other !== name);
  const next = rig.others.find(other => other.name === first);
  if (next === undefined) return rig;
  return withOthers(next, rig.others.filter(other => other !== next));
}

/**
 * Stores an edited setup under its own name, whichever is in use by now: a change that waits its turn
 * must not land on the setup the diver has switched to. A setup deleted meanwhile stays deleted.
 */
export function putSetup(stored: Rig | undefined, edited: Rig): Rig {
  if (stored === undefined) return edited;
  const name = setupName(edited);
  if (setupName(stored) === name) {
    const own: Rig = { ...edited };
    delete (own as { others?: unknown }).others;
    return withOthers(own, stored.others ?? []);
  }
  return withOthers(stored, (stored.others ?? []).map(other => (other.name === name ? alone(edited) : other)));
}
