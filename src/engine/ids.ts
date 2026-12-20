/**
 * Identifiers (documentation/engine.md, section 2).
 *
 * Event, run, and cell ids are UUIDv7 strings built from a millisecond time and injected random
 * bytes. The device id is a random string of lowercase letters and digits with no `-`. Everything
 * here is pure except `systemIdSource`, the one function that reads the real clock and
 * `crypto.getRandomValues`; nothing else in the engine calls it.
 */
import type { Result } from "./result";

export type IdError =
  | { readonly code: "invalid-time"; readonly ms: number }
  | { readonly code: "wrong-random-length"; readonly expected: number; readonly actual: number };

/** Random bytes a UUIDv7 consumes: 12 bits of rand_a and 62 bits of rand_b, rounded up to bytes. */
export const UUID_RANDOM_BYTES = 10;
/** Random bytes a device id consumes: one character of 5 bits per byte. */
export const DEVICE_ID_RANDOM_BYTES = 16;

const MAX_UUID_MS = 2 ** 48 - 1;
const DEVICE_ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";
const UUID_V7_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const DEVICE_ID_PATTERN = /^[a-z0-9]+$/;

function hex(byte: number): string {
  return byte.toString(16).padStart(2, "0");
}

/** A UUIDv7 (RFC 9562) from a Unix millisecond time and exactly 10 random bytes. */
export function uuidv7(ms: number, random: Uint8Array): Result<string, IdError> {
  if (!Number.isSafeInteger(ms) || ms < 0 || ms > MAX_UUID_MS) return { ok: false, error: { code: "invalid-time", ms } };
  if (random.length !== UUID_RANDOM_BYTES) {
    return { ok: false, error: { code: "wrong-random-length", expected: UUID_RANDOM_BYTES, actual: random.length } };
  }
  const bytes: number[] = [];
  let rest = ms;
  for (let i = 0; i < 6; i += 1) {
    bytes.unshift(rest % 256);
    rest = Math.floor(rest / 256);
  }
  const r = Array.from(random);
  bytes.push(0x70 | ((r[0] ?? 0) & 0x0f), r[1] ?? 0, 0x80 | ((r[2] ?? 0) & 0x3f), ...r.slice(3));
  const h = bytes.map(hex).join("");
  return { ok: true, value: `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` };
}

export function isUuidV7(value: string): boolean {
  return UUID_V7_PATTERN.test(value);
}

/** A device id from exactly 16 random bytes: 16 characters, 80 bits, lowercase letters and digits. */
export function newDeviceId(random: Uint8Array): Result<string, IdError> {
  if (random.length !== DEVICE_ID_RANDOM_BYTES) {
    return { ok: false, error: { code: "wrong-random-length", expected: DEVICE_ID_RANDOM_BYTES, actual: random.length } };
  }
  return { ok: true, value: Array.from(random, (byte) => DEVICE_ALPHABET.charAt(byte & 31)).join("") };
}

export function isDeviceId(value: string): boolean {
  return DEVICE_ID_PATTERN.test(value);
}

export interface SystemIdSource {
  readonly nowMs: () => number;
  readonly newId: () => Result<string, IdError>;
  readonly newDeviceId: () => Result<string, IdError>;
}

/**
 * The only impure function in the engine: reads the device wall clock and the platform's
 * cryptographic random source. The app calls it at the edge and passes the results into the pure
 * engine as parameters.
 */
export function systemIdSource(): SystemIdSource {
  return {
    nowMs: () => Date.now(),
    newId: () => uuidv7(Date.now(), crypto.getRandomValues(new Uint8Array(UUID_RANDOM_BYTES))),
    newDeviceId: () => newDeviceId(crypto.getRandomValues(new Uint8Array(DEVICE_ID_RANDOM_BYTES))),
  };
}
