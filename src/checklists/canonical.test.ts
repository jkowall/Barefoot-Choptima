import { describe, expect, test } from "vitest";
import { canonicalJson, contentHash, sha256Hex } from "./canonical";

describe("canonicalJson", () => {
  test("sorts object keys at every depth and keeps array order", () => {
    expect(canonicalJson({ b: 1, a: { d: [3, 1, 2], c: null } })).toBe('{"a":{"c":null,"d":[3,1,2]},"b":1}');
  });

  test("gives the same string whatever order the keys were written in", () => {
    const one = { id: "x", fields: [{ kind: "number", id: "a", required: true }], timer: { minimumSeconds: 30 } };
    const two = { timer: { minimumSeconds: 30 }, fields: [{ required: true, id: "a", kind: "number" }], id: "x" };
    expect(canonicalJson(one)).toBe(canonicalJson(two));
  });

  test("leaves out undefined properties, so an absent optional equals a missing key", () => {
    expect(canonicalJson({ a: 1, b: undefined })).toBe('{"a":1}');
    expect(canonicalJson({ a: 1, b: undefined })).toBe(canonicalJson({ a: 1 }));
  });

  test("writes strings, numbers, and booleans as JSON does", () => {
    expect(canonicalJson({ text: 'a "quoted" \u00e9 line\n', n: 7.6, zero: 0, yes: true, no: false })).toBe(
      '{"n":7.6,"no":false,"text":"a \\"quoted\\" \u00e9 line\\n","yes":true,"zero":0}',
    );
  });

  test("distinguishes arrays that differ only in order", () => {
    expect(canonicalJson(["a", "b"])).not.toBe(canonicalJson(["b", "a"]));
  });

  test("rejects values that have no canonical form", () => {
    expect(() => canonicalJson({ a: Number.NaN })).toThrow();
    expect(() => canonicalJson({ a: Number.POSITIVE_INFINITY })).toThrow();
    expect(() => canonicalJson([undefined])).toThrow();
    expect(() => canonicalJson({ a: () => 1 })).toThrow();
    expect(() => canonicalJson(undefined)).toThrow();
  });
});

describe("sha256Hex", () => {
  // Published SHA-256 test vectors (FIPS 180-4 examples).
  test("matches the published vectors", async () => {
    expect(await sha256Hex("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  test("hashes the UTF-8 bytes", async () => {
    // "\u00e9" is two bytes in UTF-8 (c3 a9).
    expect(await sha256Hex("\u00e9")).toBe("4a99557e4033c3539de2eb65472017cad5f9557f7a0625a09f1c3f6e2ba69c4c");
  });
});

describe("contentHash", () => {
  test("is the hash of the canonical form, so key order never changes it", async () => {
    expect(await contentHash({ b: 1, a: 2 })).toBe(await sha256Hex('{"a":2,"b":1}'));
    expect(await contentHash({ b: 1, a: 2 })).toBe(await contentHash({ a: 2, b: 1 }));
  });

  test("changes when any value changes", async () => {
    expect(await contentHash({ minimumSeconds: 30 })).not.toBe(await contentHash({ minimumSeconds: 31 }));
  });
});
