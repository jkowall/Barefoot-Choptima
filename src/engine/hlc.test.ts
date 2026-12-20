import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { formatHlc, nextHlc, observeHlc, parseHlc } from "./hlc";

function value<T>(result: { ok: true; value: T } | { ok: false }): T {
  if (!result.ok) throw new Error("expected ok");
  return result.value;
}

const device = fc.stringMatching(/^[a-z0-9]{1,12}$/);
const ms = fc.integer({ min: 0, max: 9_999_999_999_000 });
const counter = fc.integer({ min: 0, max: 0xffff });

describe("hybrid logical clock", () => {
  it("2.3 formats 13-digit milliseconds, a 4-digit hex counter, and the device id, joined by -", () => {
    expect(value(formatHlc({ ms: 1_766_145_600_000, counter: 10, deviceId: "abc123" }))).toBe("1766145600000-000a-abc123");
    expect(value(formatHlc({ ms: 5, counter: 0, deviceId: "d" }))).toBe("0000000000005-0000-d");
    expect(value(parseHlc("1766145600000-00ff-abc123"))).toEqual({ ms: 1_766_145_600_000, counter: 255, deviceId: "abc123" });
  });

  it("2.3 rejects malformed stamps with a typed error", () => {
    for (const bad of ["", "1766145600000-000A-abc", "176614560000-0000-abc", "1766145600000-0000-ab-c", "1766145600000-0000-"]) {
      expect(parseHlc(bad)).toEqual({ ok: false, error: { code: "malformed-hlc", value: bad } });
    }
  });

  it("2.3 stamps compare as plain strings in the same order as (ms, counter)", () => {
    fc.assert(
      fc.property(ms, counter, ms, counter, device, (m1, c1, m2, c2, d) => {
        const a = value(formatHlc({ ms: m1, counter: c1, deviceId: d }));
        const b = value(formatHlc({ ms: m2, counter: c2, deviceId: d }));
        const tuple = m1 !== m2 ? Math.sign(m1 - m2) : Math.sign(c1 - c2);
        const text = a < b ? -1 : a > b ? 1 : 0;
        expect(text).toBe(tuple);
      }),
    );
  });

  it("2.4 nextHlc is strictly greater than last even when the wall clock went backwards", () => {
    fc.assert(
      fc.property(ms, counter, device, ms, device, (lastMs, lastCounter, lastDevice, now, d) => {
        const last = value(formatHlc({ ms: lastMs, counter: lastCounter, deviceId: lastDevice }));
        const next = value(nextHlc(last, now, d));
        expect(next > last).toBe(true);
      }),
    );
  });

  it("2.4 nextHlc increments the counter when the millisecond does not advance, and resets it when it does", () => {
    expect(value(nextHlc(undefined, 1000, "dev"))).toBe("0000000001000-0000-dev");
    expect(value(nextHlc("0000000001000-0000-dev", 1000, "dev"))).toBe("0000000001000-0001-dev");
    expect(value(nextHlc("0000000001000-0001-dev", 900, "dev"))).toBe("0000000001000-0002-dev");
    expect(value(nextHlc("0000000001000-0002-dev", 1001, "dev"))).toBe("0000000001001-0000-dev");
    // A full counter carries into the next millisecond, so the order stays strict.
    expect(value(nextHlc("0000000001000-ffff-dev", 1000, "dev"))).toBe("0000000001001-0000-dev");
  });

  it("2.4 observeHlc advances past a remote stamp and past the local one", () => {
    fc.assert(
      fc.property(ms, counter, ms, counter, device, ms, (lm, lc, rm, rc, remoteDevice, now) => {
        const local = value(formatHlc({ ms: lm, counter: lc, deviceId: "local" }));
        const remote = value(formatHlc({ ms: rm, counter: rc, deviceId: remoteDevice }));
        const observed = value(observeHlc(local, remote, now, "local"));
        expect(observed > local).toBe(true);
        expect(observed > remote).toBe(true);
      }),
    );
    expect(value(observeHlc(undefined, "0000000005000-0003-other", 1000, "me"))).toBe("0000000005000-0004-me");
    expect(value(observeHlc("0000000005000-0007-me", "0000000005000-0003-other", 1000, "me"))).toBe("0000000005000-0008-me");
    expect(value(observeHlc("0000000004000-0007-me", "0000000003000-0003-other", 6000, "me"))).toBe("0000000006000-0000-me");
  });

  it("2.4 returns typed errors for bad clock readings, device ids, and stamps", () => {
    expect(nextHlc(undefined, -1, "dev")).toEqual({ ok: false, error: { code: "invalid-time", nowMs: -1 } });
    expect(nextHlc(undefined, 1.5, "dev")).toEqual({ ok: false, error: { code: "invalid-time", nowMs: 1.5 } });
    expect(nextHlc(undefined, 1000, "Dev-1")).toEqual({ ok: false, error: { code: "invalid-device-id", deviceId: "Dev-1" } });
    expect(nextHlc("garbage", 1000, "dev")).toEqual({ ok: false, error: { code: "malformed-hlc", value: "garbage" } });
    expect(nextHlc("9999999999999-ffff-dev", 1000, "dev")).toEqual({ ok: false, error: { code: "clock-overflow" } });
    expect(observeHlc(undefined, "bad", 1000, "dev").ok).toBe(false);
  });

  it("2.5 a device id contains no - so a stamp always parses back to its parts", () => {
    fc.assert(
      fc.property(ms, counter, device, (m, c, d) => {
        expect(value(parseHlc(value(formatHlc({ ms: m, counter: c, deviceId: d }))))).toEqual({ ms: m, counter: c, deviceId: d });
      }),
    );
    expect(formatHlc({ ms: 1, counter: 0, deviceId: "a-b" }).ok).toBe(false);
  });
});
