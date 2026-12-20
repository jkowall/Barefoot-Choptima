import { describe, expect, it } from "vitest";
import { outcomeMessage } from "./outcome";
import { ERRORS } from "./words";

describe("what a screen shows for a command's outcome", () => {
  it("shows nothing for a success or a busy command", () => {
    expect(outcomeMessage({ ok: true })).toBeUndefined();
    expect(outcomeMessage({ ok: false, busy: true })).toBeUndefined();
  });

  it("says a failed write was not saved, never that the database could not open", () => {
    const message = outcomeMessage({ ok: false, storage: { code: "unavailable", message: "write failed" } });
    expect(message).toEqual({ title: ERRORS.notSavedTitle, body: ERRORS.notSavedBody });
    expect(message?.body).toContain("not saved");
    expect(message?.body).not.toContain("open its local database");
  });

  it("names an engine refusal as not recorded, and leaves the idle gap to the return panel", () => {
    expect(outcomeMessage({ ok: false, error: { code: "steps-outstanding", stepIds: [] } } as never)?.title).toBe(ERRORS.commandTitle);
    expect(outcomeMessage({ ok: false, error: { code: "idle-gap", gapSeconds: 4000, thresholdSeconds: 1800 } } as never)).toBeUndefined();
  });
});
