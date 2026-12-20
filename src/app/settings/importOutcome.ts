/**
 * What the import screen shows for the repository's answer. Pure, so every outcome is tested
 * directly. A refused file changes nothing; the screen says so with the reason the repository
 * gives. Times ahead of this device's clock have their own way through, offered only when the
 * repository says the import may be taken anyway.
 */
import type { ImportReport, StorageError } from "../../storage";
import { IMPORT } from "../words";

export type ImportView =
  | { readonly kind: "idle" }
  | { readonly kind: "reading" }
  /** Refused: nothing changed. */
  | { readonly kind: "refused"; readonly reason: string }
  /** Times more than a day ahead, within 10 years: the diver may import anyway after a confirmation. */
  | { readonly kind: "future"; readonly latestMs: number; readonly count: number; readonly document: unknown }
  /** A time more than 10 years ahead: no way through. */
  | { readonly kind: "future-limit"; readonly latestMs: number }
  /** A write to this device failed: nothing was recorded. */
  | { readonly kind: "not-saved" }
  | { readonly kind: "done"; readonly report: ImportReport };

const NOT_AN_EXPORT = "not a Barefoot Choptima export";

export function importView(error: StorageError, document: unknown): ImportView {
  switch (error.code) {
    case "invalid-import":
      return { kind: "refused", reason: error.problems.includes(NOT_AN_EXPORT) ? IMPORT.notExport : IMPORT.malformed };
    case "newer-import":
      return { kind: "refused", reason: IMPORT.newer };
    case "conflicting-event":
      return { kind: "refused", reason: IMPORT.conflict };
    case "future-stamps":
      return error.overridable
        ? { kind: "future", latestMs: error.latestMs, count: error.count, document }
        : { kind: "future-limit", latestMs: error.latestMs };
    default:
      return { kind: "not-saved" };
  }
}

/** Reads the text of a file as JSON. Undefined when it is not JSON at all: not an export of this app. */
export function parseJson(text: string): { readonly ok: true; readonly value: unknown } | { readonly ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false };
  }
}
