import { describe, expect, it } from "vitest";
import { buildCalendar, escapeText, foldLine } from "./calendar";

describe("calendar file", () => {
  it("escapes text as RFC 5545 requires", () => {
    expect(escapeText("a, b; c\\d\ne")).toBe("a\\, b\\; c\\\\d\\ne");
  });

  it("folds lines at 75 octets without splitting a character", () => {
    const line = `SUMMARY:${"é".repeat(60)}`;
    const folded = foldLine(line);
    const encoder = new TextEncoder();
    for (const part of folded.split("\r\n")) expect(encoder.encode(part).length).toBeLessThanOrEqual(75);
    expect(folded.split("\r\n ").join("")).toBe(line);
    expect(foldLine("short")).toBe("short");
  });

  it("writes all-day events with an alarm, and leaves out unreadable dates", () => {
    const text = buildCalendar(
      [
        { uid: "reminder-1@example", date: "2026-12-31", summary: "Due: O-rings, hoses", description: "Every 6 months." },
        { uid: "bad@example", date: "2026-02-30", summary: "x", description: "y" },
      ],
      "2026-12-21T12:34:56.789Z",
      "Choptima",
    );
    expect(text.endsWith("\r\n")).toBe(true);
    const lines = text.split("\r\n");
    expect(lines[0]).toBe("BEGIN:VCALENDAR");
    expect(lines).toContain("DTSTART;VALUE=DATE:20261231");
    expect(lines).toContain("DTEND;VALUE=DATE:20270101");
    expect(lines).toContain("DTSTAMP:20261221T123456Z");
    expect(lines).toContain("SUMMARY:Due: O-rings\\, hoses");
    expect(lines).toContain("TRIGGER:PT9H");
    expect(lines.filter((line) => line === "BEGIN:VEVENT")).toHaveLength(1);
    expect(text).not.toContain("bad@example");
  });
});
