/**
 * Hybrid logical clock stamps (documentation/engine.md, section 2).
 *
 * A stamp is `${physicalMs, 13 digits}-${counter, 4 lowercase hex digits}-${deviceId}`. The two
 * numeric parts have fixed width, so stamps compare correctly as plain strings. Pure: the wall
 * clock reading is a parameter.
 */
import type { Hlc } from "./types";
import type { Result } from "./result";
import { isDeviceId } from "./ids";

export interface HlcParts {
  readonly ms: number;
  readonly counter: number;
  readonly deviceId: string;
}

export type HlcError =
  | { readonly code: "malformed-hlc"; readonly value: string }
  | { readonly code: "invalid-time"; readonly nowMs: number }
  | { readonly code: "invalid-device-id"; readonly deviceId: string }
  | { readonly code: "clock-overflow" };

const MAX_MS = 9_999_999_999_999;
const MAX_COUNTER = 0xffff;
const HLC_PATTERN = /^(\d{13})-([0-9a-f]{4})-([a-z0-9]+)$/;

export function parseHlc(value: string): Result<HlcParts, HlcError> {
  const match = HLC_PATTERN.exec(value);
  if (match === null) return { ok: false, error: { code: "malformed-hlc", value } };
  const [, msText, counterText, deviceId] = match;
  if (msText === undefined || counterText === undefined || deviceId === undefined) {
    return { ok: false, error: { code: "malformed-hlc", value } };
  }
  return { ok: true, value: { ms: Number(msText), counter: Number.parseInt(counterText, 16), deviceId } };
}

/** The device whose clock issued a stamp. Undefined for an absent or malformed one, which names no device. */
export function deviceOf(hlc: Hlc | undefined): string | undefined {
  if (hlc === undefined) return undefined;
  const parsed = parseHlc(hlc);
  return parsed.ok ? parsed.value.deviceId : undefined;
}

/** True when both stamps name a device, and the same one. */
export function sameDevice(a: Hlc | undefined, b: Hlc | undefined): boolean {
  const device = deviceOf(a);
  return device !== undefined && device === deviceOf(b);
}

export function formatHlc(parts: HlcParts): Result<Hlc, HlcError> {
  if (!isDeviceId(parts.deviceId)) return { ok: false, error: { code: "invalid-device-id", deviceId: parts.deviceId } };
  if (!Number.isSafeInteger(parts.ms) || parts.ms < 0 || parts.ms > MAX_MS) return { ok: false, error: { code: "clock-overflow" } };
  if (!Number.isSafeInteger(parts.counter) || parts.counter < 0 || parts.counter > MAX_COUNTER) {
    return { ok: false, error: { code: "clock-overflow" } };
  }
  const ms = String(parts.ms).padStart(13, "0");
  const counter = parts.counter.toString(16).padStart(4, "0");
  return { ok: true, value: `${ms}-${counter}-${parts.deviceId}` };
}

/** A counter past its 4-digit maximum carries into the next millisecond, which keeps the order strict. */
function stamp(ms: number, counter: number, deviceId: string): Result<Hlc, HlcError> {
  return counter > MAX_COUNTER ? formatHlc({ ms: ms + 1, counter: 0, deviceId }) : formatHlc({ ms, counter, deviceId });
}

function checkInputs(nowMs: number, deviceId: string): HlcError | undefined {
  if (!Number.isSafeInteger(nowMs) || nowMs < 0 || nowMs > MAX_MS) return { code: "invalid-time", nowMs };
  if (!isDeviceId(deviceId)) return { code: "invalid-device-id", deviceId };
  return undefined;
}

/**
 * The next local stamp: strictly greater than `last` even when the wall clock went backwards. The
 * counter increments when the millisecond does not advance. `last` is undefined on first use.
 */
export function nextHlc(last: Hlc | undefined, nowMs: number, deviceId: string): Result<Hlc, HlcError> {
  const inputError = checkInputs(nowMs, deviceId);
  if (inputError !== undefined) return { ok: false, error: inputError };
  if (last === undefined) return stamp(nowMs, 0, deviceId);
  const parsed = parseHlc(last);
  if (!parsed.ok) return parsed;
  const previous = parsed.value;
  if (nowMs > previous.ms) return stamp(nowMs, 0, deviceId);
  return stamp(previous.ms, previous.counter + 1, deviceId);
}

/** Advances the local clock past a stamp seen from another device. The result exceeds both. */
export function observeHlc(local: Hlc | undefined, remote: Hlc, nowMs: number, deviceId: string): Result<Hlc, HlcError> {
  const inputError = checkInputs(nowMs, deviceId);
  if (inputError !== undefined) return { ok: false, error: inputError };
  const parsedRemote = parseHlc(remote);
  if (!parsedRemote.ok) return parsedRemote;
  const r = parsedRemote.value;
  let l: HlcParts | undefined;
  if (local !== undefined) {
    const parsedLocal = parseHlc(local);
    if (!parsedLocal.ok) return parsedLocal;
    l = parsedLocal.value;
  }
  const localMs = l === undefined ? -1 : l.ms;
  const ms = Math.max(nowMs, localMs, r.ms);
  if (l !== undefined && ms === l.ms && ms === r.ms) return stamp(ms, Math.max(l.counter, r.counter) + 1, deviceId);
  if (l !== undefined && ms === l.ms) return stamp(ms, l.counter + 1, deviceId);
  if (ms === r.ms) return stamp(ms, r.counter + 1, deviceId);
  return stamp(ms, 0, deviceId);
}
