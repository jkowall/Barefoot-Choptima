import { describe, expect, it } from "vitest";
import { parseHeldFirstRun, type HeldFirstRun } from "./firstRunHeld";
import { NOTICE_VERSION } from "./words";

const held: HeldFirstRun = {
  acknowledgement: { at: "2026-12-22T15:00:00.000Z", noticeVersion: NOTICE_VERSION },
  over: undefined,
  choices: { generation: "gen2", pressureUnit: undefined, diverName: "Sam", unitSerial: "" },
};

describe("what first run holds during a sign-in", () => {
  it("reads back what was held", () => {
    expect(parseHeldFirstRun(JSON.stringify(held))).toEqual(held);
  });

  it("holds no acceptance of another version of the notice", () => {
    expect(parseHeldFirstRun(JSON.stringify({ ...held, acknowledgement: { ...held.acknowledgement, noticeVersion: NOTICE_VERSION + 1 } }))).toBeUndefined();
  });

  it("holds nothing when it is missing, unreadable, or has no valid acceptance", () => {
    for (const text of [null, "", "{", "null", "[]", "{}", JSON.stringify({ choices: held.choices }), JSON.stringify({ ...held, acknowledgement: { at: "yesterday", noticeVersion: NOTICE_VERSION } })]) {
      expect(parseHeldFirstRun(text)).toBeUndefined();
    }
  });

  it("never picks a generation or a pressure unit it does not know", () => {
    const read = parseHeldFirstRun(JSON.stringify({ ...held, choices: { generation: "gen3", pressureUnit: "kPa", diverName: 4 } }));
    expect(read?.choices).toEqual({ generation: undefined, pressureUnit: undefined, diverName: "", unitSerial: "" });
  });
});
