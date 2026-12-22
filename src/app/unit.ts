/**
 * The unit in Settings, and which runs are of it: the one test that Today, a start, and the unit
 * report share. Pure.
 */
import type { Settings } from "../storage";
import type { LoadedRun } from "./store";

/**
 * The serial of the unit in Settings. One that was entered for a unit of the other generation, on
 * another device, is not this unit's (documentation/sync.md section 4.9).
 */
export function unitSerialOf(settings: Settings | undefined): string | undefined {
  if (settings?.unitSerialGeneration !== undefined && settings.unitSerialGeneration !== settings.generation) return undefined;
  return settings?.unitSerial;
}

/** True when a run was recorded for a different unit than `serial`: both serials known and not the same. */
export function otherSerial(run: LoadedRun, serial: string | undefined): boolean {
  const recorded = run.header?.unitSerial.trim() ?? "";
  const current = serial?.trim() ?? "";
  return recorded !== "" && current !== "" && recorded !== current;
}

/**
 * True when a run is not of the unit in Settings: it is of the other generation, or was recorded for
 * another serial. A run with no serial recorded stays, and so does every serial while Settings holds
 * none: nothing there says it was another unit.
 */
export function otherUnit(run: LoadedRun, settings: Settings | undefined): boolean {
  return (settings?.generation !== undefined && run.state.generation !== settings.generation) || otherSerial(run, unitSerialOf(settings));
}
