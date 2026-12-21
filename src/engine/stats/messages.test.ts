/**
 * Tests for the Status dashboard wording. The same rules as the cell wording apply: the dashboard
 * reports what was recorded and never judges it.
 */
import { describe, expect, test } from "vitest";
import cellsDocument from "../../../documentation/cells.md?raw";
import { EXTERNAL_BATTERY_VOLTS } from "../../checklists/fields";
import { CHECKLISTS } from "../../checklists/index";
import { describeRatioBand, MESSAGE_SEVERITIES, SURFACE_CHECK_NOTE } from "../cells/messages";
import {
  ABANDONED_RUN_POINT_NOTE,
  ACTIVITY_COUNTS_NOTE,
  AIR_READING_NOTE,
  airChartNotes,
  describeExternalBatteryMinimum,
  describeLowerOxygenPoint,
  GAS_VALUES_NOTE,
  INTERNAL_BATTERY_NOTE,
  OXYGEN_READING_NOTE,
  oxygenChartNotes,
  POSITION_SERIES_NOTE,
  RATIO_NOTE,
  ratioChartNotes,
  SCRUBBER_NOTE,
  SCRUBBER_TIME_NOTE,
  STEADY_LINE_NOTE,
} from "./messages";
import type { Notice } from "./messages";

const DEFAULTS = { betweenCells: 0.03, absolute: 0.05 };

function defined(notice: Notice | undefined): Notice {
  if (notice === undefined) throw new Error("expected a caption");
  return notice;
}

/** Every line this module can show. */
function everyNotice(): Notice[] {
  return [
    AIR_READING_NOTE,
    OXYGEN_READING_NOTE,
    RATIO_NOTE,
    STEADY_LINE_NOTE,
    POSITION_SERIES_NOTE,
    ABANDONED_RUN_POINT_NOTE,
    defined(describeLowerOxygenPoint(0.985)),
    defined(describeLowerOxygenPoint(0.7)),
    ...airChartNotes(),
    ...oxygenChartNotes(),
    ...ratioChartNotes(1, DEFAULTS),
    ...ratioChartNotes(0.96, { betweenCells: 0.025, absolute: 0.04 }),
    describeExternalBatteryMinimum(7.6),
    INTERNAL_BATTERY_NOTE,
    GAS_VALUES_NOTE,
    SCRUBBER_NOTE,
    SCRUBBER_TIME_NOTE,
    ACTIVITY_COUNTS_NOTE,
  ];
}

describe("rules for every line", () => {
  const notices = everyNotice();
  const strings = notices.map((notice) => notice.text);

  test("the sweep covers every export", () => {
    expect(new Set(strings).size).toBe(17);
  });

  test("nothing is called good, passed, OK, or safe, and no verdict word appears", () => {
    const banned = /\b(good|pass|passed|passes|ok|okay|safe|healthy|fine|normal|clean|ready|verified|fit to dive|safe to dive)\b/i;
    for (const text of strings) expect(text).not.toMatch(banned);
  });

  test("nothing projects a value forward or scores a build", () => {
    const banned = /\b(will|predict|predicts|forecast|trend|trending|drift|estimate[sd]?|rating|grade|left before|due in)\b/i;
    for (const text of strings) expect(text).not.toMatch(banned);
    // The two places a projection or a score is named are the lines that say there is none.
    expect(strings.filter((text) => /remaining/i.test(text))).toEqual([SCRUBBER_NOTE.text]);
    expect(strings.filter((text) => /\bscore\b/i.test(text))).toEqual([ACTIVITY_COUNTS_NOTE.text]);
  });

  test("no dash characters and no exclamation marks", () => {
    for (const text of strings) expect(text).not.toMatch(/[\u2010-\u2015\u2212!]/);
  });

  test("every line is made of complete sentences with no leftover template text", () => {
    for (const text of strings) {
      expect({ text, endsWithPeriod: text.endsWith(".") }).toEqual({ text, endsWithPeriod: true });
      expect(text).not.toMatch(/undefined|NaN|\$\{|null| {2}/);
      expect(text.trim()).toBe(text);
    }
  });

  test("no line ties anything to CO2", () => {
    for (const text of strings) expect(text).not.toMatch(/CO2|carbon dioxide|hypercapnia/i);
  });
});

describe("the proofread list", () => {
  test("documentation/cells.md section 7.5 shows every line with its severity, as the code has it", () => {
    const listed: readonly Notice[] = [
      AIR_READING_NOTE,
      OXYGEN_READING_NOTE,
      RATIO_NOTE,
      STEADY_LINE_NOTE,
      defined(describeLowerOxygenPoint(0.96)),
      POSITION_SERIES_NOTE,
      ABANDONED_RUN_POINT_NOTE,
      describeExternalBatteryMinimum(EXTERNAL_BATTERY_VOLTS.min ?? Number.NaN),
      INTERNAL_BATTERY_NOTE,
      GAS_VALUES_NOTE,
      SCRUBBER_NOTE,
      SCRUBBER_TIME_NOTE,
      ACTIVITY_COUNTS_NOTE,
    ];
    const missing = listed.filter((notice) => !cellsDocument.includes(`| ${notice.severity} | ${notice.text} |`));
    expect(missing).toEqual([]);
  });
});

describe("severity", () => {
  test("every line carries one of the three severities, and none is an alert", () => {
    for (const notice of everyNotice()) {
      expect(MESSAGE_SEVERITIES).toContain(notice.severity);
      expect(notice.severity).not.toBe("alert");
    }
  });

  test("every line is a note, except the scrubber time line, which is a caution", () => {
    const cautions = everyNotice().filter((notice) => notice.severity === "caution");
    expect(cautions).toEqual([SCRUBBER_TIME_NOTE]);
    expect(SCRUBBER_NOTE.severity).toBe("note");
    expect(defined(describeLowerOxygenPoint(0.9)).severity).toBe("note");
    expect(defined(describeLowerOxygenPoint(0.9)).text).toContain("used 90% oxygen");
    expect(defined(describeLowerOxygenPoint(0.9)).text).toContain("sit about 10% below the 100% oxygen reference");
    expect(describeExternalBatteryMinimum(7.6).severity).toBe("note");
  });
});

describe("cell charts", () => {
  test("the air chart note names what moves an air reading besides the cell", () => {
    expect(AIR_READING_NOTE.text).toBe(
      "An air reading moves with more than the cell. Air pressure changes with altitude and weather. Humidity, temperature, moisture on the cell face, and oxygen left in the head from a flush also move it. A change between builds can come from any of these or from the cell.",
    );
  });

  test("the oxygen chart note names what moves an oxygen reading besides the cell", () => {
    expect(OXYGEN_READING_NOTE.text).toBe(
      "An oxygen reading moves with more than the cell. It depends on how complete the flush was, the oxygen content of the gas, and pressure built up in the head. Altitude, weather, and temperature also move it. A change between builds can come from any of these or from the cell.",
    );
  });

  test("neither note rules the cell out", () => {
    for (const note of [AIR_READING_NOTE, OXYGEN_READING_NOTE]) {
      expect(note.text.endsWith("A change between builds can come from any of these or from the cell.")).toBe(true);
    }
  });

  test("a steady line is not a verdict, cells can fail early or together, and the expiry date stands", () => {
    expect(STEADY_LINE_NOTE.text).toBe(
      "A steady line is not a verdict on a cell. Cells can fail early, before their expiry date, or fail together. A cell's expiry date stands whatever its line shows.",
    );
  });

  test("every cell chart carries the steady-line note", () => {
    // Each chart also carries the standing note on what a surface check cannot show, last.
    expect(airChartNotes()).toEqual([AIR_READING_NOTE, STEADY_LINE_NOTE, SURFACE_CHECK_NOTE]);
    expect(oxygenChartNotes()).toEqual([OXYGEN_READING_NOTE, STEADY_LINE_NOTE, SURFACE_CHECK_NOTE]);
    expect(ratioChartNotes(1, DEFAULTS)).toContain(STEADY_LINE_NOTE);
  });

  test("the ratio chart shows the band caption first and the surface-check note last", () => {
    const notes = ratioChartNotes(0.985, DEFAULTS);
    expect(notes).toEqual([describeRatioBand(0.985, DEFAULTS), RATIO_NOTE, STEADY_LINE_NOTE, SURFACE_CHECK_NOTE]);
    expect(notes[0]?.text).toContain("The reference line and band are drawn for 98.5% oxygen: expected ratio 4.70, plus or minus 5%.");
    expect(notes.at(-1)?.text).toContain("Surface readings cannot rule out a current-limited cell.");
    expect(RATIO_NOTE.text).toBe(
      "The ratio divides a cell's oxygen reading by its air reading from the same build, so ambient pressure cancels when both readings are taken at the same pressure. The flush, the oxygen content, humidity, and temperature still move it.",
    );
  });

  test("a point from a run on weaker oxygen says why it sits lower, and by how much", () => {
    expect(describeLowerOxygenPoint(0.96)).toEqual({
      severity: "note",
      text: "This run's check used 96% oxygen from its recorded analysis. For that oxygen fraction, the expected oxygen reading and expected ratio sit about 4% below the 100% oxygen reference, apart from any other factor affecting the point.",
    });
    expect(defined(describeLowerOxygenPoint(0.985)).text).toContain("check used 98.5% oxygen from its recorded analysis. For that oxygen fraction, the expected oxygen reading and expected ratio sit about 1.5% below the 100% oxygen reference");
    expect(defined(describeLowerOxygenPoint(0.7)).text).toContain("check used 70% oxygen from its recorded analysis. For that oxygen fraction, the expected oxygen reading and expected ratio sit about 30% below the 100% oxygen reference");
  });

  test("a run on 100% oxygen, or with no usable fraction, has no such caption", () => {
    for (const fraction of [1, 1.003, 0, -0.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(describeLowerOxygenPoint(fraction)).toBeUndefined();
    }
  });

  test("a series with no registered cell says it follows the position", () => {
    expect(POSITION_SERIES_NOTE.text).toBe(
      "These readings were recorded with no registered cell at this position, or for a cell that was later deleted. The line follows the position, so it can span more than one cell.",
    );
  });

  test("a point from an abandoned run says so and keeps its value", () => {
    expect(ABANDONED_RUN_POINT_NOTE.text).toBe("From a run that was abandoned. The value is shown as it was typed.");
  });
});

describe("electronics", () => {
  test("the external battery line is the Assembly minimum, read while the solenoid fires", () => {
    expect(describeExternalBatteryMinimum(7.6).text).toBe(
      "Line: 7.6 V, the external battery minimum in the Assembly list (step 5, while the solenoid fires). The chart plots external battery voltages recorded in Assembly, Survival, and Post Dive. The controller samples this battery while firing; any unloaded measurement (such as with a separate meter) can sit above the line on a battery that falls below it under load.",
    );
  });

  test("the caption shows the minimum the content carries, exactly", () => {
    const minimum = EXTERNAL_BATTERY_VOLTS.min;
    expect(minimum).toBe(7.6);
    expect(describeExternalBatteryMinimum(minimum ?? Number.NaN).text.startsWith("Line: 7.6 V,")).toBe(true);
    // The Assembly step is where the content states it.
    const assemblyMinimums = CHECKLISTS.filter((checklist) => checklist.kind === "assembly").flatMap((checklist) =>
      checklist.sections
        .flatMap((section) => section.steps)
        .flatMap((step) => step.fields)
        .flatMap((field) => (field.kind === "number" && field.role === "battery-external-volts" ? [field.expected?.min] : [])),
    );
    expect(assemblyMinimums).toEqual([7.6, 7.6]);
    expect(describeExternalBatteryMinimum(8).text.startsWith("Line: 8 V,")).toBe(true);
  });

  test("the internal battery has no line, because its minimum depends on the battery type", () => {
    expect(INTERNAL_BATTERY_NOTE.text).toBe("No line for the internal battery. Its minimum depends on the battery type.");
    expect(INTERNAL_BATTERY_NOTE.text).not.toMatch(/\d/);
  });
});

describe("gas, scrubber, and activity", () => {
  test("gas values are shown as typed, and pressures are converted only to place points", () => {
    expect(GAS_VALUES_NOTE.text).toBe(
      "Stored values are never converted, and tables and point labels show each value as typed. Pressures recorded in different units are converted only to plot them on one chart axis.",
    );
  });

  test("the scrubber note says there is no limit and no time remaining", () => {
    expect(SCRUBBER_NOTE.text).toBe(
      "This shows what was recorded: the scrubber and the minutes entered at the latest completed Assembly, and the Post Dive time recorded since then. The app tracks no scrubber limit and shows no time remaining.",
    );
    expect(SCRUBBER_NOTE.text).not.toMatch(/\d/);
  });

  test("the scrubber time note says what the total leaves out", () => {
    expect(SCRUBBER_TIME_NOTE).toEqual({
      severity: "caution",
      text: "The dive time counts only what was recorded in Post Dive after the latest completed Assembly. Any dive without a Post Dive record, or any other time on the loop, is not in it.",
    });
  });

  test("the activity counts are counts of what was recorded, not a score", () => {
    expect(ACTIVITY_COUNTS_NOTE.text).toBe(
      "These are counts of what was recorded: steps skipped, timers finished early, and values outside their expected range. They are not a score. A count of zero is not a verdict on a build or on the unit.",
    );
  });
});
