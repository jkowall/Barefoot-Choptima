/**
 * A run's header as lines for the screens that show a run: the build sheet, the summary, and the
 * History list. Each value is the one recorded with the run, exactly as entered, never what
 * Settings holds now. An empty value has no line, and a run with no header record has none.
 */
import type { RunHeader } from "../engine";
import { RUN_DETAILS } from "./words";

export interface HeaderLine {
  readonly key: keyof RunHeader;
  readonly label: string;
  readonly value: string;
  /** True for the unit serial and the surface pressure: set in the reading font. Names and places are set as text. */
  readonly identifier: boolean;
}

const ORDER: readonly (keyof RunHeader)[] = ["diver", "unitSerial", "location", "buddy", "surfacePressure"];

export function headerLines(header: RunHeader | undefined): readonly HeaderLine[] {
  if (header === undefined) return [];
  return ORDER.flatMap((key) => {
    const value = header[key];
    return value === undefined || value === "" ? [] : [{ key, label: RUN_DETAILS[key], value, identifier: key === "unitSerial" || key === "surfacePressure" }];
  });
}
