/**
 * Canonical JSON and the content hash built on it.
 *
 * The content manifest pins each checklist's structure and wording by hash. For a hash to mean
 * anything, the same content must always serialize to the same bytes, whatever order its keys were
 * written in. The canonical form is:
 *
 * - object keys sorted by UTF-16 code unit, properties whose value is `undefined` left out;
 * - arrays in their own order;
 * - strings, numbers, booleans, and null as `JSON.stringify` writes them;
 * - no whitespace.
 *
 * Anything else (a non-finite number, a function, an `undefined` array element) is an error.
 * The hash is SHA-256 over the UTF-8 bytes of that string, in lowercase hexadecimal.
 */

export function canonicalJson(value: unknown): string {
  if (value === null) return "null";
  switch (typeof value) {
    case "string":
      return JSON.stringify(value);
    case "boolean":
      return value ? "true" : "false";
    case "number":
      if (!Number.isFinite(value)) throw new Error("canonicalJson: a number must be finite");
      return JSON.stringify(value);
    case "object": {
      if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
      const record = value as Record<string, unknown>;
      const keys = Object.keys(record)
        .filter((key) => record[key] !== undefined)
        .sort();
      return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(",")}}`;
    }
    default:
      throw new Error(`canonicalJson: a ${typeof value} cannot be serialized`);
  }
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** SHA-256 over the canonical JSON form of a checklist definition or a checklist's text. */
export function contentHash(value: unknown): Promise<string> {
  return sha256Hex(canonicalJson(value));
}
