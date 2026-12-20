import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { isDeviceId, isUuidV7, newDeviceId, systemIdSource, uuidv7 } from "./ids";

describe("identifiers", () => {
  it("2.1 builds a UUIDv7 from a millisecond time and injected random bytes, deterministically", () => {
    const random = new Uint8Array([0xff, 0xee, 0xff, 1, 2, 3, 4, 5, 6, 7]);
    const id = uuidv7(0x0190_1234_5678, random);
    expect(id).toEqual({ ok: true, value: "01901234-5678-7fee-bf01-020304050607" });
    expect(uuidv7(0x0190_1234_5678, random)).toEqual(id);
  });

  it("2.1 every generated id is a valid UUIDv7 whose prefix encodes the time", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2 ** 48 - 1 }), fc.uint8Array({ minLength: 10, maxLength: 10 }), (ms, random) => {
        const result = uuidv7(ms, random);
        if (!result.ok) throw new Error("expected ok");
        expect(isUuidV7(result.value)).toBe(true);
        expect(Number.parseInt(result.value.replace(/-/g, "").slice(0, 12), 16)).toBe(ms);
      }),
    );
  });

  it("2.1 later milliseconds sort after earlier ones", () => {
    const zero = new Uint8Array(10);
    const max = new Uint8Array(10).fill(0xff);
    const a = uuidv7(1000, max);
    const b = uuidv7(1001, zero);
    if (!a.ok || !b.ok) throw new Error("expected ok");
    expect(a.value < b.value).toBe(true);
  });

  it("2.1 rejects a bad time or the wrong number of random bytes with a typed error", () => {
    expect(uuidv7(-1, new Uint8Array(10))).toEqual({ ok: false, error: { code: "invalid-time", ms: -1 } });
    expect(uuidv7(2 ** 48, new Uint8Array(10)).ok).toBe(false);
    expect(uuidv7(1, new Uint8Array(9))).toEqual({ ok: false, error: { code: "wrong-random-length", expected: 10, actual: 9 } });
  });

  it("2.5 a device id is lowercase letters and digits with no -, from injected bytes", () => {
    fc.assert(
      fc.property(fc.uint8Array({ minLength: 16, maxLength: 16 }), (random) => {
        const result = newDeviceId(random);
        if (!result.ok) throw new Error("expected ok");
        expect(result.value).toMatch(/^[a-z0-9]{16}$/);
        expect(isDeviceId(result.value)).toBe(true);
      }),
    );
    expect(newDeviceId(new Uint8Array(15)).ok).toBe(false);
    expect(isDeviceId("abc-def")).toBe(false);
    expect(isDeviceId("ABC")).toBe(false);
  });

  it("2.1 the system id source produces valid ids and device ids", () => {
    const source = systemIdSource();
    const id = source.newId();
    const device = source.newDeviceId();
    expect(id.ok && isUuidV7(id.value)).toBe(true);
    expect(device.ok && isDeviceId(device.value)).toBe(true);
    expect(Number.isSafeInteger(source.nowMs())).toBe(true);
  });
});
