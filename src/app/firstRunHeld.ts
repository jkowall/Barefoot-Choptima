/**
 * What first run holds while the diver is away at a sign-in provider. Signing in is a full-page
 * navigation, so without this the acceptance and the choices made so far were lost and the diver
 * came back to the notice. It is kept in this tab's sessionStorage, written only as a sign-in
 * starts, never part of a record, and removed once first run is done or the diver goes back to
 * the notice.
 */
import { isInstant } from "../engine";
import type { Settings } from "../storage";
import type { Choices } from "./FirstRun";
import { NOTICE_VERSION } from "./words";

const KEY = "barefoot-choptima.first-run";

export interface HeldFirstRun {
  readonly acknowledgement: NonNullable<Settings["acknowledgement"]>;
  /** The stamp of the settings record setup was filled in over, if there was one. */
  readonly over: string | undefined;
  readonly choices: Choices;
}

function storage(): Storage | undefined {
  try {
    return globalThis.sessionStorage;
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Reads what was held, or undefined when it is missing, unreadable, or of another version of the notice. */
export function parseHeldFirstRun(text: string | null): HeldFirstRun | undefined {
  if (text === null) return undefined;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isRecord(value) || !isRecord(value.acknowledgement) || !isRecord(value.choices)) return undefined;
  const { at, noticeVersion } = value.acknowledgement;
  // An acceptance counts only for the notice the diver read.
  if (typeof at !== "string" || !isInstant(at) || noticeVersion !== NOTICE_VERSION) return undefined;
  const { generation, pressureUnit, diverName, unitSerial } = value.choices;
  return {
    acknowledgement: { at, noticeVersion },
    over: typeof value.over === "string" ? value.over : undefined,
    choices: {
      generation: generation === "gen1" || generation === "gen2" ? generation : undefined,
      pressureUnit: pressureUnit === "bar" || pressureUnit === "psi" ? pressureUnit : undefined,
      diverName: typeof diverName === "string" ? diverName : "",
      unitSerial: typeof unitSerial === "string" ? unitSerial : "",
    },
  };
}

export function readHeldFirstRun(): HeldFirstRun | undefined {
  try {
    return parseHeldFirstRun(storage()?.getItem(KEY) ?? null);
  } catch {
    return undefined;
  }
}

export function holdFirstRun(held: HeldFirstRun): void {
  try {
    storage()?.setItem(KEY, JSON.stringify(held));
  } catch {
    // A browser that refuses sessionStorage: the diver comes back to the notice and accepts it again.
  }
}

export function clearHeldFirstRun(): void {
  try {
    storage()?.removeItem(KEY);
  } catch {
    // Nothing was held.
  }
}
