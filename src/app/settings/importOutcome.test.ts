import { describe, expect, it } from "vitest";
import { parseExport } from "../../storage";
import { IMPORT } from "../words";
import { importView, parseJson } from "./importOutcome";

describe("what the import screen shows for the repository's answer", () => {
  it("says a file that is not an export is not one, and anything else malformed is damaged", () => {
    expect(importView({ code: "invalid-import", problems: ["not a Barefoot Choptima export"] } as never, {})).toEqual({ kind: "refused", reason: IMPORT.notExport });
    expect(importView({ code: "invalid-import", problems: ["events[0].hlc is not a stamp"] } as never, {})).toEqual({ kind: "refused", reason: IMPORT.malformed });
  });

  it("says not an export for whatever storage's own parser answers about an object that is not one", () => {
    // Pins the match on storage's problem text: if that text changes, this fails instead of the message changing silently.
    for (const value of [{ hello: 1 }, [], "text", 42, null]) {
      const parsed = parseExport(value);
      if (parsed.ok) throw new Error("Storage accepted an object that is not an export");
      expect(importView(parsed.error, value)).toEqual({ kind: "refused", reason: IMPORT.notExport });
    }
  });

  it("refuses a newer export and a conflicting event, with nothing changed", () => {
    expect(importView({ code: "newer-import" } as never, {})).toMatchObject({ kind: "refused", reason: IMPORT.newer });
    expect(importView({ code: "conflicting-event" } as never, {})).toMatchObject({ kind: "refused", reason: IMPORT.conflict });
  });

  it("offers a way through only for times the repository says may be taken anyway", () => {
    const document = { format: "x" };
    expect(importView({ code: "future-stamps", latestMs: 2, count: 3, overridable: true } as never, document)).toEqual({ kind: "future", latestMs: 2, count: 3, document });
    expect(importView({ code: "future-stamps", latestMs: 2, count: 1, overridable: false } as never, document)).toEqual({ kind: "future-limit", latestMs: 2 });
  });

  it("reports a failed write as not saved", () => {
    expect(importView({ code: "quota" } as never, {})).toEqual({ kind: "not-saved" });
  });

  it("reads JSON, and refuses text that is not JSON", () => {
    expect(parseJson('{"a":1}')).toEqual({ ok: true, value: { a: 1 } });
    expect(parseJson("not json")).toEqual({ ok: false });
  });
});
