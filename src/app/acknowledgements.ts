/**
 * An acknowledgement recorded in a run, in words, from the details Today recorded with it. Never a
 * cell id and never a count of seconds: the position, serial, and expiry date of an expired cell;
 * the age of the last build and the setting then in force, or that no build was recorded.
 */
import type { RunAcknowledgement } from "../engine";
import { formatCalendarDate, formatSpan } from "./format";
import { SUMMARY } from "./words";

function text(value: string | number | undefined): string | undefined {
  return value === undefined || value === "" ? undefined : String(value);
}

function seconds(value: string | number | undefined): number | undefined {
  const number = typeof value === "number" ? value : value === undefined ? Number.NaN : Number(value);
  return Number.isFinite(number) && number >= 0 ? number : undefined;
}

/** What was acknowledged, as a heading. With several builds that may be the last, a recent one can be among them. */
export function acknowledgementTitle({ kind, detail }: Pick<RunAcknowledgement, "kind" | "detail">): string {
  return kind === "stale-build" && detail.otherBuilds !== undefined ? SUMMARY.ackUnsureTitle : SUMMARY.acknowledgementKinds[kind];
}

export function acknowledgementText(item: Pick<RunAcknowledgement, "kind" | "detail">): string {
  const { detail } = item;
  if (item.kind === "expired-cell") {
    const position = text(detail.position);
    const serial = text(detail.serial);
    const expiresOn = text(detail.expiresOn);
    const parts = [
      position === undefined ? undefined : SUMMARY.ackPosition(position),
      serial === undefined ? undefined : SUMMARY.ackSerial(serial),
      expiresOn === undefined ? undefined : SUMMARY.ackExpired(formatCalendarDate(expiresOn)),
    ].filter((part): part is string => part !== undefined);
    if (parts.length === 0) return SUMMARY.ackUnreadable;
    const line = parts.join(", ");
    return `${line.charAt(0).toUpperCase()}${line.slice(1)}.`;
  }
  const setting = seconds(detail.staleBuildSeconds);
  if (setting === undefined) return SUMMARY.ackUnreadable;
  if (detail.lastBuild === "none") return SUMMARY.ackNoBuild(formatSpan(setting));
  // Another build may have been the last one, since the clocks of two devices did not agree.
  const unsure = detail.otherBuilds !== undefined;
  if (detail.lastBuild === "ahead") return (unsure ? SUMMARY.ackOneAhead : SUMMARY.ackBuildAhead)(formatSpan(setting));
  const age = seconds(detail.ageSeconds);
  return age === undefined ? SUMMARY.ackUnreadable : (unsure ? SUMMARY.ackOlderBuild : SUMMARY.ackOldBuild)(formatSpan(age), formatSpan(setting));
}
