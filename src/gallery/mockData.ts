/**
 * Mock data for the component gallery. None of it is a reading, a threshold, or a manufacturer
 * value: the numbers exist only to exercise the primitives, and the gallery says so on screen.
 */
import type { AddedStepView, FieldMarkView, ChartPointInput, ChartSeriesInput, StepNoteView } from "../ui";

/** Twelve mock builds, roughly weekly, ending on the gallery's fixed "now". */
export const GALLERY_NOW = new Date(2026, 11, 19, 9, 41, 30).getTime();
const DAY = 86_400_000;
const BUILD_DAYS = [-88, -81, -74, -66, -60, -52, -45, -38, -29, -21, -12, -1];
export const BUILD_TIMES = BUILD_DAYS.map((day, index) => GALLERY_NOW + day * DAY - (index % 3) * 3_600_000);

function series(id: string, label: string, slot: 0 | 1 | 2 | 3, values: readonly (string | null)[], unit: string, flag?: (value: number, index: number) => boolean, notes: Record<number, string> = {}): ChartSeriesInput {
  return {
    id,
    label,
    slot,
    points: values.map((raw, index): ChartPointInput => {
      const value = raw === null ? null : Number(raw.replace(",", "."));
      return {
        at: BUILD_TIMES[index],
        value,
        display: raw === null ? "Not recorded" : `${raw} ${unit}`,
        ...(value !== null && flag?.(value, index) ? { flagged: "Below the expected range (mock)" } : {}),
        ...(notes[index] ? { note: notes[index] } : {}),
      };
    }),
  };
}

/** Four cells over twelve builds, in oxygen. Cell 3C reads low over the last three builds. */
export const OXYGEN_SERIES: readonly ChartSeriesInput[] = [
  series("cell-a", "Cell 1", 0, ["52.1", "51.8", "52.4", "52.0", "51.6", "51.9", "52.3", "51.7", "51.5", "51.8", "51.2", "51.4"], "mV"),
  series("cell-b", "Cell 2", 1, ["54.0", "53.6", "53.9", "54.2", "53.8", "53.5", "53.7", "53.9", "53.3", "53.6", "53.4", "53.1"], "mV", undefined, { 6: "Abandoned run" }),
  series("cell-c", "Cell 3C", 2, ["50.6", "50.9", "50.2", "50.5", "50.1", "49.8", "49.9", "49.2", "48.7", "46.9", "45.8", "44.6"], "mV", (value) => value < 47.5),
  series("cell-d", "Cell 3H", 3, ["53.2", "52.9", "53.4", "53.0", "52.7", "53.1", "52.8", "53.3", "52.6", "52.9", "52.5", "52.8"], "mV"),
];

/**
 * Oxygen-to-air ratio with gaps and series of different lengths: Cell 2 was replaced after the
 * sixth build, so its line starts later, and one build recorded no air reading for Cell 1.
 */
export const RATIO_SERIES: readonly ChartSeriesInput[] = [
  series("cell-a", "Cell 1", 0, ["4.79", "4.77", null, "4.80", "4.76", "4.78", "4.77", "4.75", "4.79", "4.76", "4.74", "4.77"], "", (value) => value < 4.5),
  series("cell-e", "Cell 2 (new)", 1, [null, null, null, null, null, null, "4.81", "4.80", "4.82", "4.79", "4.81", "4.80"], ""),
  series("cell-c", "Cell 3C", 2, ["4.76", "4.78", "4.74", "4.75", "4.73", "4.70", "4.69", "4.62", "4.55", "4.41", "4.33", "4.24"], "", (value) => value < 4.5),
].map((entry) => ({ ...entry, points: entry.points.filter((point, index) => entry.id !== "cell-e" || index >= 6).map((point) => ({ ...point, display: point.display.trim() })) }));

/** Two batteries, far enough apart for direct labels at the line ends. */
export const BATTERY_SERIES: readonly ChartSeriesInput[] = [
  series("ext", "External", 0, ["9.42", "9.38", "9.31", "9.27", "9.60", "9.55", "9.49", "9.44", "9.39", "9.33", "9.28", "9.22"], "V"),
  series("int", "Internal", 3, ["6.31", "6.30", "6.28", "6.27", "6.26", "6.24", "6.23", "6.22", "6.20", "6.19", "6.18", "6.16"], "V"),
];

/** One reading only: the first build on a new unit. */
export const SINGLE_POINT_SERIES: readonly ChartSeriesInput[] = [
  { id: "o2-pressure", label: "Oxygen cylinder", slot: 0, points: [{ at: BUILD_TIMES[11], value: 196, display: "196 bar" }] },
];

export function trend(source: ChartSeriesInput, count = 12): readonly ChartPointInput[] {
  return source.points.slice(-count);
}

export function shortStamp(at: number): string {
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(at);
}

/**
 * Mock step notes. The wording and the example.com links are placeholders that exercise the note
 * panel; real notes come from src/checklists with public sources, and none of this text is one.
 */
const NOTE_FRAME = {
  label: "Why",
  heading: "Why this matters",
  provenance: "This app's explanation, not the manufacturer's text. The manual's procedure is authoritative.",
  sourcesLabel: "Sources",
  newTabLabel: "opens in a new tab",
} as const;

export const SHORT_NOTE: StepNoteView = {
  ...NOTE_FRAME,
  text: "Mock note. A sentence on what this step protects against, kept short enough to read at the bench.",
  sources: [{ title: "Example manual, revision A (mock)", url: "https://example.com/manual", where: "Section 4.2" }],
};

export const LONG_NOTE: StepNoteView = {
  ...NOTE_FRAME,
  text: "Mock note, as long as a real note may be, so the panel can be checked at its fullest. On a phone it wraps to several lines under the detail, clear of the action that completes the step. It describes this layout only and makes no claim about any unit.",
  sources: [
    { title: "Example manual, revision A (mock)", url: "https://example.com/manual", where: "Section 6.1 (mock)" },
    { title: "Example data sheet (mock)", url: "https://example.com/data-sheet", where: "Page 2 (mock)" },
    { title: "Example reference with a deliberately long title, to show how a source wraps on a narrow screen (mock)", url: "https://example.com/reference" },
  ],
};

export const ADDED_FIELD: FieldMarkView = {
  label: "Added by this app",
  note: "Mock note: the manufacturer's checklist has no blank for this value.",
};

export const ADDED_STEP: AddedStepView = {
  label: "Added by this app",
  note: "Mock origin note: the official list for this generation has no such item; it comes from the other generation's list.",
};
