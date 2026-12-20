import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LineChart } from "./LineChart";
import type { ChartSeriesInput } from "./lineChartModel";

const AT = new Date(2026, 9, 1, 9, 30).getTime();

// Two readings of one cell at the same time, as two imported runs can hold, and a second series.
const SERIES: readonly ChartSeriesInput[] = [
  { id: "a", label: "Cell 1", slot: 0, points: [
    { at: AT, value: 10.4, display: "10.40 mV", note: "Run A" },
    { at: AT, value: 9.6, display: "9.6 mV", note: "Run B", flagged: "Possible low cell" },
  ] },
  { id: "b", label: "Cell 2", slot: 1, points: [{ at: AT, value: 9.9, display: "9.9 mV" }] },
];

function chart(initialView: "chart" | "table"): string {
  return renderToStaticMarkup(<LineChart axisLabel="Millivolts (mV)" flagLegend="Flagged reading" initialView={initialView} series={SERIES} title="Cells in air" />);
}

describe("line chart readings that share a time", () => {
  it("lists each one, as typed, in the readout and the slider's spoken value", () => {
    const html = chart("chart");
    expect(html.match(/class="bf-chart__readout-item"/g)).toHaveLength(3);
    expect(html).toContain(">10.40 mV<");
    expect(html).toContain(">9.6 mV<");
    expect(html).toContain("Cell 1: 10.40 mV, Run A; Cell 1: 9.6 mV, Possible low cell, Run B; Cell 2: 9.9 mV");
  });

  it("lists each one in the table cell, with its own flag and note", () => {
    const html = chart("table");
    expect(html.match(/class="bf-table__reading"/g)).toHaveLength(3);
    expect(html).toContain("Possible low cell");
    expect(html).toContain("Run A");
    expect(html).toContain("Run B");
  });
});
