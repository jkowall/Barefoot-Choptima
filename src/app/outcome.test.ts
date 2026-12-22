import { describe, expect, it } from "vitest";
import { cellOutcomeMessage, outcomeMessage } from "./outcome";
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

  it("names a command on a run another tab deleted as not recorded, and says why", () => {
    expect(outcomeMessage({ ok: false, deleted: true })).toEqual({ title: ERRORS.commandTitle, body: ERRORS.runDeletedBody });
  });

  it("says that cells another tab changed left nothing recorded, on a step and on a cell's page", () => {
    expect(outcomeMessage({ ok: false, cellsChanged: true })).toEqual({ title: ERRORS.commandTitle, body: ERRORS.stepCellsChangedBody });
    expect(cellOutcomeMessage({ ok: false, cellsChanged: true })).toEqual({ title: ERRORS.commandTitle, body: ERRORS.cellsChangedBody });
  });

  it("reads the same way for a cell: nothing for success, busy, or an action not offered; deleted and failed writes said plainly", () => {
    expect(cellOutcomeMessage(undefined)).toBeUndefined();
    expect(cellOutcomeMessage({ ok: true, cellId: "cell" })).toBeUndefined();
    expect(cellOutcomeMessage({ ok: false, busy: true })).toBeUndefined();
    expect(cellOutcomeMessage({ ok: false, deleted: true })).toEqual({ title: ERRORS.commandTitle, body: ERRORS.cellDeletedBody });
    expect(cellOutcomeMessage({ ok: false, storage: { code: "unavailable", message: "write failed" } })).toEqual({ title: ERRORS.notSavedTitle, body: ERRORS.notSavedBody });
  });

  it("names an engine refusal as not recorded, and leaves the idle gap to the return panel", () => {
    expect(outcomeMessage({ ok: false, error: { code: "steps-outstanding", stepIds: [] } } as never)?.title).toBe(ERRORS.commandTitle);
    expect(outcomeMessage({ ok: false, error: { code: "idle-gap", gapSeconds: 4000, thresholdSeconds: 1800 } } as never)).toBeUndefined();
  });
});
