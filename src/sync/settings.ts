/**
 * The settings that the Barefoot apps share through the account (documentation/sync.md section 13):
 * their names and values, as agreed with Barefoot Blender and Barefoot Planner. No imports, so the
 * sync client and the Worker both take it.
 */

/** The shared settings, and whether a value is one of each. Choptima uses the first three. */
const VALID: Readonly<Record<string, (value: unknown) => boolean>> = {
  /** Null once the person has cleared it. */
  name: (value) => value === null || (typeof value === "string" && value !== "" && value === value.trim() && value.length <= SHARED_NAME_MAX_LENGTH),
  theme: oneOf("dark", "sunlight", "device"),
  "units.pressure": oneOf("bar", "psi"),
  "units.depth": oneOf("m", "ft"),
  "units.temperature": oneOf("c", "f"),
  "units.cylinder": oneOf("l", "cuft"),
};
export const SHARED_NAMES: readonly string[] = Object.keys(VALID);
export const SHARED_NAME_MAX_LENGTH = 80;

function oneOf(...values: readonly string[]): (value: unknown) => boolean {
  return (value) => typeof value === "string" && values.includes(value);
}

/** One shared setting, as an app sends it and as the account holds it. */
export interface SharedSetting {
  readonly name: string;
  readonly value: string | null;
  /** When the person changed it, in Unix milliseconds. 0 when no time was kept. */
  readonly changedAt: number;
}

/**
 * The settings in a list that this build knows, with a value it can use. The others are left out and
 * never refused: another app, or a later build, can have a setting or a value of its own.
 */
export function knownSettings(list: readonly unknown[]): readonly SharedSetting[] {
  const known: SharedSetting[] = [];
  for (const entry of list) {
    if (typeof entry !== "object" || entry === null) continue;
    const { name, value, changedAt } = entry as Record<string, unknown>;
    if (typeof name !== "string" || !Object.hasOwn(VALID, name) || VALID[name]?.(value) !== true) continue;
    if (typeof changedAt !== "number" || !Number.isSafeInteger(changedAt) || changedAt < 0) continue;
    known.push({ name, value: value as string | null, changedAt });
  }
  return known;
}
